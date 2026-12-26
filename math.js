'use strict';
// Python's math module. Whole results are ints (BigInt past 2**53 - 1), as in pyglobal.
const core = require('pyglobal/lib/core');
const { TypeError, ValueError, OverflowError, ZeroDivisionError } = require('pyglobal');
const {
  isInt, isNum, isNone, norm, index, smallIndex, dunder, typeName, each, bind, splitKw, PyTuple,
} = core;

const pi = Math.PI;
const e = Math.E;
const tau = 2 * Math.PI;
const inf = Infinity;
const nan = NaN;

const domain = () => new ValueError('math domain error');
const range = () => new OverflowError('math range error');
const isNeg = (x) => x < 0 || Object.is(x, -0);
const withSign = (x, y) => (isNeg(x) === isNeg(y) ? x : -x);

function F(x) {
  if (typeof x === 'number') return x;
  if (isNum(x)) return core.toFloat(x);
  if (dunder(x, '__float__')) return x.__float__();
  if (dunder(x, '__index__')) return core.toFloat(index(x));
  throw new TypeError(`must be real number, not ${typeName(x)}`);
}
function count(name, args, min, max = min) {
  if (args.length >= min && args.length <= max) return;
  if (min === max && min === 1) throw new TypeError(`math.${name}() takes exactly one argument (${args.length} given)`);
  const want = min === max ? min : args.length < min ? `at least ${min}` : `at most ${max}`;
  throw new TypeError(`${name} expected ${want} argument${(args.length < min ? min : max) === 1 ? '' : 's'}, got ${args.length}`);
}
/** A one-argument float function with C's error rules. */
function real(name, f, infinite = domain) {
  return {
    [name](...args) {
      count(name, args, 1);
      const x = F(args[0]);
      const r = f(x);
      if (Number.isNaN(r) && !Number.isNaN(x)) throw domain();
      if (!Number.isFinite(r) && Number.isFinite(x)) throw infinite();
      return r;
    },
  }[name];
}

const acos = real('acos', Math.acos);
const acosh = real('acosh', Math.acosh);
const asin = real('asin', Math.asin);
const asinh = real('asinh', Math.asinh);
const atan = real('atan', Math.atan);
const atanh = real('atanh', Math.atanh);
const cbrt = real('cbrt', Math.cbrt);
const cos = real('cos', Math.cos);
const cosh = real('cosh', Math.cosh, range);
const exp = real('exp', Math.exp, range);
const exp2 = real('exp2', (x) => 2 ** x, range);
const expm1 = real('expm1', Math.expm1, range);
const fabs = real('fabs', Math.abs);
const log1p = real('log1p', Math.log1p);
const sin = real('sin', Math.sin);
const sinh = real('sinh', Math.sinh, range);
const sqrt = real('sqrt', Math.sqrt);
const tan = real('tan', Math.tan);
const tanh = real('tanh', Math.tanh);
const degrees = real('degrees', (x) => x * (180 / pi), range);
const radians = real('radians', (x) => x * (pi / 180));

function atan2(...args) { count('atan2', args, 2); return Math.atan2(F(args[0]), F(args[1])); }
function copysign(...args) { count('copysign', args, 2); return withSign(F(args[0]), F(args[1])); }

// ---- logarithms (also of ints too large for a float) ---------------------------
function logOf(x, f, perBit) {
  if (isInt(x) && typeof x === 'bigint') {
    if (x <= 0n) throw domain();
    const shift = x.toString(2).length - 60;
    if (shift > 900) return f(Number(x >> BigInt(shift))) + shift * perBit;
  }
  const v = F(x);
  if (v <= 0) throw domain();
  return f(v);
}
function log(...args) {
  count('log', args, 1, 2);
  const n = logOf(args[0], Math.log, Math.LN2);
  if (args.length === 1) return n;
  const d = logOf(args[1], Math.log, Math.LN2);
  if (d === 0) throw new ZeroDivisionError('float division by zero');
  return n / d;
}
function log2(...args) { count('log2', args, 1); return logOf(args[0], Math.log2, 1); }
function log10(...args) { count('log10', args, 1); return logOf(args[0], Math.log10, Math.log10(2)); }

