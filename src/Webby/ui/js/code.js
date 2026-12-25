import { h, debounce, S, uid, esc } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { attrString, VOID } from './generate.js';
import { iconBtn, select, seg, toast } from './controls.js';
import { buildSite, finishSite } from './exporter.js';
const { state, primary, root } = st;

let host, ed, lang = 'html', scope = 'element', out = 'index.html', boundTo = null, dirtyHtml = false, isOpen = false;
export async function initCode(el) {
  host = el;
  st.on('sel', () => { if (isOpen && scope === 'element') load(); });
  st.on('page', () => isOpen && load());
  st.on('doc', debounce(() => { if (isOpen && !host.contains(document.activeElement)) load(); }, 250));
}
export const codeOpen = () => isOpen;
export function openCode(l, s) { if (l) lang = l; if (s) scope = s; isOpen = true; host.hidden = false; st.emit('panels'); load(true); }
export function closeCode() { if (dirtyHtml) applyHtml(); isOpen = false; host.hidden = true; st.emit('panels'); }

async function ensure() {
  if (ed) return;
  const { createEditor } = await import('./vendor/codemirror.js');
  const box = h('div', { class: 'cm-host' });
  host.replaceChildren(h('div', { class: 'code-bar' }), box);
  ed = createEditor(box, onEdit);
}
const holder = () => (scope === 'site' ? state.project : scope === 'page' ? st.page() : primary());
async function load(focus) {
  await ensure();
  const el = scope === 'element', n = primary();
  if (scope === 'site' && lang === 'html') lang = 'css';
  dirtyHtml = false;
  let files = [];
  if (scope === 'output') { try { files = (await finishSite()).files; } catch (e) { toast(e.message); files = buildSite().files; } }
  if (scope === 'output' && !files.some((f) => f.path === out)) out = files[0].path;
  const what = scope === 'output' ? 'Exactly what gets exported. Read only.' : lang === 'head' ? 'Goes inside <head>.' : lang === 'html' ? (el && n !== root() ? `<${n.tag || M.TYPES[n.type].tag} class="${n.cls}">` : 'Everything on this page.') : lang === 'css' ? (el ? `Applies to .${n.cls}. Use & for nesting, e.g. &:hover { … }` : 'Normal CSS. Theme colours are var(--accent) and so on.') : el ? 'Runs with el set to this element.' : 'Runs once when the page is ready.';
  host.querySelector('.code-bar').replaceChildren(...[
    seg({ value: scope, off: false, options: [['element', null, 'Element'], ['page', null, 'Page'], ['site', null, 'Site'], ['output', null, 'Output']], set: (v) => { if (dirtyHtml) applyHtml(); scope = v; load(true); } }),
    scope === 'output' ? select({ value: out, options: files.map((f) => f.path), set: (v) => { out = v; load(); } }) : seg({ value: lang, off: false, options: [...(scope === 'site' ? [] : [['html', null, 'HTML']]), ['css', null, 'CSS'], ['js', null, 'JS'], ...(el ? [] : [['head', null, 'Head']])], set: (v) => { if (dirtyHtml) applyHtml(); lang = v; load(true); } }),
    h('span', { class: 'hint clip grow' }, what),
    scope !== 'output' && lang === 'html' ? h('button', { class: 'btn small primary apply', disabled: true, onclick: applyHtml }, 'Apply') : null,
    iconBtn('x', 'Close code', closeCode)].filter(Boolean));
  boundTo = holder();
  if (scope === 'output') return ed.set(files.find((f) => f.path === out).text, out.split('.').pop(), true);
  if (el && n === root() && lang !== 'html') { ed.set(lang === 'css' ? '' : '', lang, true); host.querySelector('.hint').textContent = 'Select an element first, or switch to Page or Site.'; return; }
  const txt = lang === 'html' ? (el && n !== root() ? toHtml(n) : root().children.map((c) => toHtml(c)).join('')) : boundTo[lang] || '';
  ed.set(txt, lang === 'head' ? 'html' : lang, false);
  if (focus) ed.focus();
}
function onEdit(v) {
  if (lang === 'html') { dirtyHtml = true; const b = host.querySelector('.apply'); if (b) b.disabled = false; return; }
  const key = lang, id = boundTo.id, where = scope;
  st.commit(() => { const t = where === 'site' ? state.project : where === 'page' ? state.project.pages.find((p) => p.id === id) : M.find(root(), id); if (t) t[key] = v; }, `code:${where}:${key}:${id}`);
}

// match elements by class name to keep their styles

