using System.Collections.Concurrent;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Detel.Api;

/// <summary>
/// How the programs of one machine are written: its codes, and what DETEL may do with such a program. Nothing of a machine is in the code that reads, turns or
/// takes one part out; it is here, as data, and the page reads programs by the same data. The two that are built in cover the usual laser and plasma.
/// Another one comes in GNEZDO's machine file, beside the postprocessor that writes the programs (nc-format.json), and an admin imports it.
/// It is data, never code: a file from elsewhere cannot do anything but name codes, and every one of them is checked here.
/// </summary>
public sealed class NcFormat
{
    public sealed record SizeOf(string? X, string? Y, string? Thickness, string? Measured, string? Comment, string? Sheet);
    public sealed record PlaceOf(string Code, string Program, string Turn, string? Marking);
    public sealed record OnOf(int From, int To, int[]? Marking, int? Pierce, int[]? Quick);
    public sealed record BeamOf(int[]? On, int[]? Off);
    /// <summary>The file as it is written. restart: what the operator sets to go on at a cut, with {part} and {contour}.</summary>
    public sealed record Codes(string? Format, int Version, string? Name, string? Material, SizeOf? Size, PlaceOf? Place, OnOf? On, int? Off, BeamOf? Beam, string? MarkingSpeed, string? MarkingCycle, string? Restart, string[]? Shared, string[]? Rest, string[]? Can);

