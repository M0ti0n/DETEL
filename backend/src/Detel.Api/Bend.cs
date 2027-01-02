using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Npgsql;

namespace Detel.Api;

/// <summary>
/// The plates of all orders and how far each is: cut, bent, or never bent at all. What there is comes from KOS (the bills of materials),
/// what is cut from the sheets the operators confirmed. The press brake sees them by order, or by thickness and material over all orders,
/// so that parts of the same thickness are bent together. Counted only here; the web page and other apps get the same numbers.
/// </summary>
public static partial class Bend
{
    /// <summary>One plate of a drawing in one order. All: pieces needed; Cut: good ones that are cut; Sheets: from which programs.</summary>
    public sealed class Plate
    {
        public required string Key { get; init; }
        public required string Order { get; init; }
        public long? Ord { get; init; }
        public required string No { get; init; }
        public string Name { get; init; } = "";
        public string Sklop { get; init; } = "";
        public required string Pos { get; init; }
        public double T { get; set; }
        public string Mat { get; set; } = "";
        public double L { get; init; }
        public double W { get; init; }
        public int All { get; set; }
        public int Cut { get; set; }
        public int Bent { get; set; }
        public bool Flat { get; set; }
        public string? By { get; set; }
        public DateTime? At { get; set; }
        public List<string> Sheets { get; } = [];
        /// <summary>Other keys than the order's own that some of Bent is kept under.</summary>
        [System.Text.Json.Serialization.JsonIgnore] public string[] Old { get; set; } = [];
        /// <summary>The position as people write it: "1" in a bill of materials is P1 on a sheet.</summary>
        public string Position => Pos.Length > 0 && char.IsAsciiDigit(Pos[0]) ? "P" + Pos : Pos;
        [System.Text.Json.Serialization.JsonIgnore] public string Title => $"{No} {Position}".Trim();
        /// <summary>Cut and still to be bent.</summary>
        public int Ready => Flat ? 0 : Math.Max(0, Math.Min(Cut, All) - Bent);
    }

    // ---- names (the same rules as frontend/src/logic.ts; change both) --------------------------------------------
    [GeneratedRegex(@"^(.+?)[\s_-]+(P\d+[A-Z]*)(?:[\s_-]+(\d+)\s*(?:kos|kom|pcs)?)?$", RegexOptions.IgnoreCase)] private static partial Regex Named();
    [GeneratedRegex(@"[\s_-]+\d+\s*(?:kos|kom|pcs)$", RegexOptions.IgnoreCase)] private static partial Regex Pieces();
    [GeneratedRegex(@"[^\W\d_]+|\d+")] private static partial Regex Bits();
    [GeneratedRegex(@"^(?:POZ|POS|P)?\.?\s*0*(\d+[A-Z]*)$")] private static partial Regex Position();
    [GeneratedRegex(@"^(S\d{3})(?:JR|J0|J2|K2|NL|ML|N|M|G\d|\+\w+)+$")] private static partial Regex Steel();
    [GeneratedRegex(@"\d+(?:[.,]\d+)?")] private static partial Regex FirstNumber();

    /// <summary>A part's file is named after its drawing: number_position_pieces. Without a position the whole name is the drawing.</summary>
    public static (string No, string Pos) PartName(string name) => Named().Match(name.Trim()) is { Success: true } m ? (m.Groups[1].Value.Trim(), m.Groups[2].Value.ToUpperInvariant()) : (Pieces().Replace(name.Trim(), ""), "");
    public static string Norm(string s)
    {
        var b = new StringBuilder(s.Length);
        foreach (var ch in s.Normalize(NormalizationForm.FormD).ToLowerInvariant())
            if (ch == 'đ') b.Append('d'); else if (ch is >= 'a' and <= 'z' or >= '0' and <= '9') b.Append(ch);
        return b.ToString();
    }
    /// <summary>N26-834 is also N26-0834.</summary>
    public static string OrderKey(string s) => string.Join('|', Bits().Matches(s.ToUpperInvariant()).Select(m => char.IsAsciiDigit(m.Value[0]) && m.Value.TrimStart('0') is { Length: > 0 } t ? t : m.Value));
    /// <summary>"1", "P1" and "Poz. 01" are the same position.</summary>
    public static string Pos(string s) => s.Trim().ToUpperInvariant() is var u && Position().Match(u) is { Success: true } m ? m.Groups[1].Value : u;
    /// <summary>S235JR is S235: at the press brake it is the same.</summary>
    public static string Material(string s) => s.Trim().ToUpperInvariant() is var u && Steel().Match(u.Replace(" ", "")) is { Success: true } m ? m.Groups[1].Value : u;
    /// <summary>The thickness and the rest of a plate's name in KOS: "PL 10 MN", "PL REB 5".</summary>
    public static double Thickness(string name) => FirstNumber().Match(name) is { Success: true } m && double.TryParse(m.Value.Replace(',', '.'), CultureInfo.InvariantCulture, out var t) && t < 1000 ? t : 0;

