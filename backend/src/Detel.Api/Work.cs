using System.Text.Json;
using Npgsql;

namespace Detel.Api;

/// <summary>What operators do: put a sheet on the machine, on hold, confirm it as cut, report an unusable part, change the order of the
/// jobs, confirm plates as bent. Every act is one event in the history and can be undone. Nothing of it is written to the machines' folders or to
/// KOS; GNEZDO is only told which sheets are cut (Gnezdo.cs).</summary>
public sealed class Work(NpgsqlDataSource ds, Programs programs, Live live, Gnezdo gnezdo)
{
    public readonly record struct Who(int Id, string Name);

    // ---- acts ----------------------------------------------------------------------------------------------------
    private static string Str(JsonElement p, string n, int max, string code = "badRequest") => p.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String && Texts.Plain(v).Trim() is { Length: > 0 } s ? s.Length <= max ? s : throw new Refused("tooLong", new { max }) : throw new Refused(code);
    private static long Num(JsonElement p, string n, long min, long max) => p.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var i) && i >= min && i <= max ? i : throw new Refused("badRequest");

    /// <summary>Begun and not finished, or on hold: what an operator said of it still counts.</summary>
    private static bool Begun(string state, int done, int runS, int? step) => state != "cut" && (state is "run" or "hold" || done > 0 || runS > 0 || step is not null);
    /// <summary>How often the program is cut: what the folder says now, otherwise what was known when somebody last did something with it.</summary>
    private int Times(long machine, string file, int kept) => programs.Find(machine, file)?.Times ?? kept;

    /// <summary>The row of a sheet, made when somebody does something with it for the first time. Another program under the same name starts again,
    /// unless its sheet lies half cut on the machine: then the program was only changed.</summary>
    private async Task<(long Id, string State, int Done, int? Step, Programs.Prog? Prog, string Label, int Times)> Sheet(NpgsqlConnection c, Who who, long machine, string file)
    {
        var p = programs.Find(machine, file);
        var row = (await c.Rows("SELECT id, state, done, step, hash, run_s, (info->>'times')::int FROM sheet WHERE machine_id = $1 AND file = $2 FOR UPDATE",
            r => (Id: r.GetInt64(0), State: r.GetString(1), Done: r.GetInt32(2), Step: r.IsDBNull(3) ? (int?)null : r.GetInt32(3), Hash: r.GetString(4), RunS: r.GetInt32(5), Times: r.GetInt32(6)), machine, file)).FirstOrDefault();
        var label = Path.GetFileNameWithoutExtension(file);
        if (p is null) return row.Id != 0 ? (row.Id, row.State, row.Done, row.Step, null, label, row.Times) : throw new Refused("programGone", null, 404);
        if (row.Id != 0 && (row.Hash == p.Hash || Begun(row.State, row.Done, row.RunS, row.Step)))
        {
            await c.Exec("UPDATE sheet SET info = $2, hash = $3 WHERE id = $1 AND (info IS DISTINCT FROM $2 OR hash <> $3)", row.Id, Json.Of(p), p.Hash);
            return (row.Id, row.State, row.Done, row.Step, p, label, p.Times);
        }
        if (row.Id != 0) await c.Exec("DELETE FROM sheet WHERE id = $1", row.Id);
        var id = await c.One<long>("INSERT INTO sheet (machine_id, file, hash, info, user_name) VALUES ($1, $2, $3, $4, $5) RETURNING id", machine, file, p.Hash, Json.Of(p), who.Name);
        return (id, "wait", 0, null, p, label, p.Times);
    }

    public async Task<long> Do(Who who, JsonElement p, bool admin)
    {
        if (p.ValueKind != JsonValueKind.Object) throw new Refused("badRequest");
        var act = Str(p, "act", 40);
        await using var c = await ds.OpenConnectionAsync();
        await using var tx = await c.BeginTransactionAsync();
        await c.Exec("SELECT pg_advisory_xact_lock(7302)");   // one after another: two tablets may press at the same time
        var ev = await c.One<long>("INSERT INTO event (user_id, user_name, act) VALUES ($1, $2, $3) RETURNING id", who.Id, who.Name, act);
        await c.Exec("SELECT set_config('detel.event', $1, true)", ev.ToString(System.Globalization.CultureInfo.InvariantCulture));
        object args;
        long machine;
        if (act == "scrap.close" || act == "scrap.delete")
        {
            var id = Num(p, "id", 1, long.MaxValue);
            var s = (await c.Rows("SELECT machine_id, name, n, file FROM scrap WHERE id = $1 AND closed_at IS NULL", r => (M: r.GetInt64(0), Name: r.GetString(1), N: r.GetInt32(2), File: r.GetString(3)), id)).FirstOrDefault();
            if (s.M == 0) throw new Refused("notFound", null, 404);
            machine = s.M;
            if (act == "scrap.close") await c.Exec("UPDATE scrap SET closed_by = $2, closed_at = now() WHERE id = $1", id, who.Name);
            else await c.Exec("DELETE FROM scrap WHERE id = $1", id);
            args = new { part = s.Name, n = s.N, sheet = Path.GetFileNameWithoutExtension(s.File) };
        }
        else
        {
            machine = Num(p, "machine", 1, long.MaxValue);
            var m = await Machines.One(c, machine);
            if (act != "scrap.add" && !m.For(who, admin)) throw new Refused("notYourMachine", null, 403);   // a bad part is reported by whoever finds it
            if (m.Kind == "bend" != act.StartsWith("bend.", StringComparison.Ordinal)) throw new Refused("badRequest");
            args = act switch
            {
                "job.order" => await Order(c, machine, p),
                "bend.set" or "bend.flat" => await Bend.Act(c, who, act, p, await Bend.Plates(c, await Floor(c))),
                _ => await OnSheet(c, who, m, act, p),
            };
        }
        await c.Exec("UPDATE event SET args = $2, machine_id = $3 WHERE id = $1", ev, Json.Of(args), machine);
        await tx.CommitAsync();
        live.Bump(); gnezdo.Kick();
        return ev;
    }

    private static async Task<object> Order(NpgsqlConnection c, long machine, JsonElement p)
    {
        var job = Str(p, "job", 300);
        if (!p.TryGetProperty("jobs", out var l) || l.ValueKind != JsonValueKind.Array || l.GetArrayLength() is 0 or > 3000 || l.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String)) throw new Refused("badRequest");
        var jobs = l.EnumerateArray().Select(x => Texts.Plain(x)).Distinct().ToArray();
        await c.Exec("DELETE FROM job_order WHERE machine_id = $1 AND NOT job = ANY($2)", machine, jobs);
        await c.Exec("""
            INSERT INTO job_order (machine_id, job, sort) SELECT $1, j, n FROM unnest($2::text[]) WITH ORDINALITY x(j, n) WHERE NOT EXISTS (SELECT 1 FROM job_order o WHERE o.machine_id = $1 AND o.job = j)
            """, machine, jobs);
        await c.Exec("UPDATE job_order o SET sort = n FROM unnest($2::text[]) WITH ORDINALITY x(j, n) WHERE o.machine_id = $1 AND o.job = j AND o.sort <> n", machine, jobs);
        return new { job };
    }

    /// <summary>The clock stands: what was cut until now is kept.</summary>
    private const string Paused = "run_s = run_s + CASE WHEN run_at IS NULL THEN 0 ELSE extract(epoch FROM now() - run_at)::int END, run_at = NULL";

    /// <summary>Sheets whose time is over count as cut, when nobody said so before. A tenth is added: the calculated time is never exact.</summary>
    public async Task Ripe()
    {
        await using var c = await ds.OpenConnectionAsync();
        var l = await c.Rows("""
            SELECT s.id, s.machine_id, s.file, s.done, (s.info->>'times')::int FROM sheet s JOIN machine m ON m.id = s.machine_id AND m.auto JOIN told t ON t.machine_id = s.machine_id AND t.file = s.file AND t.hash = s.hash
            WHERE s.state = 'run' AND s.run_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM late l WHERE l.sheet_id = s.id AND l.done = s.done) AND t.seconds > 0 AND s.run_s + extract(epoch FROM now() - s.run_at) >= t.seconds * 1.1
            """, r => (Id: r.GetInt64(0), M: r.GetInt64(1), File: r.GetString(2), Done: r.GetInt32(3), Times: r.GetInt32(4)));
        foreach (var x in l.Select(x => x with { Times = Times(x.M, x.File, x.Times) }))
        {
            await using var tx = await c.BeginTransactionAsync();
            await c.Exec("SELECT pg_advisory_xact_lock(7302)");
            var ev = await c.One<long>("INSERT INTO event (user_id, user_name, act, machine_id, args) VALUES (NULL, 'DETEL', 'sheet.cut', $1, $2) RETURNING id", x.M, Json.Of(new { sheet = Path.GetFileNameWithoutExtension(x.File), n = x.Done + 1, of = x.Times, auto = true }));
            await c.Exec("SELECT set_config('detel.event', $1, true)", ev.ToString(System.Globalization.CultureInfo.InvariantCulture));
            // unless somebody pressed something in the meantime; the name stays that of who began it
            if (await c.Exec("UPDATE sheet SET done = done + 1, state = CASE WHEN done + 1 >= $3 THEN 'cut' ELSE 'wait' END, step = NULL, steps = NULL, at = now(), run_at = NULL, run_s = 0 WHERE id = $1 AND state = 'run' AND done = $2", x.Id, x.Done, x.Times) == 0) { await tx.RollbackAsync(); continue; }
            await tx.CommitAsync();
            live.Bump(); gnezdo.Kick();
        }
    }

    private static Task Late(NpgsqlConnection c, long sheet, int done) => c.Exec("INSERT INTO late (sheet_id, done) VALUES ($1, $2) ON CONFLICT DO NOTHING", sheet, done);

    /// <summary>A program of one part only was cut: when that part of the original sheet was reported as bad, or the one that was made to replace it, one piece of it is replaced. Its name, or null.</summary>
    private static async Task<string?> Recut(NpgsqlConnection c, Who who, long machine, string file)
    {
        var x = (await c.Rows("SELECT info->>'one', info->'parts'->0->>'name' FROM sheet WHERE machine_id = $1 AND file = $2", r => (One: r.Str(0), Part: r.Str(1)), machine, file)).FirstOrDefault();
        if (x.One is null || x.Part is null) return null;
        var bad = (await c.Rows("SELECT id, n FROM scrap WHERE machine_id = $1 AND (file = $2 OR file IN (SELECT file FROM sheet WHERE machine_id = $1 AND info->>'one' = $2)) AND name = $3 AND closed_at IS NULL ORDER BY at, id LIMIT 1", r => (Id: r.GetInt64(0), N: r.GetInt32(1)), machine, x.One, x.Part)).FirstOrDefault();
        if (bad.Id == 0) return null;
        if (bad.N > 1)
        {
            await c.Exec("UPDATE scrap SET n = n - 1 WHERE id = $1", bad.Id);
            await c.Exec("INSERT INTO scrap (machine_id, file, name, n, why, user_name, at, closed_by, closed_at, recut_file) SELECT machine_id, file, name, 1, why, user_name, at, $2, now(), $3 FROM scrap WHERE id = $1", bad.Id, who.Name, file);
        }
        else await c.Exec("UPDATE scrap SET closed_by = $2, closed_at = now(), recut_file = $3 WHERE id = $1", bad.Id, who.Name, file);
        return x.Part;
    }

    private async Task<object> OnSheet(NpgsqlConnection c, Who who, Machines.Machine m, string act, JsonElement p)
    {
        var s = await Sheet(c, who, m.Id, Str(p, "file", 300));
        Task Set(string state, int done, int? step = null, int? steps = null, string? why = null) =>
            c.Exec("UPDATE sheet SET state = $2, done = $3, step = $4, steps = $5, why = $6, user_name = $7, at = now(), run_at = NULL, run_s = 0 WHERE id = $1", s.Id, state, done, step, steps, why, who.Name);
        switch (act)
        {
            case "sheet.run":
                if (s.State == "cut") throw new Refused("isCut");
                if (s.State == "run") throw new Refused("isRunning");
                // one sheet at a time lies on the machine: the operator says what became of the other one
                var other = (await c.Rows("SELECT id, file, done, (info->>'times')::int FROM sheet WHERE machine_id = $1 AND state = 'run' AND id <> $2", r => (Id: r.GetInt64(0), File: r.GetString(1), Done: r.GetInt32(2), Times: r.GetInt32(3)), m.Id, s.Id)).FirstOrDefault();
                string? ended = null;
                if (other.Id != 0)
                {
                    ended = Path.GetFileNameWithoutExtension(other.File);
                    var was = p.TryGetProperty("other", out var o) && o.ValueKind == JsonValueKind.String ? o.GetString() : null;
                    if (was == "cut") { await c.Exec("UPDATE sheet SET done = done + 1, state = CASE WHEN done + 1 >= $2 THEN 'cut' ELSE 'wait' END, step = NULL, steps = NULL, why = NULL, user_name = $3, at = now(), run_at = NULL, run_s = 0 WHERE id = $1", other.Id, Times(m.Id, other.File, other.Times), who.Name); await Recut(c, who, m.Id, other.File); }
                    else if (was == "hold") await c.Exec($"UPDATE sheet SET state = 'hold', why = $2, user_name = $3, at = now(), {Paused} WHERE id = $1", other.Id, Str(p, "why", 80), who.Name);
                    else throw new Refused("otherRuns", new { sheet = ended });
                    ended = was == "cut" ? ended : null;
                }
                await c.Exec("UPDATE sheet SET state = 'run', why = NULL, user_name = $2, at = now(), run_at = now() WHERE id = $1", s.Id, who.Name);
                return new { sheet = s.Label, cut = ended };
            case "sheet.hold":
                if (s.State == "cut") throw new Refused("isCut");
                var why = Str(p, "why", 80);
                await c.Exec($"UPDATE sheet SET state = 'hold', why = $2, user_name = $3, at = now(), {Paused} WHERE id = $1", s.Id, why, who.Name);
                return new { sheet = s.Label, why };
            case "sheet.wait":   // not begun after all
                if (s.State is not ("run" or "hold")) throw new Refused("notFound", null, 404);
                await c.Exec("UPDATE sheet SET state = 'wait', why = NULL, step = NULL, steps = NULL, user_name = $2, at = now(), run_at = NULL, run_s = 0 WHERE id = $1", s.Id, who.Name);
                return new { sheet = s.Label };
            case "sheet.cut":
                // the number the tablet has seen: a second press, or another tablet, must not count one sheet twice
                if (s.State == "cut" || Num(p, "done", 0, 100_000) != s.Done) throw new Refused("isCut");
                var n = s.Done + 1;
                await Set(n >= s.Times ? "cut" : "wait", n);
                return new { sheet = s.Label, n, of = s.Times, recut = await Recut(c, who, m.Id, Str(p, "file", 300)) };
            case "sheet.uncut":
                if (s.Done == 0) throw new Refused("notFound", null, 404);
                // counted as cut by its time, and the machine is still cutting it: it goes on as before, and no longer ends by itself
                var began = await c.One<string>("""
                    SELECT CASE WHEN e.act = 'sheet.cut' AND e.args->>'auto' = 'true' THEN x.before::text END FROM change x JOIN event e ON e.id = x.event_id
                    WHERE x.tbl = 'sheet' AND x.row_id = $1 AND NOT e.undone AND x.after->>'done' = $2 ORDER BY x.id DESC LIMIT 1
                    """, s.Id, s.Done.ToString(System.Globalization.CultureInfo.InvariantCulture));
                if (began is not null && s.State is "cut" or "wait" && !await c.One<bool>("SELECT EXISTS (SELECT 1 FROM sheet WHERE machine_id = $1 AND state = 'run')", m.Id))
                {
                    await c.Exec("UPDATE sheet s SET state = 'run', done = $2, step = b.step, steps = b.steps, user_name = $4, at = now(), run_at = b.run_at, run_s = b.run_s FROM jsonb_populate_record(NULL::sheet, $3) b WHERE s.id = $1", s.Id, s.Done - 1, new Json(began), who.Name);
                    await Late(c, s.Id, s.Done - 1);
                    return new { sheet = s.Label, on = true };
                }
                await Set("wait", s.Done - 1);
                // the bad part it stood in for waits again
                await c.Exec("UPDATE scrap SET closed_by = NULL, closed_at = NULL, recut_file = NULL WHERE machine_id = $1 AND recut_file = $2", m.Id, Str(p, "file", 300));
                return new { sheet = s.Label };
            case "sheet.part":
                if (s.State == "cut") throw new Refused("isCut");
                int steps = (int)Num(p, "steps", 1, 1_000_000), step = (int)Num(p, "step", 0, steps);
                await c.Exec("UPDATE sheet SET step = $2, steps = $3, user_name = $4, at = now() WHERE id = $1", s.Id, step == 0 ? null : step, step == 0 ? null : steps, who.Name);
                return new { sheet = s.Label, step, steps };
            case "scrap.add":
                string name = Str(p, "part", 300), reason = Str(p, "why", 80);
                var k = (int)Num(p, "n", 1, 10_000);
                var before = await Bend.Plates(c, await Floor(c));
                await c.Exec("INSERT INTO scrap (machine_id, file, name, n, why, user_name) VALUES ($1, $2, $3, $4, $5, $6)", m.Id, Str(p, "file", 300), name, k, reason, who.Name);
                await Bend.Lost(c, who, before, await Bend.Plates(c, await Floor(c)), k);
                return new { sheet = s.Label, part = name, n = k, why = reason };
            default: throw new Refused("badRequest");
        }
    }

    /// <summary>Takes one act back: the one the tablet has just done, or one chosen in the history. Refused when something else came after it.</summary>
    public async Task Undo(Who who, long ev, bool admin)
    {
        await using var c = await ds.OpenConnectionAsync();
        await using var tx = await c.BeginTransactionAsync();
        await c.Exec("SELECT pg_advisory_xact_lock(7302)");
        var e = (await c.Rows("SELECT act, args::text, machine_id FROM event WHERE id = $1 AND undoable AND NOT undone", r => (Act: r.GetString(0), Args: r.GetString(1), M: r.Long(2)), ev)).FirstOrDefault();
        if (e.Act is null) throw new Refused("nothingToUndo");
        if (e.M is { } at && !e.Act.StartsWith("scrap.", StringComparison.Ordinal) && !(await Machines.One(c, at)).For(who, admin)) throw new Refused("notYourMachine", null, 403);
        try { if (!await c.One<bool>("SELECT undo_event($1)", ev)) throw new Refused("undoLater"); }
        catch (PostgresException x) when (x.SqlState is PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation) { throw new Refused("undoLater"); }
        // it was counted as cut by its time: not again at the next look
        if (e.Act == "sheet.cut" && e.Args.Contains("\"auto\": true", StringComparison.Ordinal))
            foreach (var x in await c.Rows("SELECT row_id, (before->>'done')::int FROM change WHERE event_id = $1 AND tbl = 'sheet' AND before IS NOT NULL", r => (Id: r.GetInt64(0), Done: r.GetInt32(1)), ev)) await Late(c, x.Id, x.Done);
        await c.Exec("INSERT INTO event (user_id, user_name, act, machine_id, args, undoable) VALUES ($1, $2, 'undo', $3, $4, false)", who.Id, who.Name, e.M, new Json($"{{\"act\":{JsonSerializer.Serialize(e.Act)},\"args\":{e.Args}}}"));
        await tx.CommitAsync();
        live.Bump(); gnezdo.Kick();
    }

    // ---- what everybody sees -------------------------------------------------------------------------------------
    public sealed record Row(long Machine, string File, string Hash, string State, int Done, int? Step, int? Steps, string? Why, string Info, string By, DateTime At, DateTime? RunAt, int RunS, int? Needs);

    /// <summary>A sheet of a cutting machine with what was done with it. Gone: cut or begun, and the program was taken out of the folder since.</summary>
    public sealed record OnFloor(long M, Programs.Prog P, Row? R, bool Gone) { public int Done => R?.Done ?? 0; public string State => R?.State ?? "wait"; }

    /// <summary>The sheets of all machines: those in the folders, and those that are cut or begun and no longer there. Days: how long ago they were cut
    /// at most; the counting of plates looks far back, or an older order would look as if nothing of it were cut.</summary>
    public async Task<List<OnFloor>> Floor(NpgsqlConnection c, List<Machines.Machine>? all = null, int days = 1100)
    {
        var machines = all ?? await Machines.All(c);
        var rows = await c.Rows("SELECT s.machine_id, s.file, s.hash, s.state, s.done, s.step, s.steps, s.why, s.info::text, s.user_name, s.at, s.run_at, s.run_s, t.seconds FROM sheet s LEFT JOIN told t ON t.machine_id = s.machine_id AND t.file = s.file AND t.hash = s.hash WHERE s.state <> 'cut' OR s.at > now() - make_interval(days => $1) ORDER BY s.at DESC LIMIT 50000",
            r => new Row(r.GetInt64(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetInt32(4), r.IsDBNull(5) ? null : r.GetInt32(5), r.IsDBNull(6) ? null : r.GetInt32(6), r.Str(7), r.GetString(8), r.GetString(9), r.GetDateTime(10), r.IsDBNull(11) ? null : r.GetDateTime(11), r.GetInt32(12), r.IsDBNull(13) ? null : r.GetInt32(13)), days);
        var of = rows.ToDictionary(r => (r.Machine, r.File));
        var sheets = new List<OnFloor>();
        foreach (var m in machines.Where(m => m.Kind != "bend"))
        {
            var old = DateTime.UtcNow.AddDays(-m.Days);
            var here = new HashSet<string>();
            foreach (var p in programs.Of(m.Id).List)
            {
                here.Add(p.File);
                var r = of.GetValueOrDefault((m.Id, p.File));
                // 19_1 is cut or begun and was taken away, 19_1_R90 was left behind: that is no new sheet
                if (r is null && Turn.Of(Path.GetFileNameWithoutExtension(p.File)) is { Deg: > 0 } u && of.GetValueOrDefault((m.Id, u.Stem + Path.GetExtension(p.File))) is { } was && (was.State == "cut" || Begun(was.State, was.Done, was.RunS, was.Step))) continue;
                if (r is not null && r.Hash != p.Hash && !Begun(r.State, r.Done, r.RunS, r.Step)) r = null;
                if (r is not null || p.At >= old) sheets.Add(new(m.Id, p, r, false));
            }
            // cut or begun, and the program was taken out of the folder since: a sheet on the machine must not disappear from the tablets
            foreach (var r in rows.Where(r => r.Machine == m.Id && (r.State == "cut" || Begun(r.State, r.Done, r.RunS, r.Step)) && !here.Contains(r.File)))
                if (JsonSerializer.Deserialize<Programs.Prog>(r.Info, JsonSerializerOptions.Web) is { } p) sheets.Add(new(m.Id, p, r, true));
        }
        return sheets;
    }

    private async Task<object> State(NpgsqlConnection c, Who who, bool admin)
    {
        var machines = await Machines.All(c);
        var recut = (await c.Rows("SELECT machine_id, recut_file FROM scrap WHERE recut_file IS NOT NULL", r => (r.GetInt64(0), r.GetString(1)))).ToHashSet();
        return new
        {
            machines = machines.Select(m => new { m.Id, m.Name, m.Kind, see = m.For(who, admin), error = m.Kind == "bend" ? null : programs.Of(m.Id).Error, nc = m.Kind == "bend" ? null : m.Nc.C, can = m.Kind == "bend" ? [] : m.Nc.Can }),
            sheets = (await Floor(c, machines, 90)).Select(s => new
            {
                s.M, s.P.File, s.P.Job, s.P.No, s.P.At, s.P.Mat, s.P.T, s.P.W, s.P.H, s.P.Times, s.P.Nest, s.P.Parts, turns = s.P.Turns ?? [], one = s.P.One, half = s.P.Half, recut = s.P.One is null ? 0 : recut.Contains((s.M, s.P.File)) ? 1 : 0,
                state = s.State, done = s.Done, s.R?.Step, s.R?.Steps, s.R?.Why, by = s.R?.By, when = s.R?.At, s.Gone, s.R?.RunAt, runS = s.R?.RunS ?? 0, s.R?.Needs,
            }),
            queue = await c.Rows("SELECT machine_id, job, sort FROM job_order ORDER BY machine_id, sort", r => new { m = r.GetInt64(0), job = r.GetString(1), sort = r.GetInt32(2) }),
            scrap = await c.Rows("SELECT id, machine_id, file, name, n, why, user_name, at FROM scrap WHERE closed_at IS NULL ORDER BY at DESC LIMIT 1000", r => new { id = r.GetInt64(0), m = r.GetInt64(1), file = r.GetString(2), name = r.GetString(3), n = r.GetInt32(4), why = r.GetString(5), by = r.GetString(6), at = r.GetDateTime(7) }),
            orders = await c.One<string>("SELECT count(*) || '-' || coalesce(extract(epoch FROM max(read_at))::text, '') || '-' || coalesce(sum(place), 0) FROM ord"),
            now = DateTime.UtcNow,
            kos = await c.Setting("kos.url") is not null, drawings = await c.Setting("drawings.root") is not null, sokol = await c.Setting("sokol.url") is not null,
        };
    }

    public record UndoRequest(long Event);

    public static void MapWork(WebApplication app)
    {
        app.MapGet("/api/state", async (HttpContext x, Work w, NpgsqlDataSource ds) => { await using var c = await ds.OpenConnectionAsync(); return Results.Ok(await w.State(c, x.Who(), x.IsAdmin())); });
        app.MapGet("/api/live", (HttpContext x, Live l, IHostApplicationLifetime life) => l.Stream(x, life.ApplicationStopping));
        app.MapPost("/api/do", async (JsonElement p, HttpContext x, Work w) => x.CanRun() ? Results.Ok(new { id = await w.Do(x.Who(), p, x.IsAdmin()) }) : throw new Refused("viewOnly", null, 403));
        app.MapPost("/api/undo", async (UndoRequest u, HttpContext x, Work w) =>
        {
            if (!x.CanRun()) throw new Refused("viewOnly", null, 403);
            await w.Undo(x.Who(), u.Event, x.IsAdmin());
            return Results.NoContent();
        });
        app.MapPost("/api/look", async (Programs p, CancellationToken ct) => { await p.Look(ct); return Results.NoContent(); });
        app.MapGet("/api/history", async (long? before, NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Text(await c.One<string>("""
                SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY id DESC), '[]')::text FROM (
                  SELECT e.id, e.at, e.user_name AS "by", e.act, e.args, e.undone, e.undoable, m.name AS machine FROM event e LEFT JOIN machine m ON m.id = e.machine_id WHERE $1 = 0 OR e.id < $1 ORDER BY e.id DESC LIMIT 100) e
                """, before ?? 0), "application/json");
        });
    }
}