    public const string Other = "other", File = "nc-format.json";
    private const string Kind = "gnezdo-nc-format";
    private const int Biggest = 20_000;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow, AllowDuplicateProperties = false, NumberHandling = System.Text.Json.Serialization.JsonNumberHandling.Strict };

    public Codes C { get; }
    public string Name => C.Name!;
    public bool CanTurn { get; }
    public bool CanOne { get; }
    public string[] Can => [.. (CanTurn ? ["turn"] : Array.Empty<string>()), .. (CanOne ? ["one"] : Array.Empty<string>())];
    /// <summary>Changes when anything of it does: what was read by other rules is read again.</summary>
    public string Key { get; }

    // ---- ready for the readers -----------------------------------------------------------------------------------
    public int PlaceG { get; } = -1;
    public char PlaceSub { get; } = 'S';
    public char PlaceTurn { get; } = 'R';
    public (char L, double V)? PlaceMark { get; }
    public int SheetG { get; } = -1;
    public Regex? Mat { get; }
    public Regex? Placed { get; }
    public Regex? RestName { get; }
    public Regex? SharedName { get; }
    public Regex? Size { get; }
    public Regex? Tracing { get; }
    public Regex MovesBy { get; }
    public bool On(double p) => C.On is { } o && p >= o.From && p <= o.To;
    public bool Quick(double p) => C.On?.Quick?.Contains((int)p) == true;
    public bool IsRest(string name) => RestName?.IsMatch(name) == true;
    public bool IsShared(string name) => SharedName?.IsMatch(name) == true;

    private NcFormat(Codes c, string text, string[] can)
    {
        C = c; Key = Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..16];
        CanTurn = can.Contains("turn"); CanOne = can.Contains("one");
        const RegexOptions O = RegexOptions.CultureInvariant, I = O | RegexOptions.IgnoreCase;
        // everything from the file is a plain word here, never a pattern
        static string E(string s) => Regex.Escape(s);
        static string Words(string[] l) => string.Join('|', l.Select(x => string.Join(@"\s*", x.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(E))));
        if (c.Place is { } p)
        {
            PlaceG = int.Parse(p.Code[1..], System.Globalization.CultureInfo.InvariantCulture); PlaceSub = p.Program[0]; PlaceTurn = p.Turn[0];
            if (p.Marking is { } k) PlaceMark = (k[0], int.Parse(k[1..], System.Globalization.CultureInfo.InvariantCulture));
            Placed = new($@"\b{p.Code}\b[^\r\n]*?\b{p.Program}(\d+)(?:[^\r\nX]*\bX\s*(-?[\d.]+))?(?:[^\r\nY]*\bY\s*(-?[\d.]+))?", I);
        }
        if (c.Size?.Sheet is { } g) SheetG = int.Parse(g[1..], System.Globalization.CultureInfo.InvariantCulture);
        if (c.Material is { } m) Mat = new($@"\(\s*{E(m)}\s*=\s*([^*)]*?)\s*(?:\*\s*([\d.]+)\s*MM)?\s*\)", I);
        if (c.Rest is { Length: > 0 } r) RestName = new(string.Join('|', r.Select(E)), I);
        if (c.Shared is { Length: > 0 } h) SharedName = new(Words(h), I);
        var sizes = new[] { c.Size?.X, c.Size?.Y, c.Size?.Measured }.OfType<string>().Select(E).ToArray();
        if (sizes.Length > 0) Size = new($@"({string.Join('|', sizes)})([-+]?[\d.]+)", O);
        if (c.MarkingCycle is { } v) Tracing = new($@"^\s*{E(v)}=1(?=\D|$)", O);
        // a move of the main program whose X or Y is a variable, not a call with values
        MovesBy = new($@"^(?!.*(?:G65|M98|{(c.Size?.Sheet is { } s ? s + "|" : "")}\bIF\b))[^(;=]*(?<![A-Z])[XY]\s*[-+]?[#\[]", I);
    }

    private static readonly ConcurrentDictionary<string, NcFormat> Known = [];
    private static readonly Lazy<NcFormat> Laser = new(() => Built("laser", true)), Plasma = new(() => Built("plasma", true)), General = new(() => Built("laser", false));
    private static NcFormat Built(string name, bool can)
    {
        using var s = Assembly.GetExecutingAssembly().GetManifestResourceStream($"Detel.Formats.{name}.json")!;
        using var r = new StreamReader(s);
        var text = r.ReadToEnd();
        return Parse(can ? text : JsonSerializer.Serialize(JsonSerializer.Deserialize<Codes>(text, Web)! with { Can = [] }, Web));
    }

    /// <summary>The format of a machine. Null: what is built in for its kind. "other": nothing is known of its control, so nothing is written for it.</summary>
    public static NcFormat Of(string kind, string? own)
    {
        if (own is null or "") return kind switch { "laser" => Laser.Value, "plasma" => Plasma.Value, _ => General.Value };
        if (own == Other) return General.Value;
        if (Known.TryGetValue(own, out var f)) return f;
        if (Known.Count > 200) Known.Clear();
        try { return Known[own] = Parse(own); }
        catch (Refused) { return Known[own] = General.Value; }   // saved by another version of DETEL: read as well as it goes, and nothing is written
    }

    private static Exception Bad(string what) => new Refused("formatBad", new { what });

    /// <summary>Reads and checks one. Whatever is not exactly as expected is refused: a wrong code would make a wrong program.</summary>
    public static NcFormat Parse(string text)
    {
        if (text.Length > Biggest) throw Bad("size");
        Codes c;
        try { c = JsonSerializer.Deserialize<Codes>(text, Web) ?? throw Bad("json"); }
        catch (Exception e) when (e is JsonException or NotSupportedException) { throw Bad(e is JsonException { Path.Length: > 2 } j ? j.Path![2..] : "json"); }
        if (c.Format != Kind) throw Bad("format");
        if (c.Version != 1) throw new Refused("formatNewer");
        var name = Texts.Plain(c.Name ?? "").Trim();
        if (name.Length is 0 or > 60) throw Bad("name");

        static bool Is(string? s, string rx) => s is null || Regex.IsMatch(s, $"^(?:{rx})$", RegexOptions.CultureInvariant);
        static void Check(bool ok, string what) { if (!ok) throw Bad(what); }
        static bool Nums(int[]? l, int lo, int hi) => l is null || l.Length <= 20 && l.All(n => n >= lo && n <= hi);
        static bool Names(string[]? l) => l is null || l.Length <= 20 && l.All(n => Is(n, "[A-Z0-9][A-Z0-9 _-]{1,22}[A-Z0-9]"));
        const string Var = "#[1-9][0-9]{0,3}", Word = "[A-Z][A-Z0-9 _-]{0,22}";
        Check(Is(c.Material, Word), "material");
        if (c.Size is { } z)
        {
            Check(Is(z.X, Var + "="), "size.x"); Check(Is(z.Y, Var + "="), "size.y"); Check(Is(z.Thickness, Var + "="), "size.thickness"); Check(Is(z.Measured, Var + "="), "size.measured");
            Check(Is(z.Comment, Word), "size.comment"); Check(Is(z.Sheet, "G[1-9][0-9]{1,3}"), "size.sheet"); Check(z.X is null == z.Y is null, "size.y");
            var l = new[] { z.X, z.Y, z.Thickness, z.Measured }.OfType<string>().ToList(); Check(l.Distinct().Count() == l.Count, "size");
        }
        if (c.Place is { } p)
        {
            Check(p.Code is not null && Is(p.Code, "G[1-9][0-9]{1,3}") && p.Code is not ("G90" or "G91" or "G65" or "G40" or "G41" or "G42") && p.Code != c.Size?.Sheet, "place.code");
            Check(p.Program is not null && Is(p.Program, "[A-FH-MO-WZ]"), "place.program"); Check(p.Turn is not null && Is(p.Turn, "[A-FH-MO-WZ]") && p.Turn != p.Program, "place.turn"); Check(Is(p.Marking, "[A-FH-MO-WZ][0-9]{1,3}") && (p.Marking is null || p.Marking[..1] != p.Program && p.Marking[..1] != p.Turn), "place.marking");
        }
        if (c.On is { } o) { Check(o.From is > 0 and < 100_000 && o.To >= o.From && o.To <= o.From + 1000, "on"); Check(Nums(o.Marking, o.From, o.To), "on.marking"); Check(Nums(o.Quick, o.From, o.To), "on.quick"); Check(o.Pierce is null || o.Pierce >= o.From && o.Pierce <= o.To && o.Quick?.Contains(o.Pierce.Value) != true && o.Marking?.Contains(o.Pierce.Value) != true, "on.pierce"); Check(c.Off is > 0 and < 100_000, "off"); }
        Check(c.On is not null || c.Off is null, "off");
        Check(Nums(c.Beam?.On, 0, 999) && Nums(c.Beam?.Off, 0, 999) && !(c.Beam?.On ?? []).Intersect(c.Beam?.Off ?? []).Any() && !(c.Beam?.On ?? []).Concat(c.Beam?.Off ?? []).Any(n => n is 30 or 98 or 99), "beam"); Check(c.On is not null || c.Beam?.On is { Length: > 0 }, "on");
        Check(Is(c.MarkingSpeed, "[A-FH-MO-WZ][0-9]{1,4}"), "markingSpeed"); Check(Is(c.MarkingCycle, Var), "markingCycle");
        Check(c.Restart is null || c.Restart.Length <= 80 && c.Restart.All(ch => ch is >= ' ' and < (char)127), "restart");
        Check(Names(c.Shared), "shared"); Check(Names(c.Rest), "rest");
        var can = c.Can ?? [];
        Check(can.All(x => x is "turn" or "one"), "can");
        // a program is only ever made for a machine whose parts are placed on the sheet
        Check(can.Length == 0 || c.Place is not null && c.On is not null, "can"); Check(!can.Contains("one") || c.On?.Pierce is not null || c.On?.Quick is not { Length: > 0 }, "on.pierce");
        return new(c with { Name = name }, text, can);
    }

    /// <summary>The format in a file: GNEZDO's machine file (a zip), or the .json by itself.</summary>
    public static async Task<string> FromFile(Stream body, CancellationToken ct)
    {
        using var all = new MemoryStream();
        var b = new byte[81920]; int n;
        while ((n = await body.ReadAsync(b, ct)) > 0) { all.Write(b, 0, n); if (all.Length > 4_000_000) throw Bad("size"); }
        all.Position = 0;
        if (all.Length < 4) throw new Refused("formatFile");
        if (all.GetBuffer()[0] != 'P' || all.GetBuffer()[1] != 'K') return Json(all.ToArray());
        try
        {
            using var z = new ZipArchive(all, ZipArchiveMode.Read);
            var e = z.Entries.FirstOrDefault(x => x.Name.Equals(File, StringComparison.OrdinalIgnoreCase)) ?? throw new Refused(z.Entries.Any(x => x.Name.Equals("machine.json", StringComparison.OrdinalIgnoreCase)) ? "formatNone" : "formatFile");
            using var s = e.Open();
            var t = new byte[Biggest * 4 + 1];   // no more than that is unpacked, whatever the zip says
            var got = await s.ReadAtLeastAsync(t, t.Length, false, ct);
            if (got == t.Length) throw Bad("size");
            return Json(t[..got]);
        }
        catch (InvalidDataException) { throw new Refused("formatFile"); }
        static string Json(byte[] x)
        {
            try { return new UTF8Encoding(false, true).GetString(x).TrimStart('\uFEFF').Trim(); } catch (DecoderFallbackException) { throw new Refused("formatFile"); }
        }
    }
}