const GENERATED = new Set(['frames', 'model', 'lottie']);
export function toHtml(n, depth = 0) {
  const pad = '  '.repeat(depth), T = M.TYPES[n.type], tag = n.tag || T.tag, attrs = { class: [n.cls, ...(n.classes || [])].join(' ') };
  for (const [k, v] of Object.entries(n.attrs)) if (v !== false && v != null && !(v === '' && k !== 'alt' && k !== 'src')) attrs[k] = v;
  const open = `${pad}<${tag}${attrString(attrs)}>`;
  if (VOID.has(tag)) return `${open}\n`;
  if (T.leaf) return `${open}${GENERATED.has(n.type) || T.raw === false ? '' : n.html || ''}</${tag}>\n`;
  return n.children.length ? `${open}\n${n.children.map((c) => toHtml(c, depth + 1)).join('')}${pad}</${tag}>\n` : `${open}</${tag}>\n`;
}
const INLINE = /^(a|b|i|u|s|em|strong|span|small|br|code|sub|sup|mark|abbr|time|kbd|del|ins|wbr)$/;
const guess = (el, tag) => {
  if (tag === 'img') return 'image'; if (tag === 'video') return 'video'; if (tag === 'iframe') return 'iframe'; if (tag === 'form') return 'form';
  if (['input', 'textarea', 'select'].includes(tag)) return 'input';
  if (['svg', 'script', 'style', 'canvas', 'table', 'audio', 'picture', 'object'].includes(tag)) return 'embed';
  const flat = [...el.querySelectorAll('*')].every((x) => INLINE.test(x.tagName.toLowerCase())) && el.textContent.trim();
  if (flat) return /^h[1-6]$/.test(tag) ? 'heading' : tag === 'a' || tag === 'button' ? 'button' : 'text';
  return tag === 'section' ? 'section' : 'box';
};
export function fromHtml(html, olds) {
  const byCls = new Map(); olds.forEach((o) => M.walk(o, (n) => { byCls.set(n.cls, n); }));
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const present = new Set([...doc.body.querySelectorAll('[class]')].flatMap((e) => [...e.classList]));
  const taken = new Set();
  const conv = (el, sibs, i) => {
    const tag = el.tagName.toLowerCase(), names = [...(el.classList || [])];
    let old = names.map((c) => byCls.get(c)).find((n) => n && !taken.has(n)), renamed = false;
    if (!old) { const s = sibs?.[i]; if (s && !present.has(s.cls) && !taken.has(s) && (s.tag || M.TYPES[s.type].tag) === tag) { old = s; renamed = true; } }
    let n;
    if (old) {
      taken.add(old); n = { ...old, tag };
      if (renamed && names[0]) n.cls = names[0];
      n.classes = names.filter((c) => c !== n.cls);
    } else {
      const type = guess(el, tag);
      n = M.N(type, type === 'box' ? tag[0].toUpperCase() + tag.slice(1) : M.TYPES[type].label, '', { tag });
      n.cls = names[0] && /^[a-zA-Z_][\w-]*$/.test(names[0]) ? names[0] : ''; n.isNew = true; n.classes = names.slice(1);
      if (type === 'embed') { n.tag = 'div'; n.classes = []; n.cls = ''; n.html = el.outerHTML; return n; }
    }
    n.attrs = {};
    for (const a of el.attributes || []) { if (a.name === 'class') continue; if (a.name === 'style') { n.styles = { ...n.styles, desktop: { ...n.styles.desktop, ...S(a.value) } }; continue; } n.attrs[a.name] = a.value === '' && !['alt', 'src', 'value'].includes(a.name) ? true : a.value; }
    if (M.TYPES[n.type].leaf) { if (!GENERATED.has(n.type) && M.TYPES[n.type].raw !== false) n.html = el.innerHTML.trim(); }
    else n.children = kids(el, old?.children);
    return n;
  };
  const kids = (el, sibs) => { const o = []; let i = 0; for (const c of el.childNodes) { if (c.nodeType === 1) o.push(conv(c, sibs, i++)); else if (c.nodeType === 3 && c.textContent.trim()) o.push(M.N('text', 'Text', '', { tag: 'span', html: esc(c.textContent.trim()), isNew: true })); } return o; };
  return kids(doc.body, olds);
}
function applyHtml() {
  dirtyHtml = false;
  const target = boundTo, whole = scope === 'page' || target.type === 'page' || target.root;
  const r = root(), node = whole ? null : M.find(r, target.id);
  if (!whole && !node) return toast('That element no longer exists.');
  const olds = whole ? r.children : [node], next = fromHtml(ed.get(), olds);
  st.commit(() => {
    if (whole) r.children = next; else { const p = M.parentOf(r, node.id); p.children.splice(p.children.indexOf(node), 1, ...next); }
    const used = new Set();
    M.walk({ children: state.project.pages.map((p) => p.root) }, (n) => { if (n.cls && !n.isNew) used.add(n.cls); });
    M.walk(r, (n) => { if (!n.isNew) return; delete n.isNew; n.id = uid(); const b = n.cls || (n.tag || n.type); let c = n.cls || `${b}-1`; for (let i = 2; used.has(c); i++) c = `${b}-${i}`; used.add(c); n.cls = c; });
    state.sel = next[0] && !whole ? [next[0].id] : [];
  });
  st.emit('sel'); load();
  toast('HTML applied.');
}
