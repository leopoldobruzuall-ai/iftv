// A small QR code maker (byte mode, medium error correction, versions 1 to 10), for linking an iPhone.
// Follows ISO/IEC 18004; tests/logic.test.ts checks its structure and it was read back with a real decoder.

const EC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const mul = (x: number, y: number): number => {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
};

function divisor(degree: number): number[] {
  const out: number[] = Array.from({ length: degree }, (_, i) => (i === degree - 1 ? 1 : 0));
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) out[j] = mul(out[j], root) ^ (out[j + 1] ?? 0);
    root = mul(root, 2);
  }
  return out;
}

function remainder(data: number[], div: number[]): number[] {
  const out = div.map(() => 0);
  data.forEach((b) => {
    const factor = b ^ out.shift()!;
    out.push(0);
    div.forEach((c, i) => { out[i] ^= mul(c, factor); });
  });
  return out;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Rows of dark (true) and light modules, or null when the text is too long. */
export function qr(text: string): boolean[][] | null {
  const bytes = Array.from(new TextEncoder().encode(text));
  let v = 1;
  const room = (n: number) => TOTAL[n] - EC_PER_BLOCK[n] * BLOCKS[n];
  while (v <= 10 && bytes.length + (v < 10 ? 2 : 3) > room(v)) v++;
  if (v > 10) return null;

  // Data: mode, length, bytes, then padding.
  const bits: number[] = [];
  const put = (value: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(bytes.length, v < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, room(v) * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < room(v); pad ^= 0xec ^ 0x11) data.push(pad);

  // Split into blocks, add error correction, interleave.
  const count = BLOCKS[v];
  const short = Math.floor(TOTAL[v] / count) - EC_PER_BLOCK[v];
  const longFrom = count - (TOTAL[v] % count);
  const div = divisor(EC_PER_BLOCK[v]);
  const blocks: { d: number[]; e: number[] }[] = [];
  for (let i = 0, k = 0; i < count; i++) {
    const d = data.slice(k, k + short + (i >= longFrom ? 1 : 0));
    k += d.length;
    blocks.push({ d, e: remainder(d, div) });
  }
  const words: number[] = [];
  for (let i = 0; i <= short; i++) blocks.forEach((b) => { if (i < b.d.length) words.push(b.d[i]); });
  for (let i = 0; i < EC_PER_BLOCK[v]; i++) blocks.forEach((b) => words.push(b.e[i]));

  // Fixed patterns.
  const size = v * 4 + 17;
  const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => false));
  const fixed = Array.from({ length: size }, () => Array.from({ length: size }, () => false));
  const set = (x: number, y: number, dark: boolean) => { grid[y][x] = dark; fixed[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(([cx, cy]) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      if (grid[cy + dy]?.[cx + dx] !== undefined) set(cx + dx, cy + dy, d !== 2 && d !== 4);
    }
  });
  const a = ALIGN[v];
  a.forEach((x, i) => a.forEach((y, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === a.length - 1) || (i === a.length - 1 && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  if (v >= 7) {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const info = (v << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((info >>> i) & 1) === 1;
      set(size - 11 + (i % 3), Math.floor(i / 3), dark);
      set(Math.floor(i / 3), size - 11 + (i % 3), dark);
    }
  }
  const format = (mask: number) => {
    const d = mask; // medium correction is 00
    let rem = d;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const f = ((d << 10) | rem) ^ 0x5412;
    const bit = (i: number) => ((f >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0); // reserves the cells

  // Data goes up and down in two-wide columns from the right.
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j;
      const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
      if (!fixed[y][x] && k < words.length * 8) { grid[y][x] = ((words[k >>> 3] >>> (7 - (k & 7))) & 1) === 1; k++; }
    }
  }

  // The mask that reads best.
  const flip = (m: number) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[m](x, y)) grid[y][x] = !grid[y][x]; };
  const penalty = () => {
    let score = 0;
    let dark = 0;
    const line = (get: (i: number) => boolean) => {
      let run = 1;
      let history = '';
      for (let i = 0; i < size; i++) {
        history += get(i) ? '1' : '0';
        if (i > 0 && get(i) === get(i - 1)) { run++; if (run === 5) score += 3; else if (run > 5) score++; } else run = 1;
      }
      for (let i = 0; i + 11 <= size; i++) { const s = history.slice(i, i + 11); if (s === '10111010000' || s === '00001011101') score += 40; }
    };
    for (let i = 0; i < size; i++) { line((x) => grid[i][x]); line((y) => grid[y][i]); }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (grid[y][x]) dark++;
      if (x + 1 < size && y + 1 < size && grid[y][x] === grid[y][x + 1] && grid[y][x] === grid[y + 1][x] && grid[y][x] === grid[y + 1][x + 1]) score += 3;
    }
    return score + Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
  };
  let best = 0;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    flip(m); format(m);
    const p = penalty();
    if (p < bestScore) { bestScore = p; best = m; }
    flip(m);
  }
  flip(best);
  format(best);
  return grid;
}

/** The dark modules as one SVG path, one unit per module. */
export const qrPath = (grid: boolean[][]) => grid.map((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');
