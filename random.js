'use strict';
// Python's random module: the same Mersenne Twister and the same algorithms, so a given seed
// produces the same results as CPython. Derived from CPython's random.py; see LICENSE-PYTHON.txt.
const core = require('pyglobal/lib/core');
const py = require('pyglobal');
const math = require('./math');
const { accumulate } = require('./itertools');
const sha512 = require('./sha512');

const { TypeError, ValueError, IndexError } = py;
const { isNone, isInt, isNum, isObj, norm, index, smallIndex, typeName, PyTuple, PyBytes, bind, encode, each } = core;

const NV_MAGIC = (4 * Math.exp(-0.5)) / Math.sqrt(2);
const LOG4 = Math.log(4);
const SG_MAGIC = 1 + Math.log(4.5);
const { floor, log, exp, cos, sin, acos } = Math;

function entropy(n) {
  let c = globalThis.crypto;
  if (!c || !c.getRandomValues) c = require('crypto').webcrypto;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 65536) c.getRandomValues(out.subarray(i, i + 65536));
  return out;
}

// ---- helpers for ints that may be numbers or BigInts ---------------------------------
const plus = (a, b) => {
  const r = typeof a === 'number' && typeof b === 'number' ? a + b : NaN;
  return Number.isSafeInteger(r) ? r : norm(BigInt(a) + BigInt(b));
};
const bitLength = (n) => (typeof n === 'bigint' ? n.toString(2).length : n < 1 ? 0 : n.toString(2).length);

function sequence(x) {
  const ok = typeof x === 'string' || Array.isArray(x) || x instanceof Uint8Array || x instanceof core.PyRange ||
    (isObj(x) && typeof x.__getitem__ === 'function' && typeof x.__len__ === 'function');
  if (!ok) throw new TypeError(`'${typeName(x)}' object is not subscriptable`);
  if (typeof x === 'string') { const a = Array.from(x); return { n: a.length, at: (i) => a[i], all: () => a }; }
  return {
    n: py.len(x),
    at: typeof x.__getitem__ === 'function' ? (i) => x.__getitem__(i) : (i) => x[i],
    all: () => [...each(x)],
  };
}
function bisect(a, x, lo = 0, hi = a.length) {
  while (lo < hi) { const mid = (lo + hi) >> 1; if (x < a[mid]) hi = mid; else lo = mid + 1; }
  return lo;
}

class Random {
  constructor(x) {
    Object.defineProperties(this, {
      _mt: { value: new Uint32Array(624) }, _at: { value: 624, writable: true },
      gauss_next: { value: null, writable: true },
    });
    this.seed(x);
  }

