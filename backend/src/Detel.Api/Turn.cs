using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Npgsql;

namespace Detel.Api;

/// <summary>
/// A laser program turned by 90 degrees counterclockwise, to fit a part or a small nest to the remnant on the table. The method is that of
/// GNEZDO's NC View (tools/ncview: ncparse.c, ncrotate.c); change both. Only the placements of the parts change (G980 S X Y R: new X and Y,
/// R plus 90), so each part is cut exactly as it was programmed, leads included. The remnant cut is left out, the nest keeps its corner, and
/// the sheet turns with it, as far as the table goes.
/// This and a program of one part (OnePart.cs) are the only things DETEL ever writes into a machine's folder: a new file beside the program (19_1_R90.CNC),
/// calculated here and never sent by a tablet.
/// </summary>
public static partial class Turn
{
    [GeneratedRegex(@"^(?<b>.+)_R(?<d>90|180|270)$", RegexOptions.IgnoreCase)] private static partial Regex Name();
    /// <summary>19_1_R90 is 19_1 turned by 90; anything else is turned by 0.</summary>
    public static (string Stem, int Deg) Of(string stem) => Name().Match(stem) is { Success: true } m ? (m.Groups["b"].Value, int.Parse(m.Groups["d"].Value, CultureInfo.InvariantCulture)) : (stem, 0);
    public static string FileOf(string file, int deg) => $"{Path.GetFileNameWithoutExtension(file)}_R{deg}{Path.GetExtension(file)}";

    // ---- reading: where each part lies ---------------------------------------------------------------------------
    private readonly record struct Word(char L, double V, int S, int E);
    /// <summary>One placement of a part's subprogram, with its box on the sheet.</summary>
    private sealed class Place { public string Name = ""; public int Line; public bool Sub, Rest, Any, Deep; public double X, Y, R, X0 = 1e30, Y0 = 1e30, X1 = -1e30, Y1 = -1e30;
        /// <summary>The same box with the outermost points of each arc. Turning uses the one above, as GNEZDO does: both have to give the same program.</summary>
        public double A0 = 1e30, B0 = 1e30, A1 = -1e30, B1 = -1e30;
        /// <summary>Its cuts, when the reader keeps them: the line with the pierce, its code (0: only the beam), and the points on the sheet from the pierce on.</summary>
        public readonly List<(int Line, int Code, (double X, double Y)[] P)> Cuts = []; }
    private sealed record Prog(int No, string Name, int From) { public int To { get; set; } }

    /// <summary>The lines with their ends, so that the new program has the same ones.</summary>
    private static List<(string Text, string End)> Lines(string s)
    {
        var l = new List<(string, string)>();
        for (var i = 0; i < s.Length;)
        {
            var e = i;
            while (e < s.Length && s[e] is not ('\n' or '\r')) e++;
            var n = e < s.Length ? s[e] == '\r' && e + 1 < s.Length && s[e + 1] == '\n' ? 2 : 1 : 0;
            l.Add((s[i..e], s.Substring(e, n)));
            i = e + n;
        }
        return l;
    }

    private static bool Letter(char c) => char.IsAsciiLetter(c);
    private static double Num(string s, ref int i)
    {
        var a = i;
        if (i < s.Length && s[i] is '+' or '-') i++;
        while (i < s.Length && (char.IsAsciiDigit(s[i]) || s[i] == '.')) i++;
        return double.TryParse(s.AsSpan(a, i - a), NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var v) ? v : 0;
    }

