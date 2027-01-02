using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Npgsql;

namespace Detel.Api;

/// <summary>KOS, through its read-only MCP connector: the orders, their drawings and bills of materials.
/// DETEL only reads; it has no call that changes anything in KOS.</summary>
public sealed class Kos(IHttpClientFactory http, NpgsqlDataSource ds, Live live, ILogger<Kos> log) : BackgroundService
{
    // ---- the connection ------------------------------------------------------------------------------------------
    public static string CleanUrl(string? s)
    {
        s = s?.Trim() ?? "";
        if (s.Length > 0 && !s.Contains("://", StringComparison.Ordinal)) s = "http://" + s;
        if (!Uri.TryCreate(s, UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https")) throw new Refused("badAddress");
        return $"{u.Scheme}://{u.Authority}";
    }

    private async Task<(string Url, string Key)> Connection()
    {
        await using var c = await ds.OpenConnectionAsync();
        return (await c.Setting("kos.url") ?? throw new Refused("kosNotSet"), await c.Setting("kos.key") ?? "");
    }

    public async Task<JsonElement> Call((string Url, string Key) k, string tool, object args, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Post, k.Url + "/mcp")
        {
            // as text, not JsonContent: KOS needs the Content-Length, which a streamed body does not have
            Content = new StringContent(JsonSerializer.Serialize(new { jsonrpc = "2.0", id = 1, method = "tools/call", @params = new { name = tool, arguments = args } }), System.Text.Encoding.UTF8, "application/json"),
        };
        if (!k.Key.All(ch => ch is > ' ' and < (char)127)) throw new Refused("kosKey");   // no key KOS makes, and it cannot be sent either
        if (k.Key.Length > 0) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", k.Key);
        try
        {
            using var res = await http.CreateClient("kos").SendAsync(req, ct);
            if (res.StatusCode == HttpStatusCode.Unauthorized) throw new Refused("kosKey");
            if (res.StatusCode == HttpStatusCode.NotFound) throw new Refused("kosOff");
            if (!res.IsSuccessStatusCode) throw new Refused("kosError", new { message = $"HTTP {(int)res.StatusCode}" });
            using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
            if (doc.RootElement.ValueKind != JsonValueKind.Object) throw new Refused("kosNotKos");
            if (doc.RootElement.TryGetProperty("error", out var e)) throw new Refused("kosError", new { message = S(e, "message") });
            var r = doc.RootElement.GetProperty("result");
            var text = r.GetProperty("content")[0].GetProperty("text").GetString() ?? "";
            if (r.TryGetProperty("isError", out var bad) && bad.ValueKind == JsonValueKind.True) throw new Refused("kosError", new { message = text });
            using var inner = JsonDocument.Parse(text);
            return inner.RootElement.ValueKind == JsonValueKind.Object ? inner.RootElement.Clone() : throw new Refused("kosNotKos");
        }
        catch (HttpRequestException e) when (e.HttpRequestError == HttpRequestError.SecureConnectionError)
        {
            log.LogWarning(e, "The certificate of KOS at {Url} is not accepted", k.Url);
            throw new Refused("kosCertificate", new { url = k.Url });
        }
        catch (HttpRequestException e)
        {
            log.LogWarning(e, "KOS does not answer at {Url}", k.Url);
            throw new Refused("kosUnreachable", new { url = k.Url });
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new Refused("kosUnreachable", new { url = k.Url }); }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException) { throw new Refused("kosNotKos"); }
    }

