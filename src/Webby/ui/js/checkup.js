// Looks over the whole site the way a visitor would: draws every page out of sight and measures it.
import { h, icon } from './util.js';
import * as M from './model.js';
import { picture } from './board.js';
import { parseColor, dialog } from './controls.js';
import { contrast } from './look.js';

const hex = (c) => `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`, over = (t, b) => ({ r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1 });
const seen = new Map(), colour = (v) => { if (!seen.has(v)) seen.set(v, parseColor(v)); return seen.get(v); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lead = (l) => `${l[0].name}${l.length > 1 ? ` and ${l.length - 1} more` : ''}`;

// links that go nowhere, and pages search engines can't describe
export function links(pr, go) {
  const out = [], pages = new Map(pr.pages.map((p) => [p.id, p])), nowhere = new Map(), blank = new Map(), code = (p) => `${pr.js || ''}${p.js || ''}${pr.head || ''}${p.head || ''}`;
  for (const p of pr.pages) {
    const steps = JSON.stringify(p.logic || {}), js = code(p);
    M.walk(p.root, (n, up) => {
      if (n.hidden) return false; const v = n.attrs.href, say = (t) => out.push({ kind: 'link', text: `${n.name} on ${p.name} ${t}`, go: () => go(p, n, 'settings', 's-link') });
      if (v === undefined || v === '') {
        const busy = n.actions?.length || n.anims?.some((a) => a.trigger === 'click') || Object.keys(n.fx).some((k) => !['reveal', 'text', 'scroll', 'tilt', 'magnetic', 'pointer', 'glass', 'cursor-over', 'spotlight'].includes(k)) || steps.includes(n.id) || n.attrs.onclick || (n.cls && js.includes(n.cls)) || (n.attrs.id && js.includes(n.attrs.id)) || Object.keys(n.attrs).some((k) => k.startsWith('data-'));
        if (n.type === 'button' && !busy && n.attrs.type !== 'submit' && n.tag !== 'button' && !M.pathTo(p.root, n.id).some((x) => x.type === 'form' || x.fx?.tabs || x.fx?.slider || x.tag === 'summary')) { if (!nowhere.has(p)) nowhere.set(p, []); nowhere.get(p).push(n); } return;
      }
      if (typeof v !== 'string') return; const page = /^page:([^#]*)(?:#(.*))?$/.exec(v), el = /^el:(.*)$/.exec(v)?.[1] ?? page?.[2];
      if (page && !pages.has(page[1])) return say('links to a page that isn’t there any more');
      if (el && !(page ? [pages.get(page[1])] : pr.pages).some((q) => M.find(q.root, el))) return say('links to something that isn’t there any more');
      if (v === '#' || v === 'http://' || v === 'https://') { if (!blank.has(p)) blank.set(p, []); blank.get(p).push(n); return; } if (/^mailto:/.test(v) && !/@./.test(v)) return say('has no email address to send to');
      if (/^https?:/.test(v)) { try { const u = new URL(v); if (/^(localhost|127\.)/.test(u.hostname)) say('links to your own computer'); else if (!u.hostname.includes('.')) say('has an address that won’t work'); } catch { say('has an address that won’t work'); } }
    });
  }
  for (const [p, l] of nowhere) out.push({ kind: 'link', text: `${lead(l)} on ${p.name} ${l.length > 1 ? 'do' : 'does'} nothing when clicked`, go: () => go(p, l[0], 'settings', 's-link') });
  for (const [p, l] of blank) out.push({ kind: 'link', text: `${lead(l)} on ${p.name} ${l.length > 1 ? 'have links' : 'has a link'} with no address`, go: () => go(p, l[0], 'settings', 's-link') });
  const quiet = pr.pages.filter((p) => !p.desc && p.id !== pr.notFound); if (quiet.length) out.push({ kind: 'search', text: quiet.length === 1 ? `${quiet[0].name} has no description for search results` : `${quiet.length} pages have no description for search results`, go: () => go(quiet[0], null, 'settings') });
  return out;
}
const written = (d) => [...d.body.querySelectorAll('*')].map((e) => [e, [...e.childNodes].find((t) => t.nodeType === 3 && t.data.trim())]).filter(([e, t]) => t && !e.closest('svg, script, style, noscript, select, template'));
// text that's too close in colour to what's behind it
function faint(win, d, nodeOf) {
  const found = new Map(), range = d.createRange();
  for (const [e, t] of written(d)) {
    range.selectNodeContents(t); let r = range.getClientRects()[0]; if (!r || r.width < 3 || r.height < 3) continue;
    const cs = win.getComputedStyle(e); if (cs.visibility === 'hidden' || cs.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || cs.backgroundClip === 'text' || /difference|exclusion/.test(cs.mixBlendMode)) continue;
    const fg = colour(cs.color); if (!fg || fg.a < 0.05) continue; if (r.top < 0 || r.bottom > win.innerHeight) { win.scrollTo({ top: win.scrollY + r.top - win.innerHeight / 2, behavior: 'instant' }); r = range.getClientRects()[0]; }
    const stack = d.elementsFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2), i = stack.indexOf(e); if (i < 0) continue; let bg = { r: 0, g: 0, b: 0, a: 0 }, sure = true;
    for (const b of [...stack.slice(i)]) { const s = win.getComputedStyle(b); if (s.backgroundImage !== 'none' || /^(img|video|canvas|iframe|svg|picture)$/i.test(b.localName) || (s.backdropFilter && s.backdropFilter !== 'none') || b.dataset.glass) { sure = false; break; } const c = colour(s.backgroundColor); if (c?.a) { const a = bg.a + c.a * (1 - bg.a); bg = { r: (bg.r * bg.a + c.r * c.a * (1 - bg.a)) / a, g: (bg.g * bg.a + c.g * c.a * (1 - bg.a)) / a, b: (bg.b * bg.a + c.b * c.a * (1 - bg.a)) / a, a }; } if (bg.a > 0.99) break; }
    if (!sure) continue; bg = over(bg, { r: 255, g: 255, b: 255 }); let see = fg.a; for (let u = e; u && u !== d.body; u = u.parentElement) see *= +win.getComputedStyle(u).opacity; if (see < 0.15) continue;
    const size = parseFloat(cs.fontSize), big = size >= 24 || (size >= 18.6 && +cs.fontWeight >= 700), ratio = contrast(hex(over({ ...fg, a: see }, bg)), hex(bg)), n = nodeOf(e); if (ratio >= (big ? 3 : 4.5) || !n) continue;
    const key = `${cs.color}|${hex(bg)}`, had = found.get(key); if (had) { if (!had.nodes.includes(n)) had.nodes.push(n); had.ratio = Math.min(had.ratio, ratio); } else found.set(key, { nodes: [n], ratio });
  }
  return [...found.values()].sort((a, b) => a.ratio - b.ratio);
}
// things cut off at the side of a phone
function spills(win, d, nodeOf) {
  const W = d.documentElement.clientWidth, out = [];
  for (const e of new Set([...written(d).map((x) => x[0]), ...d.body.querySelectorAll('img, video, input, textarea, button, form')])) {
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.left >= W || r.right <= 0 || (r.right <= W + 3 && r.left >= -3) || win.getComputedStyle(e).visibility === 'hidden') continue;
    let held = false; for (let u = e; u && u !== d.body; u = u.parentElement) { const s = win.getComputedStyle(u); if ((u !== e && s.overflowX !== 'visible') || s.position === 'fixed' || u.getAttribute('aria-hidden') === 'true') { held = true; break; } } if (held) continue;
    const n = nodeOf(e); if (n && !out.includes(n)) out.push(n);
  }
  return out;
}
export async function measure(pr, go, { alive = () => true } = {}) {
  const out = [], f = h('iframe', { sandbox: 'allow-same-origin', tabIndex: -1, 'aria-hidden': 'true', style: { position: 'fixed', left: '-9000px', top: 0, width: '1440px', height: '900px', border: 0, pointerEvents: 'none' } }); document.body.append(f);
  try {
    for (const p of pr.pages.slice(0, 40)) {
      if (!alive()) break; const by = new Map(); M.walk(p.root, (n) => { if (n.cls) by.set(n.cls, n); });
      f.style.width = '1440px'; await new Promise((r) => { f.onload = r; f.srcdoc = picture(p, pr, 'desktop'); setTimeout(r, 4000); });
      const win = f.contentWindow, d = f.contentDocument; if (!d?.body) continue; await Promise.race([d.fonts.ready, wait(2500)]); d.head.append(Object.assign(d.createElement('style'), { textContent: '* { pointer-events: auto !important; scroll-behavior: auto !important }' }));
      for (const x of d.getAnimations()) { try { x.finish(); } catch { x.cancel(); } } // read things as they end up, not halfway through fading in
      const nodeOf = (e) => { for (let u = e; u && u !== d.body; u = u.parentElement) for (const c of u.classList) if (by.has(c)) return by.get(c); return null; };
      for (const x of faint(win, d, nodeOf)) out.push({ kind: 'read', text: `${lead(x.nodes)} on ${p.name} ${x.nodes.length > 1 ? 'are' : 'is'} hard to read`, hint: `The colours are too alike: ${(Math.floor(x.ratio * 10) / 10).toFixed(1)}, and it should be 4.5 or more (3 for large text).`, go: () => go(p, x.nodes[0], 'design', 'type', 'Colour') });
      f.style.width = '390px'; f.style.height = '844px'; win.scrollTo(0, 0); await wait(60); const cut = spills(win, d, nodeOf); f.style.height = '900px';
      if (cut.length) out.push({ kind: 'phone', text: `${lead(cut)} on ${p.name} ${cut.length > 1 ? 'run' : 'runs'} off the side on phones`, go: () => go(p, cut[0], 'design', 'size', '', 'mobile') });
    }
  } finally { f.remove(); }
  return out;
}
const KINDS = { read: ['eye', 'Hard to read'], phone: ['smartphone', 'On phones'], link: ['link', 'Links and buttons'], picture: ['image', 'Pictures and files'], search: ['search', 'Search'], other: ['triangle-alert', 'Everything else'] };
export function checkDialog(quick, deep) {
  let here = true; const body = h('div', { class: 'chk' }), draw = (l, busy) => {
    const kinds = Object.entries(KINDS).filter(([k]) => l.some((x) => x.kind === k));
    body.replaceChildren(busy ? h('p', { class: 'chk-busy', role: 'status' }, h('i'), 'Looking at every page…') : l.length ? h('p', { role: 'status' }, `${l.length} thing${l.length === 1 ? '' : 's'} worth fixing. Click one to go to it.`) : h('p', { class: 'chk-good', role: 'status' }, icon('circle-check', 22), 'All good. Nothing to fix.'),
      ...kinds.map(([k, [ic, title]]) => h('section', {}, h('h3', {}, icon(ic, 15), title), l.filter((x) => x.kind === k).map((x) => h('button', { onclick: () => { close(); x.go(); } }, h('span', {}, x.text), x.hint ? h('small', {}, x.hint) : null)))));
  };
  draw(quick, true); const close = dialog('Check the site', body, [['Done', () => {}, 'primary']], { width: 540, onclose: () => { here = false; } }); deep(() => here).then((more) => here && draw([...quick, ...more], false));
}
