import { h, esc, icon, slug, round } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { call, PROJECT_URL } from './host.js';
import { dialog, toast, text, color, parseColor, range, num, toggle, select, iconBtn, confirmBox } from './controls.js';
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
  const pics = files.filter((f) => f.url && /\.(png|jpe?g|webp|gif|avif|svg|mp4|webm)$/i.test(f.path) && (byUrl.get(f.url)?.size || 0) > 1500).map((f) => f.path);
  return pages.map((p) => ({ ...p, node: M.N('live', 'Live page', 'display:block;width:100%;height:100vh;border:0', { attrs: { title: p.got.title || p.name }, live: { dir: kept.dir, file: p.file, from: p.url, text: {}, pics: {}, images: pics, out: out(p.html) } }), lost: kept.lost }));
}

st.on('live', (n) => editLive(n));

// a model as plain points, normals, picture positions and triangles, sized to 1
async function flatModel(url) {
  if (!window.Webby3D) await new Promise((ok, no) => document.head.append(h('script', { src: 'runtime/webby-3d.js', onload: ok, onerror: no })));
  const el = h('div', { style: { position: 'fixed', left: '-400px', width: '200px', height: '200px' } }); document.body.append(el);
  const it = window.Webby3D.mount(el, { src: url, shadow: false });
  try {
    await new Promise((ok, no) => { el.addEventListener('model-ready', ok); el.addEventListener('model-error', () => no(new Error('That model couldn’t be read.'))); setTimeout(() => no(new Error('That model took too long to open.')), 30000); });
    const P = [], N = [], T = [], I = []; it.model.updateMatrixWorld(true); const back = it.model.matrixWorld.clone().invert();
    it.model.traverse((o) => {
      if (!o.isMesh) return; const g = o.geometry.clone().applyMatrix4(back.clone().multiply(o.matrixWorld)); if (!g.attributes.normal) g.computeVertexNormals();
      const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, off = P.length / 3; if (off + p.count > 400000) throw new Error('That model is too detailed. Use one with fewer than 400,000 points.');
      for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); T.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0); }
      if (g.index) for (let i = 0; i < g.index.count; i++) I.push(off + g.index.getX(i)); else for (let i = 0; i < p.count; i++) I.push(off + i);
    });
    if (!P.length) throw new Error('That model has no shapes in it.');
    let r = 0; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; P.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); const mid = lo.map((v, i) => (v + hi[i]) / 2);
    for (let i = 0; i < P.length; i += 3) r = Math.max(r, Math.hypot(P[i] - mid[0], P[i + 1] - mid[1], P[i + 2] - mid[2])); for (let i = 0; i < P.length; i++) P[i] = (P[i] - mid[i % 3]) / (r || 1);
    const blob = new Blob([new Uint32Array([P.length / 3, I.length]), new Float32Array(P), new Float32Array(N), new Float32Array(T), new Uint32Array(I)]);
    return await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(blob); });
  } finally { it.dispose(); el.remove(); }
}

const LOOKS = [['color', 'Text colour', 'color'], ['background-color', 'Background', 'color'], ['fill', 'Icon colour', 'color'], ['font-size', 'Text size', 'px', 8, 200], ['font-weight', 'Thickness', 'num', 100, 900, 100], ['letter-spacing', 'Letter spacing', 'px', -10, 40], ['line-height', 'Line height', 'px', 8, 240], ['text-align', 'Align', 'align'], ['opacity', 'Opacity', 'num', 0, 1, 0.05], ['border-radius', 'Corners', 'px', 0, 200], ['padding', 'Space inside', 'px', 0, 200], ['margin-top', 'Space above', 'px', -200, 400], ['margin-bottom', 'Space below', 'px', -200, 400], ['width', 'Width', 'px', 0, 2000], ['height', 'Height', 'px', 0, 2000], ['gap', 'Gap', 'px', 0, 200], ['--x', 'Move across', 'px', -2000, 2000], ['--y', 'Move down', 'px', -2000, 2000], ['rotate', 'Turn', 'num', -180, 180, 1, 'deg'], ['scale', 'Size', 'num', 0.1, 4, 0.05], ['blur', 'Blur', 'num', 0, 40, 1], ['border-width', 'Border', 'px', 0, 40], ['border-color', 'Border colour', 'color'], ['box-shadow', 'Shadow', 'pick', [['none', 'None'], ['0 4px 14px rgb(0 0 0 / .18)', 'Soft'], ['0 14px 40px rgb(0 0 0 / .3)', 'Deep'], ['0 0 30px rgb(120 160 255 / .7)', 'Glow']]], ['text-transform', 'Letters', 'pick', [['none', 'As written'], ['uppercase', 'CAPITALS'], ['lowercase', 'small'], ['capitalize', 'First Letters']]], ['font-family', 'Font', 'font'], ['animation', 'Its own motion', 'pick', [['none', 'Stopped']]]];
const SYSTEM = ['Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Trebuchet MS', 'Segoe UI', 'Impact'];
const safeKey = (k) => typeof k === 'string' && k.length < 900 && !/^(__proto__|constructor|prototype)$/.test(k);