    private static string Short(string s) => s.Length > 60 ? s[..60] + "…" : s;
    private static string S(JsonElement e, string n) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(n, out var v) ? v.ValueKind switch { JsonValueKind.String => Texts.Of(v).Trim(), JsonValueKind.Number => v.GetRawText(), _ => "" } : "";
    private static long? L(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var r) ? r : null;
    /// <summary>A number of pieces or a size. One that cannot be true is not guessed: the order is refused, saying where it is.</summary>
    private static decimal? D(JsonElement e, string n, string drawing) => !e.TryGetProperty(n, out var v) || v.ValueKind != JsonValueKind.Number ? null
        : v.TryGetDecimal(out var r) && Math.Abs(r) < Most ? r : throw new Refused("kosNumber", new { drawing, value = Short(v.GetRawText()) });
    private static string N(decimal d) => d.ToString("0.##", CultureInfo.InvariantCulture);
    private const decimal Most = 1_000_000_000_000_000_000;
    private static decimal Times(decimal a, decimal b, string drawing) => b == 0 || Math.Abs(a) < Most / Math.Abs(b) ? a * b : throw new Refused("kosNumber", new { drawing, value = $"{N(a)} × {N(b)}" });
    private static IEnumerable<JsonElement> List(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Array ? v.EnumerateArray() : [];
    /// <summary>The lines of an order or a BOM. One that is no line would mean a drawing or a part lost without a word.</summary>
    private static List<JsonElement> Lines(JsonElement e, string n) => List(e, n).ToList() is var l && l.Find(x => x.ValueKind != JsonValueKind.Object) is { ValueKind: not JsonValueKind.Undefined } bad ? throw new Refused("kosAnswer", new { text = Short(bad.GetRawText()) }) : l;

    // ---- reading an order ----------------------------------------------------------------------------------------
    /// <summary>Plates: what on it is cut from a plate (for one piece of the drawing), so it can come to the laser, the plasma and the press brake. Sheet: there is any.</summary>
    private sealed class Drawing { public required string No { get; init; } public required string Name { get; set; } public required string Parent { get; init; } public decimal Qty { get; set; } public bool Sheet { get; set; } public List<Bend.KosPlate> Plates { get; set; } = []; internal long? KosId; }
    private sealed record Sklop(string Name, List<Drawing> Drawings);

    /// <summary>The sklopi of an order with their drawings, in the order KOS has them; below a drawing those of its sub-assemblies.</summary>
    private async Task<List<Sklop>> Read(long kosId, CancellationToken ct)
    {
        var k = await Connection();
        var o = await Call(k, "get_order", new { id = kosId }, ct);
        var boms = new Dictionary<long, JsonElement>();
        var sklopi = List(o, "sklopi").Where(s => s.ValueKind == JsonValueKind.String).Select(s => new Sklop(Texts.Of(s).Trim(), [])).ToList();
        var steps = 0;
        foreach (var line in Lines(o, "lines"))
        {
            var name = S(line, "sklop");
            var sk = sklopi.Find(s => s.Name == name);
            if (sk is null) sklopi.Add(sk = new Sklop(name, []));
            var no = First(S(line, "drawing_no"), S(line, "artikel_no"), S(line, "name"));
            await Add(sk.Drawings, L(line, "artikel_id"), no, S(line, "name"), D(line, "qty", no) ?? 1, "", []);
        }
        sklopi.RemoveAll(s => s.Drawings.Count == 0);
        return sklopi;

        static string First(params string[] v) => v.FirstOrDefault(x => x.Length > 0) ?? "?";

        // the same drawing twice in a sklop counts together
        async Task Add(List<Drawing> to, long? id, string no, string name, decimal qty, string parent, long[] path)
        {
            if (id is { } a && path.Contains(a)) return;   // a drawing inside itself
            if (++steps > 50_000) throw new Refused("kosEndless", new { drawing = no });
            var d = to.Find(x => id is not null ? x.KosId == id : x.KosId is null && x.No == no);
            if (d is null) to.Add(d = new Drawing { KosId = id, No = no, Name = name, Parent = parent });
            d.Qty += qty;
            if (id is null) return;
            if (!boms.TryGetValue(id.Value, out var b)) boms[id.Value] = b = await Call(k, "get_artikel", new { id = id.Value }, ct);
            if (d.Name.Length == 0) d.Name = S(b, "name");
            var lines = Lines(b, "lines");
            d.Plates = lines.Where(l => S(l, "type") == "material" && S(l, "kind") == "B")   // KOS counts plates by their area
                .Select(l => new Bend.KosPlate(S(l, "pos"), S(l, "name"), Bend.Thickness(S(l, "name")), S(l, "mat"), D(l, "qty", d.No) ?? 1, (double)(D(l, "length_mm", d.No) ?? 0), (double)(D(l, "width_mm", d.No) ?? 0))).ToList();
            d.Sheet = d.Plates.Count > 0;
            foreach (var l in lines.Where(l => S(l, "type") == "sub-assembly"))
                await Add(to, L(l, "artikel_id"), First(S(l, "drawing_no"), S(l, "artikel_no"), S(l, "name")), S(l, "name"), Times(qty, D(l, "qty", d.No) ?? 1, d.No), d.No, [.. path, id.Value]);
        }
    }

    // ---- keeping them up to date ---------------------------------------------------------------------------------
    /// <summary>The place of an order that was deleted in KOS.</summary>
    public const int Gone = 2000;
    private const int Ahead = 80;   // so many of the newest orders are read in advance, so that a drawing can be found in them
    private readonly SemaphoreSlim _kick = new(0, 1), _one = new(1);
    public void Kick() { if (_kick.CurrentCount == 0) try { _kick.Release(); } catch (SemaphoreFullException) { } }
    /// <summary>Why the last reading failed; null when it went well.</summary>
    public string? Problem { get; private set; }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        while (!stop.IsCancellationRequested)
        {
            try { await Sync(stop); Problem = null; }
            catch (Refused r) { Problem = r.Code == "kosNotSet" ? null : r.Code; }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            catch (NpgsqlException e) { log.LogWarning(e, "The orders could not be kept"); }
            catch (Exception e) { log.LogWarning(e, "The orders of KOS could not be read"); Problem = "kosNotKos"; }
            try { await _kick.WaitAsync(TimeSpan.FromMinutes(3), stop); } catch (OperationCanceledException) { }
        }
    }

