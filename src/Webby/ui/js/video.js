import { h, fmtSize } from './util.js';
import { state } from './store.js';
import * as st from './store.js';
import { call } from './host.js';
import { dialog, toast, seg, select, row, fill } from './controls.js';
import { buildSite, pageFile } from './exporter.js';
import { encoder, gif } from './movie.js';

const SHAPES = { wide: { label: 'Wide', page: [1440, 810], video: [1920, 1080], gif: [640, 360] }, square: { label: 'Square', page: [1080, 1080], video: [1080, 1080], gif: [480, 480] }, tall: { label: 'Tall', page: [405, 720], video: [1080, 1920], gif: [360, 640] } };
let making = false;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const base64 = (b) => new Promise((r, j) => { const f = new FileReader(); f.onload = () => r(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => j(f.error); f.readAsDataURL(new Blob([b])); });

// films the page frame by frame, so the result is smooth however slow the PC is
export async function film({ kind, shape, seconds, fps, move, spot }, tell = () => {}, stopped = () => false) {
  const s = SHAPES[shape], [wide, tall] = s[kind === 'gif' ? 'gif' : 'video'], total = Math.max(1, Math.round(seconds * fps)), canvas = new OffscreenCanvas(wide, tall), x = canvas.getContext('2d', { willReadFrequently: kind === 'gif' }), out = kind === 'gif' ? gif({ wide, tall, fps }) : await encoder({ wide, tall, fps }); x.imageSmoothingQuality = 'high';
  try {
    tell('Opening the page…'); const about = await call('video.start', { site: buildSite({ preview: true, show: spot?.id }), page: pageFile(st.page()), wide: s.page[0], tall: s.page[1], scale: kind === 'gif' ? 1 : wide / s.page[0], spot: move === 'spot' && spot ? spot.key : null });
    for (let i = 0; i < total; i++) {
      if (stopped()) return null; const t = i / fps, rest = Math.min(0.6, seconds / 6), k = Math.min(1, Math.max(0, (t - rest) / (seconds - rest * 2)));
      const shot = await call('video.frame', { ms: i ? 1000 / fps : 0, y: move === 'scroll' ? Math.round(about.height * ease(k) * 100) / 100 : about.spot || 0 });
      const p = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${shot}`)).blob()); x.drawImage(p, 0, 0, wide, tall); p.close(); await out.add(canvas); tell(`Filming… ${Math.round(((i + 1) / total) * 100)}%`, (i + 1) / total);
    }
    tell('Putting it together…'); const parts = await out.end((d) => tell(`Putting it together… ${Math.round(d * 100)}%`)), blob = new Blob(parts), CHUNK = 3 << 20;
    for (let at = 0; at < blob.size; at += CHUNK) { if (stopped()) return null; await call('video.write', { data: await base64(await blob.slice(at, at + CHUNK).arrayBuffer()), first: !at, last: at + CHUNK >= blob.size }); }
    return { size: blob.size, frames: total, wide, tall };
  } finally { out.stop(); await call('video.stop').catch(() => {}); }
}

export function videoDialog() {
  if (making) return toast('A video is already being made.');
  const picks = st.topPicks(), one = picks.length === 1 ? picks[0] : null, spot = one && one !== st.root() ? { id: one.id, key: one.attrs?.id || one.cls, name: one.name } : null;
  const o = { kind: 'mp4', shape: 'wide', seconds: 6, fps: 30, move: spot ? 'spot' : 'top', spot }, box = h('div', { class: 'videobox' }); let quit = false, close;
  const draw = () => {
    const n = h('input', { class: 'in num', type: 'number', min: 1, max: o.kind === 'gif' ? 10 : 60, value: o.seconds, 'aria-label': 'Seconds', onchange: () => { o.seconds = Math.min(o.kind === 'gif' ? 10 : 60, Math.max(1, +n.value || 6)); n.value = o.seconds; } });
    fill(box, row('Save as', seg({ value: o.kind, off: false, options: [['mp4', null, 'MP4 video'], ['gif', null, 'GIF']], set: (v) => { o.kind = v; o.fps = v === 'gif' ? 20 : 30; if (v === 'gif') o.seconds = Math.min(10, o.seconds); draw(); } })),
      row('Shape', seg({ value: o.shape, off: false, options: Object.entries(SHAPES).map(([k, v]) => [k, null, v.label]), set: (v) => { o.shape = v; draw(); } })),
      row('Show', select({ value: o.move, options: [...(spot ? [['spot', `What I chose (${spot.name})`]] : []), ['top', 'The top of the page'], ['scroll', 'Scroll down the page']], set: (v) => { o.move = v; } })),
      row('Seconds', n), o.kind === 'mp4' ? row('Smoothness', seg({ value: String(o.fps), off: false, options: [['30', null, 'Normal'], ['60', null, 'Extra smooth']], set: (v) => { o.fps = +v; draw(); } })) : null,
      h('p', { class: 'hint' }, `${SHAPES[o.shape][o.kind === 'gif' ? 'gif' : 'video'].join(' × ')}, without sound. ${o.shape === 'tall' ? 'Tall films the phone version of the page. ' : ''}${o.kind === 'gif' ? 'GIFs have fewer colours and can be large, so keep them short.' : ''}`));
  };
  draw(); close = dialog('Save as a video', box, [['Cancel', () => {}], ['Make it', async () => {
    const file = await call('video.pick', { kind: o.kind, name: state.project.name }); if (!file) return false;
    making = true; close(); const words = h('p', { role: 'status' }, 'Getting ready…'), bar = h('div', { class: 'bar' }, h('i')); let over = false;
    const shut = dialog('Making your video', [words, bar], [['Stop', () => { quit = true; }]], { width: 380, onclose: () => { if (!over) quit = true; } });
    try { const r = await film(o, (t, k) => { words.textContent = t; if (k) bar.firstChild.style.width = `${k * 100}%`; }, () => quit); over = true; shut(); if (r) toast(`Saved. ${fmtSize(r.size)}.`, ['Show it', () => call('video.reveal')]); } catch (e) { over = true; shut(); toast(`The video wasn't finished. ${e.message}`); } finally { making = false; }
    return false;
  }, 'primary']], { width: 460 });
}
