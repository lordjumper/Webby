import { h, icon, slug } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { call } from './host.js';
import { dialog, toast, text } from './controls.js';
import { FONTS } from './generate.js';
import { linkRepeats } from './components.js';
import { parse, linksIn, clean, nameFrom, convert, Pairs } from './import-web.js';
import { otherLook } from './look.js';
import { figmaLink, framesIn, convertFrames } from './import-figma.js';
import { rgb, contrast } from './look.js';
import { keepPages } from './live.js';
import { siteOf } from './output.js';
const { state } = st;
const MOST = 20;

export async function importDialog({ enter }) {
  let from = 'web', address = '', found = null, busy = '', close, how = 'build';
  const body = h('div', { class: 'pub' }), info = await call('publish.info');
  const open = async (url, show) => {
    const got = await call('import.page', { url, show: !!show }), doc = parse(got.html), first = { url: got.url, name: 'Home', on: true, page: got }, rest = linksIn(doc, got.url).filter((l) => clean(l.url) !== clean(got.url)).slice(0, 60);
    if (new URL(got.url).pathname.replace(/\/$/, '')) first.name = nameFrom(got.url);
    offer([first, ...rest.map((l) => ({ ...l, on: !show && !got.blocked && rest.length <= 6 }))], doc.title.split(/[|–—·]/)[0].trim() || new URL(got.url).host, webGo);
    found.again = got.url; found.blocked = got.blocked; found.can = !got.plain && !!got.main; found.moving = !!got.layer; how = found.suits = found.can && got.alive ? 'live' : 'build';
  };
  const run = async (label, fn) => { if (busy) return; busy = label; draw(); try { await fn(); } catch (e) { toast(e.message || String(e)); } finally { busy = ''; if (body.isConnected) draw(); } };
  const offer = (list, name, go) => { found = { list, name, go }; };
  const look = {
    web: () => run('Opening the page', async () => {
      let url = address.trim(); if (!url) throw new Error('Type a web address first.');
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      await open(url);
    }),
    files: (folder) => run('Reading', async () => { const r = await call('import.pick', { folder }); if (r) offer(r.pages.map((p, i) => ({ url: p.url, name: nameFrom(p.url), note: p.path, on: r.only ? p.path === r.only : i < MOST })), r.name, webGo); }),
    figma: () => run('Asking Figma', async () => {
      const link = figmaLink(address); if (!link) throw new Error('Paste the address of a Figma file, such as https://www.figma.com/design/…');
      const json = await call('figma.file', link.node ? link : { key: link.key }), frames = framesIn(json);
      if (!frames.length) throw new Error('There are no frames in there to bring in.');
      offer(frames.slice(0, 200).map((f, i) => ({ name: f.name, note: `${Math.round(f.w)} × ${Math.round(f.h)}${f.page ? `, ${f.page}` : ''}`, frame: f, on: i === 0 || (frames.length <= 6 && f.w > 700) })), json.name || 'Figma design', (picked, tell) => figmaGo(link.key, picked, tell, !!enter));
    }),
  };
  const draw = () => {
    if (busy) return body.replaceChildren(h('p', { class: 'dimtext', role: 'status' }, `${busy}…`));
    if (found) {
      return body.replaceChildren(found.blocked ? h('p', { class: 'imp-warn' }, 'This site is checking for robots, so Webby only sees the check. Open it in a window, pass the check yourself, then bring it in.') : '', h('p', {}, found.list.length > 1 ? 'Choose what to bring in.' : 'Found one page.'),
        h('div', { class: 'imp-pages' }, found.list.map((p) => h('label', {}, h('input', { type: 'checkbox', checked: p.on, onchange: (e) => { p.on = e.target.checked; } }), h('span', {}, p.name), h('small', {}, p.note || p.url.replace(/^https?:\/\//, ''))))),
        found.can ? h('div', { class: 'imp-how', role: 'radiogroup', 'aria-label': 'How to bring it in' }, [['live', 'Copy it exactly', 'Looks and moves like the original. You can change its 3D, colours, words, pictures and code, but not move sections around.'], ['build', 'Take it apart', found.moving ? 'For redesigning it. Move, restyle and add anything. Its moving background keeps running, with its own controls.' : 'For redesigning it. Move, restyle and add anything, but complex animation becomes simpler.']].map(([k, a, b]) => h('button', { class: how === k ? 'on' : '', role: 'radio', 'aria-checked': String(how === k), onclick: () => { how = k; draw(); } }, h('strong', {}, a), h('small', {}, b), k === found.suits ? h('small', { class: 'imp-best' }, 'Suggested for this page') : ''))) : '',
        found.can && how === 'live' ? '' : h('p', { class: 'hint' }, from === 'figma' ? 'Text, colours, layout and pictures come across. Prototype links and animations don’t.' : 'Layout, text, pictures, fonts and hover styles come across. Menus, tabs, accordions and sliders are rebuilt where Webby recognises them. Other scripts are left out.'),
        found.again ? h('button', { class: 'btn small', onclick: () => { const u = found.again; run('Waiting for you to choose Use this page', () => open(u, true)); } }, icon('app-window', 14), 'Open it in a window first') : '',
        h('button', { class: 'btn small', onclick: () => { found = null; draw(); } }, 'Choose something else'));
    }
    const field = (ph, go) => { const t = text({ value: address, ph, mono: true, live: true, set: (v) => { address = v; } }); t.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); address = t.value; go(); } }); return t; };
    body.replaceChildren(
      h('div', { class: 'seg wide' }, [['web', 'Web address'], ['files', 'Folder or zip'], ['figma', 'Figma']].map(([k, l]) => h('button', { class: from === k ? 'on' : '', onclick: () => { from = k; draw(); } }, l))),
      ...(from === 'web' ? [h('div', { class: 'imp-from' }, field('https://example.com', look.web), h('p', { class: 'hint' }, 'Only bring in a site you own or have permission to copy.'), h('button', { class: 'btn', onclick: look.web }, 'Open it'))]
        : from === 'files' ? [h('div', { class: 'cols' }, h('button', { class: 'btn', onclick: () => look.files(true) }, icon('folder-open', 15), 'Choose a folder'), h('button', { class: 'btn', onclick: () => look.files(false) }, icon('file', 15), 'Page or zip'))]
          : !info.figma.connected ? [h('p', {}, 'Webby reads designs through Figma’s own service, with a token you make there. Windows encrypts it on this PC.'), h('button', { class: 'btn primary', onclick: () => run('Connecting', async () => { Object.assign(info, await call('key.connect', { service: 'figma' })); }) }, icon('key-round', 15), 'Connect to Figma')]
            : [h('div', { class: 'imp-from' }, field('https://www.figma.com/design/…', look.figma), h('p', { class: 'hint' }, 'Copy a link to one frame for the best result. Free Figma plans only allow a few requests each month.'), h('div', { class: 'cols' }, h('button', { class: 'btn', onclick: look.figma }, 'Open it'), h('button', { class: 'btn', onclick: async () => { Object.assign(info, await call('key.forget', { service: 'figma' })); draw(); } }, 'Disconnect')))]));
  };
  draw();
  close = dialog(enter ? 'Bring in a site' : 'Bring in pages', body, [['Cancel', () => {}], ['Bring it in', async (shut) => {
    if (busy) return false;
    const picked = found?.list.filter((p) => p.on) || [];
    if (!picked.length) { toast(found ? 'Tick at least one page.' : 'Open a site first.'); return false; }
    if (picked.length > MOST) { toast(`Bring in up to ${MOST} pages at a time.`); return false; }
    const { go, name } = found;
    await run('Bringing it in', async () => {
      if (enter) { const pr = M.newProject(name.slice(0, 60) || 'My site'); M.newPage(pr, 'Home'); enter(await call('project.create', { name: pr.name, json: JSON.stringify(pr) })); }
      const say = await go(picked, (t) => { busy = t; draw(); }, !!enter, found?.can && how === 'live').finally(() => call('import.done').catch(() => {}));
      shut(); toast(say);
    });
    return false;
  }, 'primary']], { width: 540, onclose: () => call('import.done').catch(() => {}) });
  return close;
}

function fetcher() {
  const have = {};
  return async (urls) => {
    const need = [...new Set(urls)].filter((u) => u && !(u in have));
    if (need.length) { const r = await call('import.files', { urls: need }); Object.assign(have, r.files); state.assets = r.assets; st.emit('assets'); }
    return have;
  };
}
function place(node, got) {
  const local = (u) => got[u]?.path || '';
  const css = (v) => v.replace(/url\("(https?:[^"]+)"\)/g, (_, u) => (local(u) ? `url("${local(u)}")` : 'none'));
  for (const s of Object.values(node.styles)) for (const [k, v] of Object.entries(s)) if (v.includes('url("http')) { s[k] = css(v); if (s[k] === 'none') delete s[k]; }
  if (node.css) node.css = css(node.css);
  for (const k of ['src', 'poster']) if (/^https?:/.test(node.attrs[k] || '') && node.type !== 'iframe') node.attrs[k] = local(node.attrs[k]);
}
function addPages(list, fresh, copied = []) {
  const pr = state.project, made = [], first = pr.pages[0], used = new Set(pr.pages.filter((p) => !(fresh && p === first)).map((p) => p.slug));
  st.commit(() => {
    for (const x of list) {
      const p = M.newPage(pr, x.name, x.sections); if (x.id) p.id = x.id;
      let s = x.slug || slug(x.name) || 'page'; if (s === 'index') s = 'home'; const base = s; for (let i = 2; used.has(s); i++) s = `${base}-${i}`; used.add(s);
      Object.assign(p, { slug: s, title: x.title || '', desc: x.desc || '', css: x.css || '', ...(x.from ? { from: x.from } : {}) }); p.root.styles = x.body || p.root.styles; if (x.cursor) { const c = rgb(String(x.cursor.color || '')), seen = c[3] > 0.2; p.root.fx.cursor = { type: seen ? 'dot' : 'ring', color: seen ? hexOf(x.cursor.color) : '#ffffff', size: Math.min(80, Math.max(8, Math.round(+x.cursor.size) || 14)), ...(seen ? { blend: false } : {}) }; } made.push(p);
    }
    if (fresh && made.length) { pr.pages = pr.pages.filter((p) => p !== first); state.pageId = made[0].id; }
    if (fresh && list.some((x) => x.smooth)) pr.smooth = true;
    if (copied.length) pr.copied = [...new Set([...(pr.copied || []), ...copied])];
    linkRepeats(pr, made);
  });
  st.goPage(made[0].id);
  return made;
}

const NEUTRAL = (c) => { const [r, g, b, a] = rgb(c); return a < 0.9 || Math.max(r, g, b) - Math.min(r, g, b) < 0.08; };
function adoptTheme(pr, list, pairs) {
  const real = (v) => (typeof v === 'string' ? v.replace(/var\(--lk(\d+)\)/g, (_, i) => pairs?.list[i]?.a || '') : v), body = Object.fromEntries(Object.entries(list[0].body.desktop).map(([k, v]) => [k, real(v)])), t = pr.theme, val = (k) => t.colors.find((c) => c.key === k), all = [];
  list.forEach((p) => p.sections.forEach((s) => M.walk(s, (n) => { for (const x of Object.values(n.styles)) all.push(x); })));
  if (body['background-color'] && rgb(body['background-color'])[3] > 0.9) val('bg').value = hexOf(body['background-color']);
  if (body.color && rgb(body.color)[3] > 0.9) val('ink').value = hexOf(body.color);
  const count = new Map(); all.forEach((s) => ['background-color', 'color', 'border-color'].forEach((k) => { const v = real(s[k]); if (v && !/var\(|currentcolor|inherit/i.test(v) && !NEUTRAL(v)) { const c = hexOf(v); count.set(c, (count.get(c) || 0) + (k === 'background-color' ? 2 : 1)); } }));
  const best = [...count].sort((a, b) => b[1] - a[1])[0]; if (best) { val('accent').value = best[0]; val('on-accent').value = contrast('#ffffff', best[0]) >= 3 ? '#ffffff' : '#101214'; }
  const [a, b] = [rgb(val('ink').value), rgb(val('bg').value)], mix = (k) => `#${[0, 1, 2].map((i) => Math.round((a[i] * k + b[i] * (1 - k)) * 255).toString(16).padStart(2, '0')).join('')}`;
  val('muted').value = mix(0.65); val('line').value = mix(0.14); val('surface').value = mix(0.05);
  const names = new Map([['accent', val('accent').value], ['ink', val('ink').value], ['bg', val('bg').value]].filter(([k]) => k !== 'accent' || best).map(([k, v]) => [v, `var(--${k})`]));
  [...all, ...list.map((p) => p.body.desktop)].forEach((s) => ['background-color', 'color', 'border-color'].forEach((k) => { if (s[k] && !/var\(|^(inherit|currentcolor|initial|unset|revert)/i.test(s[k])) { const [, , , a] = rgb(s[k]); const v = a > 0.99 && names.get(hexOf(s[k])); if (v) s[k] = v; } }));
  const fam = /^"([^"]+)"/.exec(body['font-family'] || '')?.[1]; if (fam && FONTS[fam]) { t.fonts = { head: fam, body: fam }; }
}
// colours that differ between a site's two versions go into the theme, so both can be edited there
const colourOf = (c) => { const [r, g, b, a] = rgb(c); return a > 0.99 ? hexOf(c) : `rgb(${[r, g, b].map((v) => Math.round(v * 255)).join(' ')} / ${+a.toFixed(2)})`; };
function adoptLooks(pr, pages, pairs, base, fresh) {
  const t = pr.theme, swap = pr.dark?.on && pr.dark.base !== base, first = pages[0].body.desktop, named = new Map(), taken = {}, seen = new Map(), extra = [];
  const front = ['background-color', 'color'].map((k) => /^var\(--lk(\d+)\)$/.exec(first[k] || '')?.[1]).filter(Boolean).map(Number), order = [...new Set([...front, ...pairs.list.map((_, i) => i).sort((a, b) => pairs.list[b].uses - pairs.list[a].uses)])];
  for (const i of order) {
    let a = colourOf(pairs.list[i].a), b = colourOf(pairs.list[i].b); if (swap) [a, b] = [b, a]; const id = `${a}|${b}`; if (seen.has(id)) { named.set(i, seen.get(id)); continue; }
    const want = i === front[0] ? 'bg' : i === front[1] ? 'ink' : '', hit = t.colors.find((c) => (fresh ? !(c.key in taken) && c.value.toLowerCase() === a && (!want || c.key === want) : pr.dark?.on && c.value === a && pr.dark.colors[c.key] === b));
    let key = hit?.key; if (!key) { let n = 1; while (t.colors.some((c) => c.key === `shade-${n}`) || extra.some((c) => c.key === `shade-${n}`)) n++; key = `shade-${n}`; extra.push({ key, name: `Shade ${n}`, value: a }); }
    taken[key] = b; seen.set(id, key); named.set(i, key);
  }
  const names = (v) => (typeof v === 'string' ? v.replace(/var\(--lk(\d+)\)/g, (_, i) => `var(--${named.get(+i)})`) : v), fix = (n) => { n.html = names(n.html); n.css = names(n.css); Object.values(n.styles).forEach((m) => { for (const k in m) m[k] = names(m[k]); }); };
  pages.forEach((p) => { p.sections.forEach((s) => M.walk(s, fix)); Object.values(p.body).forEach((m) => { for (const k in m) m[k] = names(m[k]); }); p.css = names(p.css); });
  st.commit(() => { const d = pr.dark?.on ? pr.dark : { on: true, auto: false, base, colors: fresh ? otherLook(t.colors).colors : {} }; t.colors.push(...extra); pr.dark = { ...d, colors: { ...d.colors, ...taken } }; });
}
const hexOf = (c) => `#${rgb(c).slice(0, 3).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;

async function webGo(picked, tell, fresh, live) {
  const get = fetcher(), pages = [], ids = new Map(), missing = [];
  let n = 0;
  const loaded = [];
  for (const p of picked) { tell(`Opening ${++n} of ${picked.length}`); try { const got = p.page || await call('import.page', { url: p.url }); if (got.blocked) { missing.push(`${p.name} (robot check)`); continue; } const id = M.N('page', 'x').id; ids.set(clean(got.url), id); ids.set(clean(p.url), id); loaded.push({ ...p, id, got, html: got.html, url: got.url }); } catch { missing.push(p.name); } }
  if (!loaded.length) throw new Error('None of those pages could be opened.');
  const copied = [...new Set(loaded.filter((p) => !p.got.plain && !/\.invalid$/.test(new URL(p.url).hostname)).map((p) => siteOf(p.url)))];
  if (live) return liveGo(loaded, tell, fresh, missing, get, copied);
  const pairs = new Pairs(), side = loaded.find((p) => p.got.look)?.got.look.base || '';
  const faces = [], moving = loaded.filter((p) => p.got.layer && p.got.main && !p.got.plain);
  const running = new Map(); if (moving.length) try { (await keepPages(moving, tell)).forEach((k) => running.set(k.id, k.node)); } catch { }
  for (const p of loaded) {
    tell(`Rebuilding ${p.name}`);
    const doc = parse(p.html), desc = doc.querySelector('meta[name=description i]')?.getAttribute('content') || '';
    const r = await convert({ url: p.url, doc, get, pageFor: (u) => ids.get(clean(u)) || '', sheets: p.got.sheets, look: p.got.look?.base === side ? p.got.look : null, pairs });
    const extra = p.got.data || {}, swap = (v) => (typeof v === 'string' ? v.replace(/https:\/\/capture\.invalid\/(d\d+)/g, (_, k) => extra[k] || '') : v);
    if (Object.keys(extra).length) { r.sections.forEach((s) => M.walk(s, (n) => { for (const k of ['src', 'poster']) if (n.attrs[k]) n.attrs[k] = swap(n.attrs[k]); })); r.files = new Set([...r.files].map(swap).filter(Boolean)); }
    if (p.got.back && !r.body.desktop['background-color']) r.body.desktop['background-color'] = (p.got.look?.base === side && p.got.look?.back && pairs.join(p.got.back, p.got.look.back)) || p.got.back;
    if (running.has(p.id)) addLayer(r, running.get(p.id), p.got.layer);
    if (running.has(p.id) && p.got.look) running.get(p.id).live.flip = Object.fromEntries(['at', 'base', 'a', 'b', 'a2', 'b2'].map((k) => [k, p.got.look[k]]));
    if (p.got.cursor) r.cursor = p.got.cursor; r.smooth = p.got.smooth;
    if (r.words < 20 && r.count < 3) { missing.push(`${p.name} (nothing on it could be read)`); continue; }
    faces.push(...r.faces.map((f) => ({ family: f.getPropertyValue('font-family').replace(/["']/g, ''), src: f.getPropertyValue('src'), weight: f.getPropertyValue('font-weight'), style: f.getPropertyValue('font-style'), range: f.getPropertyValue('unicode-range') })));
    pages.push({ ...r, id: p.id, from: clean(p.url), name: p.name, slug: slug(nameFrom(p.url)), title: r.title.slice(0, 120), desc: desc.slice(0, 300) });
  }
  if (!pages.length) throw new Error('Webby couldn’t find anything on that page to bring in. Try Open it in a window first.');
  tell('Bringing in pictures and fonts');
  const files = new Set(pages.flatMap((p) => [...p.files])), names = new Set(); pages.forEach((p) => [p.body, ...collect(p.sections)].forEach((s) => Object.values(s).forEach((m) => (m['font-family'] || '').split(',').forEach((f) => names.add(f.replace(/["']/g, '').trim())))));
  const pick = new Map();
  for (const f of faces) {
    if (!/^[\w .-]+$/.test(f.family) || !names.has(f.family) || FONTS[f.family] || (f.range && !/U\+0{0,4}(-|,|$)|U\+0\?/i.test(f.range))) continue;
    const src = [...f.src.matchAll(/url\("(https?:[^"]+)"\)(?:\s*format\("?([\w-]+)"?\))?/g)].map((m) => ({ u: m[1], k: /woff2/.test(m[2] || m[1]) ? 0 : /woff/.test(m[2] || m[1]) ? 1 : /truetype|opentype|\.[ot]tf/.test(m[2] || m[1]) ? 2 : 9 })).filter((x) => x.k < 9).sort((a, b) => a.k - b.k)[0];
    if (src) pick.set(`${f.family}|${f.weight}|${f.style}`, { ...f, u: src.u });
  }
  const got = await get([...files, ...[...pick.values()].slice(0, 24).map((f) => f.u)]);
  pages.forEach((p) => { p.sections.forEach((s) => M.walk(s, (x) => place(x, got))); place({ styles: p.body, attrs: {} }, got); p.css = p.css.replace(/url\("https?:[^"]*"\)/g, 'none'); });
  const pr = state.project; if (fresh) adoptTheme(pr, pages, pairs); if (side && pairs.list.length) adoptLooks(pr, pages, pairs, side, fresh);
  addPages(pages, fresh, copied);
  st.commit(() => { for (const f of [...pick.values()].slice(0, 24)) if (got[f.u]?.path) pr.fonts.push({ family: f.family, file: got[f.u].path, ...(/^(\d{1,4}|normal|bold)( \d{1,4})?$/.test(f.weight) ? { weight: f.weight } : {}), ...(/italic|oblique/.test(f.style) ? { style: 'italic' } : {}) }); });
  const lost = [...files].filter((u) => !got[u]?.path).length;
  const plain = loaded.filter((p) => p.got.plain);
  return [`${pages.length} page${pages.length > 1 ? 's' : ''} brought in.`, missing.length ? `Left out: ${missing.join(', ')}.` : '', plain.length ? `${plain.map((p) => p.name).join(', ')} came in without its scripts running, so parts may be missing. ${plain[0].got.plain}` : '', lost ? `${lost} file${lost > 1 ? 's' : ''} couldn’t be fetched.` : ''].filter(Boolean).join(' ');
}
const LAYER = 'https://capture.invalid/layer';
function addLayer(r, node, at) {
  Object.assign(node, { name: at.back ? 'Moving background' : 'Moving picture' }); Object.assign(node.live, { only: true }); node.attrs.title = node.name; r.files.delete(LAYER);
  let put = false; const look = (list) => list.forEach((n, i) => { if (n.attrs?.src === LAYER) { if (put) return; put = true; node.styles = structuredClone(n.styles); list[i] = node; } else look(n.children || []); }); look(r.sections);
  const s = node.styles.desktop; for (const m of Object.values(node.styles)) delete m['object-fit'];
  if (!put) { r.sections.unshift(node); for (const k of Object.keys(s)) delete s[k]; }
  if (at.back) Object.assign(s, { position: 'fixed', top: '0', left: '0', width: '100%', height: '100vh', 'z-index': s['z-index'] || String(at.z || 0) }); else if (!put) Object.assign(s, { width: '100%', height: `${at.h}px` });
  Object.assign(s, { border: '0', display: 'block', 'background-color': 'transparent', 'pointer-events': 'none' });
}
async function liveGo(loaded, tell, fresh, missing, get, copied) {
  const bad = loaded.filter((p) => !p.got.main || p.got.plain), kept = await keepPages(loaded.filter((p) => !bad.includes(p)), tell), stills = await get(kept.map((p) => p.got.still).filter(Boolean));
  const pages = kept.map((p) => {
    const doc = parse(p.html), still = stills[p.got.still]?.path, s = p.node.styles.desktop;
    if (still) Object.assign(s, { 'background-image': `url("${still}")`, 'background-size': 'cover', 'background-position': 'center' });
    return { id: p.id, from: clean(p.url), name: p.name, slug: slug(nameFrom(p.url)), title: (p.got.title || doc.title).slice(0, 120), desc: (doc.querySelector('meta[name=description i]')?.getAttribute('content') || '').slice(0, 300), sections: [p.node], body: { desktop: { margin: '0', ...(p.got.back ? { 'background-color': p.got.back } : {}) } } };
  });
  addPages(pages, fresh, copied); if (fresh) st.commit(() => { state.project.smooth = false; });
  return [`${pages.length} page${pages.length > 1 ? 's' : ''} copied and running.`, 'Double-click one to change it.', missing.length || bad.length ? `Left out: ${[...missing, ...bad.map((p) => p.name)].join(', ')}.` : ''].filter(Boolean).join(' ');
}
const collect = (sections) => { const out = []; sections.forEach((s) => M.walk(s, (n) => { out.push(n.styles); })); return out; };

async function figmaGo(key, picked, tell, fresh) {
  const get = fetcher(), r = convertFrames(picked.map((p) => p.frame)), pr = state.project;
  let lost = 0;
  if (r.draw.size) {
    tell('Bringing in drawings');
    const ids = [...r.draw.keys()], urls = {};
    for (let i = 0; i < ids.length; i += 150) Object.assign(urls, (await call('figma.draw', { key, ids: ids.slice(i, i + 150) }))?.images || {});
    const got = await get(Object.values(urls).filter(Boolean));
    for (const [id, nodes] of r.draw) { const path = got[urls[id]]?.path; if (path) nodes.forEach((n) => { n.attrs.src = path; }); else lost++; }
  }
  if (r.fills.size) {
    tell('Bringing in pictures');
    const map = (await call('figma.fills', { key }))?.meta?.images || {}, got = await get([...r.fills.keys()].map((k) => map[k]).filter(Boolean));
    for (const [ref, nodes] of r.fills) { const path = got[map[ref]]?.path; if (path) nodes.forEach((n) => { const s = n.styles.desktop; s['background-image'] = [s['background-image'], `url("${path}")`].filter(Boolean).join(', '); }); else lost++; }
  }
  const list = r.pages.map((p) => ({ ...p, body: { desktop: p.bg ? { 'background-color': p.bg } : {} } }));
  if (fresh) adoptTheme(pr, list);
  addPages(list, fresh);
  const away = [...r.fonts].filter((f) => !FONTS[f] && !(pr.fonts || []).some((x) => x.family === f));
  return [`${list.length} page${list.length > 1 ? 's' : ''} brought in from Figma.`, away.length ? `Add ${away.slice(0, 3).join(', ')} in Files to see the right font.` : '', lost ? `${lost} picture${lost > 1 ? 's' : ''} couldn’t be fetched.` : ''].filter(Boolean).join(' ');
}