    private async Task Sync(CancellationToken ct)
    {
        var r = await Call(await Connection(), "list_orders", new { limit = 200 }, ct);
        var found = List(r, "orders").Where(o => o.ValueKind == JsonValueKind.Object && L(o, "id") is not null).ToList();
        List<long> todo;
        await using (var c = await ds.OpenConnectionAsync(ct))
        {
            await using var tx = await c.BeginTransactionAsync(ct);
            var changed = 0;
            for (var i = 0; i < found.Count; i++)
            {
                var o = found[i];
                changed += await c.Exec("""
                    INSERT INTO ord (kos_id, number, name, customer, url, updated, place, offer_no) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    ON CONFLICT (kos_id) DO UPDATE SET number = $2, name = $3, customer = $4, url = $5, updated = $6, place = $7, offer_no = $8
                    WHERE (ord.number, ord.name, ord.customer, ord.url, ord.updated, ord.place, ord.offer_no) IS DISTINCT FROM ($2, $3, $4, $5, $6, $7, $8)
                    """, L(o, "id")!.Value, S(o, "number"), S(o, "name"), S(o, "customer"), S(o, "url"), S(o, "updated"), i + 1, S(o, "offer_no"));
            }
            var ids = found.Select(o => L(o, "id")!.Value).ToArray();
            // not in the list: older than those in it, or, when KOS listed all it has, deleted there. A deleted one is kept, with what was drawn on its drawings, and not shown.
            changed += await c.Exec("UPDATE ord SET place = $2 WHERE place < $2 AND NOT kos_id = ANY($1)", ids, found.Count > 0 && L(r, "found") == found.Count ? Gone : 1000);
            await tx.CommitAsync(ct);
            if (changed > 0) live.Bump();
            todo = await c.Rows("SELECT id FROM ord WHERE place <= $1 AND (data IS NULL OR read_for IS DISTINCT FROM updated) ORDER BY place", x => x.GetInt64(0), Ahead);
            // a changed bill of materials does not change its orders: each order is read again a few times a day, a few at a time
            todo.AddRange(await c.Rows("SELECT id FROM ord WHERE place <= $1 AND data IS NOT NULL AND read_for IS NOT DISTINCT FROM updated AND read_at < now() - interval '4 hours' ORDER BY read_at LIMIT 5", x => x.GetInt64(0), Ahead));
        }
        foreach (var id in todo)
            try { await Fresh(id, TimeSpan.Zero, ct); }
            catch (Refused e) when (e.Code is "kosNumber" or "kosEndless" or "kosAnswer" or "kosError") { log.LogWarning("Order {Id} cannot be read: {Code}", id, e.Code); }
    }

