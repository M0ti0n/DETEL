using System.Text.RegularExpressions;
using Npgsql;

namespace Detel.Api;

/// <summary>The machines (the buttons in the left rail) and their folders. What everybody shares, so only an admin changes it.</summary>
public static class Machines
{
    public sealed record Machine(long Id, string Name, string Kind, string Dir, string JobDir, string Ext, int Days, bool Auto = true, int TableW = 3000, int TableH = 1500, bool Everyone = true, int[]? People = null, [property: System.Text.Json.Serialization.JsonIgnore] string? Format = null)
    {
        /// <summary>How its programs are written, and what may be done with them.</summary>
        [System.Text.Json.Serialization.JsonIgnore] public NcFormat Nc => NcFormat.Of(Kind, Format);
        public object? Reads => Kind == "bend" ? null : new { name = Nc.Name, can = Nc.Can, from = Format is null ? "built" : Format == NcFormat.Other ? "other" : "file" };
        /// <summary>Whether this person has the machine's button. It is there for a tidy screen, not to keep anything secret: what is cut elsewhere still counts at the press brake.</summary>
        public bool For(Work.Who who, bool admin) => Everyone || admin || (People ?? []).Contains(who.Id);
    }
    public record Edit(string? Name, string? Kind, string? Dir, string? JobDir, string? Ext, int? Days, bool? Auto = null, int? TableW = null, int? TableH = null, bool? Everyone = null, int[]? People = null, string? Format = null);
    public record Order(long[]? Ids);
    private static readonly string[] Kinds = ["laser", "plasma", "cnc", "bend"];
    private static readonly EnumerationOptions Flat = new() { IgnoreInaccessible = true, AttributesToSkip = FileAttributes.Hidden | FileAttributes.System };

    public static Task<List<Machine>> All(NpgsqlConnection c) => c.Rows("SELECT id, name, kind, dir, job_dir, ext, days, auto, table_w, table_h, everyone, ARRAY(SELECT user_id FROM machine_user u WHERE u.machine_id = machine.id ORDER BY user_id), nc_format FROM machine ORDER BY sort, id",
        r => new Machine(r.GetInt64(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5), r.GetInt32(6), r.GetBoolean(7), r.GetInt32(8), r.GetInt32(9), r.GetBoolean(10), r.GetFieldValue<int[]>(11), r.Str(12)));
    public static async Task<Machine> One(NpgsqlConnection c, long id) => (await All(c)).Find(m => m.Id == id) ?? throw new Refused("notFound", null, 404);

    /// <summary>A path on this server. A Windows path is no path here: that folder has to be connected first (folder.sh).</summary>
    public static string CleanPath(string? s)
    {
        s = Texts.Plain(s ?? "").Trim();
        if (s.Length == 0) return "";
        if (s.Length > 500 || !Path.IsPathFullyQualified(s) || s.StartsWith(@"\\", StringComparison.Ordinal)) throw new Refused("folderPath");
        return s.Length > 1 ? s.TrimEnd('/') : s;
    }

    public static async Task<T> InFolder<T>(string path, Func<T> f, CancellationToken ct, string code = "folderBad")
    {
        try { return await Task.Run(() => Directory.Exists(path) ? f() : throw new IOException(path), ct).WaitAsync(TimeSpan.FromSeconds(20), ct); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or TimeoutException) { throw new Refused(code, new { path }); }
    }

    private static Machine Clean(Edit e, Machine? was)
    {
        var name = Texts.Plain(e.Name ?? was?.Name ?? "").Trim();
        if (name.Length is 0 or > 30) throw new Refused("machineName");
        var kind = e.Kind ?? was?.Kind ?? "";
        if (!Kinds.Contains(kind)) throw new Refused("badRequest");
        var ext = string.Join(' ', Programs.Extensions(e.Ext ?? was?.Ext ?? "").Select(x => x[1..].ToLowerInvariant()));
        if (ext.Length == 0) ext = "nc cnc ncp";
        if (ext.Length > 100 || !Regex.IsMatch(ext, "^[a-z0-9 ]+$")) throw new Refused("badExt");
        return new(was?.Id ?? 0, name, kind, kind == "bend" ? "" : CleanPath(e.Dir ?? was?.Dir), kind == "bend" ? "" : CleanPath(e.JobDir ?? was?.JobDir), ext, Math.Clamp(e.Days ?? was?.Days ?? 60, 1, 3650), e.Auto ?? was?.Auto ?? true, Math.Clamp(e.TableW ?? was?.TableW ?? 3000, 0, 100_000), Math.Clamp(e.TableH ?? was?.TableH ?? 1500, 0, 100_000), Format: kind == "bend" ? null : FormatOf(e.Format, was?.Format));
    }

    /// <summary>Not said: as it was. Empty: what is built in for its kind. A format is checked again, whoever sends it.</summary>
    private static string? FormatOf(string? given, string? was)
    {
        if (given is null) return was;
        if (given.Length == 0) return null;
        if (given != NcFormat.Other) _ = NcFormat.Parse(given);
        return given;
    }

