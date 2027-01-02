using System.Net;
using System.Text.Json;
using Npgsql;

namespace Detel.Api;

/// <summary>
/// Tells GNEZDO which sheets are being cut and which are cut: the only thing DETEL ever writes to another app, and only with a key an admin of GNEZDO made for it.
/// The operator never waits for it. What was confirmed is compared with what GNEZDO was last told, so nothing is lost when GNEZDO is
/// away for a while, and taking a sheet back or undoing it is told as well.
/// </summary>
public sealed class Gnezdo(IHttpClientFactory http, NpgsqlDataSource ds, Live live, Programs programs, ILogger<Gnezdo> log) : BackgroundService
{
    private readonly SemaphoreSlim _kick = new(0, 1);
    public void Kick() { if (_kick.CurrentCount == 0) try { _kick.Release(); } catch (SemaphoreFullException) { } }
    /// <summary>Why nothing can be sent now; null when all is well.</summary>
    public string? Problem { get; private set; }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        while (!stop.IsCancellationRequested)
        {
            try { await Tell(stop); Problem = null; }
            catch (Refused r) { if (Problem != r.Code) log.LogWarning("GNEZDO cannot be told about cut sheets: {Code}", r.Code); Problem = r.Code; }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            catch (Exception e) { log.LogWarning(e, "What to tell GNEZDO could not be read"); }   // whatever it is: tried again, and DETEL goes on
            try { await _kick.WaitAsync(TimeSpan.FromSeconds(30), stop); } catch (OperationCanceledException) { }
        }
    }

    /// <summary>What GNEZDO has to know of a sheet. Once begun it is no longer to be changed there, also while it is on hold.</summary>
    private const string Begun = "s.state = 'run' OR s.done > 0 OR s.run_s > 0 OR s.step IS NOT NULL";
    private const string Stands = $"CASE WHEN s.state = 'cut' THEN 'cut' WHEN {Begun} THEN 'cutting' ELSE 'waiting' END";
    // a program of one part only (OnePart.cs) is DETEL's own: GNEZDO is not asked about it
    // a program written anew under the same name (another hash) starts again: nothing is taken back for the old one
    private const string Waiting = $"""
        FROM (SELECT s.*, {Stands} stands FROM sheet s WHERE at > now() - interval '90 days' AND s.info->>'one' IS NULL) s FULL JOIN told t ON t.machine_id = s.machine_id AND t.file = s.file
        WHERE CASE WHEN s.id IS NULL THEN t.state <> 'waiting' AND t.problem IS NULL AND NOT EXISTS (SELECT 1 FROM sheet x WHERE x.machine_id = t.machine_id AND x.file = t.file)
                   WHEN t.hash IS DISTINCT FROM s.hash THEN s.stands <> 'waiting'
                   ELSE s.stands <> t.state END
        """;

    /// <summary>A turned program that is alone in the folder is a sheet by itself; GNEZDO knows it by the name it gave it.</summary>
    private static string Known(string file) => Turn.Of(Path.GetFileNameWithoutExtension(file)) is { Deg: > 0 } t ? t.Stem + Path.GetExtension(file) : file;

    private async Task Tell(CancellationToken ct)
    {
        await using var c = await ds.OpenConnectionAsync(ct);
        if (await c.Setting("gnezdo.url") is not { } url) return;
        var key = await c.Setting("gnezdo.key") ?? "";
        var todo = await c.Rows($"SELECT coalesce(s.machine_id, t.machine_id), coalesce(s.file, t.file), coalesce(s.hash, t.hash), coalesce(s.stands, 'waiting'), s.user_name, coalesce(s.info->>'gid', t.gid), t.hash, t.state, s.info->>'half' {Waiting} ORDER BY s.at LIMIT 500",
            r => (M: r.GetInt64(0), File: r.GetString(1), Hash: r.GetString(2), State: r.GetString(3), By: r.Str(4), Gid: r.Str(5), ToldHash: r.Str(6), Told: r.Str(7), Half: r.Str(8)));
        var failed = 0;
        foreach (var x in todo)
        {
            // it was cut, and now another program has its name: GNEZDO knows only the new one, which nobody cut. Told only when the new one was begun and that was taken back.
            var state = x.State;
            if (state == "cut" && programs.Find(x.M, x.File) is { } now && now.Hash != x.Hash)
            {
                if (x.ToldHash != now.Hash || x.Told == "waiting") { await Keep(x.M, x.File, x.Hash, "cut", x.Gid, null, null); continue; }
                state = "waiting";
            }
            // a sheet of two programs is one sheet in GNEZDO: cut when both are, begun when one is. Told by the name of the second one, the last of the two
            var (half, tell) = (programs.Find(x.M, x.File)?.Half ?? x.Half, x.File);
            if (half is not null)
            {
                var l = await c.Rows($"SELECT {Stands}, s.hash FROM sheet s WHERE machine_id = $1 AND file = $2", r => (State: r.GetString(0), Hash: r.GetString(1)), x.M, half);
                var with = programs.Find(x.M, half);
                if (l.Count > 0 || with is not null)
                {
                    var that = l.Count == 0 || l[0].State == "cut" && with is not null && with.Hash != l[0].Hash ? "waiting" : l[0].State;
                    state = state == that ? state : "cutting";
                    if (string.Compare(half, x.File, StringComparison.OrdinalIgnoreCase) > 0) tell = half;
                }
            }
            var (code, message, seconds) = await Send(url, key, HttpMethod.Put, "/api/v1/sheets/state", new { file = Known(tell), job = x.Gid, state, by = x.By }, ct);
            var problem = code switch
            {
                HttpStatusCode.OK => null,
                HttpStatusCode.Unauthorized => throw new Refused("gnezdoKey"),
                HttpStatusCode.Forbidden => throw new Refused("gnezdoReads"),
                // GNEZDO never wrote this program, or does not know which of two is meant: said once, not asked again and again
                HttpStatusCode.NotFound or HttpStatusCode.Conflict or HttpStatusCode.BadRequest when message is not null => message.Length > 300 ? message[..300] : message,
                _ => "",
            };
            if (problem == "") { if (++failed >= 5) break; continue; }   // one that GNEZDO cannot answer now must not keep back the others
            if (half is not null) seconds = null;   // that is the time of both: not known how long this one takes
            await Keep(x.M, x.File, x.Hash, x.State, x.Gid, problem, seconds);
            if (seconds is not null) live.Bump();   // now it is known how long it takes
        }
        if (failed > 0) throw new Refused("gnezdoOther");

        Task Keep(long m, string file, string hash, string state, string? gid, string? problem, int? seconds) => c.Exec("""
                INSERT INTO told (machine_id, file, hash, state, gid, problem, seconds) SELECT $1, $2, $3, $4, $5, $6, $7::int WHERE EXISTS (SELECT 1 FROM machine WHERE id = $1)
                ON CONFLICT (machine_id, file) DO UPDATE SET hash = $3, state = $4, gid = $5, problem = $6, seconds = $7::int, at = now()
                """, m, file, hash, state, gid, problem, seconds is { } n ? n : DBNull.Value);
    }

    private async Task<(HttpStatusCode Code, string? Message, int? Seconds)> Send(string url, string key, HttpMethod method, string path, object? body, CancellationToken ct)
    {
        if (!key.All(ch => ch is > ' ' and < (char)127)) throw new Refused("gnezdoKey");
        using var req = new HttpRequestMessage(method, url + path);
        req.Headers.Add("X-Api-Key", key);
        if (body is not null) req.Content = new StringContent(JsonSerializer.Serialize(body), System.Text.Encoding.UTF8, "application/json");
        try
        {
            using var res = await http.CreateClient("gnezdo").SendAsync(req, ct);
            var text = await res.Content.ReadAsStringAsync(ct);
            try
            {
                using var j = JsonDocument.Parse(text);
                if (j.RootElement.ValueKind != JsonValueKind.Object) return (Said(res.StatusCode), null, null);
                if (path == "/api/v1") return (res.StatusCode, j.RootElement.TryGetProperty("readOnly", out var ro) ? ro.ValueKind == JsonValueKind.False ? "marks" : "reads" : null, null);
                return (res.StatusCode, j.RootElement.TryGetProperty("message", out var m) && m.ValueKind == JsonValueKind.String ? Texts.Plain(m) : res.StatusCode == HttpStatusCode.BadRequest ? text[..Math.Min(text.Length, 300)] : null,
                    j.RootElement.TryGetProperty("seconds", out var n) && n.ValueKind == JsonValueKind.Number && n.TryGetInt32(out var sec) && sec > 0 ? sec : null);
            }
            catch (JsonException) { return (Said(res.StatusCode), null, null); }
        }
        catch (HttpRequestException e) when (e.HttpRequestError == HttpRequestError.SecureConnectionError) { log.LogWarning(e, "The certificate of GNEZDO at {Url} is not accepted", url); throw new Refused("gnezdoCertificate", new { url }); }
        catch (HttpRequestException) { throw new Refused("gnezdoAway", new { url }); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new Refused("gnezdoAway", new { url }); }
    }

    /// <summary>"All right" without GNEZDO's own answer comes from something else (a sign-in page, a proxy): nothing was marked, so it is asked again.</summary>
    private static HttpStatusCode Said(HttpStatusCode code) => (int)code is >= 200 and < 300 ? HttpStatusCode.BadGateway : code;

    public record GnezdoSet(string? Url, string? Key);

    public static void MapGnezdo(WebApplication app)
    {
        var g = app.MapGroup("/api/settings/gnezdo").AddEndpointFilter(async (f, next) => f.HttpContext.IsAdmin() ? await next(f) : throw new Refused("adminOnly", null, 403));
        g.MapGet("", async (NpgsqlDataSource ds, Gnezdo me) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Ok(new
            {
                url = await c.Setting("gnezdo.url") ?? "", hasKey = await c.Setting("gnezdo.key") is not null, problem = me.Problem,
                sent = await c.One<long>("SELECT count(*) FROM told WHERE state = 'cut' AND problem IS NULL"), waiting = await c.One<long>($"SELECT count(*) {Waiting}"),
                unknown = await c.Rows("SELECT file, problem FROM told WHERE problem IS NOT NULL ORDER BY at DESC LIMIT 20", r => new { file = r.GetString(0), problem = r.GetString(1) }),
            });
        });
        g.MapPut("", async (GnezdoSet s, Gnezdo me, NpgsqlDataSource ds, CancellationToken ct) =>
        {
            await using var c = await ds.OpenConnectionAsync(ct);
            if (string.IsNullOrWhiteSpace(s.Url))
            {
                await c.SetSetting("gnezdo.url", null); await c.SetSetting("gnezdo.key", null);
                me.Problem = null;
                return Results.NoContent();
            }
            var url = Kos.CleanUrl(s.Url);
            var had = await c.Setting("gnezdo.url");
            var key = !string.IsNullOrWhiteSpace(s.Key) ? s.Key.Trim() : had == url ? await c.Setting("gnezdo.key") ?? "" : "";   // the saved key goes only to the address it was saved for
            var (code, may, _) = await me.Send(url, key, HttpMethod.Get, "/api/v1", null, ct);
            if (code == HttpStatusCode.Unauthorized) throw new Refused("gnezdoKey");
            if (code != HttpStatusCode.OK || may is null) throw new Refused("gnezdoNot");
            if (may != "marks") throw new Refused("gnezdoReads");
            await c.SetSetting("gnezdo.url", url); await c.SetSetting("gnezdo.key", key);
            // another GNEZDO, or programs it did not know then: asked again
            await c.Exec(had == url ? "DELETE FROM told WHERE problem IS NOT NULL" : "DELETE FROM told");
            me.Kick();
            return Results.NoContent();
        });
    }
}
