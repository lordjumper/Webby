// makes the square code a phone camera reads. Text only, lowest repair level, up to 271 letters
const EC = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4], TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const LINE = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x * 2 ^ (x > 127 ? 0x11d : 0); }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
function repair(data, n) {
  let g = [1]; for (let i = 0; i < n; i++) { const next = [...g, 0]; g.forEach((c, k) => { next[k + 1] ^= mul(c, EXP[i]); }); g = next; }
  const r = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) g.forEach((c, k) => { r[i + k] ^= mul(c, f); }); }
  return r.slice(data.length);
}
const MASKS = [(y, x) => (y + x) % 2, (y) => y % 2, (y, x) => x % 3, (y, x) => (y + x) % 3, (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2, (y, x) => (y * x) % 2 + (y * x) % 3, (y, x) => ((y * x) % 2 + (y * x) % 3) % 2, (y, x) => ((y + x) % 2 + (y * x) % 3) % 2];
const tail = (v, poly, size) => { let r = v << size; for (let i = 31; i >= size; i--) if (r & (1 << i)) r ^= poly << (i - size); return (v << size) | r; };
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)], v = TOTAL.findIndex((t, i) => bytes.length + (i > 8 ? 3 : 2) <= t - EC[i] * BLOCKS[i]) + 1; if (!v) throw new Error('Too long for a code.');
  const i = v - 1, room = TOTAL[i] - EC[i] * BLOCKS[i], bits = [], put = (n, k) => { while (k--) bits.push((n >> k) & 1); };
  put(4, 4); put(bytes.length, v > 9 ? 16 : 8); bytes.forEach((b) => put(b, 8)); put(0, Math.min(4, room * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let k = 0; k < bits.length; k += 8) data.push(parseInt(bits.slice(k, k + 8).join(''), 2)); for (let k = 0; data.length < room; k++) data.push(k % 2 ? 17 : 236);
  const nb = BLOCKS[i], short = Math.floor(room / nb), blocks = []; for (let b = 0, at = 0; b < nb; b++) { const n = short + (b >= nb - room % nb ? 1 : 0); blocks.push(data.slice(at, at += n)); }
  const fix = blocks.map((b) => repair(b, EC[i])), all = []; for (let k = 0; k <= short; k++) blocks.forEach((b) => { if (k < b.length) all.push(b[k]); }); for (let k = 0; k < EC[i]; k++) fix.forEach((b) => all.push(b[k]));
  const n = 17 + v * 4, m = Array.from({ length: n }, () => Array(n).fill(0)), used = Array.from({ length: n }, () => Array(n).fill(false)), set = (y, x, on) => { if (y >= 0 && x >= 0 && y < n && x < n) { m[y][x] = +on; used[y][x] = true; } };
  for (const [cy, cx] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(y), Math.abs(x)); set(cy + y, cx + x, d !== 2 && d !== 4); }
  for (let k = 8; k < n - 8; k++) { set(6, k, k % 2 === 0); set(k, 6, k % 2 === 0); }
  for (const cy of LINE[i]) for (const cx of LINE[i]) if (!((cy === 6 && (cx === 6 || cx === n - 7)) || (cx === 6 && cy === n - 7))) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cy + y, cx + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
  const format = (mask) => { const f = tail(8 | mask, 0x537, 10) ^ 0x5412, b = (k) => (f >> k) & 1; for (let k = 0; k < 15; k++) { const a = k < 6 ? [k, 8] : k < 8 ? [k + 1, 8] : k === 8 ? [8, 7] : [8, 14 - k]; set(...a, b(k)); set(...(k < 8 ? [8, n - 1 - k] : [n - 15 + k, 8]), b(k)); } set(n - 8, 8, 1); };
  format(0); if (v > 6) { const f = tail(v, 0x1f25, 12); for (let k = 0; k < 18; k++) { const a = Math.floor(k / 3), b = n - 11 + k % 3; set(a, b, (f >> k) & 1); set(b, a, (f >> k) & 1); } }
  let k = 0; for (let x = n - 1, up = true; x > 0; x -= 2, up = !up) { if (x === 6) x--; for (let s = 0; s < n; s++) { const y = up ? n - 1 - s : s; for (const c of [x, x - 1]) if (!used[y][c]) { m[y][c] = k < all.length * 8 ? (all[k >> 3] >> (7 - (k & 7))) & 1 : 0; k++; } } }
  const flip = (mask) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!used[y][x] && MASKS[mask](y, x) === 0) m[y][x] ^= 1; };
  const score = () => {
    let p = 0, dark = 0; const cols = m.map((_, x) => m.map((r) => r[x]));
    for (const g of [m, cols]) for (const r of g) { let run = 0, last = -1; for (const c of r) { if (c === last) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { run = 1; last = c; } } const s = r.join(''); for (const w of ['10111010000', '00001011101']) for (let q = s.indexOf(w); q >= 0; q = s.indexOf(w, q + 1)) p += 40; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { dark += m[y][x]; if (y && x && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3; }
    return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  };
  let best = 0, low = Infinity; for (let q = 0; q < 8; q++) { flip(q); format(q); const s = score(); if (s < low) { low = s; best = q; } flip(q); }
  flip(best); format(best); return m;
}
export function qrPicture(text) {
  const m = qr(text), n = m.length + 8, s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
  s.setAttribute('viewBox', `0 0 ${n} ${n}`); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Code to scan with your phone'); s.setAttribute('shape-rendering', 'crispEdges'); s.setAttribute('class', 'qr');
  p.setAttribute('d', m.flatMap((r, y) => r.map((c, x) => (c ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')); s.append(p); return s;
}