  // -- generator --
  _init(s) {
    const mt = this._mt;
    mt[0] = s;
    for (let i = 1; i < 624; i++) mt[i] = Math.imul(1812433253, mt[i - 1] ^ (mt[i - 1] >>> 30)) + i;
    this._at = 624;
  }
  _initArray(key) {
    const mt = this._mt;
    this._init(19650218);
    let i = 1, j = 0;
    for (let k = Math.max(624, key.length); k; k--) {
      mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + key[j] + j;
      if (++i >= 624) { mt[0] = mt[623]; i = 1; }
      if (++j >= key.length) j = 0;
    }
    for (let k = 623; k; k--) {
      mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i;
      if (++i >= 624) { mt[0] = mt[623]; i = 1; }
    }
    mt[0] = 0x80000000;
  }
  _u32() {
    const mt = this._mt;
    if (this._at >= 624) {
      for (let k = 0; k < 624; k++) {
        const y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff);
        mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      this._at = 0;
    }
    let y = mt[this._at++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    return (y ^ (y >>> 18)) >>> 0;
  }

  seed(...args) {
    const [a, version = 2] = bind('seed', args, ['a', 'version']);
    let n;
    if (isNone(a)) {
      const words = new Uint32Array(entropy(2496).buffer);
      this._initArray(words);
      this.gauss_next = null;
      return null;
    }
    if (typeof a === 'string' || a instanceof PyBytes) {
      if (version === 1) {
        const codes = typeof a === 'string' ? Array.from(a, (c) => c.codePointAt(0)) : Array.from(a);
        let x = codes.length ? BigInt(codes[0]) << 7n : 0n;
        for (const c of codes) x = ((1000003n * x) ^ BigInt(c)) & 0xffffffffffffffffn;
        n = x ^ BigInt(codes.length);
      } else {
        const bytes = typeof a === 'string' ? encode(a) : a;
        n = Array.from(bytes).reduce((s, b) => (s << 8n) | BigInt(b), 0n);
        n = (n << 512n) | sha512(bytes);
      }
    } else if (isInt(a)) n = BigInt(a);
    else if (isNum(a)) n = BigInt.asUintN(64, BigInt(py.hash(a)));
    else throw new TypeError('The only supported seed types are: None,\nint, float, str, bytes, and bytearray.');
    if (n < 0n) n = -n;
    const key = [];
    do { key.push(Number(n & 0xffffffffn)); n >>= 32n; } while (n);
    this._initArray(key);
    this.gauss_next = null;
    return null;
  }
  getstate() { return PyTuple.make([3, PyTuple.make([...this._mt, this._at]), this.gauss_next]); }
  setstate(state) {
    const [version, words, next] = state;
    if (version !== 3) throw new ValueError(`state with version ${version} passed to Random.setstate() of version 3`);
    if (words.length !== 625) throw new ValueError('state vector is the wrong size');
    if (words[624] < 0 || words[624] > 624) throw new ValueError('invalid state');
    this._mt.set(words.slice(0, 624));
    this._at = words[624];
    this.gauss_next = next;
    return null;
  }
  random() { return ((this._u32() >>> 5) * 67108864 + (this._u32() >>> 6)) / 9007199254740992; }
  getrandbits(bits) {
    const k = smallIndex(bits);
    if (k < 0) throw new ValueError('number of bits must be non-negative');
    if (k === 0) return 0;
    if (k <= 32) return this._u32() >>> (32 - k);
    if (k <= 53) { const lo = this._u32(); return (this._u32() >>> (64 - k)) * 4294967296 + lo; }
    let r = 0n;
    for (let done = 0; done < k; done += 32) {
      const w = this._u32();
      r |= BigInt(k - done < 32 ? w >>> (32 - (k - done)) : w) << BigInt(done);
    }
    return norm(r);
  }
  _below(n) {
    const k = bitLength(n);
    let r = this.getrandbits(k);
    while (r >= n) r = this.getrandbits(k);
    return r;
  }
  randbytes(n) {
    let x = BigInt(this.getrandbits(smallIndex(n) * 8));
    const out = new PyBytes(n);
    for (let i = 0; i < n; i++) { out[i] = Number(x & 255n); x >>= 8n; }
    return out;
  }

  // -- integers and sequences --
  randrange(...args) {
    const [start, stop, step] = bind('randrange', args, ['start', 'stop', 'step'], 1);
    const a = index(start);
    if (isNone(stop)) {
      if (step !== undefined) throw new TypeError('Missing a non-None stop argument');
      if (a > 0) return this._below(a);
      throw new ValueError('empty range for randrange()');
    }
    const b = index(stop), s = step === undefined ? 1 : index(step);
    const width = BigInt(b) - BigInt(a), by = BigInt(s);
    if (by === 1n) {
      if (width > 0n) return plus(a, this._below(norm(width)));
      throw new ValueError(`empty range in randrange(${a}, ${b})`);
    }
    if (by === 0n) throw new ValueError('zero step for randrange()');
    const n = (by > 0n) === (width > 0n) && width ? (width + (by > 0n ? by - 1n : by + 1n)) / by : 0n;
    if (n <= 0n) throw new ValueError(`empty range in randrange(${a}, ${b}, ${s})`);
    return norm(BigInt(a) + by * BigInt(this._below(norm(n))));
  }
  randint(...args) {
    const [a, b] = bind('randint', args, ['a', 'b'], 2);
    return this.randrange(a, plus(index(b), 1));
  }
  choice(seq) {
    const s = sequence(seq);
    if (!s.n) throw new IndexError('Cannot choose from an empty sequence');
    return s.at(this._below(s.n));
  }
  shuffle(x) {
    if (typeof x === 'string' || x instanceof PyTuple || Object.isFrozen(x)) {
      throw new TypeError(`'${typeName(x)}' object does not support item assignment`);
    }
    for (let i = x.length - 1; i > 0; i--) {
      const j = this._below(i + 1);
      [x[i], x[j]] = [x[j], x[i]];
    }
    return null;
  }
  sample(...args) {
    const [population, size, counts] = bind('sample', args, ['population', 'k', 'counts'], 2);
    let s;
    try { s = sequence(population); } catch (e) {
      throw new TypeError('Population must be a sequence.  For dicts or sets, use sorted(d).');
    }
    const { n } = s;
    if (!isNone(counts)) {
      const cum = [...accumulate(counts)];
      if (cum.length !== n) throw new ValueError('The number of counts does not match the population');
      if (!cum.length) throw new IndexError('pop from empty list');
      const total = cum.pop();
      if (!isInt(total)) throw new TypeError('Counts must be integers');
      if (total <= 0) throw new ValueError('Total of counts must be greater than zero');
      return this.sample(py.range(total), size).map((v) => s.at(bisect(cum, v)));
    }
    const k = smallIndex(size);
    if (k < 0 || k > n) throw new ValueError('Sample larger than population or is negative');
    let setsize = 21;
    if (k > 5) setsize += 4 ** Math.ceil(log(k * 3) / log(4));
    const result = [];
    if (n <= setsize) {
      const pool = s.all().slice();
      for (let i = 0; i < k; i++) {
        const j = this._below(n - i);
        result.push(pool[j]);
        pool[j] = pool[n - i - 1];
      }
    } else {
      const seen = new Set();
      for (let i = 0; i < k; i++) {
        let j = this._below(n);
        while (seen.has(j)) j = this._below(n);
        seen.add(j);
        result.push(s.at(j));
      }
    }
    return result;
  }
  choices(...args) {
    const [population, weights, cumWeights, size = 1] =
      bind('choices', args, ['population', 'weights', 'cum_weights', 'k'], 1);
    const s = sequence(population);
    const k = smallIndex(size);
    const pick = (f) => Array.from({ length: Math.max(0, k) }, f);
    let cum = cumWeights;
    if (isNone(cum)) {
      if (isNone(weights)) {
        return pick(() => {
          if (!s.n) throw new IndexError('list index out of range');
          return s.at(floor(this.random() * s.n));
        });
      }
      if (isInt(weights)) throw new TypeError(`The number of choices must be a keyword argument: k=${weights}`);
      cum = accumulate(weights);
    } else if (!isNone(weights)) throw new TypeError('Cannot specify both weights and cumulative weights');
    cum = [...each(cum)];
    if (cum.length !== s.n) throw new ValueError('The number of weights does not match the population');
    const total = Number(cum[cum.length - 1]);
    if (total <= 0) throw new ValueError('Total of weights must be greater than zero');
    if (!Number.isFinite(total)) throw new ValueError('Total of weights must be finite');
    return pick(() => s.at(bisect(cum, this.random() * total, 0, s.n - 1)));
  }

  // -- distributions --
  uniform(...args) {
    const [a, b] = bind('uniform', args, ['a', 'b'], 2).map(Number);
    return a + (b - a) * this.random();
  }
  triangular(...args) {
    let [low = 0, high = 1, mode] = bind('triangular', args, ['low', 'high', 'mode']);
    let u = this.random();
    if (high === low && !isNone(mode)) return low;
    let c = isNone(mode) ? 0.5 : (mode - low) / (high - low);
    if (u > c) { u = 1 - u; c = 1 - c; [low, high] = [high, low]; }
    return low + (high - low) * Math.sqrt(u * c);
  }
  normalvariate(...args) {
    const [mu = 0, sigma = 1] = bind('normalvariate', args, ['mu', 'sigma']);
    for (;;) {
      const u1 = this.random(), u2 = 1 - this.random();
      const z = (NV_MAGIC * (u1 - 0.5)) / u2;
      if ((z * z) / 4 <= -log(u2)) return mu + z * sigma;
    }
  }
  gauss(...args) {
    const [mu = 0, sigma = 1] = bind('gauss', args, ['mu', 'sigma']);
    let z = this.gauss_next;
    this.gauss_next = null;
    if (z === null) {
      const x2pi = this.random() * math.tau;
      const g2rad = Math.sqrt(-2 * log(1 - this.random()));
      z = cos(x2pi) * g2rad;
      this.gauss_next = sin(x2pi) * g2rad;
    }
    return mu + z * sigma;
  }
  lognormvariate(...args) {
    const [mu = 0, sigma = 1] = bind('lognormvariate', args, ['mu', 'sigma'], 0);
    return math.exp(this.normalvariate(mu, sigma));
  }
  expovariate(...args) {
    const [lambd = 1] = bind('expovariate', args, ['lambd']);
    const r = -log(1 - this.random());
    if (lambd === 0) throw new py.ZeroDivisionError('float division by zero');
    return r / lambd;
  }
  vonmisesvariate(...args) {
    const [mu, kappa] = bind('vonmisesvariate', args, ['mu', 'kappa'], 2);
    if (kappa <= 1e-6) return math.tau * this.random();
    const s = 0.5 / kappa, r = s + Math.sqrt(1 + s * s);
    let z;
    for (;;) {
      z = cos(Math.PI * this.random());
      const d = z / (r + z), u2 = this.random();
      if (u2 < 1 - d * d || u2 <= (1 - d) * exp(d)) break;
    }
    const q = 1 / r, f = (q + z) / (1 + q * z);
    return py.divmod(this.random() > 0.5 ? mu + acos(f) : mu - acos(f), math.tau)[1];
  }
  gammavariate(...args) {
    const [alpha, beta] = bind('gammavariate', args, ['alpha', 'beta'], 2);
    if (alpha <= 0 || beta <= 0) throw new ValueError('gammavariate: alpha and beta must be > 0.0');
    if (alpha > 1) { // R.C.H. Cheng, Applied Statistics 26 (1977)
      const ainv = Math.sqrt(2 * alpha - 1), bbb = alpha - LOG4, ccc = alpha + ainv;
      for (;;) {
        const u1 = this.random();
        if (!(u1 > 1e-7 && u1 < 0.9999999)) continue;
        const u2 = 1 - this.random();
        const v = log(u1 / (1 - u1)) / ainv, x = alpha * exp(v), z = u1 * u1 * u2;
        const r = bbb + ccc * v - x;
        if (r + SG_MAGIC - 4.5 * z >= 0 || r >= log(z)) return x * beta;
      }
    }
    if (alpha === 1) return -log(1 - this.random()) * beta;
    for (;;) { // Algorithm GS, Kennedy & Gentle
      const b = (Math.E + alpha) / Math.E, p = b * this.random();
      const x = p <= 1 ? p ** (1 / alpha) : -log((b - p) / alpha);
      const u1 = this.random();
      if (p > 1 ? u1 <= x ** (alpha - 1) : u1 <= exp(-x)) return x * beta;
    }
  }
  betavariate(...args) {
    const [alpha, beta] = bind('betavariate', args, ['alpha', 'beta'], 2);
    const y = this.gammavariate(alpha, 1);
    return y ? y / (y + this.gammavariate(beta, 1)) : 0;
  }
  paretovariate(...args) {
    const [alpha] = bind('paretovariate', args, ['alpha'], 1);
    return (1 - this.random()) ** (-1 / alpha);
  }
  weibullvariate(...args) {
    const [alpha, beta] = bind('weibullvariate', args, ['alpha', 'beta'], 2);
    return alpha * (-log(1 - this.random())) ** (1 / beta);
  }
  binomialvariate(...args) {
    const [n = 1, p = 0.5] = bind('binomialvariate', args, ['n', 'p']);
    if (n < 0) throw new ValueError('n must be non-negative');
    if (p === 0) return 0;
    if (p === 1) return n;
    if (!(p > 0 && p < 1)) throw new ValueError('p must be in the range 0.0 <= p <= 1.0');
    if (n === 1) return Number(this.random() < p);
    if (p > 0.5) return n - this.binomialvariate(n, 1 - p);
    if (n * p < 10) { // Devroye's geometric method
      const c = Math.log2(1 - p);
      if (!c) return 0;
      for (let x = 0, y = 0; ; x++) { y += floor(Math.log2(this.random()) / c) + 1; if (y > n) return x; }
    }
    const spq = Math.sqrt(n * p * (1 - p)), b = 1.15 + 2.53 * spq; // Hormann's BTRS
    const a = -0.0873 + 0.0248 * b + 0.01 * p, c = n * p + 0.5, vr = 0.92 - 4.2 / b;
    const alpha = (2.83 + 5.1 / b) * spq, lpq = log(p / (1 - p)), m = floor((n + 1) * p);
    let h;
    for (;;) {
      const u = this.random() - 0.5, us = 0.5 - Math.abs(u);
      const k = floor(((2 * a) / us + b) * u + c);
      if (k < 0 || k > n) continue;
      let v = this.random();
      if (us >= 0.07 && v <= vr) return k;
      if (h === undefined) h = math.lgamma(m + 1) + math.lgamma(n - m + 1);
      v *= alpha / (a / (us * us) + b);
      if (log(v) <= h - math.lgamma(k + 1) - math.lgamma(n - k + 1) + (k - m) * lpq) return k;
    }
  }
}

/** Uses the operating system's secure random source; it cannot be seeded. */
class SystemRandom extends Random {
  seed() { return null; }
  _u32() { return new DataView(entropy(4).buffer).getUint32(0); }
  getstate() { throw new py.NotImplementedError('System entropy source does not have state.'); }
  setstate() { throw new py.NotImplementedError('System entropy source does not have state.'); }
}

const shared = new Random();
const bound = {};
for (const name of Object.getOwnPropertyNames(Random.prototype)) {
  if (name !== 'constructor' && name[0] !== '_') bound[name] = shared[name].bind(shared);
}
const {
  seed, getstate, setstate, random, getrandbits, randbytes, randrange, randint, choice, shuffle, sample, choices,
  uniform, triangular, normalvariate, gauss, lognormvariate, expovariate, vonmisesvariate, gammavariate, betavariate,
  paretovariate, weibullvariate, binomialvariate,
} = bound;

module.exports = {
  Random, SystemRandom, seed, getstate, setstate, random, getrandbits, randbytes, randrange, randint, choice, shuffle,
  sample, choices, uniform, triangular, normalvariate, gauss, lognormvariate, expovariate, vonmisesvariate,
  gammavariate, betavariate, paretovariate, weibullvariate, binomialvariate,
};
