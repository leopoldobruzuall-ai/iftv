// SHA-256 and HMAC in plain JavaScript. Browsers only offer their own to https pages, and this page
// comes straight from the display over http. engine/tests/sign.test.ts checks it against Node's.
const primes = [];
for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
const bits = (x) => ((x % 1) * 2 ** 32) >>> 0;
const K = Uint32Array.from(primes, (p) => bits(Math.cbrt(p)));
const START = Uint32Array.from(primes.slice(0, 8), (p) => bits(Math.sqrt(p)));
const turn = (x, n) => (x >>> n) | (x << (32 - n));
const encode = (text) => new TextEncoder().encode(text);

export function sha256(bytes) {
  const padded = new Uint8Array(((bytes.length + 72) >> 6) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bytes.length / 2 ** 29));
  view.setUint32(padded.length - 4, bytes.length << 3);
  const h = START.slice();
  const w = new Uint32Array(64);
  for (let at = 0; at < padded.length; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      w[i] = w[i - 16] + w[i - 7] + (turn(x, 7) ^ turn(x, 18) ^ (x >>> 3)) + (turn(y, 17) ^ turn(y, 19) ^ (y >>> 10));
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const one = (k + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const two = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [a, b, c, d, e, f, g, k] = [(one + two) | 0, a, b, c, (d + one) | 0, e, f, g];
    }
    [a, b, c, d, e, f, g, k].forEach((v, i) => { h[i] += v; });
  }
  const out = new Uint8Array(32);
  h.forEach((v, i) => new DataView(out.buffer).setUint32(i * 4, v));
  return out;
}

export const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export function hmac(key, text) {
  const pad = new Uint8Array(64);
  const k = encode(key);
  pad.set(k.length > 64 ? sha256(k) : k);
  const join = (mask, more) => { const m = new Uint8Array(64 + more.length); m.set(pad.map((b) => b ^ mask)); m.set(more, 64); return m; };
  return hex(sha256(join(0x5c, sha256(join(0x36, encode(text))))));
}

/** The four digits both screens show. */
export const code = (secret, id) => String(parseInt(hmac(secret, `code|${id}`).slice(0, 8), 16) % 10000).padStart(4, '0');