    // ---- the orders ----------------------------------------------------------------------------------------------
    public sealed record KosPlate(string Pos, string Name, double T, string Mat, decimal N, double L, double W);
    public sealed record KosDrawing(string No, string Name, decimal Qty, string Parent, bool Sheet, List<KosPlate>? Plates);
    public sealed record KosSklop(string Name, List<KosDrawing> Drawings);
    /// <summary>Offer: the number it had while it was an offer, or nothing.</summary>
    public sealed record Ord(long Id, string Number, string Offer, string Name, List<KosSklop> Sklopi) { public string Key { get; } = OrderKey(Number); public string OfferKey { get; } = OrderKey(Offer); }
    public static Task<List<Ord>> Orders(NpgsqlConnection c) => c.Rows("SELECT id, number, offer_no, name, data::text FROM ord WHERE data IS NOT NULL AND place < $1 ORDER BY place, id DESC",
        r => new Ord(r.GetInt64(0), r.GetString(1), r.GetString(2), r.GetString(3), JsonSerializer.Deserialize<List<KosSklop>>(r.GetString(4), JsonSerializerOptions.Web)!), Kos.Gone);

    /// <summary>Which drawing of which order a part belongs to: of its own order when that is known, otherwise of the newest order that has it.</summary>
    public sealed class Index
    {
        private readonly Dictionary<string, List<(Ord O, KosSklop S, KosDrawing D)>> _of = [];
        private readonly Dictionary<string, Ord> _by = [];
        public Index(List<Ord> orders)
        {
            foreach (var o in orders)
            {
                _by[o.Key] = o;
                foreach (var s in o.Sklopi) foreach (var d in s.Drawings) { var k = Norm(d.No); if (_of.TryGetValue(k, out var l)) l.Add((o, s, d)); else _of[k] = [(o, s, d)]; }
            }
            foreach (var o in orders) if (o.OfferKey.Length > 0) _by.TryAdd(o.OfferKey, o);   // a number of an order goes before that of an offer
        }
        /// <summary>The order with this number, or the one that began as the offer with this number. A project in GNEZDO can have a name behind the number: "P-2027-01-02_1 ELEVATOR".</summary>
        public Ord? Order(string? number) => number is null ? null : _by.GetValueOrDefault(OrderKey(number)) ?? (First(number) is { Length: > 0 } f ? _by.GetValueOrDefault(OrderKey(f)) : null);
        private static string First(string s) => s.Trim().Split((char[])[' ', '\t'], 2) is [var f, _] ? f : "";
        public string Key(string number) => Order(number)?.Key ?? OrderKey(number);
        public string? Number(string? number) => Order(number)?.Number ?? number;
        private List<(Ord O, KosSklop S, KosDrawing D)>? All(string name)
        {
            var no = Norm(PartName(name).No);
            return _of.GetValueOrDefault(no) ?? _of.GetValueOrDefault(no + "zr") ?? (no.EndsWith("zr", StringComparison.Ordinal) ? _of.GetValueOrDefault(no[..^2]) : null);   // a mirrored part is cut from its base drawing
        }
        /// <summary>The orders a part can belong to.</summary>
        public List<string> In(string name) => [.. (All(name) ?? []).Select(x => x.O.Number).Distinct()];
        public (Ord O, KosSklop S, KosDrawing D)? Find(string name, string? order)
        {
            var l = All(name);
            if (l is null) return null;
            var o = Order(order);
            if (o is not null && l.Find(x => x.O == o) is { O: not null } own) return own;
            return order is { Length: > 0 } && o is null ? null : l[0];
        }
    }