    /// <summary>The words of a line: a letter and its number. Null: a line with variables or program flow, whose moves are not known.</summary>
    private static List<Word>? Words(string s, bool strict)
    {
        var l = new List<Word>();
        for (var i = 0; i < s.Length;)
        {
            var c = s[i];
            if (c == '(') { while (i < s.Length && s[i] != ')') i++; i++; continue; }
            if (c == ';') break;
            if (c == '=' || strict && c is '#' or '[') return null;
            if (!Letter(c)) { i++; continue; }
            var u = s.AsSpan(i);
            if (u.StartsWith("IF[", StringComparison.OrdinalIgnoreCase) || u.StartsWith("IF [", StringComparison.OrdinalIgnoreCase) || u.StartsWith("GOTO", StringComparison.OrdinalIgnoreCase) || u.StartsWith("WHILE", StringComparison.OrdinalIgnoreCase)) return null;
            var at = i++;
            if (i < s.Length && s[i] is '#' or '[') { if (strict) return null; while (i < s.Length && !char.IsWhiteSpace(s[i]) && !Letter(s[i])) i++; continue; }
            var from = i;
            while (from < s.Length && s[from] == ' ' && !strict) from++;
            var to = from;
            if (to < s.Length && s[to] is '+' or '-') to++;
            if (to >= s.Length || !(char.IsAsciiDigit(s[to]) || s[to] == '.')) continue;
            i = from;
            l.Add(new(char.ToUpperInvariant(c), Num(s, ref i), at, i));
        }
        return l;
    }
    private static double? Get(List<Word> w, char l) { foreach (var x in w) if (x.L == l) return x.V; return null; }
    private static bool HasOf(List<Word> w, int[]? m) { foreach (var n in m ?? []) if (Has(w, 'M', n)) return true; return false; }
    private static bool Has(List<Word> w, char l, double v) { foreach (var x in w) if (x.L == l && Math.Abs(x.V - v) < 1e-6) return true; return false; }

    [GeneratedRegex(@"^\s*(?::|[Oo](?=\d))\s*(\d+)")] private static partial Regex Start();

    private sealed class Reader(List<(string Text, string End)> lines, NcFormat f)
    {
        public readonly List<Prog> Progs = [];
        public readonly List<Place> Places = [];
        public double W, H;
        public bool Keep;

        public void Read()
        {
            for (var i = 0; i < lines.Count; i++)
                if (Start().Match(lines[i].Text) is { Success: true } m && int.TryParse(m.Groups[1].Value, CultureInfo.InvariantCulture, out var no))
                {
                    var s = lines[i].Text;
                    int o = s.IndexOf('('), c = o < 0 ? -1 : s.IndexOf(')', o);
                    if (Progs.Count > 0) Progs[^1].To = i;
                    Progs.Add(new(no, c > 0 ? s[(o + 1)..c] : "", i + 1) { To = lines.Count });
                }
            W = Head(f.C.Size?.X); H = Head(f.C.Size?.Y);
            if (W == 0 || H == 0)
                foreach (var (s, _) in lines) if (Words(s, false) is { } w && Has(w, 'G', f.SheetG) && Get(w, 'A') is { } a && Get(w, 'B') is { } b) { W = a; H = b; break; }
            Run(Progs.Count > 0 ? Progs[0] : new Prog(0, "", 0) { To = lines.Count }, 0, 0, 1, 0, null, 0);
        }
        private double Head(string? key)
        {
            if (key is null) return 0;
            foreach (var (s, _) in lines) if (s.IndexOf(key, StringComparison.Ordinal) is >= 0 and var i) { i += key.Length; return Num(s, ref i); }
            return 0;
        }

