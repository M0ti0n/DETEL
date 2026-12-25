using System.Net;
using System.Text.Json;
using Npgsql;

namespace Detel.Api;

/// <summary>
/// Tells GNEZDO which sheets are cut: the only thing DETEL ever writes to another app, and only with a key an admin of GNEZDO made for it.
/// The operator never waits for it. What was confirmed is compared with what GNEZDO was last told, so nothing is lost when GNEZDO is
/// away for a while, and taking a sheet back or undoing it is told as well.
/// </summary>
public sealed class Gnezdo(IHttpClientFactory http, NpgsqlDataSource ds, ILogger<Gnezdo> log) : BackgroundService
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
            catch (NpgsqlException e) { log.LogWarning(e, "What to tell GNEZDO could not be read"); }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            try { await _kick.WaitAsync(TimeSpan.FromSeconds(30), stop); } catch (OperationCanceledException) { }
        }
    }

    // a program written anew under the same name (another hash) starts again: nothing is taken back for the old one
    private const string Waiting = """
        FROM (SELECT * FROM sheet WHERE at > now() - interval '90 days') s FULL JOIN told t ON t.machine_id = s.machine_id AND t.file = s.file
        WHERE CASE WHEN s.id IS NULL THEN t.cut AND t.problem IS NULL AND NOT EXISTS (SELECT 1 FROM sheet x WHERE x.machine_id = t.machine_id AND x.file = t.file)
                   WHEN t.hash IS DISTINCT FROM s.hash THEN s.state = 'cut'
                   ELSE (s.state = 'cut') <> t.cut END
        """;

    private async Task Tell(CancellationToken ct)
    {
        await using var c = await ds.OpenConnectionAsync(ct);
        if (await c.Setting("gnezdo.url") is not { } url) return;
        var key = await c.Setting("gnezdo.key") ?? "";
        var todo = await c.Rows($"SELECT coalesce(s.machine_id, t.machine_id), coalesce(s.file, t.file), coalesce(s.hash, t.hash), coalesce(s.state = 'cut', false), s.user_name, coalesce(s.info->>'gid', t.gid) {Waiting} ORDER BY s.at LIMIT 500",
            r => (M: r.GetInt64(0), File: r.GetString(1), Hash: r.GetString(2), Cut: r.GetBoolean(3), By: r.Str(4), Gid: r.Str(5)));
        foreach (var x in todo)
        {
            var (code, message) = await Send(url, key, HttpMethod.Put, "/api/v1/sheets/cut", new { file = x.File, job = x.Gid, cut = x.Cut, by = x.By }, ct);
            var problem = code switch
            {
                HttpStatusCode.OK => null,
                HttpStatusCode.Unauthorized => throw new Refused("gnezdoKey"),
                HttpStatusCode.Forbidden => throw new Refused("gnezdoReads"),
                // GNEZDO never wrote this program, or does not know which of two is meant: said once, not asked again and again
                HttpStatusCode.NotFound or HttpStatusCode.Conflict or HttpStatusCode.BadRequest when message is not null => message.Length > 300 ? message[..300] : message,
                _ => throw new Refused("gnezdoOther"),
            };
            await c.Exec("""
                INSERT INTO told (machine_id, file, hash, cut, gid, problem) SELECT $1, $2, $3, $4, $5, $6 WHERE EXISTS (SELECT 1 FROM machine WHERE id = $1)
                ON CONFLICT (machine_id, file) DO UPDATE SET hash = $3, cut = $4, gid = $5, problem = $6, at = now()
                """, x.M, x.File, x.Hash, x.Cut, x.Gid, problem);
        }
    }

    private async Task<(HttpStatusCode Code, string? Message)> Send(string url, string key, HttpMethod method, string path, object? body, CancellationToken ct)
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
                if (j.RootElement.ValueKind != JsonValueKind.Object) return (res.StatusCode, null);
                if (path == "/api/v1") return (res.StatusCode, j.RootElement.TryGetProperty("readOnly", out var ro) ? ro.ValueKind == JsonValueKind.False ? "marks" : "reads" : null);
                return (res.StatusCode, j.RootElement.TryGetProperty("message", out var m) && m.ValueKind == JsonValueKind.String ? Texts.Plain(m) : res.StatusCode == HttpStatusCode.BadRequest ? text[..Math.Min(text.Length, 300)] : null);
            }
            catch (JsonException) { return (res.StatusCode, null); }
        }
        catch (HttpRequestException e) when (e.HttpRequestError == HttpRequestError.SecureConnectionError) { log.LogWarning(e, "The certificate of GNEZDO at {Url} is not accepted", url); throw new Refused("gnezdoCertificate", new { url }); }
        catch (HttpRequestException) { throw new Refused("gnezdoAway", new { url }); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new Refused("gnezdoAway", new { url }); }
    }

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
                sent = await c.One<long>("SELECT count(*) FROM told WHERE cut AND problem IS NULL"), waiting = await c.One<long>($"SELECT count(*) {Waiting}"),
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
            var (code, may) = await me.Send(url, key, HttpMethod.Get, "/api/v1", null, ct);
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
