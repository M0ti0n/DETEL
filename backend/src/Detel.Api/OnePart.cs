using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Npgsql;

namespace Detel.Api;

/// <summary>
/// One part of a laser program as a program of its own, at 0,0: to cut a bad part again without the whole sheet. Only the part's placements (its marking
/// and its cutting) and the subprograms they call are kept; the cuts stay as they were programmed, leads included. Everything the part cuts lies at 0,0 or
/// right of it and above, and the sheet in the program is as large as the part needs, as if it had been nested on a plate of that size.
/// The new file lies beside the original (21_1_K3.CNC: the part with number 3 on the sheet), which is never changed.
/// </summary>
public static partial class Turn
{
    [GeneratedRegex(@"^(?<b>.+)_K\d{1,4}(?:-\d{1,2})?$", RegexOptions.IgnoreCase)] private static partial Regex OneName();
    private const string OneMark = "(ONE PART OF ";
    /// <summary>The program 21_1_K3 was made from: 21_1. Null: no such name. Only a program that says so itself (IsOne) is one.</summary>
    public static string? OneOf(string stem) => OneName().Match(stem) is { Success: true } m ? m.Groups["b"].Value : null;
    public static bool IsOne(string text) => text.IndexOf(OneMark, 0, Math.Min(text.Length, 600), StringComparison.Ordinal) >= 0;

    /// <summary>GNEZDO writes a pre-pierced sheet with parts cut first by hand as two programs, 21_1A and 21_1B, and says so under the name.</summary>
    [GeneratedRegex(@"^\s*\(.*\b[12] OF 2\b.*\)\s*$", RegexOptions.IgnoreCase)] private static partial Regex Half();
    [GeneratedRegex(@"^(?<b>.*\d)(?<h>[AB])$", RegexOptions.IgnoreCase)] private static partial Regex HalfName();
    /// <summary>The other program of the same sheet: 21_1A for 21_1B. Null: no such name.</summary>
    private static string? OtherHalf(string stem) => HalfName().Match(stem) is { Success: true } m ? m.Groups["b"].Value + m.Groups["h"].Value switch { "A" => "B", "B" => "A", "a" => "b", _ => "a" } : null;
    /// <summary>A program that is half of a sheet: the sheet's own name (21_1) and the other program's (21_1B for 21_1A). Null: it is a whole sheet. The name alone does not say it.</summary>
    public static (string Sheet, string Other)? HalfOf(string stem, string text)
    {
        if (OtherHalf(stem) is not { } other) return null;
        var i = 0;   // the lines before the first move: %, the name, the note
        for (var n = 0; n < 4 && i < text.Length; n++)
        {
            var e = text.IndexOfAny(['\r', '\n'], i); if (e < 0) e = text.Length;
            if (Half().IsMatch(text[i..e])) return (stem[..^1], other);
            i = e; while (i < text.Length && text[i] is '\r' or '\n') i++;
        }
        return null;
    }
    private static bool Inside((double X, double Y)[] l, double x, double y)
    {
        var o = false;
        for (int i = 0, j = l.Length - 1; i < l.Length; j = i++) if (l[i].Y > y != l[j].Y > y && x < (l[j].X - l[i].X) * (y - l[i].Y) / (l[j].Y - l[i].Y) + l[i].X) o = !o;
        return o;
    }
    /// <summary>Are these cuts of one and the same piece? Holes and marks start inside of its outline. Two pieces with the same name can have boxes that overlap.</summary>
    private static bool OnePiece(Place a, Place b)
    {
        static (double X, double Y)[] Big(Place p) => p.Cuts.MaxBy(c => (c.P.Max(q => q.X) - c.P.Min(q => q.X)) * (c.P.Max(q => q.Y) - c.P.Min(q => q.Y))).P;
        (double X, double Y)[] x = Big(a), y = Big(b);
        return b.Cuts.Exists(c => Inside(x, c.P[0].X, c.P[0].Y)) || a.Cuts.Exists(c => Inside(y, c.P[0].X, c.P[0].Y));
    }

    /// <summary>A comment as the control reads it, by GNEZDO's rules.</summary>
    private static string Comment(string s, int most) { var t = Spaces().Replace(Odd().Replace(s, " "), " ").Trim().ToUpperInvariant(); return (t.Length > most ? t[..most] : t).Trim(); }
    /// <summary>A part's name as a program has it: capitals, at most 24 characters.</summary>
    public static string InProgram(string name) => Bend.Norm(Comment(name, 24));
    [GeneratedRegex(@"[()%:;]")] private static partial Regex Odd();
    [GeneratedRegex(@"\s+")] private static partial Regex Spaces();

    /// <summary>The number the part has on the sheet, its name in the program, the new program by the name it gets, and which placements it is made of.</summary>
    private sealed record One(int No, string Name, Func<string, string> Text, HashSet<int> Nos);