function pow(...args) {
  count('pow', args, 2);
  const x = F(args[0]), y = F(args[1]);
  if (x === 1 || y === 0) return 1;
  if (x === -1 && !Number.isFinite(y) && !Number.isNaN(y)) return 1;
  const r = x ** y;
  if (Number.isFinite(x) && Number.isFinite(y)) {
    if (Number.isNaN(r)) throw domain();
    if (!Number.isFinite(r)) throw x === 0 ? domain() : range();
  }
  return r;
}

// ---- rounding and float parts ----------------------------------------------------
const toInt = (x) => {
  if (Number.isNaN(x)) throw new ValueError('cannot convert float NaN to integer');
  if (!Number.isFinite(x)) throw new OverflowError('cannot convert float infinity to integer');
  return norm(BigInt(x));
};
const rounder = (name, method, f) => ({
  [name](...args) {
    count(name, args, 1);
    const [x] = args;
    if (dunder(x, method)) return x[method]();
    return isInt(x) ? index(x) : toInt(f(F(x)));
  },
}[name]);
const floor = rounder('floor', '__floor__', Math.floor);
const ceil = rounder('ceil', '__ceil__', Math.ceil);
function trunc(...args) {
  count('trunc', args, 1);
  const [x] = args;
  if (dunder(x, '__trunc__')) return x.__trunc__();
  if (!isNum(x)) throw new TypeError(`type ${typeName(x)} doesn't define __trunc__ method`);
  return isInt(x) ? index(x) : toInt(Math.trunc(x));
}

function fmod(...args) {
  count('fmod', args, 2);
  const x = F(args[0]), y = F(args[1]);
  const r = x % y;
  if (Number.isNaN(r) && !Number.isNaN(x) && !Number.isNaN(y)) throw domain();
  return r;
}
function modf(...args) {
  count('modf', args, 1);
  const x = F(args[0]);
  if (!Number.isFinite(x)) return PyTuple.make(Number.isNaN(x) ? [x, x] : [withSign(0, x), x]);
  const whole = Math.trunc(x);
  return PyTuple.make([withSign(Math.abs(x - whole), x), whole]);
}
function split(x) { // x = m * 2**k with 0.5 <= |m| < 1
  if (x === 0 || !Number.isFinite(x)) return [x, 0];
  let k = 0;
  if (Math.abs(x) < 2 ** -1022) { x *= 2 ** 54; k = -54; }
  const v = new DataView(new ArrayBuffer(8));
  v.setFloat64(0, x);
  const hi = v.getUint32(0);
  k += ((hi >>> 20) & 0x7ff) - 1022;
  v.setUint32(0, (hi & 0x800fffff) | (1022 << 20));
  return [v.getFloat64(0), k];
}
function scale(m, k) { // m * 2**k, rounded once
  if (m === 0 || !Number.isFinite(m)) return m;
  const [f, e0] = split(m);
  k += e0;
  if (k > 1024) return f * Infinity;
  if (k < -1100) return f * 0;
  if (k >= -1021) return f * 2 ** (k - 1) * 2;
  return f * 2 ** -1021 * 2 ** (k + 1021);
}
function frexp(...args) { count('frexp', args, 1); return PyTuple.make(split(F(args[0]))); }
function ldexp(...args) {
  count('ldexp', args, 2);
  const x = F(args[0]);
  if (!isInt(args[1])) throw new TypeError('Expected an int as second argument to ldexp.');
  const r = scale(x, Math.max(-1e6, Math.min(1e6, Number(args[1]))));
  if (!Number.isFinite(r) && Number.isFinite(x)) throw range();
  return r;
}
function remainder(...args) {
  count('remainder', args, 2);
  const x = F(args[0]), y = F(args[1]);
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (!Number.isFinite(x) || y === 0) throw domain();
  if (!Number.isFinite(y)) return x;
  const ax = Math.abs(x), ay = Math.abs(y);
  const m = ax % ay, c = ay - m;
  const r = m < c ? m : m > c ? -c : m - 2 * ((0.5 * (ax - m)) % ay);
  return isNeg(x) ? -r : r;
}

