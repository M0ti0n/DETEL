// GNEZDO's STEP reader and depth-buffer view (AGPL-3.0, github.com/M0ti0n/GNEZDO), compiled from TypeScript for DETEL's 3D view
var GSTEP = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // gstep.ts
  var gstep_exports = {};
  __export(gstep_exports, {
    ID: () => ID,
    at: () => at,
    dirOf: () => dirOf,
    fillPiece: () => fillPiece,
    load: () => load,
    mul: () => mul,
    newZView: () => newZView,
    traceSeen: () => traceSeen
  });

  // ../../m0ti0n/gnezdo-dev/frontend/src/job/detMath.ts
  var f64 = new Float64Array(1);
  var u32 = new Uint32Array(f64.buffer);
  var HI = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1 ? 1 : 0;
  var LO = 1 - HI;
  var hiOf = (x) => {
    f64[0] = x;
    return u32[HI] | 0;
  };
  var loOf = (x) => {
    f64[0] = x;
    return u32[LO] >>> 0;
  };
  var words = (hi, lo) => {
    u32[HI] = hi >>> 0;
    u32[LO] = lo >>> 0;
    return f64[0];
  };
  function hypot(...v) {
    let max = 0, nan = false;
    for (const x of v) {
      if (Number.isNaN(x)) nan = true;
      else if (Math.abs(x) > max) max = Math.abs(x);
    }
    if (max === Infinity) return Infinity;
    if (nan) return NaN;
    if (max === 0) return 0;
    let sum = 0, comp = 0;
    for (const x of v) {
      const n = Math.abs(x) / max;
      const summand = n * n - comp;
      const pre = sum + summand;
      comp = pre - sum - summand;
      sum = pre;
    }
    return Math.sqrt(sum) * max;
  }
  var S1 = -0.16666666666666632;
  var S2 = 0.00833333333332249;
  var S3 = -1984126982985795e-19;
  var S4 = 27557313707070068e-22;
  var S5 = -25050760253406863e-24;
  var S6 = 158969099521155e-24;
  function kSin(x, y, iy) {
    const ix = hiOf(x) & 2147483647;
    if (ix < 1044381696 && Math.trunc(x) === 0) return x;
    const z = x * x, v = z * x;
    const r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
    if (iy === 0) return x + v * (S1 + z * r);
    return x - (z * (0.5 * y - v * r) - y - v * S1);
  }
  var C1 = 0.0416666666666666;
  var C2 = -0.001388888888887411;
  var C3 = 2480158728947673e-20;
  var C4 = -27557314351390663e-23;
  var C5 = 2087572321298175e-24;
  var C6 = -11359647557788195e-27;
  function kCos(x, y) {
    const ix = hiOf(x) & 2147483647;
    if (ix < 1044381696 && Math.trunc(x) === 0) return 1;
    const z = x * x;
    const r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
    if (ix < 1070805811) return 1 - (0.5 * z - (z * r - x * y));
    const qx = ix > 1072234496 ? 0.28125 : words(ix - 2097152, 0);
    const iz = 0.5 * z - qx, a = 1 - qx;
    return a - (iz - (z * r - x * y));
  }
  var NPIO2_HW = [
    1073291771,
    1074340347,
    1074977148,
    1075388923,
    1075800698,
    1076025724,
    1076231611,
    1076437499,
    1076643386,
    1076849274,
    1076971356,
    1077074300,
    1077177244,
    1077280187,
    1077383131,
    1077486075,
    1077589019,
    1077691962,
    1077794906,
    1077897850,
    1077968460,
    1078019932,
    1078071404,
    1078122876,
    1078174348,
    1078225820,
    1078277292,
    1078328763,
    1078380235,
    1078431707,
    1078483179,
    1078534651
  ];
  var INVPIO2 = 0.6366197723675814;
  var PIO2_1 = 1.5707963267341256;
  var PIO2_1T = 6077100506506192e-26;
  var PIO2_2 = 6077100506303966e-26;
  var PIO2_2T = 20222662487959506e-37;
  var PIO2_3 = 20222662487111665e-37;
  var PIO2_3T = 84784276603689e-45;
  function remPio2(x) {
    const hx = hiOf(x), ix = hx & 2147483647;
    if (ix <= 1072243195) return [0, x, 0];
    if (ix < 1073928572) {
      if (hx > 0) {
        let z2 = x - PIO2_1;
        if (ix !== 1073291771) {
          const y04 = z2 - PIO2_1T;
          return [1, y04, z2 - y04 - PIO2_1T];
        }
        z2 -= PIO2_2;
        const y03 = z2 - PIO2_2T;
        return [1, y03, z2 - y03 - PIO2_2T];
      }
      let z = x + PIO2_1;
      if (ix !== 1073291771) {
        const y03 = z + PIO2_1T;
        return [-1, y03, z - y03 + PIO2_1T];
      }
      z += PIO2_2;
      const y02 = z + PIO2_2T;
      return [-1, y02, z - y02 + PIO2_2T];
    }
    if (ix > 1094263291) return null;
    let t = Math.abs(x);
    const n = Math.trunc(t * INVPIO2 + 0.5), fn = n;
    let r = t - fn * PIO2_1, w = fn * PIO2_1T, y0;
    if (n < 32 && ix !== NPIO2_HW[n - 1]) y0 = r - w;
    else {
      const j = ix >> 20;
      y0 = r - w;
      let i = j - (hiOf(y0) >>> 20 & 2047);
      if (i > 16) {
        t = r;
        w = fn * PIO2_2;
        r = t - w;
        w = fn * PIO2_2T - (t - r - w);
        y0 = r - w;
        i = j - (hiOf(y0) >>> 20 & 2047);
        if (i > 49) {
          t = r;
          w = fn * PIO2_3;
          r = t - w;
          w = fn * PIO2_3T - (t - r - w);
          y0 = r - w;
        }
      }
    }
    const y1 = r - y0 - w;
    return hx < 0 ? [-n, -y0, -y1] : [n, y0, y1];
  }
  function sin(x) {
    const ix = hiOf(x) & 2147483647;
    if (ix <= 1072243195) return kSin(x, 0, 0);
    if (ix >= 2146435072) return x - x;
    const red = remPio2(x);
    if (!red) return Math.sin(x);
    const [n, a, b] = red;
    switch (n & 3) {
      case 0:
        return kSin(a, b, 1);
      case 1:
        return kCos(a, b);
      case 2:
        return -kSin(a, b, 1);
      default:
        return -kCos(a, b);
    }
  }
  function cos(x) {
    const ix = hiOf(x) & 2147483647;
    if (ix <= 1072243195) return kCos(x, 0);
    if (ix >= 2146435072) return x - x;
    const red = remPio2(x);
    if (!red) return Math.cos(x);
    const [n, a, b] = red;
    switch (n & 3) {
      case 0:
        return kCos(a, b);
      case 1:
        return -kSin(a, b, 1);
      case 2:
        return -kCos(a, b);
      default:
        return kSin(a, b, 1);
    }
  }
  var ATANHI = [0.4636476090008061, 0.7853981633974483, 0.982793723247329, 1.5707963267948966];
  var ATANLO = [22698777452961687e-33, 3061616997868383e-32, 13903311031230998e-33, 6123233995736766e-32];
  var AT = [
    0.3333333333333293,
    -0.19999999999876483,
    0.14285714272503466,
    -0.11111110405462356,
    0.09090887133436507,
    -0.0769187620504483,
    0.06661073137387531,
    -0.058335701337905735,
    0.049768779946159324,
    -0.036531572744216916,
    0.016285820115365782
  ];
  function atan(x) {
    const hx = hiOf(x), ix = hx & 2147483647;
    let id;
    if (ix >= 1141899264) {
      if (ix > 2146435072 || ix === 2146435072 && loOf(x) !== 0) return x + x;
      return hx > 0 ? ATANHI[3] + ATANLO[3] : -ATANHI[3] - ATANLO[3];
    }
    if (ix < 1071382528) {
      if (ix < 1044381696) return x;
      id = -1;
    } else {
      x = Math.abs(x);
      if (ix < 1072889856) {
        if (ix < 1072037888) {
          id = 0;
          x = (2 * x - 1) / (2 + x);
        } else {
          id = 1;
          x = (x - 1) / (x + 1);
        }
      } else if (ix < 1073971200) {
        id = 2;
        x = (x - 1.5) / (1 + 1.5 * x);
      } else {
        id = 3;
        x = -1 / x;
      }
    }
    const z = x * x, w = z * z;
    const s1 = z * (AT[0] + w * (AT[2] + w * (AT[4] + w * (AT[6] + w * (AT[8] + w * AT[10])))));
    const s2 = w * (AT[1] + w * (AT[3] + w * (AT[5] + w * (AT[7] + w * AT[9]))));
    if (id < 0) return x - x * (s1 + s2);
    const r = ATANHI[id] - (x * (s1 + s2) - ATANLO[id] - x);
    return hx < 0 ? -r : r;
  }
  var PI = 3.141592653589793;
  var PI_LO = 12246467991473532e-32;
  var PI_O_2 = 1.5707963267948966;
  var PI_O_4 = 0.7853981633974483;
  function atan2(y, x) {
    if (Number.isNaN(x) || Number.isNaN(y)) return x + y;
    const hx = hiOf(x), lx = loOf(x), ix = hx & 2147483647;
    const hy = hiOf(y), ly = loOf(y), iy = hy & 2147483647;
    if (hx === 1072693248 && lx === 0) return atan(y);
    let m = hy >> 31 & 1 | hx >> 30 & 2;
    if ((iy | ly) === 0) {
      if (m < 2) return y;
      return m === 2 ? PI : -PI;
    }
    if ((ix | lx) === 0) return hy < 0 ? -PI_O_2 : PI_O_2;
    if (ix === 2146435072) {
      if (iy === 2146435072) return [PI_O_4, -PI_O_4, 3 * PI_O_4, -3 * PI_O_4][m];
      return [0, -0, PI, -PI][m];
    }
    if (iy === 2146435072) return hy < 0 ? -PI_O_2 : PI_O_2;
    const k = iy - ix >> 20;
    let z;
    if (k > 60) {
      z = PI_O_2 + 0.5 * PI_LO;
      m &= 1;
    } else if (hx < 0 && k < -60) z = 0;
    else z = atan(Math.abs(y / x));
    switch (m) {
      case 0:
        return z;
      case 1:
        return -z;
      case 2:
        return PI - (z - PI_LO);
      default:
        return z - PI_LO - PI;
    }
  }

  // ../../m0ti0n/gnezdo-dev/frontend/src/import/step/step.ts
  var sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  var add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  var mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  var dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  var cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  var len3 = (a) => hypot(a[0], a[1], a[2]);
  var unit3 = (a) => {
    const l = len3(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  var isRef = (v) => !!v && typeof v === "object" && "ref" in v;
  function parseStep(text) {
    const at2 = text.indexOf("DATA;");
    if (at2 < 0 || !/ISO-10303-21/.test(text.slice(0, 200))) throw new Error("This is not a STEP file");
    const s = text;
    let i = at2 + 5;
    const n = s.length;
    const ws = () => {
      while (i < n) {
        const c = s[i];
        if (c === " " || c === "\n" || c === "\r" || c === "	") i++;
        else if (c === "/" && s[i + 1] === "*") {
          const e = s.indexOf("*/", i + 2);
          i = e < 0 ? n : e + 2;
        } else break;
      }
    };
    const word = () => {
      const b = i;
      while (i < n && /[A-Za-z0-9_]/.test(s[i])) i++;
      return s.slice(b, i);
    };
    const value = () => {
      ws();
      const c = s[i];
      if (c === "'") {
        let out = "";
        i++;
        while (i < n) {
          if (s[i] === "'") {
            if (s[i + 1] === "'") {
              out += "'";
              i += 2;
              continue;
            }
            i++;
            break;
          }
          out += s[i++];
        }
        return out;
      }
      if (c === "#") {
        i++;
        const b = i;
        while (/[0-9]/.test(s[i])) i++;
        return { ref: Number(s.slice(b, i)) };
      }
      if (c === "$" || c === "*") {
        i++;
        return null;
      }
      if (c === ".") {
        i++;
        const b = i;
        while (i < n && s[i] !== ".") i++;
        const e = s.slice(b, i);
        i++;
        return { enum: e };
      }
      if (c === "(") {
        i++;
        return list();
      }
      if (/[-+0-9.]/.test(c)) {
        const b = i;
        while (i < n && /[-+0-9.Ee]/.test(s[i])) i++;
        return Number(s.slice(b, i));
      }
      if (/[A-Za-z]/.test(c)) {
        const t = word();
        ws();
        if (s[i] === "(") {
          i++;
          return { type: t, args: list() };
        }
        return t;
      }
      throw new Error(`STEP: unexpected "${c}"`);
    };
    const list = () => {
      const out = [];
      ws();
      if (s[i] === ")") {
        i++;
        return out;
      }
      for (; ; ) {
        out.push(value());
        ws();
        if (s[i] === ",") {
          i++;
          continue;
        }
        if (s[i] === ")") {
          i++;
          return out;
        }
        throw new Error("STEP: a list is not closed");
      }
    };
    const ents = /* @__PURE__ */ new Map();
    for (; ; ) {
      ws();
      if (i >= n || s.startsWith("ENDSEC", i)) break;
      if (s[i] !== "#") {
        i++;
        continue;
      }
      i++;
      const b = i;
      while (/[0-9]/.test(s[i])) i++;
      const id = Number(s.slice(b, i));
      ws();
      if (s[i] === "=") i++;
      ws();
      if (s[i] === "(") {
        i++;
        const parts = [];
        for (; ; ) {
          ws();
          if (s[i] === ")") {
            i++;
            break;
          }
          const t = word();
          ws();
          i++;
          parts.push({ type: t, args: list() });
        }
        ents.set(id, { type: "COMPLEX", args: [], parts });
      } else {
        const t = word();
        ws();
        i++;
        ents.set(id, { type: t, args: list() });
      }
      ws();
      if (s[i] === ";") i++;
    }
    return ents;
  }
  var SEG = 0.4;
  function lowHigh(list) {
    let lo = Infinity, hi = -Infinity;
    for (const v of list) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return [lo, hi];
  }
  function readStep(text) {
    const E = parseStep(text);
    const get = (r) => {
      if (!r || !isRef(r)) throw new Error("STEP: a reference is missing");
      const e = E.get(r.ref);
      if (!e) throw new Error(`STEP: #${r.ref} is not in the file`);
      return e;
    };
    const part = (e, t) => e.type === t ? e : e.parts?.find((p) => p.type === t);
    let unitMm = 1;
    for (const e of E.values()) {
      const lu = e.parts?.find((p) => p.type === "LENGTH_UNIT");
      if (!lu) continue;
      const si = e.parts.find((p) => p.type === "SI_UNIT");
      const conv = e.parts.find((p) => p.type === "CONVERSION_BASED_UNIT");
      if (si) {
        const pre = si.args[0];
        unitMm = pre?.enum === "MILLI" ? 1 : pre?.enum === "CENTI" ? 10 : !pre ? 1e3 : 1;
      } else if (conv && /INCH/i.test(String(conv.args[0]))) unitMm = 25.4;
      break;
    }
    const P = (r) => {
      const e = get(r);
      const c = e.args[1];
      return [c[0] * unitMm, c[1] * unitMm, (c[2] ?? 0) * unitMm];
    };
    const D = (r) => {
      const e = get(r);
      const c = e.args[1];
      return unit3([c[0], c[1], c[2] ?? 0]);
    };
    const axis2 = (r) => {
      const e = get(r);
      const o = P(e.args[1]);
      const z = e.args[2] ? D(e.args[2]) : [0, 0, 1];
      let x = e.args[3] ? D(e.args[3]) : Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      x = unit3(sub3(x, mul3(z, dot3(x, z))));
      return { o, z, x, y: cross3(z, x) };
    };
    const curvePts = (cr, p0, p1, same) => {
      let c = get(cr);
      if (c.type === "SURFACE_CURVE" || c.type === "SEAM_CURVE") c = get(c.args[1]);
      if (c.type === "TRIMMED_CURVE") c = get(c.args[1]);
      if (c.type === "LINE") return { pts: [p0, p1], line: true };
      if (c.type === "CIRCLE" || c.type === "ELLIPSE") {
        const ax = axis2(c.args[1]);
        const ra = c.args[2] * unitMm, rb = c.type === "ELLIPSE" ? c.args[3] * unitMm : ra;
        const ang = (p) => {
          const v = sub3(p, ax.o);
          return atan2(dot3(v, ax.y) / rb, dot3(v, ax.x) / ra);
        };
        const t0 = ang(p0), t1 = ang(p1);
        const full = len3(sub3(p0, p1)) < 1e-6;
        let dt = full ? 2 * Math.PI : t1 - t0;
        if (!full) {
          if (same) {
            while (dt <= 0) dt += 2 * Math.PI;
          } else {
            while (dt >= 0) dt -= 2 * Math.PI;
          }
        } else if (!same) dt = -dt;
        const m = Math.max(4, Math.min(720, Math.ceil(Math.abs(dt) * Math.max(ra, rb) / SEG)));
        const pts = [];
        for (let k = 0; k <= m; k++) {
          const t = t0 + dt * k / m;
          pts.push(add3(ax.o, add3(mul3(ax.x, ra * cos(t)), mul3(ax.y, rb * sin(t)))));
        }
        pts[0] = p0;
        pts[m] = p1;
        return { pts, ...c.type === "CIRCLE" ? { arc: { c: ax.o, z: same ? ax.z : mul3(ax.z, -1), r: ra } } : {} };
      }
      const bs = part(c, "B_SPLINE_CURVE_WITH_KNOTS") ?? part(c, "B_SPLINE_CURVE");
      if (bs) {
        const base = part(c, "B_SPLINE_CURVE") ?? bs;
        const kn = part(c, "B_SPLINE_CURVE_WITH_KNOTS");
        const off = base === bs ? 1 : 0;
        const deg = base.args[off];
        const ctrl = base.args[off + 1].map(P);
        const ka = kn === base ? kn.args.slice(off + 5) : kn.args;
        const mults = ka[0], knotsV = ka[1];
        const knots = [];
        mults.forEach((m, k) => {
          for (let j = 0; j < m; j++) knots.push(knotsV[k]);
        });
        const rat = part(c, "RATIONAL_B_SPLINE_CURVE");
        const w = rat ? rat.args[0] : ctrl.map(() => 1);
        const at2 = (u) => {
          let k = deg;
          while (k < knots.length - deg - 2 && u >= knots[k + 1]) k++;
          const d = [];
          for (let j = 0; j <= deg; j++) {
            const q = ctrl[k - deg + j], ww = w[k - deg + j];
            d.push([mul3(q, ww), ww]);
          }
          for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) {
            const i0 = k - deg + j;
            const den = knots[i0 + deg - r + 1] - knots[i0];
            const a2 = den === 0 ? 0 : (u - knots[i0]) / den;
            d[j] = [add3(mul3(d[j - 1][0], 1 - a2), mul3(d[j][0], a2)), d[j - 1][1] * (1 - a2) + d[j][1] * a2];
          }
          return mul3(d[deg][0], 1 / d[deg][1]);
        };
        const u0 = knots[deg], u1 = knots[knots.length - deg - 1];
        const N = 400;
        const samp = [];
        for (let k = 0; k <= N; k++) samp.push(at2(u0 + (u1 - u0) * k / N));
        const near = (p) => samp.reduce((b2, q, k) => len3(sub3(q, p)) < len3(sub3(samp[b2], p)) ? k : b2, 0);
        let a = near(p0), b = near(p1);
        if (a === b && len3(sub3(p0, p1)) < 1e-6) {
          a = 0;
          b = N;
        }
        let pts;
        if (same) pts = a <= b ? samp.slice(a, b + 1) : [...samp.slice(a), ...samp.slice(1, b + 1)];
        else pts = a >= b ? samp.slice(b, a + 1).reverse() : [...samp.slice(0, a + 1).reverse(), ...samp.slice(b).reverse().slice(1)];
        if (pts.length < 2) pts = [p0, p1];
        pts[0] = p0;
        pts[pts.length - 1] = p1;
        return { pts };
      }
      return { pts: [p0, p1] };
    };
    const flatSpline = (se) => {
      const bs = part(se, "B_SPLINE_SURFACE_WITH_KNOTS") ?? part(se, "B_SPLINE_SURFACE");
      if (!bs) return null;
      const base = part(se, "B_SPLINE_SURFACE") ?? bs;
      const net = base.args[base === bs ? 3 : 2];
      if (!Array.isArray(net) || !net.length || !Array.isArray(net[0])) return null;
      const P3 = net.map((row) => row.map(P));
      const all = P3.flat();
      const o = P3[0][0];
      const su = sub3(P3[P3.length - 1][0], o), sv = sub3(P3[0][P3[0].length - 1], o);
      let n = cross3(su, sv);
      if (len3(n) < 1e-9) {
        const far = all.reduce((b, q) => len3(sub3(q, o)) > len3(sub3(b, o)) ? q : b, o);
        n = cross3(sub3(far, o), su);
      }
      if (len3(n) < 1e-9) return null;
      n = unit3(n);
      const size = Math.max(lowHigh(all.map((q) => len3(sub3(q, o))))[1], 1);
      if (all.some((q) => Math.abs(dot3(sub3(q, o), n)) > 1e-6 * size)) return null;
      return { kind: "plane", o, n, x: unit3(len3(su) > 1e-9 ? su : sv) };
    };
    const facesOf = (shells) => {
      const faces = [];
      for (const sr of shells) {
        if (!isRef(sr)) continue;
        const shell = get(sr);
        for (const fr of shell.args[1]) {
          if (!isRef(fr)) continue;
          const f = get(fr);
          if (f.type !== "ADVANCED_FACE" && f.type !== "FACE_SURFACE") continue;
          const se = get(f.args[2]);
          let surf;
          if (se.type === "PLANE") {
            const ax = axis2(se.args[1]);
            surf = { kind: "plane", o: ax.o, n: ax.z, x: ax.x };
          } else if (se.type === "CYLINDRICAL_SURFACE") {
            const ax = axis2(se.args[1]);
            surf = { kind: "cyl", a: ax.o, d: ax.z, x: ax.x, r: se.args[2] * unitMm };
          } else surf = flatSpline(se) ?? { kind: "other", type: se.type === "COMPLEX" ? se.parts?.map((p) => p.type).join("+") ?? "COMPLEX" : se.type };
          const sense = f.args[3]?.enum !== "F";
          const loops = [];
          for (const br of f.args[1]) {
            const b = get(br);
            const loop = get(b.args[1]);
            if (loop.type !== "EDGE_LOOP") continue;
            const bsense = b.args[2]?.enum !== "F";
            let edges = [];
            for (const oer of loop.args[1]) {
              const oe = get(oer);
              const ec = get(oe.args[3]);
              const ori = oe.args[4]?.enum !== "F";
              const v0 = P(get(ec.args[1]).args[1]), v1 = P(get(ec.args[2]).args[1]);
              const same = ec.args[4]?.enum !== "F";
              const cp = curvePts(ec.args[3], v0, v1, same);
              let pts = cp.pts;
              let arc = cp.arc;
              if (!ori) {
                pts = pts.slice().reverse();
                if (arc) arc = { ...arc, z: mul3(arc.z, -1) };
              }
              edges.push({ id: oe.args[3].ref, pts, ...arc ? { arc } : {}, ...cp.line ? { line: true } : {} });
            }
            if (!bsense) edges = edges.reverse().map((e) => ({ ...e, pts: e.pts.slice().reverse(), ...e.arc ? { arc: { ...e.arc, z: mul3(e.arc.z, -1) } } : {} }));
            loops.push({ outer: b.type === "FACE_OUTER_BOUND", edges });
          }
          faces.push({ id: fr.ref, surf, sense, loops });
        }
      }
      return faces;
    };
    const raw = [];
    for (const [id, e] of E) {
      if (e.type === "MANIFOLD_SOLID_BREP" || e.type === "BREP_WITH_VOIDS") raw.push({ id, name: String(e.args[0] ?? ""), kind: "solid", shells: [e.args[1]] });
      else if (e.type === "SHELL_BASED_SURFACE_MODEL") raw.push({ id, name: String(e.args[0] ?? ""), kind: "surface", shells: e.args[1] });
    }
    if (!raw.length) {
      for (const [id, e] of E) if (e.type === "CLOSED_SHELL" || e.type === "OPEN_SHELL") raw.push({ id, name: String(e.args[0] ?? ""), kind: e.type === "CLOSED_SHELL" ? "solid" : "surface", shells: [{ ref: id }] });
    }
    if (!raw.length) throw new Error("No solid or surface in this STEP file");
    const pdName = /* @__PURE__ */ new Map();
    for (const [id, e] of E) {
      if (e.type !== "PRODUCT_DEFINITION" && e.type !== "PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS") continue;
      try {
        const form = get(e.args[2]);
        const prod = get(form.args[2]);
        pdName.set(id, String(prod.args[1] || prod.args[0] || "").replace(/^\(unsaved\)$/i, "").trim());
      } catch {
      }
    }
    const parents = /* @__PURE__ */ new Map();
    for (const e of E.values()) if (e.type === "NEXT_ASSEMBLY_USAGE_OCCURRENCE" && isRef(e.args[3]) && isRef(e.args[4])) {
      const l = parents.get(e.args[4].ref) ?? [];
      l.push(e.args[3].ref);
      parents.set(e.args[4].ref, l);
    }
    const qtyMemo = /* @__PURE__ */ new Map();
    const qtyOf = (pd, depth = 0) => {
      if (qtyMemo.has(pd)) return qtyMemo.get(pd);
      const ps = parents.get(pd);
      const q = !ps || depth > 50 ? 1 : ps.reduce((n, p) => n + qtyOf(p, depth + 1), 0);
      qtyMemo.set(pd, q);
      return q;
    };
    const repPD = /* @__PURE__ */ new Map();
    for (const e of E.values()) if (e.type === "SHAPE_DEFINITION_REPRESENTATION" && isRef(e.args[0]) && isRef(e.args[1])) {
      const pds = E.get(e.args[0].ref);
      if (pds && isRef(pds.args[2]) && pdName.has(pds.args[2].ref)) repPD.set(e.args[1].ref, pds.args[2].ref);
    }
    const links = /* @__PURE__ */ new Map();
    const link = (a, b) => {
      links.set(a, [...links.get(a) ?? [], b]);
      links.set(b, [...links.get(b) ?? [], a]);
    };
    for (const e of E.values()) if (e.type === "SHAPE_REPRESENTATION_RELATIONSHIP" && isRef(e.args[2]) && isRef(e.args[3])) link(e.args[2].ref, e.args[3].ref);
    const itemRep = /* @__PURE__ */ new Map();
    for (const [id, e] of E) if (e.type.endsWith("REPRESENTATION") && Array.isArray(e.args[1])) {
      for (const v of e.args[1]) if (isRef(v)) itemRep.set(v.ref, id);
    }
    const pdOfBody = (b) => {
      const r0 = itemRep.get(b);
      if (r0 === void 0) return null;
      const seen = /* @__PURE__ */ new Set([r0]);
      const q = [r0];
      while (q.length) {
        const r = q.shift();
        if (repPD.has(r)) return repPD.get(r);
        for (const n of links.get(r) ?? []) if (!seen.has(n)) {
          seen.add(n);
          q.push(n);
        }
      }
      return null;
    };
    const looks = stepLooks(E);
    const shellIds = (b) => b.shells.filter(isRef).map((r) => r.ref);
    const perPD = /* @__PURE__ */ new Map();
    const withPD = raw.map((b) => {
      const pd = pdOfBody(b.id);
      if (pd !== null) perPD.set(pd, (perPD.get(pd) ?? 0) + 1);
      return { ...b, pd };
    });
    const nth = /* @__PURE__ */ new Map();
    const bodies = withPD.map((b, i) => {
      let name;
      if (b.pd !== null) {
        const pn = pdName.get(b.pd) ?? "";
        const n = (nth.get(b.pd) ?? 0) + 1;
        nth.set(b.pd, n);
        name = perPD.get(b.pd) > 1 ? `${pn || "Part"} ${b.name && b.name !== pn ? b.name : n}` : pn || b.name || `Body ${i + 1}`;
      } else name = b.name || `Body ${i + 1}`;
      let solid = null;
      return {
        id: b.id,
        name: name.trim(),
        kind: b.kind,
        qty: b.pd !== null ? qtyOf(b.pd) : 1,
        ...b.pd !== null && looks.material.get(b.pd) ? { material: looks.material.get(b.pd) } : {},
        get solid() {
          if (!solid) {
            const problems = [];
            let faces = [];
            try {
              faces = facesOf(b.shells);
            } catch (e) {
              problems.push(e.message);
            }
            let color = looks.color.get(b.id) ?? shellIds(b).map((id) => looks.color.get(id)).find(Boolean);
            const faceColor = {};
            for (const f of faces) {
              const c = looks.color.get(f.id);
              if (c) faceColor[f.id] = c;
            }
            if (!color) {
              const n = /* @__PURE__ */ new Map();
              for (const c of Object.values(faceColor)) n.set(c.join(), (n.get(c.join()) ?? 0) + 1);
              const top = [...n.entries()].sort((x, y) => y[1] - x[1])[0];
              if (top && top[1] * 2 >= faces.length) color = top[0].split(",").map(Number);
            }
            solid = { faces, unitMm, name: name.trim(), problems, ...color ? { color } : {}, ...Object.keys(faceColor).length ? { faceColor } : {} };
          }
          return solid;
        }
      };
    });
    return { bodies, unitMm };
  }
  function normalAt(f, p) {
    const s = f.surf;
    const k = f.sense ? 1 : -1;
    if (s.kind === "plane") return mul3(s.n, k);
    if (s.kind === "cyl") {
      const v = sub3(p, s.a);
      return mul3(unit3(sub3(v, mul3(s.d, dot3(v, s.d)))), k);
    }
    return null;
  }
  var NAMED = {
    red: [1, 0, 0],
    green: [0, 1, 0],
    blue: [0, 0, 1],
    yellow: [1, 1, 0],
    magenta: [1, 0, 1],
    cyan: [0, 1, 1],
    black: [0, 0, 0],
    white: [1, 1, 1]
  };
  function stepLooks(E) {
    const color = /* @__PURE__ */ new Map();
    const colorOf = (v, depth) => {
      if (depth > 10) return null;
      if (Array.isArray(v)) {
        for (const x of v) {
          const c = colorOf(x, depth);
          if (c) return c;
        }
        return null;
      }
      if (!isRef(v)) return null;
      const e = E.get(v.ref);
      if (!e || e.type === "CURVE_STYLE" || e.type === "POINT_STYLE" || e.type === "TEXT_STYLE") return null;
      if (e.type === "COLOUR_RGB") return [Number(e.args[1]), Number(e.args[2]), Number(e.args[3])];
      if (e.type === "DRAUGHTING_PRE_DEFINED_COLOUR") return NAMED[String(e.args[0]).toLowerCase()] ?? null;
      for (const a of e.args) {
        const c = colorOf(a, depth + 1);
        if (c) return c;
      }
      return null;
    };
    const overriding = [];
    for (const e of E.values()) {
      if (e.type !== "STYLED_ITEM" && e.type !== "OVER_RIDING_STYLED_ITEM") continue;
      const item = e.args[2];
      if (!isRef(item)) continue;
      const c = colorOf(e.args[1], 0);
      if (!c || c.some((x) => !Number.isFinite(x))) continue;
      if (e.type === "OVER_RIDING_STYLED_ITEM") overriding.push([item.ref, c]);
      else if (!color.has(item.ref)) color.set(item.ref, c);
    }
    for (const [id, c] of overriding) color.set(id, c);
    const material = /* @__PURE__ */ new Map();
    const pdOf = (v) => {
      if (!isRef(v)) return null;
      const e = E.get(v.ref);
      if (!e) return null;
      if (e.type === "PRODUCT_DEFINITION" || e.type === "PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS") return v.ref;
      if (e.type === "PRODUCT_DEFINITION_SHAPE") return pdOf(e.args[2]);
      return null;
    };
    const clean = (x) => typeof x === "string" ? x.trim() : "";
    for (const e of E.values()) if (e.type === "MATERIAL_DESIGNATION" && clean(e.args[0])) {
      const items = Array.isArray(e.args[1]) ? e.args[1] : [e.args[1]];
      for (const it of items) {
        const pd = pdOf(it);
        if (pd !== null && !material.has(pd)) material.set(pd, clean(e.args[0]));
      }
    }
    const repOfProp = /* @__PURE__ */ new Map();
    for (const e of E.values()) if (e.type === "PROPERTY_DEFINITION_REPRESENTATION" && isRef(e.args[0]) && isRef(e.args[1])) repOfProp.set(e.args[0].ref, e.args[1].ref);
    for (const [id, e] of E) {
      if (e.type !== "PROPERTY_DEFINITION" || /density|mass/i.test(clean(e.args[1])) || !/material/i.test(clean(e.args[1]) || clean(e.args[0]))) continue;
      const pd = pdOf(e.args[2]);
      const rep = repOfProp.get(id);
      if (pd === null || rep === void 0 || material.has(pd)) continue;
      const r = E.get(rep);
      const items = r && Array.isArray(r.args[1]) ? r.args[1] : [];
      for (const it of items) {
        const d = isRef(it) ? E.get(it.ref) : void 0;
        if (d?.type !== "DESCRIPTIVE_REPRESENTATION_ITEM") continue;
        const m = clean(d.args[1]) || clean(d.args[0]);
        if (m && !/^(material( name)?|density)$/i.test(m)) {
          material.set(pd, m);
          break;
        }
      }
    }
    return { color, material };
  }

  // ../../m0ti0n/gnezdo-dev/frontend/src/import/step/cylStrips.ts
  var TAU = 2 * Math.PI;
  var wrap = (t) => {
    while (t > Math.PI) t -= TAU;
    while (t <= -Math.PI) t += TAU;
    return t;
  };
  function cylStrips(f, minDeg = 0) {
    const s = f.surf;
    if (s.kind !== "cyl") return null;
    const y = cross3(s.d, s.x);
    const ang = (p) => {
      const v = sub3(p, s.a);
      return atan2(dot3(v, y), dot3(v, s.x));
    };
    const len = (p) => dot3(sub3(p, s.a), s.d);
    const at2 = (u, h) => add3(add3(s.a, mul3(s.d, h)), add3(mul3(s.x, s.r * cos(u)), mul3(y, s.r * sin(u))));
    const loops = f.loops.map((l) => {
      const pts = [];
      for (const e of l.edges) for (const p of e.pts) {
        const q = pts[pts.length - 1];
        if (!q || Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) > 1e-9) pts.push(p);
      }
      if (pts.length > 2) {
        const a = pts[0], b = pts[pts.length - 1];
        if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-9) pts.pop();
      }
      const uh = [];
      for (const p of pts) {
        const t = ang(p);
        uh.push([uh.length ? uh[uh.length - 1][0] + wrap(t - ang(pts[uh.length - 1])) : t, len(p)]);
      }
      const net = uh.length ? uh[uh.length - 1][0] + wrap(ang(pts[0]) - ang(pts[pts.length - 1])) - uh[0][0] : 0;
      return { uh, net };
    }).filter((l) => l.uh.length >= 2);
    if (!loops.length) return null;
    const bands = loops.filter((l) => Math.abs(Math.abs(l.net) - TAU) < 1);
    const closed = loops.filter((l) => Math.abs(l.net) < 1);
    let lo, hi;
    const polys = [];
    if (bands.length === 2) {
      const band = (l) => {
        const seq = l.net < 0 ? l.uh.slice().reverse() : l.uh.slice();
        const two = [...seq, ...seq.map(([u, h]) => [u + TAU, h]), [seq[0][0] + 2 * TAU, seq[0][1]]];
        const u0 = Math.ceil(seq[0][0] / TAU) * TAU;
        const cut = (k, u) => {
          const [a2, b2] = [two[k], two[k + 1]];
          const t = (u - a2[0]) / (b2[0] - a2[0] || 1);
          return [u, a2[1] + (b2[1] - a2[1]) * t];
        };
        const out = [];
        for (let k = 0; k < two.length - 1; k++) {
          const [a2, b2] = [two[k], two[k + 1]];
          if (a2[0] <= u0 && b2[0] > u0 && !out.length) out.push(cut(k, u0));
          if (out.length && b2[0] < u0 + TAU) out.push(b2);
          if (out.length && a2[0] < u0 + TAU && b2[0] >= u0 + TAU) {
            out.push(cut(k, u0 + TAU));
            break;
          }
        }
        return out.map(([u, h]) => [u - u0, h]);
      };
      const [a, b] = bands.map(band);
      if (a.length < 2 || b.length < 2) return null;
      polys.push([...a, ...b.reverse()]);
      lo = 0;
      hi = TAU;
      for (const l of closed) polys.push(shiftInto(l.uh, lo, hi));
    } else if (!bands.length && closed.length) {
      const span = (l) => {
        const u = l.uh.map((p) => p[0]);
        return Math.max(...u) - Math.min(...u);
      };
      const outer = closed.reduce((b, l) => span(l) > span(b) ? l : b);
      lo = Math.min(...outer.uh.map((p) => p[0]));
      hi = Math.max(...outer.uh.map((p) => p[0]));
      polys.push(outer.uh);
      for (const l of closed) if (l !== outer) polys.push(shiftInto(l.uh, lo, hi));
    } else return null;
    if (hi - lo < minDeg * Math.PI / 180) return null;
    const perTurn = s.r < 8 ? 12 : s.r < 25 ? 24 : s.r < 100 ? 48 : 72;
    const n = Math.max(2, Math.ceil(perTurn * (hi - lo) / TAU));
    const w = (hi - lo) / n;
    const strips = [];
    for (let j = 0; j < n; j++) {
      const a = lo + j * w, b = a + w;
      const ov = w * 0.1;
      const out = [];
      for (const p of polys) {
        const c = clip(clip(p, j ? a - ov : a, 1), j < n - 1 ? b + ov : b, -1);
        if (c.length >= 3) out.push(c.map(([u, h]) => at2(u, h)));
      }
      const um = (a + b) / 2;
      strips.push({ loops: out, n: add3(mul3(s.x, cos(um)), mul3(y, sin(um))), segs: [] });
    }
    for (const l of f.loops) for (const e of l.edges) for (let k = 1; k < e.pts.length; k++) {
      const p = e.pts[k - 1], q = e.pts[k];
      let u = ang(mul3(add3(p, q), 0.5));
      while (u < lo - 1e-6) u += TAU;
      while (u >= lo + TAU - 1e-6) u -= TAU;
      const j = Math.min(n - 1, Math.max(0, Math.floor((u - lo) / w)));
      strips[j].segs.push({ id: e.id, a: p, b: q });
    }
    return strips.filter((st) => st.loops.length || st.segs.length);
  }
  function shiftInto(uh, lo, hi) {
    const m = uh.reduce((s, p) => s + p[0], 0) / uh.length;
    let k = 0;
    while (m + k * TAU < lo) k++;
    while (m + k * TAU > hi) k--;
    return uh.map(([u, h]) => [u + k * TAU, h]);
  }
  function clip(p, at2, side) {
    const out = [];
    const inside2 = (q) => (q[0] - at2) * side >= 0;
    for (let k = 0; k < p.length; k++) {
      const a = p[k], b = p[(k + 1) % p.length];
      const ia = inside2(a), ib = inside2(b);
      if (ia) out.push(a);
      if (ia !== ib) {
        const t = (at2 - a[0]) / (b[0] - a[0]);
        out.push([at2, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  }

  // ../../m0ti0n/gnezdo-dev/frontend/src/import/step/zbuf.ts
  function newZView(w0, h0, k, old) {
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k)), n = w * h;
    if (old && old.w === w && old.h === h) {
      old.z.fill(Infinity);
      old.id.fill(-1);
      old.rgba.fill(0);
      old.grad = [];
      old.k = k;
      return old;
    }
    const z = new Float32Array(n);
    z.fill(Infinity);
    const id = new Int32Array(n);
    id.fill(-1);
    return { w, h, k, grad: [], z, id, rgba: new Uint8ClampedArray(n * 4) };
  }
  var cnt = new Int32Array(1024);
  var at0 = new Int32Array(1025);
  var xsBuf = new Float64Array(4096);
  function fillPiece(v, loops, id, rgb) {
    const k = v.k;
    let np = 0;
    for (const lp of loops) np += lp.length;
    if (np < 3) return;
    let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0, y0 = Infinity, y1 = -Infinity;
    for (const lp of loops) for (let i = 0; i < lp.length; i++) {
      const a = lp[i], b = lp[(i + 1) % lp.length];
      const ax = a[0] * k, ay = a[1] * k, bx = b[0] * k, by = b[1] * k;
      nx += (ay - by) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (ax + bx);
      nz += (ax - bx) * (ay + by);
      cx += ax;
      cy += ay;
      cz += a[2];
      if (ay < y0) y0 = ay;
      if (ay > y1) y1 = ay;
    }
    cx /= np;
    cy /= np;
    cz /= np;
    const nl = Math.hypot(nx, ny, nz) || 1;
    if (Math.abs(nz) / nl < 1e-3) return;
    const A = -nx / nz, B = -ny / nz;
    v.grad[id] = Math.hypot(A, B);
    const r0 = Math.max(0, Math.ceil(y0 - 0.5)), r1 = Math.min(v.h - 1, Math.floor(y1 - 0.5));
    if (r1 < r0) return;
    const nr = r1 - r0 + 1;
    if (cnt.length < nr) {
      cnt = new Int32Array(nr * 2);
      at0 = new Int32Array(nr * 2 + 1);
    }
    cnt.fill(0, 0, nr);
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 1) {
        at0[0] = 0;
        for (let r = 0; r < nr; r++) at0[r + 1] = at0[r] + cnt[r];
        if (xsBuf.length < at0[nr]) xsBuf = new Float64Array(at0[nr] * 2);
        cnt.fill(0, 0, nr);
      }
      for (const lp of loops) for (let i = 0; i < lp.length; i++) {
        const a = lp[i], b = lp[(i + 1) % lp.length];
        const ay = a[1] * k, by = b[1] * k;
        if (ay === by) continue;
        const lx = (ay < by ? a[0] : b[0]) * k, ly = Math.min(ay, by), hx = (ay < by ? b[0] : a[0]) * k, hy = Math.max(ay, by);
        const ra = Math.max(r0, Math.ceil(ly - 0.5)), rb = Math.min(r1, Math.ceil(hy - 0.5) - 1);
        if (pass === 0) {
          for (let r = ra; r <= rb; r++) cnt[r - r0]++;
          continue;
        }
        const dx = (hx - lx) / (hy - ly);
        for (let r = ra; r <= rb; r++) xsBuf[at0[r - r0] + cnt[r - r0]++] = lx + (r + 0.5 - ly) * dx;
      }
    }
    const W = v.w, Z = v.z, ID2 = v.id, RGBA = v.rgba, xs = xsBuf;
    for (let r = r0; r <= r1; r++) {
      const s0 = at0[r - r0], s1 = at0[r - r0 + 1];
      if (s1 - s0 < 2) continue;
      for (let p = s0 + 1; p < s1; p++) {
        const x = xs[p];
        let q = p - 1;
        while (q >= s0 && xs[q] > x) {
          xs[q + 1] = xs[q];
          q--;
        }
        xs[q + 1] = x;
      }
      const rowZ = cz + B * (r + 0.5 - cy);
      for (let m = s0; m + 1 < s1; m += 2) {
        const c0 = Math.max(0, Math.ceil(xs[m] - 0.5)), c1 = Math.min(W - 1, Math.floor(xs[m + 1] - 0.5));
        let zz = rowZ + A * (c0 + 0.5 - cx);
        for (let c = c0, o1 = r * W + c0; c <= c1; c++, o1++, zz += A) {
          if (zz >= Z[o1]) continue;
          Z[o1] = zz;
          ID2[o1] = id;
          const o = o1 * 4;
          if (rgb) {
            RGBA[o] = rgb[0];
            RGBA[o + 1] = rgb[1];
            RGBA[o + 2] = rgb[2];
            RGBA[o + 3] = 255;
          } else RGBA[o + 3] = 0;
        }
      }
    }
  }
  function seenAt(v, x, y, z, eps) {
    const c = Math.floor(x * v.k), r = Math.floor(y * v.k);
    const W = v.w, H = v.h, Z = v.z, ID2 = v.id, G = v.grad;
    if (r < 1 || c < 1 || r >= H - 1 || c >= W - 1) return true;
    const z0 = z - eps;
    let at2 = r * W + c, id = ID2[at2];
    if (id < 0 || Z[at2] >= z0 - 1.5 * G[id]) return true;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      at2 = (r + dr) * W + c + dc;
      id = ID2[at2];
      if (id < 0 || Z[at2] >= z0 - 1.5 * G[id]) return true;
    }
    return false;
  }
  var sx = new Float64Array(1024);
  var sy = new Float64Array(1024);
  var ss = new Uint8Array(1024);
  function traceSeen(v, pts, eps, seen, hidden) {
    if (pts.length < 2) return;
    let m = 0;
    const put = (x, y, st) => {
      if (m === sx.length) {
        const nx = new Float64Array(m * 2), ny = new Float64Array(m * 2), ns = new Uint8Array(m * 2);
        nx.set(sx);
        ny.set(sy);
        ns.set(ss);
        sx = nx;
        sy = ny;
        ss = ns;
      }
      sx[m] = x;
      sy[m] = y;
      ss[m++] = st;
    };
    const a0 = pts[0];
    put(a0[0], a0[1], 2 | (seenAt(v, a0[0], a0[1], a0[2], eps) ? 1 : 0));
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) * v.k / 1.5));
      for (let j = 1; j <= n; j++) {
        const t = j / n, x = a[0] + dx * t, y = a[1] + dy * t;
        put(x, y, (j === n ? 2 : 0) | (seenAt(v, x, y, a[2] + dz * t, eps) ? 1 : 0));
      }
    }
    if (m > 3) {
      let r0 = 0;
      let prev = -1;
      for (let i = 1; i <= m; i++) {
        if (i < m && (ss[i] & 1) === (ss[r0] & 1)) continue;
        if (i - r0 < 3) {
          const side = prev >= 0 ? prev : i < m ? ss[i] & 1 : -1;
          if (side >= 0) for (let q = r0; q < i; q++) ss[q] = ss[q] & 2 | side;
        }
        prev = ss[i - 1] & 1;
        r0 = i;
      }
    }
    let cur = ss[0] & 1;
    (cur ? seen : hidden)?.moveTo(sx[0], sy[0]);
    for (let i = 1; i < m; i++) {
      const now = ss[i] & 1;
      if (now !== cur) {
        const x = (sx[i - 1] + sx[i]) / 2, y = (sy[i - 1] + sy[i]) / 2;
        (cur ? seen : hidden)?.lineTo(x, y);
        cur = now;
        (cur ? seen : hidden)?.moveTo(x, y);
      }
      if (ss[i] & 2) (cur ? seen : hidden)?.lineTo(sx[i], sy[i]);
    }
  }

  // ../../m0ti0n/gnezdo-dev/frontend/src/import/step/unfold.ts
  var I = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
  var app = (g, p) => [
    g.R[0] * p[0] + g.R[1] * p[1] + g.R[2] * p[2] + g.t[0],
    g.R[3] * p[0] + g.R[4] * p[1] + g.R[5] * p[2] + g.t[1],
    g.R[6] * p[0] + g.R[7] * p[1] + g.R[8] * p[2] + g.t[2]
  ];
  var rot = (g, v) => [g.R[0] * v[0] + g.R[1] * v[1] + g.R[2] * v[2], g.R[3] * v[0] + g.R[4] * v[1] + g.R[5] * v[2], g.R[6] * v[0] + g.R[7] * v[1] + g.R[8] * v[2]];
  var compose = (a, b) => {
    const R = new Array(9).fill(0);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) R[i * 3 + j] += a.R[i * 3 + k] * b.R[k * 3 + j];
    return { R, t: app(a, b.t) };
  };
  var rotAbout = (a, d, th) => {
    const c = cos(th), s = sin(th), C = 1 - c, [x, y, z] = d;
    const R = [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
    const g = { R, t: [0, 0, 0] };
    return { R, t: sub3(a, app(g, a)) };
  };
  var move = (v) => ({ R: I.R, t: v });
  var newell = (pts) => {
    const n = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    return n;
  };
  var loopPts = (l) => l.edges.flatMap((e) => e.pts.slice(0, -1));
  function planeArea(f) {
    if (f.surf.kind !== "plane" || !f.loops.length) return { area: 0, c: [0, 0, 0] };
    const n = f.surf.n;
    const areas = f.loops.map((l) => Math.abs(dot3(newell(loopPts(l)), n)) / 2);
    const outer = areas.indexOf(Math.max(...areas));
    const pts = loopPts(f.loops[outer]);
    const c = mul3(pts.reduce((s, p) => add3(s, p), [0, 0, 0]), 1 / Math.max(1, pts.length));
    return { area: areas[outer] - areas.reduce((s, a, i) => i === outer ? s : s + a, 0), c };
  }
  function inside(f, p) {
    if (f.surf.kind !== "plane") return false;
    const { n, x } = f.surf;
    const y = cross3(n, x);
    const to2 = (q) => {
      const v = sub3(q, f.surf.kind === "plane" ? f.surf.o : q);
      return [dot3(v, x), dot3(v, y)];
    };
    const areas = f.loops.map((l) => Math.abs(dot3(newell(loopPts(l)), n)));
    const lp = loopPts(f.loops[areas.indexOf(Math.max(...areas))]).map(to2);
    const [px, py] = to2(p);
    let c = false;
    for (let i = 0, j = lp.length - 1; i < lp.length; j = i++) {
      const [xi, yi] = lp[i], [xj, yj] = lp[j];
      if (yi > py !== yj > py && px < (xj - xi) * (py - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function thicknessOf(s) {
    const planes = s.faces.map((f) => ({ f, ...planeArea(f) })).filter((p) => p.f.surf.kind === "plane" && p.area > 1e-3);
    const votes = /* @__PURE__ */ new Map();
    for (let i = 0; i < planes.length; i++) {
      const a = planes[i], na = normalAt(a.f, a.c);
      let near = null;
      for (let j = 0; j < planes.length; j++) {
        if (i === j) continue;
        const b = planes[j], nb = normalAt(b.f, b.c);
        if (dot3(na, nb) > -0.9999) continue;
        const d = -dot3(sub3(b.c, a.c), na);
        if (d <= 0.05 || near && d >= near.d) continue;
        const foot = add3(b.c, mul3(na, d));
        if (!inside(a.f, foot) && !inside(b.f, sub3(a.c, mul3(na, d)))) continue;
        near = { d, area: Math.min(a.area, b.area) };
      }
      if (!near) continue;
      const k = Math.round(near.d * 100) / 100;
      votes.set(k, (votes.get(k) ?? 0) + near.area);
    }
    if (!votes.size) return null;
    const best = [...votes.entries()].sort((x, y) => y[1] - x[1])[0];
    return best[0];
  }
  function wallPairs(s, t) {
    const planes = s.faces.map((f, i) => ({ f, i, ...planeArea(f) })).filter((p) => p.f.surf.kind === "plane" && p.area > 1e-3);
    const out = [];
    for (const a of planes) {
      const na = normalAt(a.f, a.c);
      let near = null;
      for (const b of planes) {
        if (a === b) continue;
        const nb = normalAt(b.f, b.c);
        if (dot3(na, nb) > -0.9999) continue;
        const d = -dot3(sub3(b.c, a.c), na);
        if (d <= 0.05 || near && d >= near.d) continue;
        const foot = add3(b.c, mul3(na, d));
        if (!inside(a.f, foot) && !inside(b.f, sub3(a.c, mul3(na, d)))) continue;
        near = { d, j: b.i };
      }
      if (near && Math.abs(near.d - t) <= Math.max(0.02, 0.01 * t) && a.i < near.j) out.push([a.i, near.j]);
    }
    return out;
  }
  var angleOn = (a, d, r0, q) => {
    const v = sub3(q, a);
    const rq = sub3(v, mul3(d, dot3(v, d)));
    return atan2(dot3(d, cross3(r0, rq)), dot3(r0, rq));
  };
  function unfold(s, opt = 0.25) {
    const opts = typeof opt === "number" ? { kFactor: opt } : opt;
    if (opts.base !== void 0) return unfoldFrom(s, opts);
    const areas = s.faces.map((f) => planeArea(f).area);
    const most = Math.max(0, ...areas);
    const cands = areas.map((a, i) => ({ a, i })).filter((x) => x.a > 0 && x.a >= most * (1 - 1e-3)).map((x) => x.i);
    if (cands.length <= 1) return unfoldFrom(s, opts);
    const pts = s.faces.flatMap((f) => f.loops.flatMap((l) => l.edges.flatMap((e) => e.pts)));
    const mid = [0, 1, 2].map((k) => {
      const v = pts.map((p) => p[k]).sort((x, y) => x - y);
      return v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
    });
    const out = (i) => {
      const f = s.faces[i], c = planeArea(f).c, n = normalAt(f, c);
      return n ? dot3(sub3(c, mid), n) : 0;
    };
    const tried = cands.slice(0, 6).map((i) => ({ i, u: unfoldFrom(s, { ...opts, base: i }), out: out(i) }));
    tried.sort((x, y) => x.u.stats.openEnds - y.u.stats.openEnds || (x.u.stats.walls ?? 0) - (y.u.stats.walls ?? 0) || x.u.problems.length - y.u.problems.length || y.u.stats.skin - x.u.stats.skin || y.out - x.out);
    return tried[0].u;
  }
  function unfoldFrom(s, opts) {
    const kFactor = opts.kFactor, flip = !!opts.flip;
    const problems = [...s.problems];
    const t = thicknessOf(s);
    if (t === null) problems.push("The thickness was not found (no two flat faces one behind the other)");
    const T = t ?? 0;
    const faces = s.faces;
    const stats = { faces: faces.length, skin: 0, planes: 0, cylinders: 0, other: faces.filter((f) => f.surf.kind === "other").length, openEnds: 0 };
    const byEdge = /* @__PURE__ */ new Map();
    faces.forEach((f, i) => f.loops.forEach((l) => l.edges.forEach((e) => {
      const l2 = byEdge.get(e.id) ?? [];
      if (!l2.includes(i)) l2.push(i);
      byEdge.set(e.id, l2);
    })));
    const areas = faces.map((f) => planeArea(f).area);
    const base = opts.base !== void 0 && faces[opts.base]?.surf.kind === "plane" ? opts.base : areas.indexOf(Math.max(...areas));
    if (base < 0 || areas[base] <= 0) return { thickness: t, kFactor, bends: [], outline: [], bendLines: [], box: { x0: 0, y0: 0, x1: 0, y1: 0 }, stats, problems: [...problems, "No flat face to start from"], skinFaces: [] };
    const flat = /* @__PURE__ */ new Map();
    const cyl = /* @__PURE__ */ new Map();
    const bends = [];
    flat.set(base, I);
    const queue = [base];
    const mid = (pts) => pts[Math.floor(pts.length / 2)];
    const tangent = (fa, fb, p) => {
      const a = normalAt(fa, p), b = normalAt(fb, p);
      return !!a && !!b && dot3(a, b) > 0.999;
    };
    const cylPt = (m, p) => {
      const v2 = sub3(p, m.a), s0 = dot3(v2, m.d);
      const phi = angleOn(m.a, m.d, m.r0, p) * m.sgn;
      return app(m.g, add3(add3(add3(m.a, mul3(m.d, s0)), m.r0), mul3(m.dir, phi * m.rn)));
    };
    while (queue.length) {
      const i = queue.shift();
      const F = faces[i];
      for (const l of F.loops) for (const e of l.edges) {
        for (const j of byEdge.get(e.id) ?? []) {
          if (j === i || flat.has(j) || cyl.has(j)) continue;
          const G = faces[j];
          if (G.surf.kind === "other") continue;
          const p = mid(e.pts);
          if (!tangent(F, G, p)) continue;
          if (F.surf.kind === "plane" && G.surf.kind === "plane") {
            flat.set(j, flat.get(i));
            queue.push(j);
            continue;
          }
          if (F.surf.kind === "plane" && G.surf.kind === "cyl") {
            const { a, d, r } = G.surf;
            const v2 = sub3(p, a);
            const r0 = mul3(unit3(sub3(v2, mul3(d, dot3(v2, d)))), r);
            const all = G.loops.flatMap((lp) => lp.edges.flatMap((x) => x.pts));
            let phi = 0;
            for (const q of all) {
              const f = angleOn(a, d, r0, q);
              if (Math.abs(f) > Math.abs(phi)) phi = f;
            }
            const sgn = phi >= 0 ? 1 : -1;
            const n = normalAt(G, p);
            const innerR = dot3(n, r0) < 0 ? r : Math.max(0, r - T);
            const rn = innerR + kFactor * T;
            const m = { g: flat.get(i), a, d, r0, sgn, rn, dir: mul3(unit3(cross3(d, r0)), sgn), phi };
            cyl.set(j, m);
            const ext = all.map((q) => dot3(sub3(q, a), d));
            const inner = dot3(n, r0) < 0;
            bends.push({ innerR: Math.round(innerR * 1e3) / 1e3, angleDeg: Math.round(Math.abs(phi) * 180 / Math.PI * 100) / 100, length: Math.round((lowHigh(ext)[1] - lowHigh(ext)[0]) * 100) / 100, inner, up: inner !== flip });
            queue.push(j);
            continue;
          }
          if (F.surf.kind === "cyl" && G.surf.kind === "plane") {
            const m = cyl.get(i);
            const phiE = angleOn(m.a, m.d, m.r0, p);
            const g = compose(m.g, compose(move(mul3(m.dir, phiE * m.sgn * m.rn)), rotAbout(m.a, m.d, -phiE)));
            flat.set(j, g);
            queue.push(j);
            continue;
          }
          if (F.surf.kind === "cyl" && G.surf.kind === "cyl") {
            const m = cyl.get(i);
            const same = Math.abs(G.surf.r - len3(m.r0)) < 1e-3 && Math.abs(Math.abs(dot3(G.surf.d, m.d)) - 1) < 1e-6 && len3(sub3(sub3(G.surf.a, m.a), mul3(m.d, dot3(sub3(G.surf.a, m.a), m.d)))) < 1e-3;
            if (same) {
              cyl.set(j, m);
              queue.push(j);
            } else problems.push("Two different bends meet without a flat face between them: not unfolded");
          }
        }
      }
    }
    stats.skin = flat.size + cyl.size;
    stats.planes = flat.size;
    stats.cylinders = cyl.size;
    if (t !== null) {
      const pairs = wallPairs(s, t);
      const done = (i) => flat.has(i) || cyl.has(i);
      const left = /* @__PURE__ */ new Set();
      for (const [a, b] of pairs) if (!done(a) && !done(b)) left.add(Math.min(a, b));
      stats.walls = left.size;
      if (left.size) problems.push(`${left.size} ${left.size === 1 ? "wall is" : "walls are"} not unfolded: ${left.size === 1 ? "it meets" : "they meet"} the rest at sharp corners, not across bends. Stitch faces joins walls like these`);
    }
    const B = faces[base];
    const nb = mul3(normalAt(B, [0, 0, 0]), flip ? -1 : 1);
    let u = B.surf.kind === "plane" ? B.surf.x : [1, 0, 0], best = 0;
    for (const l of B.loops) for (const e of l.edges) if (e.line) {
      const v2 = sub3(e.pts[e.pts.length - 1], e.pts[0]);
      if (len3(v2) > best) {
        best = len3(v2);
        u = unit3(v2);
      }
    }
    const v = cross3(nb, u);
    const o = B.loops[0].edges[0].pts[0];
    const to2 = (q) => {
      const w = sub3(q, o);
      return [dot3(w, u), dot3(w, v)];
    };
    const skin = (k) => flat.has(k) || cyl.has(k);
    const outline = [];
    const mapPt = (k, p) => flat.has(k) ? app(flat.get(k), p) : cylPt(cyl.get(k), p);
    faces.forEach((f, k) => {
      if (!skin(k)) return;
      for (const l of f.loops) for (const e of l.edges) {
        const users = (byEdge.get(e.id) ?? []).filter(skin);
        if (users.length > 1) continue;
        const pts = e.pts.map((p) => to2(mapPt(k, p)));
        let arc;
        if (e.arc && flat.has(k)) {
          const g = flat.get(k);
          const c = to2(app(g, e.arc.c));
          const z = rot(g, e.arc.z);
          const ccw = dot3(z, nb) > 0;
          const ang = (q) => atan2(q[1] - c[1], q[0] - c[0]);
          const a0 = ang(pts[0]), a1 = ang(pts[pts.length - 1]);
          arc = ccw ? { c, r: e.arc.r, a0, a1 } : { c, r: e.arc.r, a0: a1, a1: a0 };
          if (len3([pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1], 0]) < 1e-6) arc = { c, r: e.arc.r, a0: 0, a1: 2 * Math.PI };
        }
        outline.push({ pts: simplify(pts), ...arc ? { arc } : {} });
      }
    });
    const bendLines = [];
    const seenBend = /* @__PURE__ */ new Set();
    for (const [k, m] of cyl) {
      if (seenBend.has(m)) continue;
      seenBend.add(m);
      const pts = faces[k].loops.flatMap((l) => l.edges.flatMap((x) => x.pts));
      for (const [k2, m2] of cyl) if (m2 === m && k2 !== k) pts.push(...faces[k2].loops.flatMap((l) => l.edges.flatMap((x) => x.pts)));
      const ss2 = pts.map((q) => dot3(sub3(q, m.a), m.d));
      const [s0, s1] = lowHigh(ss2);
      const at2 = (sv) => to2(app(m.g, add3(add3(add3(m.a, mul3(m.d, sv)), m.r0), mul3(m.dir, Math.abs(m.phi) / 2 * m.rn))));
      bendLines.push([at2(s0), at2(s1)]);
    }
    const ends = outline.flatMap((e) => [e.pts[0], e.pts[e.pts.length - 1]]);
    stats.openEnds = ends.filter((p, i) => !ends.some((q, j) => j !== i && hypot(p[0] - q[0], p[1] - q[1]) < 0.01)).length;
    if (stats.openEnds) problems.push(`The outline does not close (${stats.openEnds} loose ends)`);
    const xs = outline.flatMap((e) => e.pts.map((p) => p[0])), ys = outline.flatMap((e) => e.pts.map((p) => p[1]));
    const [x0, xh] = lowHigh(xs), [y0, yh] = lowHigh(ys);
    const sh = (p) => [p[0] - x0, p[1] - y0];
    for (const e of outline) {
      e.pts = e.pts.map(sh);
      if (e.arc) e.arc.c = sh(e.arc.c);
    }
    const bl = bendLines.map(([a, b]) => [sh(a), sh(b)]);
    const box = { x0: 0, y0: 0, x1: xh - x0, y1: yh - y0 };
    if (stats.other) problems.push(`${stats.other} faces of a kind not unfolded (side faces of reliefs and corners are fine)`);
    return { thickness: t, kFactor, bends, outline, bendLines: bl, box, stats, problems, skinFaces: faces.map((_, k) => k).filter(skin) };
  }
  function simplify(pts) {
    if (pts.length < 3) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
      const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(cr) > 1e-6 * hypot(c[0] - a[0], c[1] - a[1])) out.push(b);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  // gstep.ts
  var ID = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], o: [0, 0, 0] };
  var dirOf = (m, v) => add3(add3(mul3(m.x, v[0]), mul3(m.y, v[1])), mul3(m.z, v[2]));
  var at = (m, p) => add3(dirOf(m, p), m.o);
  var mul = (a, b) => ({ x: dirOf(a, b.x), y: dirOf(a, b.y), z: dirOf(a, b.z), o: at(a, b.o) });
  var inv = (m) => {
    const r = { x: [m.x[0], m.y[0], m.z[0]], y: [m.x[1], m.y[1], m.z[1]], z: [m.x[2], m.y[2], m.z[2]], o: [0, 0, 0] };
    return { ...r, o: mul3(dirOf(r, m.o), -1) };
  };
  function placesOf(text) {
    const E = parseStep(text);
    const ref = (v) => v && typeof v === "object" && "ref" in v ? v.ref : null;
    const ent = (v) => E.get(ref(v) ?? -1);
    const part = (e, t) => e?.type === t ? e : e?.parts?.find((p) => p.type === t);
    let unit = 1;
    for (const e of E.values()) {
      if (!part(e, "LENGTH_UNIT")) continue;
      const si = part(e, "SI_UNIT"), conv = part(e, "CONVERSION_BASED_UNIT");
      if (si) {
        const p = si.args[0]?.enum;
        unit = p === "MILLI" ? 1 : p === "CENTI" ? 10 : !si.args[0] ? 1e3 : 1;
      } else if (conv && /INCH/i.test(String(conv.args[0]))) unit = 25.4;
      break;
    }
    const xyz = (v) => {
      const c = ent(v).args[1];
      return [c[0], c[1], c[2] ?? 0];
    };
    const frame = (v) => {
      const e = ent(v), z = ref(e.args[2]) ? unit3(xyz(e.args[2])) : [0, 0, 1];
      let x = ref(e.args[3]) ? xyz(e.args[3]) : Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      x = unit3(sub3(x, mul3(z, dot3(x, z))));
      return { x, y: cross3(z, x), z, o: mul3(xyz(e.args[1]), unit) };
    };
    const pdRep = /* @__PURE__ */ new Map(), repPD = /* @__PURE__ */ new Map(), links = /* @__PURE__ */ new Map(), itemRep = /* @__PURE__ */ new Map();
    for (const e of E.values()) if (e.type === "SHAPE_DEFINITION_REPRESENTATION") {
      const pd = ref(ent(e.args[0])?.args[2]), r = ref(e.args[1]);
      if (pd !== null && r !== null && /^PRODUCT_DEFINITION/.test(E.get(pd)?.type ?? "") && E.get(pd).type !== "PRODUCT_DEFINITION_SHAPE") {
        repPD.set(r, pd);
        pdRep.set(pd, (pdRep.get(pd) ?? /* @__PURE__ */ new Set()).add(r));
      }
    }
    const link = (a, b) => {
      links.set(a, [...links.get(a) ?? [], b]);
      links.set(b, [...links.get(b) ?? [], a]);
    };
    for (const [id, e] of E) {
      if (e.type === "SHAPE_REPRESENTATION_RELATIONSHIP") {
        const a = ref(e.args[2]), b = ref(e.args[3]);
        if (a !== null && b !== null) link(a, b);
      }
      if (String(e.type).endsWith("REPRESENTATION") && Array.isArray(e.args[1])) for (const v of e.args[1]) {
        const r = ref(v);
        if (r !== null) itemRep.set(r, id);
      }
    }
    const pdOfRep = (r0) => {
      const seen = /* @__PURE__ */ new Set([r0]), q = [r0];
      while (q.length) {
        const r = q.shift();
        if (repPD.has(r)) return repPD.get(r);
        for (const n of links.get(r) ?? []) if (!seen.has(n)) {
          seen.add(n);
          q.push(n);
        }
      }
      return null;
    };
    const move2 = /* @__PURE__ */ new Map();
    for (const e of E.values()) if (e.type === "CONTEXT_DEPENDENT_SHAPE_REPRESENTATION") {
      try {
        const rel = ent(e.args[0]), nauo = ref(ent(e.args[1]).args[2]);
        const rr = part(rel, "REPRESENTATION_RELATIONSHIP"), tr = part(rel, "REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION");
        const t = ent(tr.args[tr.args.length - 1]), child = ref(E.get(nauo).args[4]);
        let [a, b] = [frame(t.args[2]), frame(t.args[3])];
        const r1 = rr && ref(rr.args[2]);
        if (r1 !== null && r1 !== void 0 && pdOfRep(r1) !== child) [a, b] = [b, a];
        move2.set(nauo, mul(b, inv(a)));
      } catch {
      }
    }
    const uses = /* @__PURE__ */ new Map();
    for (const [id, e] of E) if (e.type === "NEXT_ASSEMBLY_USAGE_OCCURRENCE") {
      const p = ref(e.args[3]), c = ref(e.args[4]);
      if (p !== null && c !== null) uses.set(c, [...uses.get(c) ?? [], { parent: p, id }]);
    }
    const memo = /* @__PURE__ */ new Map();
    const all = (pd, depth = 0) => {
      if (memo.has(pd)) return memo.get(pd);
      const u = uses.get(pd), r = !u || depth > 50 ? [ID] : u.flatMap((x) => all(x.parent, depth + 1).map((m) => mul(m, move2.get(x.id) ?? ID)));
      memo.set(pd, r);
      return r;
    };
    const out = /* @__PURE__ */ new Map();
    for (const [b, r] of itemRep) {
      const pd = pdOfRep(r);
      if (pd !== null) out.set(b, all(pd));
    }
    return out;
  }
  var thin = (p, line) => {
    const m = p.length - 1;
    if (line || m < 9) return p;
    const n = Math.min(m, 40);
    return Array.from({ length: n + 1 }, (_, i) => p[i * 2 <= n ? Math.floor(i * m / n) : m - Math.floor((n - i) * m / n)]);
  };
  function load(text) {
    const model = readStep(text);
    let where = /* @__PURE__ */ new Map();
    try {
      where = placesOf(text);
    } catch {
    }
    return model.bodies.map((b) => {
      const s = b.solid, seen = /* @__PURE__ */ new Map();
      const faces = s.faces.map((f0) => {
        const f = { ...f0, loops: f0.loops.map((l) => ({ ...l, edges: l.edges.map((e) => ({ ...e, pts: thin(e.pts, e.line) })) })) };
        for (const l of f.loops) for (const e of l.edges) if (!seen.has(e.id)) {
          const a = e.pts[0], z = e.pts[e.pts.length - 1];
          seen.set(e.id, { pts: e.pts, line: !!e.line, ...e.arc ? { arc: { c: e.arc.c, r: e.arc.r }, full: Math.hypot(...sub3(a, z)) < 1e-6 } : {} });
        }
        const loops = f.loops.map((l) => l.edges.flatMap((e) => e.pts)), pts = loops.flat();
        if (f.surf.kind === "cyl") {
          let st = null;
          try {
            st = cylStrips(f, 9);
          } catch {
          }
          const { a, d, r } = f.surf, ts = pts.map((p) => dot3(sub3(p, a), d)), mid = (Math.min(...ts) + Math.max(...ts)) / 2;
          if (st) return { pieces: st.filter((q) => q.loops.length).map((q) => ({ loops: q.loops, n: q.n })), kind: "cyl", c: add3(a, mul3(d, mid)), d, r };
        }
        let n = [0, 0, 0];
        const lp = loops[0] ?? [];
        for (let i = 0; i < lp.length; i++) {
          const p = lp[i], q = lp[(i + 1) % lp.length];
          n = [n[0] + (p[1] - q[1]) * (p[2] + q[2]), n[1] + (p[2] - q[2]) * (p[0] + q[0]), n[2] + (p[0] - q[0]) * (p[1] + q[1])];
        }
        n = f.surf.kind === "plane" && pts.length && normalAt(f, pts[0]) || unit3(n);
        return { pieces: [{ loops, n }], kind: f.surf.kind === "plane" ? "plane" : "other", o: lp[0], n };
      });
      let t = null, bends = [];
      try {
        const u = unfold(s, 0.25);
        t = u.thickness;
        if (u.stats.openEnds === 0) bends = u.bends.map((q) => ({ a: q.angleDeg, r: q.innerR, l: q.length, up: q.up }));
      } catch {
      }
      return { name: b.name, faces, edges: [...seen.values()], places: where.get(b.id)?.length ? where.get(b.id) : [ID], t, bends, ...s.color ? { color: s.color.map((c) => c * 255) } : {}, ...b.material ? { material: b.material } : {} };
    });
  }
  return __toCommonJS(gstep_exports);
})();
