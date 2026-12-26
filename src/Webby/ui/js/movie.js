// writes MP4 files, using the video encoder built into the browser
const bytes = (...p) => { const n = p.reduce((a, x) => a + x.length, 0), o = new Uint8Array(n); let at = 0; for (const x of p) { o.set(x, at); at += x.length; } return o; };
const u8 = (...v) => Uint8Array.from(v), u16 = (...v) => u8(...v.flatMap((x) => [(x >> 8) & 255, x & 255])), u32 = (...v) => u8(...v.flatMap((x) => [(x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255])), word = (s) => new TextEncoder().encode(s);
const box = (name, ...p) => { const b = bytes(...p); return bytes(u32(b.length + 8), word(name), b); };
const whole = (name, flags, ...p) => box(name, u32(flags), ...p);
const FLAT = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
const NAMES = { primaries: { bt709: 1, bt470bg: 5, smpte170m: 6 }, transfer: { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, matrix: { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 } };
export function mp4({ frames, sizes, keys, conf, wide, tall, fps }) {
  const scale = fps * 1000, n = frames.length, long = n * 1000, ms = Math.round((n / fps) * 1000), cs = conf.colorSpace || {};
  const colour = box('colr', word('nclx'), u16(NAMES.primaries[cs.primaries] || 1, NAMES.transfer[cs.transfer] || 1, NAMES.matrix[cs.matrix] ?? 1), u8(cs.fullRange ? 128 : 0));
  const avc1 = box('avc1', new Uint8Array(6), u16(1), new Uint8Array(16), u16(wide, tall), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff), box('avcC', new Uint8Array(conf.description)), colour);
  const start = (at) => {
    const table = box('stbl', whole('stsd', 0, u32(1), avc1), whole('stts', 0, u32(1, n, 1000)), whole('stss', 0, u32(keys.length, ...keys.map((k) => k + 1))), whole('stsc', 0, u32(1, 1, n, 1)), whole('stsz', 0, u32(0, n), u32(...sizes)), whole('stco', 0, u32(1, at)));
    const media = box('mdia', whole('mdhd', 0, u32(0, 0, scale, long), u16(0x55c4, 0)), whole('hdlr', 0, u32(0), word('vide'), new Uint8Array(12), word('Video\0')), box('minf', whole('vmhd', 1, new Uint8Array(8)), box('dinf', whole('dref', 0, u32(1), whole('url ', 1))), table));
    return bytes(box('ftyp', word('isom'), u32(512), word('isomiso2avc1mp41')), box('moov', whole('mvhd', 0, u32(0, 0, 1000, ms, 0x10000), u16(0x100, 0), u32(0, 0), FLAT, new Uint8Array(24), u32(2)), box('trak', whole('tkhd', 3, u32(0, 0, 1, 0, ms, 0, 0), u16(0, 0, 0, 0), FLAT, u32(wide << 16, tall << 16)), media)));
  };
  const total = sizes.reduce((a, b) => a + b, 0), head = start(start(0).length + 8); return [bytes(head, u32(total + 8), word('mdat')), ...frames];
}
export async function encoder({ wide, tall, fps }) {
  const set = { codec: 'avc1.64002a', width: wide, height: tall, framerate: fps, bitrate: Math.round(wide * tall * fps * 0.16), avc: { format: 'avc' }, latencyMode: 'quality' };
  if (!(await VideoEncoder.isConfigSupported(set)).supported) throw new Error("This PC can't make MP4 videos. Try a GIF.");
  const frames = [], sizes = [], keys = []; let conf, bad, last = -1, k = 0;
  const e = new VideoEncoder({ error: (x) => { bad = x; }, output: (c, m) => { if (c.timestamp <= last) bad = new Error('The frames came back out of order.'); last = c.timestamp; const b = new Uint8Array(c.byteLength); c.copyTo(b); if (c.type === 'key') keys.push(frames.length); frames.push(b); sizes.push(b.length); conf ||= m.decoderConfig; } }); e.configure(set);
  return {
    async add(canvas) { if (bad) throw bad; const f = new VideoFrame(canvas, { timestamp: Math.round((k * 1e6) / fps), duration: Math.round(1e6 / fps) }); e.encode(f, { keyFrame: k % (fps * 2) === 0 }); f.close(); k++; while (e.encodeQueueSize > 6 && !bad) await new Promise((r) => setTimeout(r, 5)); },
    async end() { await e.flush(); e.close(); if (bad) throw bad; return mp4({ frames, sizes, keys, conf, wide, tall, fps }); },
    stop() { if (e.state !== 'closed') e.close(); },
  };
}

// GIF: one set of 255 colours for the whole film, and only the parts that changed
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v / 16 - 0.47) * 10);
function colours(shots) {
  const count = new Uint32Array(32768); for (const s of shots) for (let i = 0; i < s.length; i += 3) count[(s[i] >> 3) << 10 | (s[i + 1] >> 3) << 5 | s[i + 2] >> 3]++;
  const all = []; count.forEach((n, i) => { if (n) all.push([i >> 10, (i >> 5) & 31, i & 31, n]); });
  const wrap = (l) => { let best = 0, size = 0, n = 0; for (let c = 0; c < 3; c++) { let a = 31, b = 0; for (const p of l) { a = Math.min(a, p[c]); b = Math.max(b, p[c]); } if (b - a > size) { size = b - a; best = c; } } for (const p of l) n += p[3]; return { l, best, rank: size * Math.sqrt(n) }; };
  const sets = [wrap(all)];
  while (sets.length < 255) { let k = 0; sets.forEach((s, i) => { if (s.rank > sets[k].rank) k = i; }); const s = sets[k]; if (!s.rank) break; s.l.sort((a, b) => a[s.best] - b[s.best]); let half = 0; for (const p of s.l) half += p[3]; half /= 2; let i = 0, n = 0; while (i < s.l.length - 1 && (n += s.l[i][3]) < half) i++; i = Math.min(Math.max(i, 1), s.l.length - 1); sets.splice(k, 1, wrap(s.l.slice(0, i)), wrap(s.l.slice(i))); }
  const pal = sets.map(({ l }) => { let n = 0; const t = [0, 0, 0]; for (const p of l) { n += p[3]; for (let c = 0; c < 3; c++) t[c] += p[c] * p[3]; } return t.map((v) => Math.round((v / n) * (255 / 31))); });
  const near = new Uint8Array(32768); for (let i = 0; i < 32768; i++) { const r = (i >> 10) * 8.23, g = ((i >> 5) & 31) * 8.23, b = (i & 31) * 8.23; let low = Infinity; pal.forEach((p, k) => { const d = 3 * (p[0] - r) ** 2 + 6 * (p[1] - g) ** 2 + (p[2] - b) ** 2; if (d < low) { low = d; near[i] = k; } }); }
  return { pal, near };
}
function squeeze(px) {
  const out = [8], buf = []; let acc = 0, n = 0, size = 9, next = 258, dict = new Map(); const put = (c) => { acc |= c << n; n += size; while (n > 7) { buf.push(acc & 255); acc >>>= 8; n -= 8; } };
  put(256); let cur = px[0]; for (let i = 1; i < px.length; i++) { const k = cur << 8 | px[i], f = dict.get(k); if (f !== undefined) { cur = f; continue; } put(cur); if (next < 4096) { dict.set(k, next); if (next === 1 << size) size++; next++; } else { put(256); dict = new Map(); next = 258; size = 9; } cur = px[i]; }
  put(cur); if (next === 1 << size && size < 12) size++; put(257); if (n) buf.push(acc & 255); for (let i = 0; i < buf.length; i += 255) { const p = buf.slice(i, i + 255); out.push(p.length, ...p); } out.push(0); return Uint8Array.from(out);
}
export function gif({ wide, tall, fps }) {
  const shots = [], two = (v) => [v & 255, v >> 8];
  return {
    async add(canvas) { const d = canvas.getContext('2d').getImageData(0, 0, wide, tall).data, s = new Uint8Array(wide * tall * 3); for (let i = 0, k = 0; i < d.length; i += 4) { s[k++] = d[i]; s[k++] = d[i + 1]; s[k++] = d[i + 2]; } shots.push(s); },
    async end(tell) {
      const { pal, near } = colours(shots), out = [u8(...word('GIF89a'), ...two(wide), ...two(tall), 0xf7, 0, 0, ...Array.from({ length: 256 }, (_, i) => pal[i] || [0, 0, 0]).flat()), u8(0x21, 0xff, 11, ...word('NETSCAPE2.0'), 3, 1, 0, 0, 0)], cap = (v) => (v < 0 ? 0 : v > 255 ? 31 : v >> 3); let was = null;
      for (let f = 0; f < shots.length; f++) {
        const s = shots[f], now = new Uint8Array(wide * tall); for (let i = 0, k = 0; i < now.length; i++, k += 3) { const d = BAYER[(Math.floor(i / wide) & 3) << 2 | (i % wide) & 3]; now[i] = near[cap(s[k] + d) << 10 | cap(s[k + 1] + d) << 5 | cap(s[k + 2] + d)]; }
        const px = was ? now.map((c, i) => (c === was[i] ? 255 : c)) : now; out.push(u8(0x21, 0xf9, 4, was ? 5 : 4, ...two(Math.round(100 / fps)), 255, 0, 0x2c, 0, 0, 0, 0, ...two(wide), ...two(tall), 0), squeeze(px)); was = now; shots[f] = null; tell?.((f + 1) / shots.length); await new Promise((r) => setTimeout(r));
      }
      out.push(u8(0x3b)); return out;
    },
    stop() { shots.length = 0; },
  };
}