    // ---- counting ------------------------------------------------------------------------------------------------
    private sealed class Got { public required string Order, OrdKey, No, NoKey, Pos; public string RawPos = ""; public long? Ord; public string Name = "", Sklop = "", Mat = ""; public double T; public int All, Cut; public List<string> Sheets = []; }

    public static async Task<List<Plate>> Plates(NpgsqlConnection c, List<Work.OnFloor> sheets, List<Ord>? known = null)
    {
        var orders = known ?? await Orders(c);
        var ix = new Index(orders);
        // what was bent while the order was still an offer is kept under the offer's number; what was bent when GNEZDO's project had a name behind the number, with that name
        var keys = orders.Where(o => o.OfferKey.Length > 0 && ix.Order(o.Offer) == o).Select(o => (Is: o.OfferKey, o.Key)).Concat(orders.Select(o => (Is: o.Key, o.Key))).DistinctBy(x => x.Is).ToDictionary(x => x.Is, x => x.Key);
        var seen = new Dictionary<string, string>();
        var bent = (await c.Rows("SELECT ord, no, pos, n, user_name, at FROM bent", r => (Ord: r.GetString(0), Plate: r.GetString(1) + "/" + r.GetString(2), N: r.GetInt32(3), By: r.GetString(4), At: r.GetDateTime(5))))
            .GroupBy(x => Now(x.Ord) + "/" + x.Plate).ToDictionary(g => g.Key, g => (N: g.Sum(x => x.N), g.MaxBy(x => x.At).By, At: g.Max(x => x.At), Old: g.Select(x => x.Ord).Where(o => Now(o) != o).ToArray()));
        string Now(string ord)
        {
            if (keys.TryGetValue(ord, out var k)) return k;
            if (seen.TryGetValue(ord, out k)) return k;
            // "N|26|901|ELEVATOR", but not "N|26|901|2"
            for (var at = ord.LastIndexOf('|'); at > 0 && k is null; at = ord.LastIndexOf('|', at - 1)) if (!char.IsAsciiDigit(ord[at + 1])) keys.TryGetValue(ord[..at], out k);
            return seen[ord] = k ?? ord;
        }
        var flat = (await c.Rows("SELECT no, pos FROM flat", r => (r.GetString(0), r.GetString(1)))).ToHashSet();

        // ---- what is on the sheets ----
        var got = new Dictionary<string, Got>();
        var byDrawing = new Dictionary<string, List<Got>>();
        Got For(string part, string? order)
        {
            var (no, pos) = PartName(part);
            var k = ix.Find(part, order);
            string ok = k?.O.Key ?? ix.Key(order ?? ""), nk = Norm(k?.D.No ?? no), key = Key(ok, nk, Pos(pos));
            if (got.TryGetValue(key, out var g)) return g;
            g = got[key] = new Got { Order = k?.O.Number ?? ix.Number(order) ?? "", OrdKey = ok, No = k?.D.No ?? no, NoKey = nk, Pos = Pos(pos), RawPos = pos, Ord = k?.O.Id, Name = k?.D.Name ?? "", Sklop = k?.S.Name ?? "" };
            if (byDrawing.TryGetValue(ok + "/" + nk, out var l)) l.Add(g); else byDrawing[ok + "/" + nk] = [g];
            return g;
        }
        var on = new Dictionary<(long, string), Work.OnFloor>();
        foreach (var s in sheets)
        {
            on[(s.M, s.P.File)] = s;
            foreach (var p in s.P.Parts)
            {
                var g = For(p.Name, p.Order);
                if (s.P.One is null) g.All += p.N * s.P.Times;   // a part cut again alone is not one more that is needed
                g.Cut += p.N * s.Done;
                if (s.P.T > 0 && (s.Done > 0 || g.Cut == 0)) g.T = s.P.T;
                if (s.P.Mat.Length > 0 && (s.Done > 0 || g.Cut == 0)) g.Mat = s.P.Mat;
                if (s.Done > 0) g.Sheets.Add(Path.GetFileNameWithoutExtension(s.P.File));
            }
        }
        foreach (var r in await c.Rows("SELECT machine_id, file, name, n FROM scrap WHERE closed_at IS NULL OR recut_file IS NOT NULL", r => (M: r.GetInt64(0), File: r.GetString(1), Name: r.GetString(2), N: r.GetInt32(3))))
            if (on.TryGetValue((r.M, r.File), out var s) && s.Done > 0 && s.P.Parts.FirstOrDefault(p => p.Name == r.Name) is { } p) { var g = For(p.Name, p.Order); g.Cut = Math.Max(0, g.Cut - r.N); }

        foreach (var g in got.Values.Where(g => g.All == 0)) g.All = g.Cut;

        // ---- what the bills of materials need ----
        var res = new List<Plate>();
        var of = new Dictionary<string, Plate>();
        var used = new HashSet<Got>();
        Plate Add(Plate p, string no) { of[p.Key] = p; res.Add(p); p.Flat = flat.Contains((no, Pos(p.Pos))); if (bent.TryGetValue(p.Key, out var b)) { p.Bent = b.N; p.By = b.By; p.At = b.At; p.Old = b.Old; } return p; }
        // what is cut counts: the plate in the operator's hands has the thickness of the sheet, whatever the bill of materials says
        void Take(Plate p, Got g) { used.Add(g); p.Cut += g.Cut; if (g.T > 0 && (p.T == 0 || g.Cut > 0)) p.T = g.T; if (g.Mat.Length > 0 && (p.Mat.Length == 0 || g.Cut > 0)) p.Mat = Material(g.Mat); p.Sheets.AddRange(g.Sheets); }
        Plate Own(Got g) { var p = Add(new Plate { Key = Key(g.OrdKey, g.NoKey, g.Pos), Order = g.Order, Ord = g.Ord, No = g.No, Name = g.Name, Sklop = g.Sklop, Pos = g.RawPos, All = g.All }, g.NoKey); Take(p, g); return p; }
        foreach (var o in orders) foreach (var s in o.Sklopi) foreach (var d in s.Drawings) foreach (var x in d.Plates ?? [])
        {
            string nk = Norm(d.No), pos = Pos(x.Pos), key = Key(o.Key, nk, pos);
            var n = (int)Math.Min(1_000_000, Math.Ceiling(Math.Clamp(d.Qty, 0, 1_000_000) * Math.Clamp(x.N, 0, 1_000_000)));
            if (of.TryGetValue(key, out var had)) { had.All += n; continue; }   // the same drawing in two sklopi
            var cut = byDrawing.GetValueOrDefault(o.Key + "/" + nk) ?? [];
            // a plate cut in halves (P3A, P3B) is bent in halves
            if (pos.Length > 0 && cut.All(g => g.Pos != pos) && cut.FindAll(g => g.Pos.StartsWith(pos, StringComparison.Ordinal) && g.Pos.Length > pos.Length && char.IsAsciiLetter(g.Pos[pos.Length])) is { Count: > 0 } halves)
            {
                foreach (var g in halves) if (!used.Contains(g)) Own(g);
                continue;
            }
            var plate = Add(new Plate { Key = key, Order = o.Number, Ord = o.Id, No = d.No, Name = d.Name, Sklop = s.Name, Pos = x.Pos, T = x.T, Mat = Material(x.Mat), L = x.L, W = x.W, All = n }, nk);
            if ((cut.Find(g => g.Pos == pos) ?? (d.Plates!.Count == 1 ? cut.Find(g => g.Pos.Length == 0) : null)) is { } mine) Take(plate, mine);
        }
        foreach (var g in got.Values.Where(g => !used.Contains(g))) Own(g);   // on a sheet, but in no bill of materials
        return res;
    }

