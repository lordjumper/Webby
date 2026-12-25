import { h, esc, icon, slug } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { call, PROJECT_URL } from './host.js';
import { dialog, toast, text } from './controls.js';
import { pickAsset } from './left.js';
import { liveAttrs, short, CSP, held } from './output.js';
const { state } = st;

// pages that run their own code, copied as they are and shown in a sealed frame
const TRACKERS = /googletagmanager|google-analytics|analytics\.google|doubleclick|googlesyndication|googleadservices|www\.google\.com\/(pagead|ccm|rmkt|recaptcha)|recaptcha|sentry\.io|sentry-cdn|facebook\.(net|com)|hotjar|clarity\.ms|segment\.(io|com)|mixpanel|amplitude|intercom|hs-(scripts|analytics|banner)|hubspot|cookielaw|onetrust|cookiebot|fullstory|linkedin\.com\/(px|li)|snap\.licdn|tiktok|bat\.bing|\/_vercel\/(speed-)?insights|plausible|umami|posthog|newrelic|nr-data|datadog|cloudflareinsights/i;
const EXT = [[/javascript|ecmascript/, 'js'], [/css/, 'css'], [/html/, 'html'], [/svg/, 'svg'], [/json/, 'json'], [/image\/png/, 'png'], [/image\/jpe?g/, 'jpg'], [/image\/webp/, 'webp'], [/image\/avif/, 'avif'], [/image\/gif/, 'gif'], [/video\/mp4/, 'mp4'], [/video\/webm/, 'webm'], [/font\/woff2/, 'woff2']];
const KNOWN = /\.(js|mjs|css|json|png|jpe?g|webp|avif|gif|svg|ico|mp4|webm|mov|m4v|mp3|m4a|aac|ogg|oga|wav|flac|vtt|srt|glb|gltf|bin|hdr|exr|ktx2?|basis|wasm|drc|fbx|obj|mtl|stl|ply|splat|woff2?|ttf|otf|eot|riv|lottie|splinecode|buf|dat|data|pack|atlas|fnt|frag|vert|glsl|wgsl|cube|txt|csv|map)$/i;
const near = (from, file) => '../'.repeat(from.split('/').length - 1) + file;

