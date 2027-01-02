using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Npgsql;

namespace Detel.Api;

/// <summary>
/// The NC programs in the folders of the cutting machines. DETEL only reads there; what it saves is a program turned by 90 degrees (Turn.cs) or of one part only (OnePart.cs). Each folder is looked at every few seconds
/// (a folder on another server does not tell when something changes); a program is read once, and again when it changed.
/// What is on a sheet comes from the program itself and, when GNEZDO writes its job files, from those: they also know the
/// orders, and the part names of programs that have none in them.
/// </summary>
public sealed partial class Programs(NpgsqlDataSource ds, Live live, ILogger<Programs> log) : BackgroundService
{
    /// <summary>A part on a sheet: its name, how many of it, and its order when a job file says.</summary>
    public sealed record Piece(string Name, int N, string? Order);
    /// <summary>The same program turned, for the same sheet, as a file beside it. Ok: it was made from the program as it is now.</summary>
    public sealed record Turned(int Deg, string File, DateTime At, bool Ok);
    /// <summary>One program, that is one sheet. Times: how many sheets are cut with it. Nest: a job file knows the layout. Gid: the job's id in GNEZDO. One: it is one part of this program (OnePart.cs). Half: the sheet is cut with two programs, and this is the other one.</summary>
    public sealed record Prog(string File, string Job, int No, DateTime At, long Size, string Hash, string Mat, double T, double W, double H, int Times, bool Nest, IReadOnlyList<Piece> Parts, string? Gid = null, IReadOnlyList<Turned>? Turns = null, string? One = null, string? Half = null);
    public sealed record Folder(string? Error, IReadOnlyList<Prog> List);
    private sealed record Read(string Hash, string Mat, double T, double W, double H, IReadOnlyList<Piece> Parts, bool One = false, string Top = "");
    private sealed record JobSheet(string Path, string JobKey, int No, string Mat, double T, double W, double H, int Times, IReadOnlyList<Piece> Parts, string? Gid);

    private const int Most = 3000;
    private const long Biggest = 32 * 1024 * 1024, BiggestJob = 256 * 1024 * 1024;
    private static readonly EnumerationOptions Flat = new() { IgnoreInaccessible = true, AttributesToSkip = FileAttributes.Hidden | FileAttributes.System };
    private static readonly Folder Empty = new(null, []);

    private readonly ConcurrentDictionary<long, Folder> _now = new();
    private readonly ConcurrentDictionary<string, (long Size, DateTime At, Read R)> _read = [];
    private readonly ConcurrentDictionary<string, (long Size, DateTime At, List<JobSheet> S)> _jobs = [];
    private readonly SemaphoreSlim _kick = new(0, 1), _one = new(1);