    /// <summary>Reads an order from KOS again when what is here is older than that.</summary>
    public async Task Fresh(long id, TimeSpan older, CancellationToken ct)
    {
        await _one.WaitAsync(ct);
        try
        {
            await using var c = await ds.OpenConnectionAsync(ct);
            var o = (await c.Rows("SELECT kos_id, updated, read_at, data IS NOT NULL FROM ord WHERE id = $1", r => (Kos: r.GetInt64(0), Updated: r.GetString(1), At: r.IsDBNull(2) ? DateTime.MinValue : r.GetDateTime(2), Has: r.GetBoolean(3)), id)).FirstOrDefault();
            if (o.Kos == 0) throw new Refused("notFound", null, 404);
            if (o.Has && older > TimeSpan.Zero && DateTime.UtcNow - o.At < older) return;
            var data = Json.Of(await Read(o.Kos, ct));
            if (await c.Exec("UPDATE ord SET data = $2, read_for = $3, read_at = now() WHERE id = $1 AND (data IS DISTINCT FROM $2 OR read_for IS DISTINCT FROM $3)", id, data, o.Updated) > 0) live.Bump();
            else await c.Exec("UPDATE ord SET read_at = now() WHERE id = $1", id);
        }
        finally { _one.Release(); }
    }

    public record KosSet(string? Url, string? Key);

    public static void MapKos(WebApplication app)
    {
        var g = app.MapGroup("/api/settings/kos").AddEndpointFilter(async (f, next) => f.HttpContext.IsAdmin() ? await next(f) : throw new Refused("adminOnly", null, 403));
        g.MapGet("", async (NpgsqlDataSource ds, Kos k) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Ok(new { url = await c.Setting("kos.url") ?? "", hasKey = await c.Setting("kos.key") is not null, problem = k.Problem, orders = await c.One<long>("SELECT count(*) FROM ord"), read = await c.One<long>("SELECT count(*) FROM ord WHERE data IS NOT NULL") });
        });
        g.MapPut("", async (KosSet s, Kos kos, NpgsqlDataSource ds, Live live, CancellationToken ct) =>
        {
            await using var c = await ds.OpenConnectionAsync(ct);
            if (string.IsNullOrWhiteSpace(s.Url))
            {
                await c.SetSetting("kos.url", null); await c.SetSetting("kos.key", null);
                live.Bump();
                return Results.Ok(new { orders = 0 });
            }
            var url = CleanUrl(s.Url);
            var had = await c.Setting("kos.url");
            // the saved key goes only to the address it was saved for
            var key = !string.IsNullOrWhiteSpace(s.Key) ? s.Key.Trim() : had == url ? await c.Setting("kos.key") ?? "" : "";
            var r = await kos.Call((url, key), "list_orders", new { limit = 1 }, ct);
            await c.SetSetting("kos.url", url); await c.SetSetting("kos.key", key);
            live.Bump(); kos.Kick();
            return Results.Ok(new { orders = L(r, "found") ?? 0 });
        });

        app.MapGet("/api/orders", async (NpgsqlDataSource ds) =>
        {
            await using var c = await ds.OpenConnectionAsync();
            return Results.Text(await c.One<string>("SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'number', number, 'offer', offer_no, 'name', name, 'customer', customer, 'url', url, 'sklopi', data) ORDER BY place, id DESC), '[]')::text FROM ord WHERE place < $1", Gone), "application/json");
        });
        // an order somebody opened: read again when it is older than a few minutes
        app.MapPost("/api/orders/{id:long}/open", async (long id, bool? now, Kos k, CancellationToken ct) => { await k.Fresh(id, now == true ? TimeSpan.Zero : TimeSpan.FromMinutes(10), ct); return Results.NoContent(); });
    }
}