const bits = new DataView(new ArrayBuffer(8));
function step(x, up, n = 1n) {
  if (x === 0) { bits.setBigUint64(0, n); const r = bits.getFloat64(0); return up ? r : -r; }
  bits.setFloat64(0, x);
  bits.setBigUint64(0, bits.getBigUint64(0) + ((x > 0) === up ? n : -n));
  return bits.getFloat64(0);
}
function nextafter(...args) {
  const [pos, kw] = splitKw('nextafter', args, ['steps'], 2);
  if (pos.length !== 2) throw new TypeError(`nextafter() takes exactly 2 positional arguments (${pos.length} given)`);
  const x = F(pos[0]), y = F(pos[1]);
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (x === y) return y;
  let n = 1n;
  if (!isNone(kw.steps)) {
    n = BigInt(index(kw.steps));
    if (n < 0n) throw new ValueError('steps must be a non-negative integer');
    if (n === 0n) return x;
  }
  const order = (v) => { bits.setFloat64(0, v); const b = bits.getBigInt64(0); return b < 0n ? -(b & 0x7fffffffffffffffn) : b; };
  const gap = order(y) - order(x);
  if (n >= (gap < 0n ? -gap : gap)) return y;
  const at = order(x) + (gap > 0n ? n : -n);
  bits.setBigInt64(0, at < 0n ? -at : at);
  const r = bits.getFloat64(0);
  return at < 0n || (at === 0n && x < 0) ? -r : r;
}
function ulp(...args) {
  count('ulp', args, 1);
  const x = Math.abs(F(args[0]));
  if (!Number.isFinite(x)) return x;
  const up = step(x, true);
  return Number.isFinite(up) ? up - x : x - step(x, false);
}

const isfinite = (...args) => { count('isfinite', args, 1); return Number.isFinite(F(args[0])); };
const isinf = (...args) => { count('isinf', args, 1); return Math.abs(F(args[0])) === Infinity; };
const isnan = (...args) => { count('isnan', args, 1); return Number.isNaN(F(args[0])); };
function isclose(...args) {
  const [a, b, rel = 1e-9, tol = 0] = bind('isclose', args, ['a', 'b', 'rel_tol', 'abs_tol'], 2);
  const x = F(a), y = F(b);
  if (rel < 0 || tol < 0) throw new ValueError('tolerances must be non-negative');
  if (x === y) return true;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const d = Math.abs(y - x);
  return d <= Math.abs(rel * y) || d <= Math.abs(rel * x) || d <= tol;
}