export function placeFiles(list, home) {
  const map = {}, used = new Set(), host = new URL(home).host;
  for (const f of list) {
    if (TRACKERS.test(f.url) || /html/.test(f.type)) continue;
    const u = new URL(f.url); u.hash = '';
    let p = decodeURI(u.pathname).slice(1).replace(/[^\w./@~+-]/g, '_').replace(/\.{2,}/g, '_').replace(/(^|\/)\.(?=\/|$)/g, '$1_').split('/').map((s) => (s.length > 90 ? `${short(s)}${s.slice(-40)}` : s)).join('/');
    if (!p || p.endsWith('/')) p += 'index';
    const want = EXT.find(([r]) => r.test(f.type))?.[1], has = /\.(\w{1,5})$/.exec(p)?.[1]?.toLowerCase();
    if (want && has !== want && !(want === 'js' && has === 'mjs') && !(want === 'json' && ['gltf', 'lottie', 'atlas', 'map'].includes(has)) && !(want === 'jpg' && has === 'jpeg')) p += `.${want}`;
    p = p.replace(/(^|\/)\.+/g, '$1_').replace(/\.(?=(php\d?|pht\w*|phar|cgi|pl|py|rb|sh|asp\w*|ashx|asmx|jsp\w*|cfm|shtml?|stm|config|ini|htaccess)(\.|\/|$))/gi, '_');
    if (!KNOWN.test(p)) p += '.bin';
    if (u.search) p = p.replace(/(\.\w+)?$/, (e) => `-${short(u.search)}${e}`);
    p = `s/${u.host === host ? '' : `${u.host.replace(/[^\w.-]/g, '_')}/`}${p}`;
    if (p.length > 170) p = `s/long/${short(f.url)}${/\.\w{1,5}$/.exec(p)?.[0] || ''}`;
    while (used.has(p.toLowerCase())) p = p.replace(/(\.\w+)?$/, (e) => `_${e}`);
    used.add(p.toLowerCase()); map[u.href] = p;
  }
  return map;
}
const find = (map, u, at) => { try { const x = new URL(u, at); x.hash = ''; return map[x.href] || map[x.href.split('?')[0]] || ''; } catch { return ''; } };
export function fixScript(code, map, at, path) {
  return code
    .replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'`])(https?:\/\/[^"'`$]+|\/[^"'`$]+|\.{1,2}\/[^"'`$]+)\2/g, (m, a, q, u) => { const f = find(map, u, at); return f ? `${a}${q}${near(path, f).replace(/^(?!\.)/, './')}${q}` : m; })
    .replace(/\.style\.(background|backgroundImage|maskImage|cssText)\b(?=\s*=[^=])/g, '.style.__$1')
    .replace(/(?<![\w$.)\]"'`\/-])((?!super\b)[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\.location\b(?!["'`\w-])/g, '__L($1).location')
    .replace(/(?<![\w$."'`\/-])location\.(pathname|href|origin|hostname|host|search|hash|protocol|assign|replace|reload)\b/g, '__loc.$1');
}
export function fixStyle(css, map, at, path) {
  const go = (u) => { if (/^(data:|blob:|#)/i.test(u.trim())) return null; const f = find(map, u.trim(), at); return f ? near(path, f) : 'data:,'; };
  return css.replace(/@import\s*(["'])([^"']+)\1/g, (m, q, u) => { const f = go(u); return f ? `@import "${f}"` : m; }).replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/g, (m, a, b, c) => { const f = go(a ?? b ?? c); return f ? `url("${f}")` : m; });
}
export function fixPage(html, map, at) {
  const un = (v) => v.replace(/&amp;/g, '&'), scripts = [];
  let out = html
    .replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (m, a, code) => {
      const src = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(a), type = /\stype\s*=\s*["']?([^"'\s>]+)/i.exec(a)?.[1] || '';
      let tag = a.replace(/\s(integrity|nonce|crossorigin|src)(\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
      if (src) { const f = find(map, un(src[1] ?? src[2] ?? src[3]), at); if (!f) return ''; tag += ` src="${esc(f)}" crossorigin="anonymous"`; code = ''; } else if (TRACKERS.test(code) && code.length < 3000) return ''; else if (!type || /javascript|module/.test(type)) code = fixScript(code, map, at, 'index.html');
      scripts.push(`<script${tag}>${code}</script>`); return `\u0001${scripts.length - 1}\u0002`;
    })
    .replace(/<meta\b[^>]*http-equiv[^>]*>/gi, '').replace(/<base\b[^>]*>/gi, '')
    .replace(/<link\b[^>]*>/gi, (m) => { if (!/rel\s*=\s*["']?[^"'>]*(stylesheet|icon)/i.test(m)) return ''; const u = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m), f = u && find(map, un(u[1] ?? u[2] ?? u[3]), at); return f ? m.replace(/\s(integrity|nonce|crossorigin)(\s*=\s*("[^"]*"|'[^']*'|[^\s/>]+))?/gi, '').replace(/\shref\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, ` href="${esc(f)}" crossorigin="anonymous"`) : ''; })
    .replace(/<(img|source|video|audio|track)\b[^>]*>/gi, (m) => m.replace(/\s(src|poster)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (n, k, a, b) => { const u = un(a ?? b); if (/^data:/i.test(u) || !u) return n; return ` ${k}="${esc(find(map, u, at) || 'data:,')}"`; }).replace(/\ssrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (n, a, b) => { const s = un(a ?? b).split(/,\s+/).map((p) => { const [u, ...d] = p.trim().split(/\s+/), f = find(map, u, at); return f && [f, ...d].join(' '); }).filter(Boolean).join(', '); return s ? ` srcset="${esc(s)}"` : ''; }))
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi, (m, a, css, z) => a + fixStyle(css, map, at, 'index.html') + z)
    .replace(/\sstyle\s*=\s*"([^"]*url\([^"]*)"/gi, (m, css) => ` style="${esc(fixStyle(css.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&'), map, at, 'index.html'))}"`);
  const head = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><script>window.__webbyLive=${JSON.stringify({ home: at, map }).replace(/</g, '\\u003c')}</script><script src="webby-live.js"></script>`;
  out = /<head\b[^>]*>/i.test(out) ? out.replace(/<head\b[^>]*>/i, (m) => m + head) : `<!DOCTYPE html><head>${head}</head>${out}`;
  return out.replace(/\u0001(\d+)\u0002/g, (_, i) => scripts[i]);
}

// files the code names but hadn't asked for yet, such as later scenes and pictures
const tried = new Set();
function mentioned(files, home) {
  const have = new Set(files.map((f) => f.url.split('#')[0])), out = new Set(), host = new URL(home).host;
  for (const f of files) {
    if (f.text == null || TRACKERS.test(f.url)) continue;
    for (const m of f.text.matchAll(/["'`(]((?:https?:\/\/[\w.-]+)?\.{0,2}\/?[\w@~+-][\w./@~+%-]*\.(?:m?js|css|png|jpe?g|webp|avif|gif|svg|mp4|webm|mp3|ogg|wav|glb|gltf|bin|hdr|exr|ktx2?|basis|wasm|json|woff2?|ttf|otf|riv|lottie|splinecode|frag|vert|glsl))["'`)?]/g)) {
      const v = m[1], script = /javascript/.test(f.type); if (script && !/^(https?:|\.{0,2}\/|assets\/|static\/|_next\/)/.test(v)) continue;
      let u; try { u = new URL(v, script && !v.startsWith('.') ? home : f.url); } catch { continue; }
      if (u.host !== host && !have.has(u.href) && ![...have].some((x) => x.startsWith(u.origin + '/') && !TRACKERS.test(x))) continue;
      if (/^https?:$/.test(u.protocol) && !have.has(u.href) && !tried.has(u.href) && !TRACKERS.test(u.href)) out.add(u.href);
    }
  }
  return [...out].slice(0, 250);
}
export async function keepPages(loaded, tell) {
  tell('Copying the page and everything it runs');
  const r = await call('import.live'), home = loaded[0].url;
  for (let round = 0; round < 3; round++) { const more = mentioned(r.files, home); if (!more.length) break; const got = await call('import.liveMore', { urls: more }); more.forEach((u) => tried.add(u)); r.files.push(...got.files); if (!got.files.length) break; }
  tried.clear();
  const map = placeFiles(r.files, home), dir = slug(new URL(home).host.replace(/^www\./, '')) || 'site', files = [], byUrl = new Map(r.files.map((f) => [f.url, f]));
  for (const f of r.files) {
    const path = map[f.url.split('#')[0]]; if (!path) continue;
    if (f.text == null || /json/.test(f.type)) files.push({ path, url: f.url });
    else files.push({ path, text: /css/.test(f.type) ? fixStyle(f.text, map, f.url, path) : /javascript|ecmascript/.test(f.type) ? fixScript(f.text, map, f.url, path) : f.text });
  }
  const out = (html) => [...new Set([...html.matchAll(/<a\b[^>]*\shref=["'](https?:[^"']+)/gi)].map((m) => { try { return new URL(m[1].replace(/&amp;/g, '&')).host; } catch { return ''; } }))].filter((x) => x && x !== new URL(home).host).slice(0, 200);
  const pages = [];
  for (const [i, p] of loaded.entries()) {
    const main = byUrl.get(p.got.main || p.url) || byUrl.get(p.url); if (!main?.text) continue;
    const name = i ? `${slug(new URL(p.url).pathname) || `page-${i}`}-${i}.html` : 'index.html';
    files.push({ path: name, text: fixPage(main.text, map, p.url) }); pages.push({ ...p, file: name });
  }
  if (!pages.length) throw new Error('Webby couldn’t keep a copy of that page. Choose Take it apart instead.');
  const kept = await call('import.liveKeep', { dir, files });
  const pics = files.filter((f) => f.url && /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(f.path) && (byUrl.get(f.url)?.size || 0) > 1500).map((f) => f.path);
  return pages.map((p) => ({ ...p, node: M.N('live', 'Live page', 'display:block;width:100%;height:100vh;border:0', { attrs: { title: p.got.title || p.name }, live: { dir: kept.dir, file: p.file, from: p.url, text: {}, pics: {}, images: pics, out: out(p.html) } }), lost: kept.lost }));
}

st.on('live', (n) => editLive(n));
export function editLive(node) {
  const l = node.live, urlOf = (p) => `${PROJECT_URL}live/${l.dir}/${p}`, draft = { text: { ...l.text }, pics: { ...l.pics } };
  let words = Object.keys(draft.text), find = '', tab = 'words', pick = false, on = '', frame;
  const stage = h('div', { class: 'live-stage' }), side = h('div', { class: 'live-list' }), bar = h('div', { class: 'live-bar' });
  const load = () => { const a = liveAttrs({ ...l, ...draft }, true); frame = h('iframe', { ...a, title: 'The page', src: held(PROJECT_URL + a.src), sandbox: null }); stage.replaceChildren(frame); };
  const setPick = (v) => { pick = v; frame.contentWindow.postMessage({ pick }, '*'); tools(); };
  const tools = () => bar.replaceChildren(h('div', { class: 'seg' }, [['words', 'Words'], ['pics', 'Pictures']].map(([k, t]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; list(); tools(); } }, t))),
    h('button', { class: `btn small ${pick ? 'primary' : ''}`, 'aria-pressed': String(pick), onclick: () => { tab = 'words'; setPick(!pick); list(); } }, icon('mouse-pointer-click', 14), 'Pick on the page'), h('button', { class: 'btn small', onclick: () => { pick = false; load(); tools(); } }, 'Show my changes'));
  const list = () => {
    if (tab === 'pics') return side.replaceChildren(...(l.images.length ? l.images.map((p) => h('div', { class: 'live-pic' }, h('img', { src: urlOf(draft.pics[p] || p), alt: '', loading: 'lazy' }), h('span', { class: 'clip', title: p }, p.split('/').pop()), h('button', { class: 'btn small', onclick: async () => { const a = await pickAsset('images'); if (!a) return; try { draft.pics[p] = (await call('live.pic', { dir: l.dir, from: a })).path; list(); } catch (e) { toast(e.message); } } }, 'Replace'), draft.pics[p] ? h('button', { class: 'btn small', onclick: () => { delete draft.pics[p]; list(); } }, 'Undo') : '')) : [h('p', { class: 'hint' }, 'This page has no pictures of its own.')]));
    side.replaceChildren(text({ value: find, ph: 'Search words', live: true, set: (v) => { find = v; fill(); } }), rows); fill();
  };
  const rows = h('div', { class: 'live-rows' });
  const fill = () => { const q = find.toLowerCase(); rows.replaceChildren(...words.filter((w) => !q || `${w} ${draft.text[w] || ''}`.toLowerCase().includes(q)).slice(0, 300).map((w) => { const t = text({ value: draft.text[w] ?? w, area: Math.min(6, Math.ceil(w.length / 38)), live: true, set: (v) => { if (v === w) delete draft.text[w]; else draft.text[w] = v; } }); t.dataset.word = w; t.setAttribute('aria-label', w); return t; }), ...(words.length ? [] : [h('p', { class: 'hint' }, 'Scroll through the page and its words show up here.')])); if (on) { const t = [...rows.children].find((x) => x.dataset.word === on); if (t) { t.scrollIntoView({ block: 'center' }); (t.matches('input,textarea') ? t : t.querySelector('input,textarea'))?.focus(); } } };
  const hear = (e) => { if (e.source !== frame?.contentWindow || !e.data?.webbyLive) return; if (Array.isArray(e.data.words)) { const more = e.data.words.filter((w) => typeof w === 'string' && !words.includes(w)); if (more.length) { words = [...words, ...more].slice(0, 3000); if (tab === 'words' && !rows.contains(document.activeElement)) fill(); } } if (typeof e.data.picked === 'string' && words.includes(e.data.picked)) { find = ''; on = e.data.picked; list(); on = ''; setPick(false); } };
  addEventListener('message', hear);
  load(); tools(); list();
  dialog('Edit the page', h('div', { class: 'live-edit' }, stage, h('div', { class: 'live-side' }, bar, side)), [['Cancel', () => {}], ['Save', () => st.edit((x) => { Object.assign(x.live, draft); }), 'primary']], { width: 1240, onclose: () => removeEventListener('message', hear) });
}