    /// <summary>no: which placement (G980) of the program, counted from 1: one that belongs to the part. deg: turned so, counterclockwise. tableW, tableH: what the machine takes; 0: no limit.</summary>
    /// <param name="other">The other program of the same sheet, when it was written as two.</param>
    private static One Only(string text, NcFormat f, string from, int no, int deg, double tableW, double tableH, (string Name, string Text)? other = null)
    {
        var lines = Lines(text);
        var rd = new Reader(lines, f) { Keep = true }; rd.Read();
        var subs = rd.Places.Where(p => p.Sub).ToList();
        if (subs.Count == 0) throw new Refused("oneNoParts");
        if (no < 1 || no > subs.Count || subs[no - 1] is not { Rest: false, Any: true } pick) throw new Refused("oneNothing");
        if (pick.Deep || rd.Places.Exists(p => p.Any && !p.Sub)) throw new Refused("oneMoves");   // cut outside of the placements: whose it is is not known
        // a part's marking and its cutting are two placements at the same corner; holes cut first over the whole sheet are one more
        var mine = subs.FindAll(p => !p.Deep && p.Any && p.Name == pick.Name && Math.Abs(p.X - pick.X) < 0.002 && Math.Abs(p.Y - pick.Y) < 0.002 && Math.Abs(p.R - pick.R) < 0.002);
        double x0 = mine.Min(p => p.A0), y0 = mine.Min(p => p.B0), x1 = mine.Max(p => p.A1), y1 = mine.Max(p => p.B1);
        // a border or holes cut together with other parts: alone, this part would not be whole
        if (f.IsShared(pick.Name) || subs.Exists(p => p.Any && f.IsShared(p.Name) && p.X0 < x1 - 0.5 && p.X1 > x0 + 0.5 && p.Y0 < y1 - 0.5 && p.Y1 > y0 + 0.5)) throw new Refused("oneShared");
        List<Place> second = [];
        if (other is { } z) { var r2 = new Reader(Lines(z.Text), f) { Keep = true }; r2.Read(); second = r2.Places.FindAll(p => p.Any && !p.Rest); }
        if (second.Exists(p => p.Name == pick.Name && mine.Exists(q => OnePiece(q, p)))) throw new Refused("oneSplit", new { a = from, b = other!.Value.Name });
        double bw = x1 - x0, bh = y1 - y0, w = Math.Ceiling(Math.Round(deg % 180 == 0 ? bw : bh, 3)), h = Math.Ceiling(Math.Round(deg % 180 == 0 ? bh : bw, 3));
        if (deg % 180 != 0 && (tableW > 0 && w > tableW || tableH > 0 && h > tableH)) throw new Refused("turnNoFit", new { w = F(w), h = F(h), sw = F(tableW > 0 ? tableW : w), sh = F(tableH > 0 ? tableH : h) });
        (double X, double Y) To(double x, double y) => deg switch { 90 => (bh - y, x), 180 => (bw - x, bh - y), 270 => (y, bw - x), _ => (x, y) };

        // what the kept lines call
        var main = rd.Progs[0];
        var needed = new HashSet<Prog>();
        void Need(double? v) { if (v is { } n && rd.Progs.Find(q => q.No == (int)n) is { } q && q != main && needed.Add(q)) Calls(q); }
        void Calls(Prog q) { for (var i = q.From; i < q.To; i++) if (Words(lines[i].Text, false) is { } u) { if (Has(u, 'M', 98) || Has(u, 'G', 65)) Need(Get(u, 'P')); if (Has(u, 'G', f.PlaceG)) Need(Get(u, f.PlaceSub)); } }
        for (var i = main.From; i < main.To; i++) if (Words(lines[i].Text, false) is { } u && !Has(u, 'G', f.PlaceG) && (Has(u, 'M', 98) || Has(u, 'G', 65))) Need(Get(u, 'P'));
        foreach (var p in mine) Need(Get(Words(lines[p.Line].Text, false)!, f.PlaceSub));

        // a part that began in the hole another part had pierced (a common pierce) has to pierce for itself now
        var ours = new List<(double X, double Y)>(); var swap = new HashSet<int>();
        var theirs = subs.Concat(second).Where(p => !mine.Contains(p)).SelectMany(p => p.Cuts).Select(c => c.P[0]).ToList();
        foreach (var c in mine.SelectMany(p => p.Cuts))
        {
            bool Same((double X, double Y) q) => Math.Abs(q.X - c.P[0].X) < 0.02 && Math.Abs(q.Y - c.P[0].Y) < 0.02;
            if (f.Quick(c.Code) && !ours.Exists(Same) && theirs.Exists(Same)) swap.Add(c.Line);
            ours.Add(c.P[0]);
        }

        // the first fast move can go round other parts of the sheet, which are not there any more
        var gone = new HashSet<int>(); var changed = new Dictionary<int, string>();
        foreach (var p in mine)
            if (rd.Progs.Find(q => q.No == (int)Get(Words(lines[p.Line].Text, false)!, f.PlaceSub)!) is { } q) Rapids(q, p);
        void Rapids(Prog q, Place p)
        {
            double x = 0, y = 0, cos = Math.Cos(p.R * Math.PI / 180), sin = Math.Sin(p.R * Math.PI / 180); var g = -1; var first = true; var l = new List<(int I, List<Word> W, double X, double Y)>();
            for (var i = q.From; i < q.To; i++)
            {
                if (Words(lines[i].Text, false) is not { Count: > 0 } u) continue;
                if (Has(u, 'G', 91)) return;
                foreach (var v in u) if (v.L == 'G' && v.V is 0 or 1 or 2 or 3) g = (int)v.V;
                var moves = Get(u, 'P') is null && (Get(u, 'X') ?? Get(u, 'Y')) is not null;
                if (moves) { x = Get(u, 'X') ?? x; y = Get(u, 'Y') ?? y; }
                if (moves && g == 0) { l.Add((i, u, x, y)); continue; }
                if (l.Count == 0) continue;
                if (l.Count > 1 && l.SkipLast(1).Any(m => Out(p.X + m.X * cos - m.Y * sin, p.Y + m.X * sin + m.Y * cos)))
                {
                    if (!first) throw new Refused("oneRapid");
                    changed[l[0].I] = Put(lines[l[0].I].Text, l[0].W, "XY", $"X{F(l[^1].X)} Y{F(l[^1].Y)}");
                    foreach (var m in l.Skip(1)) gone.Add(m.I);
                }
                l.Clear(); first = false;
            }
        }
        bool Out(double a, double b) => a < x0 - 0.01 || a > x1 + 0.01 || b < y0 - 0.01 || b > y1 + 0.01;

        // the placements get the numbers of the first ones: a restart counts them from 1 (#530)
        var numbers = subs.Select(p => Words(lines[p.Line].Text, false)!.FirstOrDefault(q => q.L == 'N')).Select((q, i) => q.L == 'N' ? lines[subs[i].Line].Text[q.S..q.E] : null).ToList();
        var at = subs.ToLookup(p => p.Line);
        var marks = f.PlaceMark is not { } pm || mine.Exists(p => Get(Words(lines[p.Line].Text, false)!, pm.L) == pm.V);
        var known = rd.W > 0 && rd.H > 0;
        string Make(string name)
        {
            var o = new StringBuilder(); var k = -1; var put = 0;
            for (var i = 0; i < lines.Count; i++)
            {
                var (s, end) = lines[i];
                var head = k + 1 < rd.Progs.Count && rd.Progs[k + 1].From == i + 1;
                if (head) k++;
                if (k > 0 && !needed.Contains(rd.Progs[k]) && !s.TrimStart().StartsWith('%')) continue;
                if (k > 0) { if (!gone.Contains(i)) o.Append(swap.Contains(i) && Words(s, false)!.Find(q => q.L == 'P') is { L: 'P' } q ? $"{s[..q.S]}P{f.C.On!.Pierce}{s[q.E..]}" : changed.GetValueOrDefault(i, s)).Append(end); continue; }
                if (i == main.From && Half().IsMatch(s)) continue;   // "1 of 2, then ..." is not true of this one
                if (head)
                {
                    int a = s.IndexOf('('), b = a < 0 ? -1 : s.IndexOf(')', a);
                    o.Append(b > a ? s[..(a + 1)] + Comment(name, 24) + s[b..] : s).Append(end).Append(OneMark).Append(Comment(from, 24)).Append(" NO ").Append(mine.Max(subs.IndexOf) + 1).Append(')').Append(end);
                    continue;
                }
                if (at[i].FirstOrDefault() is { } place)
                {
                    if (!mine.Contains(place)) continue;
                    if (Words(s, true) is not { Count: > 0 } u) throw new Refused("oneMoves");   // a placement with variables: not known where it goes
                    var (a, b) = To(place.X - x0, place.Y - y0);
                    var line = deg == 0 ? Put(s, u, "XY", $"X{F(a)} Y{F(b)}") : Put(s, u, $"XY{f.PlaceTurn}", $"X{F(a)} Y{F(b)} {f.PlaceTurn}{F(((place.R + deg) % 360 + 360) % 360)}");
                    if (numbers[put] is { } n && Words(line, true) is { } v && v.Exists(q => q.L == 'N')) line = Put(line, v, "N", n);
                    put++;
                    o.Append(line).Append(end);
                    continue;
                }
                var word = Words(s, true);
                if (known && Header(s, rd.W, w, h, f) is { } size) o.Append(size);
                else if (word is { Count: > 0 } && known && Has(word, 'G', f.SheetG) && Get(word, 'A') is not null && Get(word, 'B') is not null) o.Append(Put(s, word, "AB", $"A{F(w)} B{F(h)}"));
                else if (word is { Count: > 0 } && k == 0 && (Get(word, 'X') ?? Get(word, 'Y')) is not null && !Has(word, 'G', f.SheetG) && !Has(word, 'G', 65) && Get(word, 'P') is null) throw new Refused("oneMoves");
                else if (word is null && k == 0 && f.MovesBy.IsMatch(s)) throw new Refused("oneMoves");
                else if (!marks && f.Tracing?.IsMatch(s) == true) o.Append(s.Replace($"{f.C.MarkingCycle}=1", $"{f.C.MarkingCycle}=0", StringComparison.Ordinal));   // nothing is marked in this one
                else o.Append(s);
                o.Append(end);
            }
            return o.ToString();
        }
        return new(mine.Max(subs.IndexOf) + 1, pick.Name, Make, [.. mine.Select(p => subs.IndexOf(p))]);
    }

