'use strict';
// SHA-512, needed to seed random from text exactly as Python does. Pure JS so it works in browsers.
const M = (1n << 64n) - 1n;
const primes = [];
for (let n = 2; primes.length < 80; n++) if (primes.every((p) => n % p)) primes.push(n);
function root(n, k) { // floor of the k-th root of a BigInt
  let lo = 0n, hi = 1n << 80n;
  while (hi - lo > 1n) { const mid = (lo + hi) >> 1n; if (mid ** k <= n) lo = mid; else hi = mid; }
  return lo;
}
// The constants are the first 64 fractional bits of the cube and square roots of the primes.
const K = primes.map((p) => root(BigInt(p) << 192n, 3n) & M);
const H0 = primes.slice(0, 8).map((p) => root(BigInt(p) << 128n, 2n) & M);
const rot = (x, n) => ((x >> n) | (x << (64n - n))) & M;

/** The digest of a Uint8Array, as one 512-bit BigInt. */
module.exports = function sha512(bytes) {
  const data = new Uint8Array(Math.ceil((bytes.length + 17) / 128) * 128);
  data.set(bytes);
  data[bytes.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setBigUint64(data.length - 8, BigInt(bytes.length) * 8n);
  const h = H0.slice();
  for (let at = 0; at < data.length; at += 128) {
    const w = [];
    for (let i = 0; i < 16; i++) w.push(view.getBigUint64(at + i * 8));
    for (let i = 16; i < 80; i++) {
      const a = w[i - 15], b = w[i - 2];
      w.push((w[i - 16] + (rot(a, 1n) ^ rot(a, 8n) ^ (a >> 7n)) + w[i - 7] + (rot(b, 19n) ^ rot(b, 61n) ^ (b >> 6n))) & M);
    }
    let [a, b, c, d, e, f, g, x] = h;
    for (let i = 0; i < 80; i++) {
      const t = x + (rot(e, 14n) ^ rot(e, 18n) ^ rot(e, 41n)) + ((e & f) ^ (~e & M & g)) + K[i] + w[i];
      const u = (rot(a, 28n) ^ rot(a, 34n) ^ rot(a, 39n)) + ((a & b) ^ (a & c) ^ (b & c));
      [a, b, c, d, e, f, g, x] = [(t + u) & M, a, b, c, (d + t) & M, e, f, g];
    }
    [a, b, c, d, e, f, g, x].forEach((v, i) => { h[i] = (h[i] + v) & M; });
  }
  return h.reduce((n, v) => (n << 64n) | v, 0n);
};