    private static string Key(string ord, string no, string pos) => $"{ord}/{no}/{pos}";

    // ---- acts ----------------------------------------------------------------------------------------------------
    private static async Task Put(NpgsqlConnection c, Plate p, int n, string by)
    {
        var k = p.Key.Split('/', 3);
        foreach (var old in p.Old) await c.Exec("DELETE FROM bent WHERE ord = $1 AND no = $2 AND pos = $3", old, k[1], k[2]);
        if (n == 0) await c.Exec("DELETE FROM bent WHERE ord = $1 AND no = $2 AND pos = $3", k[0], k[1], k[2]);
        else if (await c.Exec("UPDATE bent SET n = $4, user_name = $5, at = now() WHERE ord = $1 AND no = $2 AND pos = $3", k[0], k[1], k[2], n, by) == 0)
            await c.Exec("INSERT INTO bent (ord, no, pos, n, user_name) VALUES ($1, $2, $3, $4, $5)", k[0], k[1], k[2], n, by);
    }

    /// <summary>bend.set: so many pieces of each plate are bent. bend.flat: the plates are never bent, or they are after all.</summary>
    public static async Task<object> Act(NpgsqlConnection c, Work.Who who, string act, JsonElement p, List<Plate> plates)
    {
        if (!p.TryGetProperty("items", out var l) || l.ValueKind != JsonValueKind.Array || l.GetArrayLength() is 0 or > 1000) throw new Refused("badRequest");
        var of = plates.ToDictionary(x => x.Key);
        var seen = new HashSet<string>();
        var items = l.EnumerateArray().Select(x => (P: Find(x), Seen: act == "bend.set" ? Num(x, "seen") : 0, N: act == "bend.set" ? Num(x, "n") : 0)).ToList();
        string First() => items[0].P.Title;
        if (act == "bend.flat")
        {
            var on = p.TryGetProperty("flat", out var f) && f.ValueKind == JsonValueKind.True;
            foreach (var x in items.Select(i => (No: i.P.Key.Split('/', 3)[1], Pos: i.P.Key.Split('/', 3)[2])).Distinct())
            {
                await c.Exec("DELETE FROM flat WHERE no = $1 AND pos = $2", x.No, x.Pos);
                if (on) await c.Exec("INSERT INTO flat (no, pos, user_name) VALUES ($1, $2, $3)", x.No, x.Pos, who.Name);
            }
            return new { part = First(), more = items.Count - 1, flat = on };
        }
        foreach (var (plate, was, n) in items)
        {
            // the number the tablet has seen: two tablets must not count the same pieces twice
            if (plate.Bent != was) throw new Refused("isBent", new { part = plate.Title });
            if (n > Math.Max(plate.All, plate.Cut)) throw new Refused("badRequest");
            await Put(c, plate, n, who.Name);
        }
        var by = items.Sum(i => i.N - i.Seen);
        if (by == 0) throw new Refused("badRequest");
        return new { part = First(), more = items.Count - 1, n = Math.Abs(by), back = by < 0 };

        Plate Find(JsonElement x) => x.ValueKind == JsonValueKind.Object && x.TryGetProperty("key", out var k) && k.ValueKind == JsonValueKind.String && of.TryGetValue(k.GetString()!, out var q) ? seen.Add(q.Key) ? q : throw new Refused("badRequest") : throw new Refused("notFound", null, 404);
        static int Num(JsonElement x, string n) => x.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i) && i >= 0 ? i : throw new Refused("badRequest");
    }

    /// <summary>A part that was already bent came out unusable: the new one has to be bent again.</summary>
    public static async Task Lost(NpgsqlConnection c, Work.Who who, List<Plate> before, List<Plate> after, int n)
    {
        var was = before.ToDictionary(x => x.Key);
        foreach (var p in after.Where(p => p.Bent > p.Cut && was.TryGetValue(p.Key, out var b) && b.Cut > p.Cut)) await Put(c, p, Math.Max(p.Cut, p.Bent - n), who.Name);
    }

    public static void MapBend(WebApplication app) =>
        app.MapGet("/api/bend", async (Work w, NpgsqlDataSource ds) => { await using var c = await ds.OpenConnectionAsync(); return Results.Ok(await Plates(c, await w.Floor(c))); });
}