        private void Run(Prog pg, double tx, double ty, double cos, double sin, Place? at, int depth)
        {
            double x = 0, y = 0; int g = 0, drawn = 0; bool inc = false, on = false, path = false; int pierce = -1, code = 0;
            Place? place = at;
            var points = new List<(double X, double Y)>(); var edges = new List<(double X, double Y)>();
            void Point(double a, double b) { points.Add((tx + a * cos - b * sin, ty + a * sin + b * cos)); drawn++; }
            void Begin() { path = true; drawn = 0; points.Clear(); edges.Clear(); if (at is null) { place = new Place { Line = -1 }; } Point(x, y); }
            // a path of one point is no cut
            void End()
            {
                if (path && drawn > 1 && place is { } p)
                {
                    if (at is null && !p.Any) Places.Add(p);
                    p.Any = true;
                    if (Keep) p.Cuts.Add((pierce, code, [.. points]));
                    foreach (var (a, b) in points) { p.X0 = Math.Min(p.X0, a); p.Y0 = Math.Min(p.Y0, b); p.X1 = Math.Max(p.X1, a); p.Y1 = Math.Max(p.Y1, b); }
                    foreach (var (a, b) in points.Concat(edges)) { p.A0 = Math.Min(p.A0, a); p.B0 = Math.Min(p.B0, b); p.A1 = Math.Max(p.A1, a); p.B1 = Math.Max(p.B1, b); }
                }
                path = false;
            }
            for (var i = pg.From; i < pg.To; i++)
            {
                if (Words(lines[i].Text, false) is not { Count: > 0 } w) continue;
                if (Has(w, 'G', f.PlaceG) && Get(w, f.PlaceSub) is { } sub)
                {
                    if (Progs.Find(q => q.No == (int)sub) is { } to && depth < 4)
                    {
                        double px = Get(w, 'X') ?? 0, py = Get(w, 'Y') ?? 0, r = Get(w, f.PlaceTurn) ?? 0;
                        var p = new Place { Line = i, Sub = true, X = px, Y = py, R = r, Rest = f.IsRest(to.Name), Deep = depth > 0, Name = to.Name };
                        Places.Add(p);
                        Run(to, px, py, Math.Cos(r * Math.PI / 180), Math.Sin(r * Math.PI / 180), p, depth + 1);
                    }
                    continue;
                }
                var pv = Get(w, 'P'); bool m98 = Has(w, 'M', 98) && pv is not null, g65 = Has(w, 'G', 65) && pv is not null;
                if (m98)
                {
                    if (Progs.Find(q => q.No == (int)pv!) is { } to && to != pg && depth < 4)
                    {
                        if (at is not null) { Run(to, tx, ty, cos, sin, at, depth + 1); continue; }
                        var p = new Place { Line = -1, Rest = f.IsRest(to.Name) };
                        Places.Add(p);
                        Run(to, tx, ty, 1, 0, p, depth + 1);
                        continue;
                    }
                    if (f.On(pv!.Value)) { End(); on = true; pierce = i; code = (int)pv.Value; Begin(); }
                }
                if (g65 && (int)pv! == f.C.Off) { End(); on = false; continue; }
                if (HasOf(w, f.C.Beam?.On)) { End(); on = true; pierce = i; code = 0; Begin(); }
                if (HasOf(w, f.C.Beam?.Off)) { End(); on = false; }
                if (Has(w, 'G', 90)) inc = false;
                if (Has(w, 'G', 91)) inc = true;
                foreach (var q in w) if (q.L == 'G' && q.V is 0 or 1 or 2 or 3) g = (int)q.V;
                double? gx = Get(w, 'X'), gy = Get(w, 'Y');
                if (gx is null && gy is null) continue;
                double nx = gx is { } a ? inc ? x + a : a : x, ny = gy is { } b ? inc ? y + b : b : y;
                if (g65 || m98) { x = nx; y = ny; continue; }
                if (g == 0)
                {
                    if (path) End();
                    x = nx; y = ny;
                    if (on) Begin();
                    continue;
                }
                if (!on) { x = nx; y = ny; continue; }
                if (!path) Begin();
                double? I = Get(w, 'I'), J = Get(w, 'J'), R = Get(w, 'R');
                double cx, cy;
                if (g == 1 || I is null && J is null && R is null) { Point(nx, ny); x = nx; y = ny; continue; }
                if (I is not null || J is not null) { cx = x + (I ?? 0); cy = y + (J ?? 0); }
                else
                {   // the center from the radius (negative: the long way round)
                    double dx = nx - x, dy = ny - y, d = Math.Sqrt(dx * dx + dy * dy), h = Math.Sqrt(Math.Max(0, R!.Value * R.Value - d * d / 4)), side = g == 3 == R > 0 ? 1 : -1;
                    if (d == 0) d = 1;
                    cx = (x + nx) / 2 - side * h * dy / d; cy = (y + ny) / 2 + side * h * dx / d;
                }
                double r0 = Math.Sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)), a0 = Math.Atan2(y - cy, x - cx), a1 = Math.Atan2(ny - cy, nx - cx);
                if (g == 3) while (a1 <= a0 + 1e-9) a1 += 2 * Math.PI; else while (a1 >= a0 - 1e-9) a1 -= 2 * Math.PI;
                var n = (int)(Math.Abs(a1 - a0) / (Math.PI / 36)) + 2;
                if (r0 * Math.Abs(a1 - a0) / n > 5) n = (int)(r0 * Math.Abs(a1 - a0) / 5) + 2;
                for (var k = 1; k <= n; k++) { var t = a0 + (a1 - a0) * k / n; Point(k == n ? nx : cx + r0 * Math.Cos(t), k == n ? ny : cy + r0 * Math.Sin(t)); }
                // straight right, up, left and down of the center, as it lies on the sheet, when the arc passes there
                for (var (k, tilt) = (-8, Math.Atan2(sin, cos)); k <= 8; k++)
                    if (k * Math.PI / 2 - tilt is var e && e > Math.Min(a0, a1) && e < Math.Max(a0, a1)) { double ex = cx + r0 * Math.Cos(e), ey = cy + r0 * Math.Sin(e); edges.Add((tx + ex * cos - ey * sin, ty + ex * sin + ey * cos)); }
                x = nx; y = ny;
            }
            End();
        }
    }

    // ---- writing it turned ---------------------------------------------------------------------------------------
    /// <summary>A number as programs write it: up to three decimals, never -0.</summary>
    private static string F(double v) => (Math.Abs(v) < 0.0005 ? 0 : v).ToString("0.###", CultureInfo.InvariantCulture) is "-0" ? "0" : (Math.Abs(v) < 0.0005 ? 0 : v).ToString("0.###", CultureInfo.InvariantCulture);

    /// <summary>The line with the words of some letters taken out, and the new ones where the first of them stood.</summary>
    private static string Put(string s, List<Word> w, string letters, string ins)
    {
        var o = new StringBuilder(); int at = 0; var done = false;
        foreach (var q in w.Where(q => letters.Contains(q.L, StringComparison.Ordinal)))
        {
            o.Append(s, at, q.S - at);
            at = q.E;
            if (at < s.Length && s[at] == ' ') at++;
            if (!done) { o.Append(ins); done = true; if (at < s.Length) o.Append(' '); }
        }
        if (!done) return s + (s.EndsWith(' ') ? "" : " ") + ins;
        o.Append(s, at, s.Length - at);
        var spaces = s.Length - s.TrimEnd(' ').Length;   // none at the end that the line did not have
        var r = o.ToString(); var t = r.TrimEnd(' ');
        return t + new string(' ', Math.Min(spaces, r.Length - t.Length));
    }

    [GeneratedRegex(@"(?<=[XY])\d[\d.]*")] private static partial Regex AfterXy();
    /// <summary>A header line with the size of the sheet, for the turned one; null: any other line.</summary>
    private static string? Header(string s, double was, double w, double h, NcFormat f)
    {
        if (f.Size?.Match(s) is { Success: true } m)
        {
            if (m.Groups[1].Value == f.C.Size!.Measured && Math.Abs((double.TryParse(m.Groups[2].Value, CultureInfo.InvariantCulture, out var v) ? v : 0) - was) > 0.001) return null;   // a sheet measured elsewhere stays
            return string.Concat(s.AsSpan(0, m.Groups[2].Index), F(m.Groups[1].Value == f.C.Size!.Y ? h : w), s.AsSpan(m.Groups[2].Index + m.Groups[2].Length));
        }
        return f.C.Size?.Comment is { } k && s.Contains(k, StringComparison.Ordinal) && AfterXy().IsMatch(s) ? AfterXy().Replace(s, q => F(s[q.Index - 1] == 'X' ? w : h)) : null;
    }

    /// <summary>The program turned once. table: what the machine's table takes; 0: no limit.</summary>
    private static string Once(string text, NcFormat f, double tableW, double tableH)
    {
        var lines = Lines(text);
        var rd = new Reader(lines, f); rd.Read();
        var parts = rd.Places.Where(p => !p.Rest && p.Any).ToList();
        if (parts.Count == 0) throw new Refused("turnNothing");
        if (!rd.Places.Exists(p => p.Sub)) throw new Refused("turnNoParts");
        if (parts.Exists(p => !p.Sub || p.Deep)) throw new Refused("turnMoves");   // cut outside of the placements, or a placement inside another one: that would not turn right
        double x0 = parts.Min(p => p.X0), y0 = parts.Min(p => p.Y0), w = parts.Max(p => p.X1) - x0, h = parts.Max(p => p.Y1) - y0;
        var known = rd.W > 0 && rd.H > 0;
        double sw = tableW > 0 ? Math.Min(rd.H, tableW) : rd.H, sh = tableH > 0 ? Math.Min(rd.W, tableH) : rd.W;
        if (known && (x0 + h > sw + 0.01 || y0 + w > sh + 0.01)) throw new Refused("turnNoFit", new { w = F(Math.Ceiling(x0 + h)), h = F(Math.Ceiling(y0 + w)), sw = F(sw), sh = F(sh) });
        double sx = x0 + y0 + h, sy = y0 - x0;   // (x, y) -> (-y + sx, x + sy) keeps the lower left corner in place
        var at = rd.Places.Where(p => p.Sub).ToLookup(p => p.Line);
        var o = new StringBuilder(text.Length + 200);
        var progs = 0;
        for (var i = 0; i < lines.Count; i++)
        {
            var (s, end) = lines[i];
            if (Start().IsMatch(s)) progs++;
            var main = progs <= 1; var word = Words(s, true); var place = at[i].FirstOrDefault();
            if (known && main && Header(s, rd.W, sw, sh, f) is { } head) o.Append(head);
            else if (word is { Count: > 0 } && known && main && Has(word, 'G', f.SheetG) && Get(word, 'A') is not null && Get(word, 'B') is not null) o.Append(Put(s, word, "AB", $"A{F(sw)} B{F(sh)}"));
            else if (word is { Count: > 0 } && place is not null)
            {
                if (place.Rest) o.Append(word.FirstOrDefault(q => q.L == 'N') is { L: 'N' } n ? s[n.S..n.E] + " (REMNANT CUT LEFT OUT)" : "(REMNANT CUT LEFT OUT)");   // it belongs to the sheet as it was
                else o.Append(Put(s, word, $"XY{f.PlaceTurn}", $"X{F(-place.Y + sx)} Y{F(place.X + sy)} {f.PlaceTurn}{F(((place.R + 90) % 360 + 360) % 360)}"));
            }
            else if (word is { Count: > 0 } && main && progs == 1 && (Get(word, 'X') ?? Get(word, 'Y')) is not null && !Has(word, 'G', f.SheetG) && !Has(word, 'G', 65) && Get(word, 'P') is null) throw new Refused("turnMoves");
            else if (place is not null || word is null && main && progs == 1 && f.MovesBy.IsMatch(s)) throw new Refused("turnMoves");   // a placement or a move with variables: not known where it goes
            else o.Append(s);
            o.Append(end);
        }
        return o.ToString();
    }

    public static string By(string text, NcFormat f, int deg, double tableW, double tableH)
    {
        // each step may lie across the table's border on the way; only the result has to fit
        for (var k = 90; k < deg; k += 90) text = Once(text, f, 0, 0);
        return Once(text, f, tableW, tableH);
    }

    /// <summary>
    /// The last look before a program goes to the machine, however it was made: it is read again from its text, and every cut of it has to be the one of the
    /// original, in the same order and begun the same way, only moved and turned. nos: the placements that were taken (from 0); null: all but the cut of the remnant.
    /// </summary>
    private static void Verify(string was, string made, NcFormat f, int deg, HashSet<int>? nos, bool corner)
    {
        static List<Place> Read(string s, NcFormat f) { var r = new Reader(Lines(s), f) { Keep = true }; r.Read(); return r.Places; }
        var a = Read(was, f).Where(p => p.Sub).Where((p, i) => nos?.Contains(i) ?? !p.Rest).SelectMany(p => p.Cuts).ToList();
        var b = Read(made, f).SelectMany(p => p.Cuts).ToList();
        var ok = a.Count > 0 && a.Count == b.Count;
        double c = deg switch { 90 or 270 => 0, 180 => -1, _ => 1 }, s = deg switch { 90 => 1, 270 => -1, _ => 0 };
        (double X, double Y)? by = null;
        double x0 = 1e30, y0 = 1e30;
        for (var i = 0; ok && i < a.Count; i++)
        {
            ok = a[i].P.Length == b[i].P.Length && (a[i].Code == b[i].Code || corner && f.Quick(a[i].Code) && b[i].Code == f.C.On?.Pierce);
            for (var k = 0; ok && k < a[i].P.Length; k++)
            {
                double x = a[i].P[k].X * c - a[i].P[k].Y * s, y = a[i].P[k].X * s + a[i].P[k].Y * c;
                by ??= (b[i].P[k].X - x, b[i].P[k].Y - y);
                ok = Math.Abs(x + by.Value.X - b[i].P[k].X) < 0.03 && Math.Abs(y + by.Value.Y - b[i].P[k].Y) < 0.03;
                x0 = Math.Min(x0, b[i].P[k].X); y0 = Math.Min(y0, b[i].P[k].Y);
            }
        }
        if (!ok || corner && (x0 < -0.01 || y0 < -0.01 || x0 > 0.3 || y0 > 0.3)) throw new Refused("ncCheck");
    }
    private static string Turned(string text, NcFormat f, int deg, double tableW, double tableH) { var t = By(text, f, deg, tableW, tableH); Verify(text, t, f, deg, null, false); return t; }

    [GeneratedRegex(@"[-+]?\d[\d.]*")] private static partial Regex AnyNumber();
    /// <summary>Is this file the program turned so? A program written anew leaves a turned one of the old behind. The size of the table does not count.</summary>
    public static bool Is(string turned, string text, int deg, NcFormat f)
    {
        List<(string Text, string End)> a, b;
        try { a = Lines(turned); b = Lines(By(text, f, deg, 0, 0)); } catch (Refused) { return false; }
        if (a.Count != b.Count) return false;
        for (var i = 0; i < a.Count; i++)
        {
            string x = a[i].Text.TrimEnd(), y = b[i].Text.TrimEnd();
            if (x == y || f.Size is { } z && z.IsMatch(x) && z.IsMatch(y) || Both(f.C.Size?.Comment) || Both(f.C.Size?.Sheet)) continue;
            bool Both(string? k) => k is not null && x.Contains(k, StringComparison.Ordinal) && y.Contains(k, StringComparison.Ordinal);
            // the last decimal can be rounded another way by another program
            if (AnyNumber().Replace(x, "#") != AnyNumber().Replace(y, "#")) return false;
            foreach (var (p, q) in AnyNumber().Matches(x).Zip(AnyNumber().Matches(y)))
                if (!double.TryParse(p.Value, CultureInfo.InvariantCulture, out var u) || !double.TryParse(q.Value, CultureInfo.InvariantCulture, out var v) || Math.Abs(u - v) > 0.0021) return false;
        }
        return true;
    }

    // ---- the web app's calls -------------------------------------------------------------------------------------
    public record Save(long Machine, string? File, int Deg, bool Replace);

    private static async Task<(Machines.Machine M, Programs.Prog P, string Text)> Program(NpgsqlConnection c, Programs programs, long machine, string? file, int deg, CancellationToken ct)
    {
        if (deg is not (90 or 180 or 270)) throw new Refused("badRequest");
        var m = await Machines.One(c, machine);
        if (!m.Nc.CanTurn) throw new Refused("turnLaser");   // a plasma turns at its own control
        var p = programs.Find(machine, file ?? "") ?? throw new Refused("programGone", null, 404);
        if (Of(Path.GetFileNameWithoutExtension(p.File)).Deg != 0) throw new Refused("turnTurned");
        if (p.Half is not null) throw new Refused("turnHalf");   // each of the two would turn around its own parts, and they would no longer fit together
        return (m, p, Turned(await programs.Raw(m, p, ct), m.Nc, deg, m.TableW, m.TableH));
    }

    /// <summary>A new file beside the program. One with other content under that name is replaced only when the person said so.</summary>
    private static async Task Store(Machines.Machine m, string name, string text, bool replace, ILogger log, string? by, CancellationToken ct)
    {
        string to = Path.Combine(m.Dir, name), part = Path.Combine(m.Dir, $".detel-{Guid.NewGuid():N}.tmp");
        try
        {
            var made = await Machines.InFolder(m.Dir, () =>
            {
                var bytes = Encoding.Latin1.GetBytes(text);
                if (File.Exists(to))
                {
                    if (File.ReadAllBytes(to).AsSpan().SequenceEqual(bytes)) return "same";
                    if (!replace) return "other";
                }
                try
                {
                    // whole or not at all: the machine must never see half a program
                    File.WriteAllBytes(part, bytes);
                    File.Move(part, to, replace);
                }
                finally { try { File.Delete(part); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log.LogWarning("{File} is left over: {Error}", part, e.Message); } }
                return "made";
            }, ct, "turnWrite");
            if (made == "other") throw new Refused("turnThere", new { file = name });
        }
        catch (Refused r) when (r.Code == "turnWrite") { log.LogWarning("{File} cannot be saved into {Dir}", name, m.Dir); throw; }
        log.LogInformation("{File} saved into {Dir} by {User}", name, m.Dir, by);
    }

    public static void MapTurn(WebApplication app)
    {
        MapOne(app);
        // to look at before it is saved
        app.MapGet("/api/turn", async (long machine, string? file, int deg, NpgsqlDataSource ds, Programs programs, CancellationToken ct) =>
        {
            await using var c = await ds.OpenConnectionAsync(ct);
            return Results.Ok(new { text = Programs.Text(Encoding.Latin1.GetBytes((await Program(c, programs, machine, file, deg, ct)).Text)) });
        });
        app.MapPost("/api/turn", async (Save s, HttpContext x, NpgsqlDataSource ds, Programs programs, ILoggerFactory lf, CancellationToken ct) =>
        {
            if (!x.CanRun()) throw new Refused("viewOnly", null, 403);
            await using var c = await ds.OpenConnectionAsync(ct);
            if (!(await Machines.One(c, s.Machine)).For(x.Who(), x.IsAdmin())) throw new Refused("notYourMachine", null, 403);
            await programs.Look(ct);   // the program as it is now, not as it was some seconds ago
            var (m, p, text) = await Program(c, programs, s.Machine, s.File, s.Deg, ct);
            if (await c.One<string>("SELECT state FROM sheet WHERE machine_id = $1 AND file = $2 AND hash = $3", m.Id, p.File, p.Hash) is "run" or "cut") throw new Refused("turnBegun");
            var name = FileOf(p.File, s.Deg);
            await Store(m, name, text, s.Replace, lf.CreateLogger("Detel.Turn"), x.User.Identity?.Name, ct);
            await c.Exec("INSERT INTO event (user_id, user_name, act, machine_id, args, undoable) VALUES ($1, $2, 'sheet.turn', $3, $4, false)", x.Who().Id, x.Who().Name, m.Id, Json.Of(new { sheet = Path.GetFileNameWithoutExtension(p.File), deg = s.Deg, file = name }));
            await programs.Look(ct);
            return Results.Ok(new { file = name });
        });
    }
}