    // ---- the web app's calls -------------------------------------------------------------------------------------
    public record SaveOne(long Machine, string? File, int No, int Deg, bool Replace);

    /// <summary>The program and the name it gets: one that was begun or cut already keeps its name, and the next one is 21_1_K3-2.</summary>
    private static async Task<(Machines.Machine M, Programs.Prog P, string Name, string Part, string Text)> OneProgram(NpgsqlConnection c, Programs programs, long machine, string? file, int no, int deg, CancellationToken ct)
    {
        if (deg is not (0 or 90 or 180 or 270)) throw new Refused("badRequest");
        var m = await Machines.One(c, machine);
        if (!m.Nc.CanOne) throw new Refused("oneLaser");
        var p = programs.Find(machine, file ?? "") ?? throw new Refused("programGone", null, 404);
        string stem = Path.GetFileNameWithoutExtension(p.File), ext = Path.GetExtension(p.File);
        if (p.One is not null) throw new Refused("oneIs");
        if (Of(stem).Deg != 0) throw new Refused("turnTurned");
        var half = p.Half is { } h && programs.Find(machine, h) is { } hp ? (Path.GetFileNameWithoutExtension(h), await programs.Raw(m, hp, ct)) : ((string, string)?)null;
        var raw = await programs.Raw(m, p, ct);
        var one = Only(raw, m.Nc, stem, no, deg, m.TableW, m.TableH, half);
        var used = (await c.Rows("SELECT file FROM sheet WHERE machine_id = $1 AND (state IN ('run', 'cut') OR done > 0 OR run_s > 0 OR step IS NOT NULL)", r => r.GetString(0), machine)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        for (var i = 1; i < 100; i++)
        {
            var name = $"{stem}_K{one.No}{(i > 1 ? $"-{i}" : "")}";
            if (used.Contains(name + ext)) continue;
            var text = one.Text(name);
            Verify(raw, text, m.Nc, deg, one.Nos, true);
            return (m, p, name + ext, one.Name, text);
        }
        throw new Refused("oneMany");
    }

    private static void MapOne(WebApplication app)
    {
        app.MapGet("/api/one", async (long machine, string? file, int no, int deg, NpgsqlDataSource ds, Programs programs, CancellationToken ct) =>
        {
            await using var c = await ds.OpenConnectionAsync(ct);
            var r = await OneProgram(c, programs, machine, file, no, deg, ct);
            return Results.Ok(new { file = r.Name, text = Programs.Text(Encoding.Latin1.GetBytes(r.Text)) });
        });
        app.MapPost("/api/one", async (SaveOne s, HttpContext x, NpgsqlDataSource ds, Programs programs, ILoggerFactory lf, CancellationToken ct) =>
        {
            if (!x.CanRun()) throw new Refused("viewOnly", null, 403);
            await using var c = await ds.OpenConnectionAsync(ct);
            if (!(await Machines.One(c, s.Machine)).For(x.Who(), x.IsAdmin())) throw new Refused("notYourMachine", null, 403);
            await programs.Look(ct);   // the program as it is now, not as it was some seconds ago
            var r = await OneProgram(c, programs, s.Machine, s.File, s.No, s.Deg, ct);
            await Store(r.M, r.Name, r.Text, s.Replace, lf.CreateLogger("Detel.Turn"), x.User.Identity?.Name, ct);
            await c.Exec("INSERT INTO event (user_id, user_name, act, machine_id, args, undoable) VALUES ($1, $2, 'sheet.one', $3, $4, false)", x.Who().Id, x.Who().Name, r.M.Id, Json.Of(new { sheet = Path.GetFileNameWithoutExtension(r.P.File), part = Texts.Plain(r.Part), file = r.Name }));
            await programs.Look(ct);
            return Results.Ok(new { file = r.Name });
        });
    }
}