    /// <summary>Who sees it. People who are not there (removed meanwhile) are left out. A list is kept only when not everyone sees the machine.</summary>
    private static async Task SetPeople(NpgsqlConnection c, long id, Edit e)
    {
        if (e.Everyone is null && e.People is null) return;
        await using var tx = await c.BeginTransactionAsync();
        if (e.Everyone is { } all) await c.Exec("UPDATE machine SET everyone = $2 WHERE id = $1", id, all);
        if (e.Everyone == true || e.People is not null) await c.Exec("DELETE FROM machine_user WHERE machine_id = $1", id);
        if (e.Everyone != true && e.People is { } l) await c.Exec("INSERT INTO machine_user (machine_id, user_id) SELECT $1, id FROM app_user WHERE id = ANY($2)", id, l);
        await tx.CommitAsync();
    }

    /// <summary>How many programs and job files are there, so that a wrong folder shows at once.</summary>
    private static async Task<object> Check(Machine m, CancellationToken ct)
    {
        if (m.Kind == "bend" || m.Dir.Length == 0) return new { id = m.Id, programs = 0, jobs = 0 };
        var ext = Programs.Extensions(m.Ext);
        var n = await InFolder(m.Dir, () => new DirectoryInfo(m.Dir).EnumerateFiles("*", Flat).Count(f => ext.Contains(f.Extension)), ct);
        var d = m.JobDir.Length > 0 ? m.JobDir : m.Dir;
        return new { id = m.Id, programs = n, jobs = await InFolder(d, () => new DirectoryInfo(d).EnumerateFiles("*.gnezdo-job.json", Flat).Count(), ct) };
    }

    public static void MapMachines(WebApplication app)
    {
        var g = app.MapGroup("/api/machines").AddEndpointFilter(async (f, next) => f.HttpContext.IsAdmin() ? await next(f) : throw new Refused("adminOnly", null, 403));
        g.MapGet("", async (NpgsqlDataSource ds) => { await using var c = await ds.OpenConnectionAsync(); return Results.Ok(await All(c)); });
        g.MapPost("", async (Edit e, NpgsqlDataSource ds, Programs p, Live live, CancellationToken ct) =>
        {
            var m = Clean(e, null);
            var found = await Check(m, ct);
            await using var c = await ds.OpenConnectionAsync(ct);
            var made = await c.One<long>("INSERT INTO machine (name, kind, dir, job_dir, ext, days, auto, table_w, table_h, nc_format, sort) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, (SELECT coalesce(max(sort), 0) + 1 FROM machine)) RETURNING id", m.Name, m.Kind, m.Dir, m.JobDir, m.Ext, m.Days, m.Auto, m.TableW, m.TableH, (object?)m.Format ?? DBNull.Value);
            await SetPeople(c, made, e);
            live.Bump(); p.Kick();
            return Results.Ok(found);
        });
        g.MapPut("/{id:long}", async (long id, Edit e, NpgsqlDataSource ds, Programs p, Live live, CancellationToken ct) =>
        {
            await using var c = await ds.OpenConnectionAsync(ct);
            var m = Clean(e, await One(c, id));
            var found = await Check(m, ct);
            await c.Exec("UPDATE machine SET name = $2, kind = $3, dir = $4, job_dir = $5, ext = $6, days = $7, auto = $8, table_w = $9, table_h = $10, nc_format = $11 WHERE id = $1", id, m.Name, m.Kind, m.Dir, m.JobDir, m.Ext, m.Days, m.Auto, m.TableW, m.TableH, (object?)m.Format ?? DBNull.Value);
            await SetPeople(c, id, e);
            live.Bump(); p.Kick();
            return Results.Ok(found);
        });
        g.MapPut("/order", async (Order o, NpgsqlDataSource ds, Live live) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            await c.Exec("UPDATE machine m SET sort = x.n FROM unnest($1::bigint[]) WITH ORDINALITY x(id, n) WHERE x.id = m.id", o.Ids ?? []);
            live.Bump();
            return Results.NoContent();
        });
        g.MapDelete("/{id:long}", async (long id, NpgsqlDataSource ds, Programs p, Live live) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            if (await c.Exec("DELETE FROM machine WHERE id = $1", id) == 0) throw new Refused("notFound", null, 404);
            live.Bump(); p.Kick();
            return Results.NoContent();
        });

        // a machine file of GNEZDO, or its nc-format.json: read and checked, and kept only when the machine is saved
        g.MapPost("/format", async (HttpContext x, CancellationToken ct) =>
        {
            var text = await NcFormat.FromFile(x.Request.Body, ct);
            var f = NcFormat.Parse(text);
            return Results.Ok(new { format = text, name = f.Name, can = f.Can });
        });

        // the folders of this server, to choose one: only their names, and only for an admin
        app.MapGet("/api/folders", async (string? path, HttpContext x, CancellationToken ct) =>
        {
            if (!x.IsAdmin()) throw new Refused("adminOnly", null, 403);
            var p = CleanPath(path) is { Length: > 0 } s ? s : "/";
            var dirs = await InFolder(p, () => new DirectoryInfo(p).EnumerateDirectories("*", Flat).Where(d => !d.Name.StartsWith('.')).Select(d => d.Name).Order(StringComparer.OrdinalIgnoreCase).Take(2000).ToList(), ct);
            return Results.Ok(new { path = p, up = p == "/" ? null : Path.GetDirectoryName(p), dirs });
        });

        app.MapGet("/api/program", async (long machine, string? file, int? deg, NpgsqlDataSource ds, Programs p, CancellationToken ct) =>
        {
            Machine m;
            await using (var c = await ds.OpenConnectionAsync(ct)) m = await One(c, machine);
            return Results.Ok(await p.Open(m, file, deg ?? 0, ct));
        });
    }
}