// ---- integers ----------------------------------------------------------------------
const big = (x) => BigInt(index(x));
const absBig = (n) => (n < 0n ? -n : n);
function gcd2(a, b) { while (b) [a, b] = [b, a % b]; return a; }
function gcd(...ints) { return norm(ints.reduce((a, b) => gcd2(a, absBig(big(b))), 0n)); }
function lcm(...ints) {
  return norm(ints.reduce((a, b) => { const n = absBig(big(b)); return a && n ? (a / gcd2(a, n)) * n : 0n; }, 1n));
}
/** lo * (lo + 1) * ... * hi, splitting the work so big products stay cheap. */
function product(lo, hi) {
  if (hi < lo) return 1n;
  if (hi - lo < 8) { let r = 1n; for (let i = lo; i <= hi; i++) r *= BigInt(i); return r; }
  const mid = Math.floor((lo + hi) / 2);
  return product(lo, mid) * product(mid + 1, hi);
}
function factorial(...args) {
  count('factorial', args, 1);
  const n = index(args[0]);
  if (n < 0) throw new ValueError('factorial() not defined for negative values');
  if (typeof n === 'bigint') throw new OverflowError('factorial() argument should not exceed 9007199254740991');
  return norm(product(1, n));
}
function perm(...args) {
  count('perm', args, 1, 2);
  if (args.length === 1 || args[1] === null) return factorial(args[0]);
  const n = big(args[0]), k = big(args[1]);
  if (n < 0n) throw new ValueError('n must be a non-negative integer');
  if (k < 0n) throw new ValueError('k must be a non-negative integer');
  if (k > n) return 0;
  let r = 1n;
  for (let i = 0n; i < k; i++) r *= n - i;
  return norm(r);
}
function comb(...args) {
  count('comb', args, 2);
  const n = big(args[0]);
  let k = big(args[1]);
  if (n < 0n) throw new ValueError('n must be a non-negative integer');
  if (k < 0n) throw new ValueError('k must be a non-negative integer');
  if (k > n) return 0;
  if (k > n - k) k = n - k;
  let r = 1n;
  for (let i = 1n; i <= k; i++) r = (r * (n - k + i)) / i;
  return norm(r);
}
function isqrt(...args) {
  count('isqrt', args, 1);
  const n = big(args[0]);
  if (n < 0n) throw new ValueError('isqrt() argument must be nonnegative');
  if (n < 2n) return Number(n);
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return norm(x); x = y; }
}

