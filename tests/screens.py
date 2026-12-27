"""What a person would see: the faults of a screen, found in the page itself. Used by layout_test.py and robot_test.py.
look(page) gives {kind: [what, ...]}; places(page) gives where every button and field is, by its name."""
LOOK = r"""(opt) => {
  const W = innerWidth, H = innerHeight, out = {broken: [], outside: [], over: [], covered: [], textOnText: [], cut: [], offscreen: [], wide: [], small: [], tiny: [], names: [], pale: [], ids: []};
  const name = (e) => ((e.getAttribute('aria-label') || e.innerText || e.placeholder || e.value || '') + '').trim().replace(/\s+/g, ' ').slice(0, 40), say = (e) => { const p = e.id ? '#' + e.id : e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : ''); return `${p} "${name(e)}"`; };
  const css = new Map(), S = (e) => css.get(e) ?? (css.set(e, getComputedStyle(e)), css.get(e)), dlg = document.querySelector('dialog[open]'), veil = document.querySelector('#veil'), drawer = veil && getComputedStyle(veil).display !== 'none' && getComputedStyle(veil).pointerEvents !== 'none' && veil.getBoundingClientRect().width > 0 ? document.querySelector('#list') : null, root = dlg ?? drawer ?? document.body;   // under a window or the list that slid in nothing can be pressed
  const vis = (e) => { for (let x = e; x && x !== document; x = x.parentElement) { const s = S(x); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < .05) return false; } return true; };
  // the part of a box that can be seen: cut off by every parent that scrolls or hides
  const seen = (e, r, own) => { let b = {l: Math.max(0, r.left), t: Math.max(0, r.top), r: Math.min(W, r.right), b: Math.min(H, r.bottom)}; for (let x = own ? e : e.parentElement, fix = !own && S(e).position === 'fixed'; x && x !== document.documentElement && !fix; x = x.parentElement) { const s = S(x); if (/(auto|scroll|hidden|clip)/.test(s.overflowX + s.overflowY)) { const q = x.getBoundingClientRect(); b = {l: Math.max(b.l, q.left), t: Math.max(b.t, q.top), r: Math.min(b.r, q.right), b: Math.min(b.b, q.bottom)}; } fix = s.position === 'fixed'; } return b.r - b.l > 1 && b.b - b.t > 1 ? b : null; };
  const scrolls = (e) => { for (let x = e.parentElement; x && x !== document.documentElement; x = x.parentElement) { const s = S(x); if (/(auto|scroll)/.test(s.overflowX) && x.scrollWidth > x.clientWidth + 1 || /(auto|scroll)/.test(s.overflowY) && x.scrollHeight > x.clientHeight + 1) return true; } return false; };
  const top = (x, y) => document.elementFromPoint(x, y), of = (a, b) => a && (a === b || b.contains(a) || a.contains(b) && a.tagName === 'LABEL'), paper = (e) => e.closest('#rep, svg, #code'), stuck = (e) => { for (let x = e; x && x !== document; x = x.parentElement) if (S(x).position === 'sticky') return true; return false; };   // a row that stays while the list below it scrolls
  // ---- words ----
  const all = root.innerText; for (const m of all.matchAll(/\bundefined\b|\bNaN\b|\[object Object\]|\bInvalid Date\b|\bnull\b|\bInfinity\b|\{[a-z]+\}/g)) out.broken.push(m[0] + ' in: ' + all.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\s+/g, ' '));
  const words = [];
  for (const e of root.querySelectorAll('*')) {
    if (e.closest('svg') || e.tagName === 'OPTION' || paper(e)) continue;
    const nodes = [...e.childNodes].filter((n) => n.nodeType === 3 && n.data.trim()); if (!nodes.length || !vis(e)) continue;
    const s = S(e), box = e.getBoundingClientRect(), btn = e.closest('button, a, [role=button], select'), ell = (x) => S(x).textOverflow === 'ellipsis' && S(x).overflowX !== 'visible';
    for (const n of nodes) {
      const g = document.createRange(); g.selectNodeContents(n);
      for (const r of g.getClientRects()) {
        if (r.width < 1) continue;
        // out of its own button: seen as text over the border or beside it
        if (btn && !ell(e) && !ell(btn)) { const q = btn.getBoundingClientRect(), over = Math.max(q.left - r.left, r.right - q.right), dn = Math.max(q.top - r.top, r.bottom - q.bottom); if (q.width && seen(e, r) && (over > 1 || dn > 3)) out.outside.push(`${say(btn)} by ${Math.round(Math.max(over, dn))} px`); }
        const c = seen(e, r, true); if (c) words.push({e, r: c, w: r.right - r.left, h: r.bottom - r.top, full: r});
      }
    }
    if (e.scrollWidth > e.clientWidth + 2 && s.overflowX === 'hidden' && s.textOverflow !== 'ellipsis' && e.clientWidth > 0) out.cut.push(say(e));
    if (parseFloat(s.fontSize) < 11.9) out.tiny.push(`${say(e)} ${s.fontSize}`);
  }
  // a line of text that something else lies on, or two texts on one place
  const hits = new Set();
  for (const w of words) { const x = (w.r.l + w.r.r) / 2, y = (w.r.t + w.r.b) / 2; w.top = [[x, y], [w.r.l + 3, y], [w.r.r - 3, y]].every(([a, b]) => { const t = top(a, b); return t && (of(t, w.e) || t.contains(w.e) || w.e.contains(t)); }); }
  const up = words.filter((w) => w.top); for (let i = 0; i < up.length; i++) for (let j = i + 1; j < up.length; j++) { const a = up[i], b = up[j]; if (a.e === b.e || document.querySelector('#toast')?.contains(a.e) || document.querySelector('#toast')?.contains(b.e)) continue;   /* a message goes by itself */ const x = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l), y = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t); if (x > 3 && y > Math.min(a.h, b.h) * .45) out.textOnText.push(`${say(a.e)} and ${say(b.e)}`); }
  // ---- buttons and fields ----
  const ctl = [...root.querySelectorAll('button, a[href], input, select, textarea, [role=button], [role=checkbox]')].filter((e) => e.type !== 'hidden' && e.type !== 'file' && vis(e) && e.getBoundingClientRect().width > 0).map((e) => ({e, r: e.getBoundingClientRect(), s: seen(e, e.getBoundingClientRect())}));
  const toast = document.querySelector('#toast');
  for (const {e, r, s} of ctl) {
    const lab = e.getAttribute('aria-label') || e.getAttribute('title') || (e.labels?.length ? e.labels[0].innerText : '') || e.innerText || e.placeholder || ''; if (!lab.trim()) out.names.push(say(e) + ' ' + e.outerHTML.slice(0, 90));
    if (!s) { if (!scrolls(e) && (r.right <= 0 || r.left >= W || r.bottom <= 0 || r.top >= H)) out.offscreen.push(say(e)); continue; }
    if (!scrolls(e) && (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)) out.offscreen.push(`${say(e)} by ${Math.round(Math.max(-r.left, -r.top, r.right - W, r.bottom - H))} px`);
    // cut off by its own surroundings, which cannot be scrolled there
    if (!scrolls(e) && (s.r - s.l < r.width - 2 || s.b - s.t < r.height - 2) && r.left >= 0 && r.right <= W && r.top >= 0 && r.bottom <= H) out.cut.push(`${say(e)}: a part of the button is hidden`);
    const pts = [[.5, .5], [.12, .5], [.88, .5], [.5, .15], [.5, .85]].map(([a, b]) => [r.left + r.width * a, r.top + r.height * b]).filter(([x, y]) => x > s.l && x < s.r && y > s.t + 1 && y < s.b - 1), bad = pts.map(([x, y]) => top(x, y)).filter((t) => t && !of(t, e) && !(stuck(t) && scrolls(e)) && !(e.closest('.srch') && t.closest('.srch')) && !(toast && toast.contains(t)));
    // a window that opened over buttons is meant to; one that leaves half of a button to see is not
    if (bad.length === pts.length && bad.every((t) => t.closest('.ask, .fnd'))) continue;
    if (bad.length && !e.disabled) out.covered.push(`${say(e)} by ${say(bad[0].closest('button, p, header, footer, nav, section, div, aside') ?? bad[0])}`);
    if (opt.mm && !['checkbox', 'radio', 'range'].includes(e.type) && !e.closest('p, #rep') && Math.min(r.height, Math.max(r.width, r.height)) * opt.mm < opt.least) out.small.push(`${say(e)} ${(r.width * opt.mm).toFixed(1)} × ${(r.height * opt.mm).toFixed(1)} mm`);
  }
  for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) { const a = ctl[i], b = ctl[j]; if (!a.s || !b.s || a.e.contains(b.e) || b.e.contains(a.e) || toast && (toast.contains(a.e) || toast.contains(b.e))) continue; const x = Math.min(a.s.r, b.s.r) - Math.max(a.s.l, b.s.l), y = Math.min(a.s.b, b.s.b) - Math.max(a.s.t, b.s.t); if (x > 2 && y > 2 && !(stuck(a.e) !== stuck(b.e) && scrolls(stuck(a.e) ? b.e : a.e)) && !(a.e.closest('.srch') && a.e.closest('.srch') === b.e.closest('.srch')) && !(b.e.closest('#stage, .view .sheet') && a.e.closest('.ask,.fnd')) && !(!a.e.closest('.ask,.fnd') !== !b.e.closest('.ask,.fnd'))) out.over.push(`${say(a.e)} and ${say(b.e)}: ${Math.round(x)} × ${Math.round(y)} px`); }
  if (document.documentElement.scrollWidth > W + 1) out.wide.push(`the page is ${document.documentElement.scrollWidth} px wide, the screen ${W}`);
  // ---- contrast ----
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, cx = document.createElement('canvas').getContext('2d', {willReadFrequently: true}), memo = {}, rgb = (s) => memo[s] ??= (() => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; })();
  const pale = new Set(); for (const w of up) { const e = w.e, s = S(e); if (e.closest('[disabled]')) continue; let b = e, bg = null; while (b) { const c = S(b); if (c.backgroundImage !== 'none') break; const q = rgb(c.backgroundColor); if (q[3] > 250) { bg = q; break; } if (q[3] > 5) break; b = b.parentElement; } if (!bg) continue; const f = rgb(s.color); if (f[3] < 250) continue; const x = lum(f), y = lum(bg), k = (Math.max(x, y) + .05) / (Math.min(x, y) + .05), big = parseFloat(s.fontSize) >= 24 || parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700; if (k < (big ? 3 : 4.5)) pale.add(`${say(e)} ${k.toFixed(1)}`); }
  out.pale = [...pale]; const c = {}; for (const e of document.querySelectorAll('[id]')) c[e.id] = (c[e.id] ?? 0) + 1; out.ids = Object.keys(c).filter((x) => c[x] > 1);
  for (const k in out) out[k] = [...new Set(out[k])]; return out; }"""