    public Folder Of(long machine) => _now.GetValueOrDefault(machine) ?? Empty;
    public Prog? Find(long machine, string file) => Of(machine).List.FirstOrDefault(p => p.File == file);
    /// <summary>Looks at the folders now, not only at the next round.</summary>
    public void Kick() { if (_kick.CurrentCount == 0) try { _kick.Release(); } catch (SemaphoreFullException) { } }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        while (!stop.IsCancellationRequested)
        {
            try { await Look(stop); }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            catch (Exception e) { log.LogWarning(e, "The folders of the machines could not be read"); }   // whatever it is: the next round comes, and DETEL goes on
            try { await _kick.WaitAsync(TimeSpan.FromSeconds(8), stop); } catch (OperationCanceledException) { }
        }
    }

    public async Task Look(CancellationToken ct)
    {
        List<Machines.Machine> all;
        await using (var c = await ds.OpenConnectionAsync(ct)) all = await Machines.All(c);
        await _one.WaitAsync(ct);
        try
        {
            var changed = false;
            foreach (var id in _now.Keys.Where(k => all.All(m => m.Id != k)).ToList()) changed |= _now.TryRemove(id, out _);
            foreach (var m in all.Where(m => m.Kind != "bend"))
            {
                Folder f;
                try { f = m.Dir.Length == 0 ? new("noFolder", []) : await Task.Run(() => Scan(m), ct).WaitAsync(TimeSpan.FromSeconds(60), ct); }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    if (Of(m.Id).Error is null) log.LogWarning("The folder of {Machine} cannot be read: {Error}", m.Name, e.Message);
                    f = new("folderAway", Of(m.Id).List);   // a server that is away for a while: the list stays
                }
                var was = Of(m.Id);
                if (was.Error == f.Error && _now.ContainsKey(m.Id) && Same(was.List, f.List)) continue;
                _now[m.Id] = f;
                changed = true;
            }
            if (changed) live.Bump();
        }
        finally { _one.Release(); }
    }

    private static bool Same(IReadOnlyList<Prog> a, IReadOnlyList<Prog> b) =>
        a.Count == b.Count && a.Zip(b).All(x => x.First.File == x.Second.File && x.First.Hash == x.Second.Hash && x.First.At == x.Second.At && x.First.Times == x.Second.Times && x.First.Nest == x.Second.Nest && x.First.Gid == x.Second.Gid && x.First.One == x.Second.One && x.First.Half == x.Second.Half && (x.First.Turns ?? []).SequenceEqual(x.Second.Turns ?? []) && x.First.Parts.SequenceEqual(x.Second.Parts));

    // ---- a folder ------------------------------------------------------------------------------------------------
    public static HashSet<string> Extensions(string ext) => ext.Split([' ', ',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(x => "." + x.TrimStart('.', '*')).ToHashSet(StringComparer.OrdinalIgnoreCase);

    private Folder Scan(Machines.Machine m)
    {
        if (!Directory.Exists(m.Dir)) throw new IOException($"{m.Dir} is not there");
        var ext = Extensions(m.Ext);
        var files = new DirectoryInfo(m.Dir).EnumerateFiles("*", Flat).Where(f => ext.Contains(f.Extension) && !f.Name.StartsWith('.') && f.Length > 0).OrderByDescending(f => f.LastWriteTimeUtc).Take(Most).ToList();
        var jobs = JobFiles(m.JobDir.Length > 0 ? m.JobDir : m.Dir);
        var list = new List<Prog>(files.Count);
        // 19_1_R90 is no sheet of its own while 19_1 is there: it is the same sheet, turned
        var byName = new Dictionary<string, FileInfo>(StringComparer.OrdinalIgnoreCase);
        foreach (var f in files) byName.TryAdd(f.Name, f);
        var turned = new Dictionary<string, List<(FileInfo F, int Deg)>>(StringComparer.OrdinalIgnoreCase);
        foreach (var f in files)
            if (Turn.Of(Path.GetFileNameWithoutExtension(f.Name)) is { Deg: > 0 } t && byName.TryGetValue(t.Stem + f.Extension, out var of))
                if (turned.TryGetValue(of.Name, out var l)) l.Add((f, t.Deg)); else turned[of.Name] = [(f, t.Deg)];
        var second = turned.Values.SelectMany(l => l).Select(x => x.F.Name).ToHashSet();
        foreach (var f in files.Where(f => !second.Contains(f.Name)))
        {
            Read r;
            try { r = ReadOnce(f); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { continue; }   // still being written, or held open: at the next round
            var (stem, deg) = Turn.Of(Path.GetFileNameWithoutExtension(f.Name));   // turned, and the program it was made from is gone: its layout is not the one GNEZDO knows
            // one part of 21_1 belongs to job 21 too, but GNEZDO's job file says nothing of it, only the whole name of the part and its order
            var of = r.One ? Turn.OneOf(stem) : null;
            var half = Turn.HalfOf(stem, r.Top);
            var (job, no) = NameOf(of is null ? half?.Sheet ?? stem : byName.TryGetValue(of + f.Extension, out var whole) && Top(whole) is { } top && Turn.HalfOf(of, top) is { } h ? h.Sheet : of);
            var n = jobs.GetValueOrDefault(Key(job) + "|" + no);
            if (of is not null)
            {
                list.Add(new Prog(f.Name, job, no, f.LastWriteTimeUtc, f.Length, r.Hash, r.Mat.Length > 0 ? r.Mat : n?.Mat ?? "", r.T > 0 ? r.T : n?.T ?? 0, r.W, r.H, 1, false, [.. r.Parts.Select(p => Whole(p, n?.Parts))], null, Turns(f), of + f.Extension));
                continue;
            }
            if (half is { } two)
            {
                var other = byName.GetValueOrDefault(two.Other + f.Extension);
                list.Add(new Prog(f.Name, job, no, f.LastWriteTimeUtc, f.Length, r.Hash, r.Mat.Length > 0 ? r.Mat : n?.Mat ?? "", r.T > 0 ? r.T : n?.T ?? 0, r.W > 0 ? r.W : n?.W ?? 0, r.H > 0 ? r.H : n?.H ?? 0, n?.Times ?? 1, n is not null && deg == 0,
                    Shared(r.Parts, other is null ? null : PartsOf(other), n?.Parts, stem[^1] is 'A' or 'a'), n?.Gid, null, null, other?.Name ?? two.Other + f.Extension));
                continue;
            }
            list.Add(new Prog(f.Name, job, no, f.LastWriteTimeUtc, f.Length, r.Hash, r.Mat.Length > 0 ? r.Mat : n?.Mat ?? "", r.T > 0 ? r.T : n?.T ?? 0, r.W > 0 ? r.W : n?.W ?? 0, r.H > 0 ? r.H : n?.H ?? 0, n?.Times ?? 1, n is not null && deg == 0, n is { Parts.Count: > 0 } ? n.Parts : r.Parts, n?.Gid,
                Turns(f)));
        }
        return new Folder(null, list.OrderBy(p => p.File, StringComparer.OrdinalIgnoreCase).ToList());

        string? Top(FileInfo f) { try { return ReadOnce(f).Top; } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; } }
        IReadOnlyList<Piece>? PartsOf(FileInfo f) { try { return ReadOnce(f).Parts; } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; } }
        // what one of the two programs of a sheet makes. A part with cuts in both is done with the second one, and counts there only
        static IReadOnlyList<Piece> Shared(IReadOnlyList<Piece> mine, IReadOnlyList<Piece>? other, IReadOnlyList<Piece>? sheet, bool first)
        {
            var own = mine.Select(p => Whole(p, sheet)).ToList();
            if (other is null || sheet is not { Count: > 0 }) return own;
            var left = new Dictionary<string, int>();   // what the second one has, by the names as programs write them
            foreach (var p in first ? other : mine) left[Turn.InProgram(p.Name)] = left.GetValueOrDefault(Turn.InProgram(p.Name)) + p.N;
            List<Piece> a = [], b = [];
            foreach (var p in sheet)
            {
                var k = Turn.InProgram(p.Name);
                var n = Math.Min(p.N, left.GetValueOrDefault(k));
                if (n > 0) { left[k] -= n; b.Add(p with { N = n }); }
                if (p.N > n) a.Add(p with { N = p.N - n });
            }
            return left.Values.Any(n => n > 0) ? own : first ? a : b;   // parts the job file does not know: it is not of these programs
        }

        List<Turned>? Turns(FileInfo f) => turned.GetValueOrDefault(f.Name)?.Select(x => new Turned(x.Deg, x.F.Name, x.F.LastWriteTimeUtc, IsTurned(f, x.F, x.Deg))).OrderBy(x => x.Deg).ToList();
        // a name in a program is cut off after 24 characters; the order is taken only when it is the same for all parts with that name
        static Piece Whole(Piece p, IReadOnlyList<Piece>? of)
        {
            var k = Bend.Norm(p.Name);
            var l = (of ?? []).Where(x => Bend.Norm(x.Name) is var y && (y == k || p.Name.Length >= 20 && y.StartsWith(k, StringComparison.Ordinal))).ToList();
            return l.Count > 0 && l.TrueForAll(x => x.Name == l[0].Name) ? p with { Name = l[0].Name, Order = l.TrueForAll(x => x.Order == l[0].Order) ? l[0].Order : null } : p;
        }
    }

    [GeneratedRegex(@"^(?<j>.+?)[ _\-](?<n>\d{1,4})$")] private static partial Regex WithLine();
    [GeneratedRegex(@"^(?<j>.*\d)P(?<n>\d{1,4})$", RegexOptions.IgnoreCase)] private static partial Regex WithP();
    /// <summary>The job and the sheet's number a program's name says: 21_2, 0148P1. A name without a number is a job of one sheet.</summary>
    public static (string Job, int No) NameOf(string stem) =>
        (WithLine().Match(stem) is { Success: true } a ? a : WithP().Match(stem)) is { Success: true } m ? (m.Groups["j"].Value, int.Parse(m.Groups["n"].Value, CultureInfo.InvariantCulture)) : (stem, 1);
    /// <summary>Some controls allow only letters and digits in a name, so jobs are compared by those.</summary>
    private static string Key(string job) => string.Concat(job.Where(char.IsLetterOrDigit)).ToUpperInvariant();

    private readonly ConcurrentDictionary<string, bool> _turned = [];
    private bool IsTurned(FileInfo program, FileInfo turned, int deg)
    {
        var k = $"{program.FullName}|{program.Length}|{program.LastWriteTimeUtc.Ticks}|{turned.Name}|{turned.Length}|{turned.LastWriteTimeUtc.Ticks}";
        if (_turned.TryGetValue(k, out var had)) return had;
        if (_turned.Count > 5000) _turned.Clear();
        try { return _turned[k] = program.Length <= Biggest && turned.Length <= Biggest && Turn.Is(Encoding.Latin1.GetString(File.ReadAllBytes(turned.FullName)), Encoding.Latin1.GetString(File.ReadAllBytes(program.FullName)), deg); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }   // still being written: asked again
    }

    // ---- a program -----------------------------------------------------------------------------------------------
    private Read ReadOnce(FileInfo f)
    {
        if (_read.TryGetValue(f.FullName, out var had) && had.Size == f.Length && had.At == f.LastWriteTimeUtc) return had.R;
        var r = f.Length > Biggest ? new Read($"{f.Length}-{f.LastWriteTimeUtc.Ticks}", "", 0, 0, 0, []) : ReadText(File.ReadAllBytes(f.FullName));
        if (_read.Count > 20_000) _read.Clear();
        _read[f.FullName] = (f.Length, f.LastWriteTimeUtc, r);
        return r;
    }

    [GeneratedRegex(@"\(\s*MAT\s*=\s*([^*)]*?)\s*(?:\*\s*([\d.]+)\s*MM)?\s*\)", RegexOptions.IgnoreCase)] private static partial Regex Mat();
    [GeneratedRegex(@"^[ \t]*(?::|O(?=\d))(\d+)[^(\r\n]*(?:\(([^)\r\n]*)\))?", RegexOptions.IgnoreCase | RegexOptions.Multiline)] private static partial Regex Sub();
    [GeneratedRegex(@"\bG980\b[^\r\n]*?\bS(\d+)(?:[^\r\nX]*\bX\s*(-?[\d.]+))?(?:[^\r\nY]*\bY\s*(-?[\d.]+))?", RegexOptions.IgnoreCase)] private static partial Regex Placed();
    [GeneratedRegex(@"REMNANT|SKELET|SCRAP|OSTANEK", RegexOptions.IgnoreCase)] private static partial Regex Rest();
    private static double Number(string text, string name)
    {
        var i = text.IndexOf(name, StringComparison.Ordinal);
        if (i < 0) return 0;
        var e = i + name.Length;
        while (e < text.Length && (char.IsAsciiDigit(text[e]) || text[e] == '.')) e++;
        return double.TryParse(text.AsSpan(i + name.Length, e - i - name.Length), CultureInfo.InvariantCulture, out var v) ? v : 0;
    }

    private static Read ReadText(byte[] bytes)
    {
        var text = Text(bytes);
        var mat = Mat().Match(text);
        // the parts are subprograms with a name; each placement calls one. Marks and cuts of the same part are two calls at one place.
        var names = Sub().Matches(text).Skip(1).Where(m => m.Groups[2].Success).GroupBy(m => m.Groups[1].Value.TrimStart('0')).ToDictionary(g => g.Key, g => g.First().Groups[2].Value.Trim());
        var at = new HashSet<(string, string, string)>();
        foreach (Match p in Placed().Matches(text))
            if (names.TryGetValue(p.Groups[1].Value.TrimStart('0'), out var name) && name.Length > 0 && !Rest().IsMatch(name)) at.Add((name, p.Groups[2].Value, p.Groups[3].Value));
        return new Read(Convert.ToHexStringLower(SHA256.HashData(bytes))[..32], Texts.Plain(mat.Groups[1].Value).Trim(), mat.Groups[2].Success && double.TryParse(mat.Groups[2].Value, CultureInfo.InvariantCulture, out var t) ? t : Number(text, "#710="),
            Number(text, "#708="), Number(text, "#709="), at.GroupBy(x => x.Item1).Select(g => new Piece(Texts.Plain(g.Key), g.Count(), null)).ToList(), Turn.IsOne(text), text[..Math.Min(text.Length, 400)]);
    }

    /// <summary>Programs are plain text of an old kind: UTF-8 when it is valid, otherwise each byte a character.</summary>
    public static string Text(byte[] b) { try { return new UTF8Encoding(false, true).GetString(b); } catch (DecoderFallbackException) { return Encoding.Latin1.GetString(b); } }

    // ---- GNEZDO's job files --------------------------------------------------------------------------------------
    /// <summary>What GNEZDO's job files (…gnezdo-job.json) say about each sheet: job | number. The newest file of a job counts.</summary>
    private Dictionary<string, JobSheet> JobFiles(string dir)
    {
        var res = new Dictionary<string, JobSheet>();
        if (!Directory.Exists(dir)) return res;
        foreach (var f in new DirectoryInfo(dir).EnumerateFiles("*.gnezdo-job.json", Flat).OrderByDescending(f => f.LastWriteTimeUtc).Take(Most))
        {
            if (!_jobs.TryGetValue(f.FullName, out var had) || had.Size != f.Length || had.At != f.LastWriteTimeUtc)
            {
                var l = new List<JobSheet>();
                try { if (f.Length <= BiggestJob) { using var s = f.OpenRead(); using var j = JsonDocument.Parse(s); l = Sheets(f.FullName, j.RootElement); } }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { continue; }
                catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or FormatException) { log.LogWarning("The job file {File} cannot be read: {Error}", f.Name, e.Message); }
                if (_jobs.Count > 20_000) _jobs.Clear();
                _jobs[f.FullName] = had = (f.Length, f.LastWriteTimeUtc, l);
            }
            foreach (var s in had.S) res.TryAdd(s.JobKey + "|" + s.No, s);
        }
        return res;
    }

    private static JsonElement? Get(JsonElement? e, string n) => e is { ValueKind: JsonValueKind.Object } o && o.TryGetProperty(n, out var v) && v.ValueKind != JsonValueKind.Null ? v : null;
    private static string S(JsonElement? e) => e is { ValueKind: JsonValueKind.String } s ? Texts.Of(s).Trim() : "";
    private static double D(JsonElement? e) => e is { ValueKind: JsonValueKind.Number } n && n.TryGetDouble(out var d) && double.IsFinite(d) ? d : 0;
    private static IEnumerable<JsonElement> L(JsonElement? e) => e is { ValueKind: JsonValueKind.Array } a ? a.EnumerateArray() : [];

    /// <summary>The sheets of the solution that was chosen in GNEZDO.</summary>
    private static List<JsonElement> Nested(JsonElement root)
    {
        var nest = Get(root, "nest");
        var result = Get(nest, "result");
        if (result is null && L(Get(nest, "solutions")).ToList() is { Count: > 0 } all)
        {
            var chosen = S(Get(nest, "selected"));
            result = Get(all.Find(s => S(Get(s, "id")) == chosen) is { ValueKind: JsonValueKind.Object } x ? x : all[^1], "result");
        }
        return L(Get(result, "sheets") ?? Get(nest, "sheets")).ToList();
    }

    private static List<JobSheet> Sheets(string path, JsonElement root)
    {
        var parts = new Dictionary<string, (string Name, string? Order)>();
        foreach (var p in L(Get(root, "parts")).Select(x => Get(x, "part")))
            parts[S(Get(p, "id"))] = (Texts.Plain(S(Get(p, "name"))), S(Get(p, "project")) is { Length: > 0 } o ? o : null);
        var job = Key(S(Get(root, "name")));
        var gid = S(Get(root, "id")) is { Length: > 0 and <= 20 } g ? g : null;
        return Nested(root).Select((s, i) => new JobSheet(path, job, i + 1, S(Get(s, "material")), D(Get(s, "thicknessMm")), D(Get(s, "lengthMm")), D(Get(s, "widthMm")), Math.Clamp((int)D(Get(s, "cutNumber")), 1, 10_000),
            L(Get(s, "parts")).Select(p => S(Get(p, "partId"))).Where(parts.ContainsKey).GroupBy(id => parts[id]).Select(g => new Piece(g.Key.Name, g.Count(), g.Key.Order)).ToList(), gid)).ToList();
    }

    /// <summary>The layout of one sheet as GNEZDO made it: the outlines of its parts and where each stands. Null when no job file knows it.</summary>
    private object? Layout(string job, int no, string dir)
    {
        if (JobFiles(dir).GetValueOrDefault(Key(job) + "|" + no) is not { } s) return null;
        using var f = File.OpenRead(s.Path);
        using var j = JsonDocument.Parse(f);
        var sheet = Nested(j.RootElement).ElementAtOrDefault(no - 1);
        var used = L(Get(sheet, "parts")).Select(p => S(Get(p, "partId"))).ToHashSet();
        return new
        {
            w = s.W, h = s.H,
            parts = L(Get(j.RootElement, "parts")).Select(x => Get(x, "part")).Where(p => used.Contains(S(Get(p, "id")))).ToDictionary(p => S(Get(p, "id")), p => new { name = Texts.Plain(S(Get(p, "name"))), order = S(Get(p, "project")), w = D(Get(p, "widthMm")), h = D(Get(p, "heightMm")), area = D(Get(p, "areaMm2")), path = S(Get(p, "outlinePath")) }),
            at = L(Get(sheet, "parts")).Select(p => new { id = S(Get(p, "partId")), x = D(Get(p, "x")), y = D(Get(p, "y")), a = D(Get(p, "angle")), m = Get(p, "mirror") is { ValueKind: JsonValueKind.True } }).ToList(),
        };
    }

    /// <summary>A program as it lies in the folder, each byte a character, so that it can be written again unchanged.</summary>
    public async Task<string> Raw(Machines.Machine m, Prog p, CancellationToken ct)
    {
        if (p.Size > Biggest) throw new Refused("programBig");
        try { return Encoding.Latin1.GetString(await File.ReadAllBytesAsync(Path.Combine(m.Dir, p.File), ct)); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw new Refused("programGone", null, 404); }
    }

    /// <summary>A program's text and, when known, its layout. Only a file that is in the machine's list can be opened. deg: not 0: the program turned, when there is one.</summary>
    public async Task<object> Open(Machines.Machine m, string? file, int deg, CancellationToken ct)
    {
        var p = Find(m.Id, file ?? "") ?? throw new Refused("programGone", null, 404);
        if (deg != 0) return p.Turns?.FirstOrDefault(t => t.Deg == deg) is { } t ? new { text = Text(Encoding.Latin1.GetBytes(await Raw(m, p with { File = t.File }, ct))), nest = (object?)null } : throw new Refused("programGone", null, 404);
        if (p.Size > Biggest) throw new Refused("programBig");
        try
        {
            var text = Text(await File.ReadAllBytesAsync(Path.Combine(m.Dir, p.File), ct));
            object? nest = null;
            await _one.WaitAsync(ct);
            try { nest = p.Nest ? await Task.Run(() => Layout(p.Job, p.No, m.JobDir.Length > 0 ? m.JobDir : m.Dir), ct) : null; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { log.LogWarning("The layout of {File} cannot be read: {Error}", p.File, e.Message); }
            finally { _one.Release(); }
            return new { text, nest };
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw new Refused("programGone", null, 404); }
    }
}