// ---- sums and distances ----------------------------------------------------------------
/** Exact running sum as non-overlapping parts (Shewchuk). */
function addPart(parts, x) {
  let n = 0;
  for (let y of parts) {
    if (Math.abs(x) < Math.abs(y)) [x, y] = [y, x];
    const hi = x + y, lo = y - (hi - x);
    if (lo) parts[n++] = lo;
    x = hi;
  }
  parts.length = n;
  parts.push(x);
}
function total(parts) {
  let n = parts.length;
  if (!n) return 0;
  let hi = parts[--n], lo = 0;
  while (n > 0) {
    const x = hi, y = parts[--n];
    hi = x + y;
    lo = y - (hi - x);
    if (lo) break;
  }
  if (n > 0 && ((lo < 0 && parts[n - 1] < 0) || (lo > 0 && parts[n - 1] > 0))) {
    const y = lo * 2, x = hi + y;
    if (y === x - hi) hi = x;
  }
  return hi;
}
function fsum(...args) {
  count('fsum', args, 1);
  const parts = [];
  let special = 0, seenInf = false;
  for (const v of each(args[0])) {
    const x = F(v);
    if (!Number.isFinite(x)) { special += x; seenInf = seenInf || !Number.isNaN(x); if (Number.isNaN(special) && !Number.isNaN(x)) throw new ValueError('-inf + inf in fsum'); continue; }
    addPart(parts, x);
    if (!Number.isFinite(parts[parts.length - 1])) throw new OverflowError('intermediate overflow in fsum');
  }
  return special !== 0 ? special : total(parts);
}
function twoProduct(a, b) { // a * b exactly, as [rounded, error]
  const p = a * b;
  const cut = (x) => { const c = 134217729 * x; const h = c - (c - x); return [h, x - h]; };
  const [ah, al] = cut(a), [bh, bl] = cut(b);
  return [p, al * bl - (p - ah * bh - al * bh - ah * bl)];
}
const mulInts = (a, b) => {
  const r = Number(a) * Number(b);
  return Number.isSafeInteger(r) ? r + 0 : norm(BigInt(a) * BigInt(b));
};
function mul(a, b) {
  if (isNum(a) && isNum(b)) return isInt(a) && isInt(b) ? mulInts(a, b) : F(a) * F(b);
  if (dunder(a, '__mul__')) return a.__mul__(b);
  if (dunder(b, '__rmul__')) return b.__rmul__(a);
  if ([a, b].every((v) => isNum(v) || v instanceof core.PyComplex)) return core.toComplex(a).mul(b);
  throw new TypeError(`unsupported operand type(s) for *: '${typeName(a)}' and '${typeName(b)}'`);
}
function prod(...args) {
  const [pos, { start = 1 }] = splitKw('prod', args, ['start']);
  count('prod', pos, 1);
  let r = start;
  for (const v of each(pos[0])) r = mul(r, v);
  return r;
}
function sumprod(...args) {
  count('sumprod', args, 2);
  const p = [...each(args[0])], q = [...each(args[1])];
  if (p.length !== q.length) throw new ValueError('Inputs are not the same length');
  if (p.every(isInt) && q.every(isInt)) return norm(p.reduce((s, v, i) => s + BigInt(v) * BigInt(q[i]), 0n));
  const parts = [];
  let plain = 0;
  p.forEach((v, i) => {
    const a = F(v), b = F(q[i]);
    plain += a * b;
    const [hi, lo] = twoProduct(a, b);
    addPart(parts, hi);
    addPart(parts, lo);
  });
  const r = total(parts);
  return Number.isFinite(r) ? r : plain;
}
function norm2(v) { // square root of the sum of squares, with a correction step
  const xs = v.map(Math.abs);
  if (xs.includes(Infinity)) return Infinity;
  if (xs.some(Number.isNaN)) return NaN;
  const max = Math.max(0, ...xs);
  if (max === 0 || xs.length === 1) return max;
  const k = split(max)[1];
  const parts = [];
  const addSquare = (x, sign) => { const [hi, lo] = twoProduct(x, x); addPart(parts, sign * hi); addPart(parts, sign * lo); };
  for (const x of xs) addSquare(scale(x, -k), 1);
  let h = Math.sqrt(total(parts));
  addSquare(h, -1);
  h += total(parts) / (2 * h);
  return scale(h, k);
}
function hypot(...coordinates) { return norm2(coordinates.map(F)); }
function dist(...args) {
  count('dist', args, 2);
  const [p, q] = args.map((v) => [...each(v)].map(F));
  if (p.length !== q.length) throw new ValueError('both points must have the same number of dimensions');
  return norm2(p.map((x, i) => x - q[i]));
}

// ---- gamma and error functions ------------------------------------------------------------
const G = 6.024680040776729583740234375;
const NUM = [23531376880.41076, 42919803642.6491, 35711959237.35567, 17921034426.03721, 6039542586.352028,
  1439720407.3117216, 248874557.86205417, 31426415.585400194, 2876370.6289353725, 186056.2653952235,
  8071.672002365816, 210.82427775157936, 2.5066282746310002];