export function editLive(node) {
  const mine = () => st.byId(node.id) || node, l = node.live, copy = (o) => structuredClone(o || {}), urlOf = (p) => `${PROJECT_URL}live/${l.dir}/${p}`;
  const draft = { text: copy(l.text), pics: copy(l.pics), three: copy(l.three), look: copy(l.look), draw: copy(l.draw), tints: copy(l.tints), fonts: copy(l.fonts), links: copy(l.links), speed: l.speed ?? 1, js: l.js || '', rev: l.rev || 0 };
  let words = Object.keys(draft.text), find = '', tab = l.only ? '3d' : 'look', pick = false, on = '', frame, tree = null, at = '', props = [], el = null, wide = false, over = false, alike = false, pal = null, still = false, ed, file = '', codeDirty = false;
  const stage = h('div', { class: 'live-stage' }), side = h('div', { class: 'live-list' }), bar = h('div', { class: 'live-bar' });
  const post = (m) => frame.contentWindow?.postMessage(m, '*'), push = () => post({ set: { three: draft.three, look: draft.look, draw: draft.draw, tints: draft.tints, fonts: draft.fonts, speed: still ? 0 : draft.speed } });
  const load = () => { const a = liveAttrs({ ...l, ...draft }, true); frame = h('iframe', { ...a, title: 'The page', src: held(PROJECT_URL + a.src), sandbox: null }); stage.replaceChildren(frame); if (pick) setTimeout(() => setPick(false)); };
  const setPick = (v) => { pick = v; post(tab === 'words' ? { pick: v, choose: '' } : { pick: false, choose: v ? (tab === '3d' ? '3d' : 'look') : '' }); tools(); };
  const show = (k) => { setPick(false); tab = k; list(); tools(); if (k === '3d') post({ ask: 'tree' }); if (k === 'tint') post({ ask: 'palette' }); };
  const TABS = l.only ? [['3d', 'Effect'], ['code', 'Code']] : [['look', 'Look'], ['tint', 'Colours'], ['3d', '3D'], ['words', 'Words'], ['pics', 'Media'], ['code', 'Code']];
  const tools = () => bar.replaceChildren(h('div', { class: 'seg', role: 'tablist' }, TABS.map(([k, t]) => h('button', { class: tab === k ? 'on' : '', role: 'tab', 'aria-selected': String(tab === k), onclick: () => show(k) }, t))),
    ['pics', 'code', 'tint'].includes(tab) ? '' : h('button', { class: `btn small ${pick ? 'primary' : ''}`, 'aria-pressed': String(pick), onclick: () => setPick(!pick) }, icon('mouse-pointer-click', 14), 'Pick on the page'),
    h('button', { class: 'btn small', 'aria-pressed': String(still), onclick: () => { still = !still; push(); tools(); } }, icon(still ? 'play' : 'pause', 14), still ? 'Play' : 'Pause'), tab === 'words' ? h('button', { class: 'btn small', onclick: load }, 'Show my changes') : '');

  const field = (p, saved, set, drop) => {
    const v = saved ?? p.value, edited = saved !== undefined, name = h('span', { class: `lb ${edited ? 'changed' : ''}`, title: p.t }, p.t);
    const c = p.kind === 'color' ? color({ value: v || '', ph: 'None', clear: false, set: (x) => { const m = parseColor(x); if (m) set(hexOnly(x)); } }) : p.kind === 'bool' ? toggle({ value: !!v, label: p.t, set: (x) => { set(x); body(); } }) : p.kind === 'range' ? range({ value: +v, min: p.min ?? 0, max: p.max ?? 1, step: p.step || 0.05, set })
      : p.kind === 'pic' ? h('button', { class: 'btn small', onclick: async () => { const a = await pickAsset('images'); if (!a) return; try { set((await call('live.pic', { dir: l.dir, from: a })).path); body(); } catch (e) { toast(e.message); } } }, edited ? 'Change picture' : 'Use my picture')
        : p.kind === 'shape' ? h('button', { class: 'btn small', onclick: async (e) => { const a = await pickAsset('models'), b = e.target; if (!a) return; b.disabled = true; b.textContent = 'Getting it ready…'; try { set((await call('live.shape', { dir: l.dir, data: await flatModel(PROJECT_URL + a) })).path); } catch (x) { toast(x.message); } body(); } }, edited ? 'Change model' : 'Use my 3D model')
          : num({ title: p.t, value: String(round(+v || 0, 4)), unit: '', step: p.step || 0.1, dec: 4, set: (x) => { const n = parseFloat(x); if (Number.isFinite(n)) set(n); } });
    return h('div', { class: 'row', 'data-prop': p.id }, name, h('div', { class: 'ct' }, c, edited ? iconBtn('undo-2', `Put ${p.t} back`, () => { drop(); body(); }, { size: 13 }) : null));
  };
  const hexOnly = (x) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = x; return /^#/.test(c.fillStyle) ? c.fillStyle : '#ffffff'; };
  const tidy = (o, k) => { if (o[k] && !Object.keys(o[k]).length) delete o[k]; };

  const treeBox = h('div', { class: 'live-tree', role: 'listbox', 'aria-label': 'What’s in the scene' }), propBox = h('div', { class: 'live-props' });
  const drawTree = () => {
    if (!tree) return treeBox.replaceChildren(h('p', { class: 'hint' }, 'Looking for 3D and drawings…'));
    if (!tree.length) return treeBox.replaceChildren(h('p', { class: 'hint' }, 'Nothing here yet. If the page has 3D further down, scroll to it first. Effects made without three.js or a plain drawing can be changed under Code.'));
    treeBox.replaceChildren(...tree.map((t) => h('button', { class: `${t.k === at ? 'on' : ''} ${draft.three[t.k] || draft.draw[t.k] ? 'changed' : ''}`, role: 'option', 'aria-selected': String(t.k === at), 'data-k': t.k, style: { paddingLeft: `${8 + Math.min(t.d, 8) * 12}px` }, onclick: () => { at = t.k; post({ see: at }); drawTree(); } }, icon(t.i, 13), h('span', { class: 'clip' }, t.t), t.n ? h('small', {}, t.n.toLocaleString()) : '')));
    treeBox.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  const drawProps = () => {
    if (!at || !props.length) return propBox.replaceChildren(h('div', { class: 'row' }, h('span', { class: 'lb' }, 'Speed'), h('div', { class: 'ct' }, range({ value: draft.speed, min: 0, max: 3, step: 0.05, unit: '×', set: (v) => { draft.speed = v; still = false; push(); } }))), h('p', { class: 'hint' }, tree?.length ? 'Choose something in the list, or use Pick on the page. Click the same spot again to reach what’s behind.' : ''));
    const flat = /^d\d+$/.test(at), all = flat ? draft.draw : draft.three, mine = all[at] || {}, name = tree?.find((t) => t.k === at)?.t || 'Selected';
    const kin = (k) => k.split('|').pop().replace(/~\d+$/, ''), same = flat || !at.includes('|') ? [at] : tree.filter((t) => t.k.includes('|') && kin(t.k) === kin(at)).map((t) => t.k), each = (f) => (alike && same.length > 1 ? same : [at]).forEach(f);
    const put = (id, v) => { each((k) => putOn(k, id, v)); push(); }, off = (id) => { each((k) => offOn(k, id)); push(); };
    const putOn = (k, id, v) => { const o = (all[k] ||= {}); if (flat && id.startsWith('color.')) (o.colors ||= {})[id.slice(6)] = v; else o[id] = v; }, offOn = (k, id) => { const o = all[k]; if (!o) return; if (id.startsWith('color.')) { delete o.colors?.[id.slice(6)]; tidy(o, 'colors'); } else delete o[id]; tidy(all, k); };
    propBox.replaceChildren(h('div', { class: 'live-head' }, h('strong', { class: 'clip' }, name), all[at] ? h('button', { class: 'btn small', onclick: () => { each((k) => { delete all[k]; }); push(); body(); } }, 'Put it all back') : '', iconBtn('x', 'Done with this', () => { at = ''; props = []; post({ see: '' }); list(); }, { size: 14 })), same.length > 1 ? h('div', { class: 'seg' }, h('button', { class: alike ? '' : 'on', onclick: () => { alike = false; drawProps(); } }, 'Just this one'), h('button', { class: alike ? 'on' : '', onclick: () => { alike = true; drawProps(); } }, `All ${same.length} like it`)) : '', ...props.map((p) => field(p, id2(mine, p.id), (v) => put(p.id, v), () => off(p.id))));
  };
  const id2 = (o, id) => (id.startsWith('color.') ? o.colors?.[id.slice(6)] : o[id]);

  const drawLook = () => {
    if (!el) { const done = Object.keys(draft.look); return side.replaceChildren(h('p', { class: 'hint' }, 'Use Pick on the page, then click anything to change its colours, text, size and spacing.'), ...done.map((s) => h('div', { class: 'live-pic' }, h('span', { class: 'clip', title: s }, s.split(' > ').pop()), h('small', {}, `${Object.keys(draft.look[s]).length} changed`), h('button', { class: 'btn small', onclick: () => { delete draft.look[s]; push(); list(); } }, 'Put back')))); }
    const s = (wide && el.like ? el.like : el.s) + (over ? ':hover' : ''), mine = draft.look[s] || {}, place = (o) => { if (o['--x'] || o['--y']) o.translate = `${o['--x'] || '0px'} ${o['--y'] || '0px'}`; else delete o.translate; if (o['border-width']) o['border-style'] = 'solid'; else delete o['border-style']; if (over) o.transition = 'all .25s ease'; };
    const setL = (k) => (v) => { const o = (draft.look[s] ||= {}); if (k === 'rotate') v = `${parseFloat(v)}deg`; if (k === 'blur') { k = 'filter'; v = `blur(${v}px)`; } o[k] = v; place(o); push(); }, off = (k) => () => { const o = draft.look[s]; if (!o) return; delete o[k === 'blur' ? 'filter' : k]; place(o); if (Object.keys(o).join() === 'transition') delete o.transition; tidy(draft.look, s); push(); };
    const val = (k) => { const v = k === 'padding' ? el.l['padding-top'] : k === 'border-width' ? el.l['border-top-width'] : k === 'border-color' ? el.l['border-top-color'] : k === 'scale' ? '1' : el.l[k]; return v === 'normal' || v === undefined ? '0' : v; };
    side.replaceChildren(h('div', { class: 'live-head' }, h('strong', { class: 'clip' }, el.text || `<${el.tag}>`), h('button', { class: 'btn small', onclick: () => post({ up: true }) }, 'Pick what holds it'), iconBtn('x', 'Done with this', () => { el = null; list(); }, { size: 14 })),
      el.many > 1 ? h('div', { class: 'seg' }, h('button', { class: wide ? '' : 'on', onclick: () => { wide = false; list(); } }, 'Just this one'), h('button', { class: wide ? 'on' : '', onclick: () => { wide = true; list(); } }, `All ${el.many} like it`)) : '',
      h('div', { class: 'seg' }, h('button', { class: over ? '' : 'on', onclick: () => { over = false; list(); } }, 'Normal'), h('button', { class: over ? 'on' : '', onclick: () => { over = true; list(); } }, 'When pointed at')),
      el.link && !over ? h('div', { class: 'row' }, h('span', { class: `lb ${draft.links[el.link] ? 'changed' : ''}` }, 'Goes to'), h('div', { class: 'ct' }, select({ value: /^page:/.test(draft.links[el.link] || '') ? draft.links[el.link] : draft.links[el.link] ? 'web' : '', options: [['', 'As it was'], ...st.state.project.pages.map((p) => [`page:${p.id}`, p.name]), ['web', 'A web address']], set: (v) => { if (!v) delete draft.links[el.link]; else draft.links[el.link] = v === 'web' ? 'https://' : v; list(); } }), draft.links[el.link] && !/^page:/.test(draft.links[el.link]) ? text({ value: draft.links[el.link], ph: 'https://', set: (v) => { draft.links[el.link] = v.trim(); } }) : '')) : '',
      field({ id: 'display', t: 'Show', kind: 'bool', value: true }, mine.display === 'none' ? false : undefined, (v) => { if (v) off('display')(); else setL('display')('none'); }, off('display')),
      ...LOOKS.filter(([k]) => k !== 'fill' || el.svg).map(([k, t, kind, min, max, step]) => (kind === 'pick' || kind === 'font' ? h('div', { class: 'row', 'data-prop': k }, h('span', { class: `lb ${mine[k] ? 'changed' : ''}` }, t), h('div', { class: 'ct' }, select({ value: (mine[k] || '').replace(/"/g, ''), ph: 'As it was', options: kind === 'font' ? [...new Set([...(pal?.have || []), ...SYSTEM])] : min, set: (v) => { if (v) setL(k)(kind === 'font' ? `"${v}"` : v); else off(k)(); list(); } })))
        : kind === 'align' ? h('div', { class: 'row' }, h('span', { class: `lb ${mine[k] ? 'changed' : ''}` }, t), h('div', { class: 'ct' }, select({ value: mine[k] || val(k).replace('start', 'left').replace('end', 'right'), options: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['justify', 'Both sides']], set: (v) => { setL(k)(v); list(); } })))
        : kind === 'px' ? h('div', { class: 'row', 'data-prop': k }, h('span', { class: `lb ${mine[k] !== undefined ? 'changed' : ''}` }, t), h('div', { class: 'ct' }, num({ title: t, value: mine[k] ?? '', ph: val(k), min, max, set: (v) => { if (!v) off(k)(); else if (/^-?[\d.]+(px|%|rem|em|vw|vh)?$|^auto$/.test(v)) setL(k)(v); } }), mine[k] !== undefined ? iconBtn('undo-2', `Put ${t} back`, () => { off(k)(); list(); }, { size: 13 }) : null))
          : field({ id: k, t, kind: kind === 'num' ? 'range' : kind, value: val(k), min, max, step }, k === 'blur' ? (mine.filter ? parseFloat(mine.filter.slice(5)) : undefined) : k === 'rotate' && mine[k] ? parseFloat(mine[k]) : mine[k], (v) => setL(k)(String(v)), off(k)))),
      h('button', { class: 'btn small', onclick: async () => { const a = await pickAsset('images'); if (!a) return; try { setL('background-image')(`url("${(await call('live.pic', { dir: l.dir, from: a })).path}")`); setL('background-size')('cover'); list(); } catch (e) { toast(e.message); } } }, icon('image', 14), 'Put a picture behind it'));
  };

  const drawTint = () => {
    if (!pal) return side.replaceChildren(h('p', { class: 'hint' }, 'Reading the page’s colours…'));
    const pickOne = (map, k) => (v) => { if (v) map[k] = v; else delete map[k]; push(); };
    side.replaceChildren(h('p', { class: 'hint' }, 'Change one here and it changes everywhere on the page.'), ...pal.colors.map((c) => field({ id: c, t: c.toUpperCase(), kind: 'color', value: c }, draft.tints[c], pickOne(draft.tints, c), () => pickOne(draft.tints, c)(''))), h('strong', {}, 'Fonts'),
      ...pal.fonts.map((f) => h('div', { class: 'row', 'data-font': f }, h('span', { class: `lb ${draft.fonts[f] ? 'changed' : ''}`, title: f }, f), h('div', { class: 'ct' }, select({ value: draft.fonts[f] || '', ph: 'As it was', options: [...new Set([...pal.have, ...SYSTEM])].filter((x) => x !== f), set: (v) => { pickOne(draft.fonts, f)(v); list(); } })))));
  };

  const drawCode = async () => {
    side.replaceChildren(h('p', { class: 'hint' }, 'Opening…')); let files; try { files = await call('live.files', { dir: l.dir }); } catch (e) { return side.replaceChildren(h('p', { class: 'hint' }, e.message)); }
    if (tab !== 'code') return;
    const box = h('div', { class: 'cm-host live-code' }), { createEditor } = await import('./vendor/codemirror.js'), kb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.ceil(n / 1000)} KB`), save = h('button', { class: 'btn small primary', disabled: true }, file ? 'Save file' : 'Run it');
    const orig = h('button', { class: 'btn small', hidden: !files.find((f) => f.path === file)?.changed, onclick: async () => { ed.set((await call('live.read', { dir: l.dir, path: file, original: true })).text, file.split('.').pop(), false); codeDirty = true; save.disabled = false; } }, 'Get the original');
    save.onclick = async () => { const v = ed.get(); try { if (file) { await call('live.write', { dir: l.dir, path: file, text: v }); draft.rev++; st.commit(() => { mine().live.rev = draft.rev; }); } else draft.js = v; codeDirty = false; save.disabled = true; orig.hidden = !file; load(); toast(file ? 'Saved. The page is starting again.' : 'Running on the page.'); } catch (e) { toast(e.message); } };
    side.replaceChildren(h('div', { class: 'live-head' }, select({ value: file, options: [['', 'My own script'], ...files.map((f) => [f.path, `${f.path.replace(/^s\//, '')} (${kb(f.size)})${f.changed ? ' •' : ''}`])], set: async (v) => { if (codeDirty && !await confirmBox('Leave this file?', 'Your changes to it aren’t saved.', 'Leave', true)) return drawCode(); file = v; codeDirty = false; drawCode(); } }), save, orig),
      h('p', { class: 'hint' }, file ? 'This is the site’s own code, often squeezed small. Press Ctrl+F to search. Saving a file can’t be undone with Ctrl+Z, but you can always get the original.' : 'Runs once the page has loaded. For 3D: webby.scenes, webby.find(\'name\') and webby.onFrame(time => { … }).'), box);
    ed = createEditor(box, () => { codeDirty = true; save.disabled = false; }); try { ed.set(file ? (await call('live.read', { dir: l.dir, path: file })).text : draft.js, file ? file.split('.').pop() : 'js', false); } catch (e) { toast(e.message); }
  };

  const body = () => (tab === '3d' ? (drawTree(), drawProps()) : list());
  const list = () => {
    if (tab === 'look') return drawLook(); if (tab === 'code') return drawCode(); if (tab === 'tint') return drawTint();
    if (tab === '3d') { side.replaceChildren(treeBox, propBox); return body(); }
    if (tab === 'pics') return side.replaceChildren(...(l.images?.length ? l.images.map((p) => h('div', { class: 'live-pic' }, h(/\.(mp4|webm)$/i.test(p) ? 'video' : 'img', { src: urlOf(draft.pics[p] || p), ...(/\.(mp4|webm)$/i.test(p) ? { muted: true, preload: 'metadata' } : { alt: '', loading: 'lazy' }) }), h('span', { class: 'clip', title: p }, p.split('/').pop()), h('button', { class: 'btn small', onclick: async () => { const video = /\.(mp4|webm)$/i.test(p), a = await pickAsset(video ? 'video' : 'images'); if (!a) return; try { draft.pics[p] = (await call('live.pic', { dir: l.dir, from: a, video })).path; load(); list(); } catch (e) { toast(e.message); } } }, 'Replace'), draft.pics[p] ? h('button', { class: 'btn small', onclick: () => { delete draft.pics[p]; load(); list(); } }, 'Undo') : '')) : [h('p', { class: 'hint' }, 'This page has no pictures of its own.')]));
    side.replaceChildren(text({ value: find, ph: 'Search words', live: true, set: (v) => { find = v; fill(); } }), rows); fill();
  };
  const rows = h('div', { class: 'live-rows' });
  const fill = () => { const q = find.toLowerCase(); rows.replaceChildren(...words.filter((w) => !q || `${w} ${draft.text[w] || ''}`.toLowerCase().includes(q)).slice(0, 300).map((w) => { const t = text({ value: draft.text[w] ?? w, area: Math.min(6, Math.ceil(w.length / 38)), live: true, set: (v) => { if (v === w) delete draft.text[w]; else draft.text[w] = v; } }); t.dataset.word = w; t.setAttribute('aria-label', w); return t; }), ...(words.length ? [] : [h('p', { class: 'hint' }, 'Scroll through the page and its words show up here.')])); if (on) { const t = [...rows.children].find((x) => x.dataset.word === on); if (t) { t.scrollIntoView({ block: 'center' }); (t.matches('input,textarea') ? t : t.querySelector('input,textarea'))?.focus(); } } };
  const hear = (e) => { if (e.source !== frame?.contentWindow || !e.data?.webbyLive) return; if (Array.isArray(e.data.words)) { const more = e.data.words.filter((w) => typeof w === 'string' && !words.includes(w)); if (more.length) { words = [...words, ...more].slice(0, 3000); if (tab === 'words' && !rows.contains(document.activeElement)) fill(); } } if (typeof e.data.picked === 'string' && words.includes(e.data.picked)) { find = ''; on = e.data.picked; list(); on = ''; setPick(false); }
    const d = e.data; if (d.palette && Array.isArray(d.palette.colors)) { const names = (x) => (Array.isArray(x) ? x : []).filter((f) => safeKey(f) && /^[\w .-]{1,60}$/.test(f)); pal = { colors: d.palette.colors.filter((c) => /^#[0-9a-f]{6}$/.test(c)), fonts: names(d.palette.fonts), have: names(d.palette.have) }; if (tab === 'tint') drawTint(); }
    if (d.ready) { push(); post({ ask: 'palette' }); if (tab === '3d') post({ ask: 'tree' }); }
    if (Array.isArray(d.tree)) { const was = tree?.map((t) => t.k).join(); tree = d.tree.filter((t) => safeKey(t?.k)).slice(0, 1300).map((t) => ({ k: t.k, t: String(t.t).slice(0, 80), d: +t.d || 0, i: ['sun', 'sparkles', 'box', 'layers', 'video'].includes(t.i) ? t.i : 'box', n: +t.n || 0 })); if (tab === '3d' && was !== tree.map((t) => t.k).join()) { drawTree(); if (!at) drawProps(); } }
    if (typeof d.got === 'string') { if (!d.got) toast('Nothing there to pick. Try another spot or the list.'); else if (safeKey(d.got)) { at = d.got; setPick(false); drawTree(); } }
    if (Array.isArray(d.props) && d.of === at) { props = d.props.slice(0, 90).filter((p) => safeKey(p?.id) && ['color', 'range', 'num', 'bool', 'pic', 'shape'].includes(p.kind)); if (tab === '3d') drawProps(); }
    if (d.el && safeKey(d.el.s) && d.el.l) { el = { ...d.el, text: String(d.el.text || ''), tag: String(d.el.tag), many: +d.el.many || 0, like: safeKey(d.el.like) ? d.el.like : '', link: safeKey(d.el.link) ? d.el.link : '' }; wide = false; over = false; setPick(false); if (tab === 'look') list(); }
    if (d.wrong) toast(`Your script stopped: ${String(d.wrong)}`); };
  addEventListener('message', hear);
  load(); tools(); list(); const ask = setInterval(() => { if (tab === '3d' && !side.contains(document.activeElement)) post({ ask: 'tree' }); }, 1500);
  dialog(l.only ? 'Edit the effect' : 'Edit the page', h('div', { class: 'live-edit' }, stage, h('div', { class: 'live-side' }, bar, side)), [['Cancel', () => {}], ['Save', async () => { if (codeDirty && !await confirmBox('Save without the code?', 'Your code changes aren’t saved yet. Use Save file or Run it to keep them.', 'Save without them')) return false; st.commit(() => { for (const [k, v] of Object.entries(draft.links)) if (!/^page:|^https?:\/\/[^\s/]+/i.test(v)) delete draft.links[k]; Object.assign(mine().live, draft); }); }, 'primary']], { width: 1500, onclose: () => { clearInterval(ask); removeEventListener('message', hear); } });
}

