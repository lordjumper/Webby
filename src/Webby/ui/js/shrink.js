import { state } from './store.js';
import { PROJECT_URL } from './host.js';

const LONGEST = 2400, QUALITY = 0.82, done = new Map();
const url = (p) => PROJECT_URL + p.split('/').map(encodeURIComponent).join('/');
const has = (bytes, text) => { const w = [...text].map((c) => c.charCodeAt(0)); outer: for (let i = 0; i < Math.min(bytes.length, 65536) - w.length; i++) { for (let k = 0; k < w.length; k++) if (bytes[i + k] !== w[k]) continue outer; return true; } return false; };

async function shrink(path, keepType) {
  const src = await (await fetch(url(path))).blob(), head = new Uint8Array(await src.slice(0, 65536).arrayBuffer());
  const png = head[0] === 0x89, jpg = head[0] === 0xff && head[1] === 0xd8, webp = has(head.slice(0, 16), 'WEBP');
  if (!(png || jpg || webp) || (png && has(head, 'acTL')) || (webp && has(head, 'ANIM'))) return null; // skip animated images
  const pic = await createImageBitmap(src);
  try {
    const k = Math.min(1, LONGEST / Math.max(pic.width, pic.height)), w = Math.max(1, Math.round(pic.width * k)), hh = Math.max(1, Math.round(pic.height * k));
    const c = new OffscreenCanvas(w, hh), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(pic, 0, 0, w, hh);
    const type = keepType ? (png ? 'image/png' : jpg ? 'image/jpeg' : 'image/webp') : 'image/webp', blob = await c.convertToBlob({ type, quality: QUALITY });
    // always re-encode photos with Exif, it can include GPS
    return blob.size < src.size * 0.92 || has(head, 'Exif') ? { blob, type } : null;
  } finally { pic.close(); }
}
const base64 = (blob) => new Promise((r, j) => { const f = new FileReader(); f.onload = () => r(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => j(f.error); f.readAsDataURL(blob); });

export async function shrinkSite(site, keep = new Set(), tell = () => {}) {
  const list = site.assets.filter((a) => /^assets\/images\/.+\.(png|jpe?g|webp)$/i.test(a)), taken = new Set(site.assets), swap = new Map(), out = new Map();
  let i = 0, before = 0, after = 0, n = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < list.length) {
      const path = list[i++], file = state.assets.find((x) => x.path === path), key = `${path}|${file?.size}|${file?.at}|${keep.has(path)}`;
      if (!done.has(key)) done.set(key, await shrink(path, keep.has(path)).then(async (r) => r && { type: r.type, size: r.blob.size, data: await base64(r.blob) }).catch(() => null));
      tell(++n, list.length);
      const r = done.get(key); if (!r) continue;
      let to = path;
      if (r.type === 'image/webp' && !/\.webp$/i.test(path)) { const stem = path.replace(/\.\w+$/, ''); to = `${stem}.webp`; for (let k = 2; taken.has(to); k++) to = `${stem}-${k}.webp`; taken.add(to); swap.set(path, to); }
      out.set(path, { path: to, data: r.data }); before += file?.size || 0; after += r.size;
    }
  }));
  const names = [...swap.keys()].flatMap((p) => [[p, swap.get(p)], ...(encodeURI(p) !== p ? [[encodeURI(p), encodeURI(swap.get(p))]] : [])]).sort((a, b) => b[0].length - a[0].length);
  const files = !names.length ? site.files : site.files.map((f) => { let text = f.text; if (text.includes('assets/images/')) for (const [a, b] of names) text = text.replaceAll(a, b); return { ...f, text }; });
  return { ...site, files, assets: site.assets.map((a) => out.get(a) || a), saved: { count: out.size, before, after } };
}
export const assetPath = (a) => (typeof a === 'string' ? a : a.path);