const DEN = [0, 39916800, 120543840, 150917976, 105258076, 45995730, 13339535, 2637558, 357423, 32670, 1925, 66, 1];
function lanczos(x) {
  let n = 0, d = 0;
  if (x < 5) for (let i = 12; i >= 0; i--) { n = n * x + NUM[i]; d = d * x + DEN[i]; }
  else for (let i = 0; i < 13; i++) { n = n / x + NUM[i]; d = d / x + DEN[i]; }
  return n / d;
}
function sinpi(x) {
  const y = Math.abs(x) % 2;
  const r = [() => Math.sin(pi * y), () => Math.cos(pi * (y - 0.5)), () => Math.sin(pi * (1 - y)),
    () => -Math.cos(pi * (y - 1.5)), () => Math.sin(pi * (y - 2))][Math.round(2 * y)]();
  return x < 0 ? -r : r;
}
function gamma(...args) {
  count('gamma', args, 1);
  const x = F(args[0]);
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === -Infinity || x === 0 || (x < 0 && Number.isInteger(x))) throw domain();
  if (Number.isInteger(x) && x <= 23) { let r = 1; for (let i = 2; i < x; i++) r *= i; return r; }
  const a = Math.abs(x);
  if (a < 1e-20) { const r = 1 / x; if (!Number.isFinite(r)) throw range(); return r; }
  if (a > 200) { if (x < 0) return 0 / sinpi(x); throw range(); }
  const half = G - 0.5, y = a + half;
  const z = ((a > half ? (y - a) - half : (y - half) - a) * G) / y;
  let r;
  if (x < 0) {
    r = ((-pi / sinpi(a) / a) * Math.exp(y)) / lanczos(a);
    r -= z * r;
    if (a < 140) r /= y ** (a - 0.5); else { const s = y ** (a / 2 - 0.25); r /= s; r /= s; }
  } else {
    r = lanczos(a) / Math.exp(y);
    r += z * r;
    if (a < 140) r *= y ** (a - 0.5); else { const s = y ** (a / 2 - 0.25); r *= s; r *= s; }
  }
  if (!Number.isFinite(r)) throw range();
  return r;
}
function lgamma(...args) {
  count('lgamma', args, 1);
  const x = F(args[0]);
  if (!Number.isFinite(x)) return Number.isNaN(x) ? x : Infinity;
  if (Number.isInteger(x) && x <= 2) { if (x <= 0) throw domain(); return 0; }
  const a = Math.abs(x);
  if (a < 1e-20) return -Math.log(a);
  let r = Math.log(lanczos(a)) - G;
  r += (a - 0.5) * (Math.log(a + G - 0.5) - 1);
  if (x < 0) r = Math.log(pi) - Math.log(Math.abs(sinpi(a))) - Math.log(a) - r;
  if (!Number.isFinite(r)) throw range();
  return r;
}
const SQRTPI = 1.772453850905516;
function erfSmall(x) {
  const x2 = x * x;
  let acc = 0, fk = 25.5;
  for (let i = 0; i < 25; i++) { acc = 2 + (x2 * acc) / fk; fk -= 1; }
  return (acc * x * Math.exp(-x2)) / SQRTPI;
}
function erfcLarge(x) {
  if (x >= 30) return 0;
  const x2 = x * x;
  let a = 0, da = 0.5, p = 1, p0 = 0, q = da + x2, q0 = 1;
  for (let i = 0; i < 50; i++) {
    a += da;
    da += 2;
    const b = da + x2;
    [p, p0] = [b * p - a * p0, p];
    [q, q0] = [b * q - a * q0, q];
  }
  const z = Math.round(x * 16) / 16; // exp(-x*x) without losing the low bits of x*x
  return ((p / q) * x * Math.exp(-z * z) * Math.exp(-(x - z) * (x + z))) / SQRTPI;
}
const erf = real('erf', (x) => {
  if (Number.isNaN(x)) return x;
  if (Math.abs(x) < 1.5) return erfSmall(x);
  return x > 0 ? 1 - erfcLarge(x) : erfcLarge(-x) - 1;
});
const erfc = real('erfc', (x) => {
  if (Number.isNaN(x)) return x;
  if (Math.abs(x) < 1.5) return 1 - erfSmall(x);
  return x > 0 ? erfcLarge(x) : 2 - erfcLarge(-x);
});

module.exports = {
  acos, acosh, asin, asinh, atan, atan2, atanh, cbrt, ceil, comb, copysign, cos, cosh, degrees, dist, e, erf, erfc,
  exp, exp2, expm1, fabs, factorial, floor, fmod, frexp, fsum, gamma, gcd, hypot, inf, isclose, isfinite, isinf,
  isnan, isqrt, lcm, ldexp, lgamma, log, log10, log1p, log2, modf, nan, nextafter, perm, pi, pow, prod, radians,
  remainder, sin, sinh, sqrt, sumprod, tan, tanh, tau, trunc, ulp,
};