WHAT = {"broken": "no broken text (undefined, NaN, {n} …)", "outside": "every text is inside its button", "over": "no button lies on another", "covered": "nothing covers a button", "textOnText": "no text lies on another", "cut": "nothing is cut off without a sign", "offscreen": "no button is off the screen", "wide": "nothing sticks out at the side", "small": "every button can be hit with a finger", "tiny": "no text is smaller than 12 px", "names": "every button and field has a name", "pale": "all text has enough contrast", "ids": "no id is there twice"}
PLACES = r"""() => { const W = innerWidth, H = innerHeight, o = {}, n = {}; for (const e of document.querySelectorAll('#top button, #rail button, #head button, #head h2, #src button, #strip input, #strip .sl button, #tools button, #foot button, #stage button, .view > header button, .view > header select, .view > nav button, .view > footer button, dialog[open] button, dialog[open] .seg, .signin input, .signin button, #set nav button')) { const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).visibility === 'hidden') continue; const a = (e.closest('[id]')?.id ?? '') + '|' + (e.tagName === 'H2' ? 'title' : (e.getAttribute('aria-label') || e.innerText || e.tagName).trim().replace(/\s+/g, ' ').replace(/\d+/g, '#').slice(0, 34)); n[a] = (n[a] ?? 0) + 1; o[n[a] > 1 ? `${a}~${n[a]}` : a] = [r.left, r.top, r.width, r.height].map(Math.round); } return o; }"""
# where the sheet or the 3D model is drawn, found in the pixels; and what lies over it
INK = """() => { const c = document.querySelector('#stage canvas'); if (!c || !c.width) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, X = 1e9, Y = 1e9, x = 0, y = 0; for (let j = 0; j < c.height; j += 2) for (let i = 0; i < c.width; i += 2) if (d[(j * c.width + i) * 4 + 3] > 100) { n++; X = Math.min(X, i); x = Math.max(x, i); Y = Math.min(Y, j); y = Math.max(y, j); } const k = c.getBoundingClientRect(); return { part: n * 4 / (c.width * c.height), x: k.left + X / c.width * k.width, y: k.top + Y / c.height * k.height, w: (x - X) / c.width * k.width, h: (y - Y) / c.height * k.height }; }"""
OVER = "(r) => [...document.querySelectorAll('#stage button, #stage .pill, #src button, #src .pill, #src select, #code, #tools button, #foot, #strip > *, #head button, #head .t')].filter((b) => { const q = b.getBoundingClientRect(); return q.width && q.left < r.x + r.w - 9 && q.right > r.x + 9 && q.top < r.y + r.h - 9 && q.bottom > r.y + 9; }).map((b) => (b.getAttribute('aria-label') || b.innerText).replace(/\\s+/g, ' ').slice(0, 30))"
def picture_covered(t):
    r = t.g.evaluate(INK); return t.g.evaluate(OVER, r) if r and r["part"] > .001 else []
def mm(d):
    """millimeters of one pixel of this device"""
    return d["inch"] * 25.4 / (d["w"] ** 2 + d["h"] ** 2) ** .5
def look(t, least=5.5):
    """least: millimeters a button has to be high for a finger; a fingertip in a glove is wider still, that is what 'large buttons' are for"""
    return t.g.evaluate(LOOK, {"mm": mm(t.d) if t.d["touch"] else 0, "least": least})
def places(t): return t.g.evaluate(PLACES)
