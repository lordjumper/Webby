import { S, esc, slug } from './util.js';
import * as M from './model.js';
import { FONTS } from './generate.js';
import { clean } from './output.js';

const WIDTHS = { desktop: 1440, tablet: 820, mobile: 390 };
const DROP = 'script, noscript, template, object, embed, applet, base, link, meta, style, title, frame, frameset, portal, dialog:not([open])';
const INLINE = new Set(['a', 'b', 'strong', 'em', 'i', 'span', 'br', 'small', 'code', 'sup', 'sub', 'mark', 'u', 's', 'time', 'abbr', 'cite', 'q', 'kbd', 'del', 'ins', 'wbr', 'font', 'bdi', 'var', 'samp', 'dfn']);
const TAGS = new Set(['div', 'section', 'header', 'footer', 'nav', 'main', 'article', 'aside', 'ul', 'ol', 'li', 'form', 'details', 'summary', 'figure', 'figcaption', 'a', 'button', 'p', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'label', 'pre', 'code', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'address', 'hr', 'fieldset', 'legend', 'strong', 'em', 'small', 'time']);
const KEEP = new Set(['title', 'role', 'lang', 'dir', 'open', 'colspan', 'rowspan', 'scope', 'for', 'datetime', 'start', 'reversed']);
const FIELD = ['type', 'name', 'placeholder', 'required', 'checked', 'min', 'max', 'step', 'maxlength', 'minlength', 'autocomplete', 'rows', 'multiple', 'disabled'];
const BROWSER = `*{box-sizing:content-box} body{margin:8px;line-height:normal;font-family:"Times New Roman",serif;color:#000;background-color:#fff} h1,h2,h3,h4,h5,h6{line-height:inherit;font-family:inherit} h1{margin:.67em 0} h2{margin:.83em 0} h3{margin:1em 0} h4{margin:1.33em 0} h5{margin:1.67em 0} h6{margin:2.33em 0} p,ul,ol,dl,pre{margin:1em 0} blockquote,figure{margin:1em 40px} dd{margin-left:40px} ul ul,ul ol,ol ul,ol ol{margin:0} a{color:#0000ee;text-decoration:underline} img,video,svg,iframe{display:inline}`;

export const absolute = (v, base) => { try { const u = new URL(v, base); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
export const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
export const baseOf = (doc, url) => absolute(doc.querySelector('base[href]')?.getAttribute('href') || '', url) || url;
export function linksIn(doc, url) {
  const base = baseOf(doc, url), here = new URL(url), out = new Map();
  for (const a of [...doc.querySelectorAll('nav a[href], header a[href]'), ...doc.querySelectorAll('a[href]')]) {
    const v = absolute(a.getAttribute('href'), base); if (!v) continue;
    const u = new URL(v); u.hash = ''; u.search = '';
    if (u.host !== here.host || /\.(?!html?$|php$|aspx?$)\w{2,5}$/i.test(u.pathname) || out.has(clean(u.href))) continue;
    out.set(clean(u.href), { url: u.href, name: a.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) || nameFrom(u.href) });
  }
  return [...out.values()];
}
export { clean };
export const nameFrom = (u) => { const s = decodeURIComponent(new URL(u).pathname).replace(/\/$/, '').split('/').pop().replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').trim(); return !s || s === 'index' ? 'Home' : s[0].toUpperCase() + s.slice(1); };

const cssUrls = (css, base) => css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/g, (_, a, b, c) => { const v = (a ?? b ?? c ?? '').trim(); if (v.startsWith('#')) return `url("${v}")`; if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(v) && v.length < 60000) return `url("${v.replace(/"/g, '%22')}")`; return `url("${absolute(v, base)}")`; });

async function styles(doc, base, get, sheets) {
  const list = sheets ? sheets.map((s) => ({ ...s, base: s.base || base })) : [...doc.querySelectorAll('link[rel~=stylesheet i][href], style')].filter((x) => !/^print$/i.test(x.media || '')).map((x) => (x.tagName === 'STYLE' ? { css: x.textContent, base, media: x.media } : { href: absolute(x.getAttribute('href'), base), media: x.media }));
  const load = async (items, depth) => {
    const got = await get(items.filter((i) => i.href).map((i) => i.href));
    let out = '';
    for (const i of items) {
      const at = i.href || i.base; let css = i.css ?? got[i.href]?.text ?? '';
      const more = [];
      css = css.replace(/@charset[^;]*;/gi, '').replace(/@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^"')\s;]+))\s*\)?([^;]*);/gi, (_, a, b, c, m) => { const u = a ?? b ?? c, href = absolute(u, at); if (href && depth < 3) more.push({ href, media: m.replace(/layer(\([^)]*\))?|supports\([^)]*\)/g, '').trim() }); return ''; });
      const inner = more.length ? await load(more, depth + 1) : '';
      let text = `${inner}\n${cssUrls(css, at)}`;
      if (i.scope) text = scoped(text, i.scope);
      out += i.media && !/^(all|screen)$/i.test(i.media) ? `@media ${i.media} {\n${text}\n}\n` : `${text}\n`;
    }
    return out;
  };
  return load(list, 0);
}

// styles inside a web component only reach that component
function scoped(css, id) {
  const s = new CSSStyleSheet(); try { s.replaceSync(css); } catch { return ''; }
  const one = (sel) => {
    if (/^:host/.test(sel)) return sel.replace(/^:host-context\(([^)]*)\)/, `$1 [data-imp-h="${id}"]`).replace(/^:host\(((?:[^()]|\([^()]*\))*)\)/, `[data-imp-h="${id}"]$1`).replace(/^:host/, `[data-imp-h="${id}"]`);
    if (/::slotted\(/.test(sel)) return `[data-imp-h="${id}"] > ${/::slotted\(((?:[^()]|\([^()]*\))*)\)/.exec(sel)?.[1] || '*'}`;
    const m = /^(.*?)((?:::?(?:before|after|hover|focus|active|focus-visible))*)$/.exec(sel); return `${m[1]}:where([data-imp-s="${id}"])${m[2]}`;
  };
  const go = (list) => [...list].map((r) => (r.selectorText ? `${splitTop(r.selectorText, ',').map(one).join(', ')} { ${r.style.cssText} }` : r.media ? `@media ${r.media.mediaText} {\n${go(r.cssRules)}\n}` : r.cssRules && !r.name ? go(r.cssRules) : r.cssText)).join('\n');
  return go(s.cssRules);
}

const splitTop = (s, sep) => { const out = []; let d = 0, q = '', cur = ''; for (const c of s) { if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if ('(['.includes(c)) d++; else if (')]'.includes(c)) d--; if (c === sep && !d && !q) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out.map((x) => x.trim()).filter(Boolean); };
export function weight(sel) {
  let a = 0, b = 0, c = 0;
  sel = sel.replace(/\\./g, 'x');
  sel = sel.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '').replace(/:(?:not|is|has|matches)\(((?:[^()]|\([^()]*\))*)\)/g, (_, x) => ` ${splitTop(x, ',').sort((p, q) => q.length - p.length)[0] || ''} `);
  sel = sel.replace(/\[[^\]]*\]/g, () => { b++; return ' '; }).replace(/#[\w-]+/g, () => { a++; return ' '; }).replace(/::[\w-]+/g, () => { c++; return ' '; }).replace(/\.[\w\\:/-]+/g, () => { b++; return ' '; }).replace(/:[\w-]+(\([^)]*\))?/g, () => { b++; return ' '; });
  c += (sel.match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return a * 1e6 + b * 1e3 + c;
}
function readSelector(sel) {
  let part = '', state = '';
  sel = sel.replace(/::?(before|after)$/i, (_, p) => { part = p.toLowerCase(); return ''; });
  if (/::/.test(sel)) return null;
  const last = /(?<!\\):(hover|focus-visible|focus-within|focus|active)$/.exec(sel);
  if (last) { if (last[1] === 'focus-within') return null; state = last[1] === 'focus-visible' ? 'focus' : last[1]; sel = sel.slice(0, last.index); }
  if (/(?<!\\):(hover|focus|active|visited|target)/.test(sel.replace(/:not\([^)]*\)/g, '')) || (part && state)) return null;
  return { find: sel.trim() ? (/[>+~\s]$/.test(sel) ? `${sel}*` : sel) : '*', part, state };
}

const probe = () => document.createElement('i').style;
const longhands = new Map();
const REVEALS = new Set(['fade', 'fade-up', 'fade-down', 'fade-left', 'fade-right', 'zoom-in', 'zoom-out', 'wipe-up']);
let rtl = false;
const SIDES = { 'inline-size': 'width', 'block-size': 'height', 'min-inline-size': 'min-width', 'max-inline-size': 'max-width', 'min-block-size': 'min-height', 'max-block-size': 'max-height' };
function physical(k) {
  if (SIDES[k]) return SIDES[k];
  const from = rtl ? 'right' : 'left', to = rtl ? 'left' : 'right';
  const r = /^border-(start|end)-(start|end)-radius$/.exec(k); if (r) return `border-${r[1] === 'start' ? 'top' : 'bottom'}-${r[2] === 'start' ? from : to}-radius`;
  const m = /^(padding|margin|border|inset|scroll-margin|scroll-padding)-(inline|block)-(start|end)(-.+)?$/.exec(k); if (!m) return k;
  const side = m[2] === 'block' ? (m[3] === 'start' ? 'top' : 'bottom') : m[3] === 'start' ? from : to;
  return m[1] === 'inset' ? side : `${m[1]}-${side}${m[4] || ''}`;
}
function read(css) {
  let out = longhands.get(css);
  if (!out) { const s = probe(); s.cssText = css; out = []; for (const k of s) if (!k.startsWith('--')) out.push([physical(k), s.getPropertyValue(k), s.getPropertyPriority(k) === 'important']); if (longhands.size > 20000) longhands.clear(); longhands.set(css, out); }
  return out;
}
const NOISE = /^(border-image|font-(variant|feature|kern|optical|stretch|size-adjust|language|palette|variation|synthesis)|background-(origin|attachment)|mask|text-decoration-(thickness|style|color)|transition-behavior|animation-(timeline|range|composition)|-webkit-(tap|text-size|font|appearance)|text-size|scroll-|overflow-anchor)/;
function tidy(map) {
  const s = probe(), out = {};
  for (const [k, v] of Object.entries(map)) { if (NOISE.test(k) && /^(initial|normal|auto|none|0s|100%|1|padding-box|scroll|currentcolor)$/i.test(v)) continue; if (/^(background|font-|line-height)/.test(k)) out[k] = v; else s.setProperty(k, v); }
  Object.assign(out, S(s.cssText));
  const x = out['background-position-x'], y = out['background-position-y'];
  if (x || y) { out['background-position'] = `${x || '0%'} ${y || '0%'}`; delete out['background-position-x']; delete out['background-position-y']; }
  const plain = { 'background-image': 'none', 'background-color': 'transparent', 'background-size': 'auto', 'background-position': '0% 0%', 'background-repeat': 'repeat', 'background-clip': 'border-box', 'font-style': 'normal' };
  if (!out['background-image'] || /^(none|initial)$/.test(out['background-image'])) ['size', 'position', 'repeat', 'clip', 'attachment', 'origin'].forEach((k) => delete out[`background-${k}`]);
  for (const [k, v] of Object.entries(out)) if (v === 'initial' && plain[k]) delete out[k];
  if (out['font-family']) out['font-family'] = splitTop(out['font-family'], ',').map((f) => (/^["']/.test(f) || !FONTS[f] ? f.replace(/'/g, '"') : `"${f}"`)).join(', ');
  return out;
}

async function sealed() {
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-same-origin'); f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;left:-20000px;top:0;width:1440px;height:900px;visibility:hidden;border:0';
  f.srcdoc = `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"></head><body></body></html>`;
  await new Promise((r) => { f.onload = r; document.body.append(f); });
  return f;
}

// swaps var() for its value, following fallbacks however deep they go
function fill(css, get) {
  for (let i = 0; i < 400; i++) {
    const at = css.search(/(?<![\w-])var\(/); if (at < 0) break;
    let end = at + 4, depth = 1, comma = -1;
    for (; end < css.length && depth; end++) { const c = css[end]; if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && depth === 1 && comma < 0) comma = end; }
    const name = css.slice(at + 4, comma < 0 ? end - 1 : comma).trim(), or = comma < 0 ? '' : css.slice(comma + 1, end - 1).trim();
    css = `${css.slice(0, at)} ${get(name) || or || 'unset'} ${css.slice(end)}`;
    if (css.length > 60000) break;
  }
  return css;
}

class Cascade {
  constructor(frame) { this.frame = frame; this.win = frame.contentWindow; this.doc = frame.contentDocument; this.hits = new Map(); this.frames = new Map(); this.faces = []; this.media = new Map(); this.values = {}; this.n = 0; this.layers = []; this.over = []; }
  collect() {
    [...this.doc.styleSheets].slice(0, 2).forEach((s, i) => this.rules(s.cssRules, [], i ? 1 : 0));
    for (const [w, px] of Object.entries(WIDTHS)) {
      this.frame.style.width = `${px}px`; void this.doc.body.offsetWidth;
      for (const [text, on] of this.media) on[w] = this.win.matchMedia(text.replace(/\(\s*prefers-color-scheme:\s*light\s*\)/g, '(min-width: 0px)')).matches;
      const rem = parseFloat(this.win.getComputedStyle(this.doc.documentElement).fontSize) || 16, all = (this.values[w] = new Map());
      const every = [this.doc.documentElement, this.doc.body, ...this.doc.body.querySelectorAll('*')];
      if (every.length > 6000) every.length = 6000;
      every.forEach((el) => all.set(el, this.settle(el, w, rem)));
      if (w === 'desktop') this.shown = new Map(every.map((el) => { const c = this.win.getComputedStyle(el); return [el, { display: c.display, position: c.position, pre: /^(pre|break)/.test(c.whiteSpace) }]; }));
    }
  }
  layer(name) { if (!this.layers.includes(name)) this.layers.push(name); return this.layers.indexOf(name) + 1; }
  rules(list, media, from, layer = '', up = '', box = [], scope = '') {
    const go = (r, m = media, l = layer, b = box, s = scope) => this.rules(r.cssRules, m, from, l, up, b, s);
    const inScope = (sel) => (!scope ? sel : splitTop(sel, ',').map((s) => { if (s.includes(':scope')) return s.replace(/:scope/g, `:is(${scope})`); const m = /^(.*?)((?:::?(?:before|after|hover|focus|active|focus-visible|focus-within))*)$/.exec(s.trim()); return `${m[1]}:where(:is(${scope}), :is(${scope}) *)${m[2]}`; }).join(', '));
    for (const r of list) {
      const t = r.constructor.name;
      if (t === 'CSSStyleRule') { const sel = up ? splitTop(r.selectorText, ',').map((s) => (s.includes('&') ? s.replace(/&/g, /^[^,\s>+~]+$/.test(up) ? up : `:is(${up})`) : `${/,/.test(up) ? `:is(${up})` : up} ${s}`)).join(', ') : inScope(r.selectorText); this.style(r.style.cssText, sel, media, from, layer, box); if (r.cssRules?.length) this.rules(r.cssRules, media, from, layer, sel, box, scope); } else if (t === 'CSSNestedDeclarations') this.style(r.style.cssText, up || `:is(${scope || ':root'})`, media, from, layer, box);
      else if (t === 'CSSLayerStatementRule') r.nameList.forEach((n) => this.layer(layer ? `${layer}.${n}` : n));
      else if (t === 'CSSContainerRule') go(r, media, layer, [...box, r]);
      else if (t === 'CSSMediaRule') { const m = r.media.mediaText; if (!/prefers-(color-scheme:\s*dark|reduced-motion:\s*reduce|contrast)|print/.test(m)) { this.media.set(m, {}); go(r, [...media, m]); } } else if (t === 'CSSSupportsRule') { if (CSS.supports(r.conditionText)) go(r); } else if (t === 'CSSLayerBlockRule') { const n = `${layer ? `${layer}.` : ''}${r.name || `-${this.n}`}`; this.layer(n); go(r, media, n); } else if (t === 'CSSScopeRule') go(r, media, layer, box, r.start ? inScope(r.start) : scope || ':root'); else if (t === 'CSSStartingStyleRule') continue;
      else if (t === 'CSSKeyframesRule') this.frames.set(r.name, r.cssText); else if (t === 'CSSFontFaceRule') this.faces.push(r.style);
    }
  }
  // what a hover on one element does to another, such as a drop-down menu
  reach(sel, css, media) {
    const m = /^(.*?)(?<!\\):hover\s*([\s>+~])\s*([^:]+)$/.exec(sel); if (!m || /(?<!\\):(hover|focus|active)/.test(m[1]) || !m[1].trim() || this.over.length > 300) return;
    try { const from = [...this.doc.querySelectorAll(m[1])], to = [...this.doc.querySelectorAll(`${m[1]}${m[2]}${m[3]}`)]; if (from.length && to.length && to.length < 200) this.over.push({ n: this.over.length + 1, from, to, by: m[2], css, media }); } catch { }
  }
  style(css, selector, media, from, layer, box) {
    if (!css) return;
    const at = this.n++, lay = layer ? this.layer(layer) : 1e6;
    for (const sel of splitTop(selector, ',')) {
      const q = readSelector(sel); if (!q) { this.reach(sel, css, media); continue; }
      let els; try { els = this.doc.querySelectorAll(q.find); } catch { continue; }
      const w = weight(sel);
      els.forEach((el) => { if (!this.hits.has(el)) this.hits.set(el, []); this.hits.get(el).push({ from, lay, w, at, css, media, box, when: q.state || q.part }); });
    }
  }
  fits(el, r) {
    let x = el.parentElement; while (x && (this.win.getComputedStyle(x).containerType === 'normal' || (r.containerName && !this.win.getComputedStyle(x).containerName.split(' ').includes(r.containerName)))) x = x.parentElement;
    if (!x) return false;
    const wide = x.clientWidth, px = (v) => parseFloat(v) * (/r?em/.test(v) ? 16 : 1), q = r.containerQuery || r.conditionText;
    if (/\bor\b|not|style\(|height|aspect/.test(q)) return false;
    return [...q.matchAll(/\(([^()]+)\)/g)].every(([, c]) => { let m; if ((m = /min-width:\s*([\d.]+\w+)/.exec(c))) return wide >= px(m[1]); if ((m = /max-width:\s*([\d.]+\w+)/.exec(c))) return wide <= px(m[1]); if ((m = /width\s*(>=|>|<=|<)\s*([\d.]+\w+)/.exec(c))) return { '>=': wide >= px(m[2]), '>': wide > px(m[2]), '<=': wide <= px(m[2]), '<': wide < px(m[2]) }[m[1]]; return false; });
  }
  settle(el, width, rem) {
    const list = (this.hits.get(el) || []).filter((h) => h.media.every((m) => this.media.get(m)[width]) && h.box.every((r) => this.fits(el, r))).sort((a, b) => a.from - b.from || a.lay - b.lay || a.w - b.w || a.at - b.at), out = {};
    let cs = list.some((h) => h.css.includes('var(')) || el.getAttribute('style')?.includes('var(') ? this.win.getComputedStyle(el) : null; const own = cs, parts = {};
    const flat = (css) => {
      css = fill(css, (k) => cs?.getPropertyValue(k).trim());
      return rem === 16 ? css : css.replace(/(?<![\w-])(-?\d*\.?\d+)rem\b/g, (_, n) => `${+(n * rem).toFixed(2)}px`);
    };
    const apply = (css, into, loud) => { for (const [k, v, imp] of read(flat(css))) { if (imp && !loud) into.big[k] = v; else into.all[k] = v; } };
    for (const h of list) { const o = (out[h.when] ||= { all: {}, big: {} }); cs = own && /^(before|after)$/.test(h.when) ? (parts[h.when] ||= this.win.getComputedStyle(el, `::${h.when}`)) : own; apply(h.css, o); }
    cs = own;
    const inline = el.getAttribute('style'); if (inline) apply(inline, (out[''] ||= { all: {}, big: {} }));
    return Object.fromEntries(Object.entries(out).map(([k, o]) => [k, { ...o.all, ...o.big }]));
  }
  settleOne(el, css) {
    const cs = this.win.getComputedStyle(el), out = {}, set = Object.fromEntries([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map((m) => [m[1], m[2].trim()]));
    css = fill(css, (k) => set[k] || cs.getPropertyValue(k).trim());
    for (const [k, v] of read(css)) out[k] = v;
    return out;
  }
  of(el, width = 'desktop', when = '') { return this.values[width].get(el)?.[when] || {}; }
}

const SHAPES = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-rule', 'fill-opacity', 'stroke-opacity', 'stroke-dasharray'];
export function cleanSvg(svg, doc, cascade) {
  const paint = (from, to) => { if (cascade && from.tagName) { const v = cascade.of(from); SHAPES.forEach((k) => { if (v[k] && !/url\(\s*"?(?!#)/.test(v[k])) to.setAttribute(k, v[k]); }); } [...from.children].forEach((c, i) => to.children[i] && paint(c, to.children[i])); };
  const copy = svg.cloneNode(true); paint(svg, copy);
  copy.querySelectorAll('use').forEach((u) => { const ref = u.getAttribute('href') || u.getAttribute('xlink:href') || '', t = ref.startsWith('#') && !copy.querySelector(`[id="${CSS.escape(ref.slice(1))}"]`) && doc?.getElementById(ref.slice(1)); if (!t) return; if (!copy.getAttribute('viewBox') && t.getAttribute('viewBox')) copy.setAttribute('viewBox', t.getAttribute('viewBox')); u.replaceWith(...[...(t.tagName.toLowerCase() === 'symbol' ? t.childNodes : [t])].map((c) => c.cloneNode(true))); });
  copy.querySelectorAll('script, foreignObject, foreignobject, iframe, object, embed, handler, listener, audio, video, style, image, set, animate, animateMotion, animateTransform').forEach((x) => x.remove());
  const ALLOWED = /^(svg|g|path|circle|ellipse|rect|line|polyline|polygon|text|tspan|defs|lineargradient|radialgradient|stop|clippath|mask|use|title|desc|symbol|pattern|filter|fe\w+|marker)$/i;
  [copy, ...copy.querySelectorAll('*')].forEach((x) => {
    if (!ALLOWED.test(x.tagName)) return x.remove();
    [...x.attributes].forEach((a) => { const v = a.value.replace(/[\s\u0000-\u001f]+/g, ''); if (/^on|^style$|^class$|^data-/i.test(a.name) || /javascript:|data:/i.test(v) || (/href$/i.test(a.name) && !v.startsWith('#')) || /url\(["']?(?!#)/i.test(v)) x.removeAttribute(a.name); });
  });
  copy.setAttribute('aria-hidden', 'true');
  return copy.outerHTML;
}

const words = (s) => { const t = s.replace(/[-_]+/g, ' ').trim(); return t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : ''; };
const NAMES = { header: 'Header', footer: 'Footer', nav: 'Navigation', main: 'Main', ul: 'List', ol: 'List', li: 'List item', form: 'Form', figure: 'Figure', table: 'Table', tr: 'Row', td: 'Cell', th: 'Cell', a: 'Link', button: 'Button', article: 'Article', aside: 'Aside', hr: 'Line', section: 'Section' };

// one value that differs between a site's light and dark versions becomes a theme colour with both
const SHADE = /(#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch|oklab|lab|lch|hwb)a?\([^()]*\)|\b(?:transparent|white|black)\b)/gi;
export class Pairs {
  constructor() { this.list = []; this.keys = new Map(); }
  of(a, b) { const k = `${a}|${b}`; if (!this.keys.has(k)) { this.keys.set(k, this.list.length); this.list.push({ a, b, uses: 0 }); } const i = this.keys.get(k); this.list[i].uses++; return `var(--lk${i})`; }
  join(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return null; if (a === b) return a;
    const x = a.split(SHADE), y = b.split(SHADE); if (x.length !== y.length || x.length < 2) return null;
    for (let i = 0; i < x.length; i += 2) if (x[i] !== y[i]) return null;
    return x.map((v, i) => (i % 2 && v !== y[i] ? (CSS.supports('color', v) && CSS.supports('color', y[i]) ? this.of(v, y[i]) : v) : v)).join('');
  }
}
const INHERITS = /^(color|font|line-height|letter|text-(align|transform|indent|shadow)|visibility|cursor|fill|stroke|white-space|list-style)/;

export async function convert({ url, doc, get, pageFor, sheets, look, pairs }) {
  const title = doc.title || '';
  if (rtl !== (doc.documentElement.dir === 'rtl')) { rtl = !rtl; longhands.clear(); }
  const base = baseOf(doc, url), css = await styles(doc, base, get, sheets), frame = await sealed();
  try {
    const inner = frame.contentDocument, sheet = (t) => { const s = inner.createElement('style'); s.textContent = t; inner.head.append(s); return s; };
    doc.querySelectorAll(DROP).forEach((x) => x.remove());
    for (const x of [doc.documentElement, doc.body, ...doc.body.querySelectorAll('*')]) [...x.attributes].forEach((a) => { if (/^on|^autofocus$/i.test(a.name)) x.removeAttribute(a.name); else if (['src', 'srcset', 'href', 'poster', 'data', 'action', 'xlink:href'].includes(a.name) && !(x.namespaceURI?.endsWith('svg') && a.value.startsWith('#'))) { x.setAttribute(`imp-${a.name.replace(':', '-')}`, a.value); x.removeAttribute(a.name); } });
    const put = (to, from) => [...from.attributes].forEach((a) => { try { to.setAttribute(a.name, a.value); } catch { } });
    put(inner.documentElement, doc.documentElement); put(inner.body, doc.body);
    inner.body.append(...[...doc.body.childNodes].map((n) => inner.importNode(n, true)));
    // sheet 0 = browser defaults, sheet 1 = site
    // a running transition would report the colour it starts from
    sheet(BROWSER); const main = sheet(css); sheet('*, *::before, *::after { transition: none !important; animation: none !important; }');
    let cb = null; const tagged = (n) => inner.body.querySelector(`[data-lk="${+n}"]`), NAME = /^(class|style|data-[\w-]+)$/;
    if (look) {
      const undo = [], turnTo = (el, set) => { if (el) for (const [k, v] of Object.entries(set || {})) if (NAME.test(k)) { const old = el.getAttribute(k); undo.push(() => (old === null ? el.removeAttribute(k) : el.setAttribute(k, old))); el.setAttribute(k, String(v)); } };
      turnTo(inner.documentElement, look.root); turnTo(inner.body, look.body); for (const [n, set] of Object.entries(look.els || {})) turnTo(tagged(n), set);
      const own = look.sheets && JSON.stringify(look.sheets) !== JSON.stringify(sheets) ? await styles(doc, base, get, look.sheets) : css; if (own !== css) main.textContent = own;
      cb = new Cascade(frame); cb.collect(); undo.reverse().forEach((f) => f()); if (own !== css) main.textContent = css;
    }
    const raw = new Map(), remake = new Map(), other = look?.base === 'dark' ? 'light' : 'dark';
    const c = new Cascade(frame); c.collect();
    const files = new Set(), used = new Set(), A = (el, k) => el.getAttribute(`imp-${k}`) || '';
    const link = (v) => { v = v.trim(); if (!v) return ''; if (/^(mailto|tel):[^\s"<>]+$/i.test(v)) return v; if (v.startsWith('#')) return /^#[\w-]*$/.test(v) ? v : ''; const u = absolute(v, base); if (!u) return ''; const p = pageFor(u); if (p) return clean(u) === clean(url) && new URL(u).hash ? new URL(u).hash : `page:${p}`; return u.startsWith('https://files.invalid') ? '' : u; };
    const media = (v) => { const u = absolute(v, base); if (u) files.add(u); return u; };
    const picture = (img) => { const set = (A(img, 'srcset') || img.getAttribute('data-srcset') || '').split(/,\s+/).map((x) => x.trim().split(/\s+/)).filter((x) => x[0]).sort((a, b) => parseFloat(b[1] || 0) - parseFloat(a[1] || 0)); const small = set.find((x) => /w$/.test(x[1] || '') && parseFloat(x[1]) <= 2600) || set[0]; const src = A(img, 'src'); return media((!src || src.startsWith('data:')) ? img.getAttribute('data-src') || small?.[0] || '' : small?.[0] || src); };
    const note = (m) => { for (const v of Object.values(m)) for (const x of String(v).matchAll(/url\("(https?:[^"]+)"\)/g)) files.add(x[1]); (m['animation-name'] || m.animation || '').split(/[\s,]+/).forEach((x) => c.frames.has(x) && used.add(x)); return m; };
    const drop0 = (m) => { for (const k of ['margin-top', 'margin-right', 'margin-bottom', 'margin-left']) if (/^0(px)?$/.test(m[k] || '')) delete m[k]; const sized = ['width', 'height', 'max-width', 'min-width', 'min-height', 'max-height', 'flex-basis', 'flex'].some((k) => m[k]), pads = Object.keys(m).some((k) => /^(padding|border)/.test(k)); if (m['box-sizing'] === 'border-box' || !sized || !pads) delete m['box-sizing']; if (m.display === 'inline' && m.position !== undefined && (m.left || m.right || !/absolute|fixed/.test(m.position))) delete m.display; return m; };
    // sizes Webby can't work out from the styles are taken from what the browser showed
    const sized = (el, d, turned) => {
      const [px, up, line, weight] = (el.getAttribute('data-imp-font') || '').split(' ').map(Number); if (!px || !up) return;
      const v = d['font-size'] || 'inherit', m = /^([\d.]+)(em|%)$/.exec(v), was = m ? m[1] * up * (m[2] === '%' ? 0.01 : 1) : /^(inherit|unset)$/.test(v) || /var\(/.test(v) ? up : 0;
      if (!was || Math.abs(was - px) <= 1) return;
      const r = (n) => Math.round(n * 100) / 100;
      d['font-size'] = px > 32 ? `clamp(${r(px * 0.6)}px, ${r(px / 14.4)}vw, ${r(px)}px)` : `${r(px)}px`;
      if (line) d['line-height'] = String(r(line / px)); if (weight && !turned) d['font-weight'] = String(weight);
    };
    const looks = (el, c0 = c) => {
      const d = { ...c0.of(el) }, out = {}, force = ['show', 'reveal', 'scroll'].some((k) => el.hasAttribute(`data-imp-${k}`)), shut = el.hasAttribute('data-imp-shut'), opens = shut || opened.has(el.getAttribute('data-imp-id'));
      const HIDE = ['opacity', 'transform', 'translate', 'visibility', 'filter', 'clip-path', 'transition', 'transition-property', 'transition-duration', 'transition-delay', 'transition-timing-function', 'will-change'], SHUT = [...HIDE, 'display', 'height', 'max-height', 'overflow', 'overflow-x', 'overflow-y', 'grid-template-rows', 'pointer-events'];
      const lift = (m) => { if (force) HIDE.forEach((k) => delete m[k]); if (shut) SHUT.forEach((k) => { if (k !== 'display' || m[k] === 'none') delete m[k]; }); };
      lift(d);
      sized(el, d, c0 === cb && c0.of(el)['font-weight'] !== c.of(el)['font-weight']);
      // scroll-reveal elements would stay invisible without their script
      const waiting = (m) => !sheets && m.opacity === '0' && (el.textContent.trim() || el.querySelector('img, svg')) && !/none/.test(m['pointer-events'] || '') && !['absolute', 'fixed'].includes(m.position) && m.visibility !== 'hidden';
      if (waiting(d)) ['opacity', 'transform', 'translate', 'visibility', 'filter'].forEach((k) => delete d[k]);
      out.desktop = drop0(note(tidy(d)));
      let above = { ...c0.of(el) }; lift(above);
      if (opens) { const as = out.desktop.display && out.desktop.display !== 'none' ? out.desktop.display : 'block'; opening.set(el, as); if (shut) out.desktop.display = 'none'; }
      for (const w of ['tablet', 'mobile']) { const m = { ...c0.of(el, w) }, diff = {}; lift(m); for (const [k, v] of Object.entries(m)) if (above[k] !== v) diff[k] = v; for (const k of Object.keys(above)) if (!(k in m)) diff[k] = 'initial'; if (waiting(m)) ['opacity', 'transform', 'visibility'].forEach((k) => delete diff[k]); if (Object.keys(diff).length) { const t = note(tidy(diff)); if (Object.keys(t).length) out[w] = t; } above = m; }
      for (const s of ['hover', 'focus', 'active']) { const m = tidy(c0.of(el, 'desktop', s)); if (Object.keys(m).length) out[`desktop:${s}`] = note(m); }
      return out;
    };
    const opened = new Set([...inner.body.querySelectorAll('[data-imp-opens], [data-imp-tab]')].flatMap((x) => (x.getAttribute('data-imp-opens') || x.getAttribute('data-imp-tab')).split(' '))), opening = new Map(), nodeOf = new Map(), hovers = new Set(c.over.flatMap((o) => o.to));
    const parts = (el, c0 = c) => ['before', 'after'].map((p) => { const m = c0.of(el, 'desktop', p); if (!m.content || /^(none|normal)$/.test(m.content)) return ''; return `&::${p} {\n${Object.entries(note({ content: m.content, ...tidy(m) })).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}`; }).filter(Boolean).join('\n');
    const attrs = (el) => { const o = {}; for (const a of el.attributes) if (KEEP.has(a.name) || /^aria-[a-z]+$/.test(a.name)) o[a.name] = a.value || true; if (/^[A-Za-z][\w-]*$/.test(el.id)) o.id = el.id; if (el.tagName === 'A') { const v = link(A(el, 'href')); if (v) o.href = v; if (el.getAttribute('target') === '_blank') o.target = '_blank'; } return o; };
    const flows = (el) => { const d = c.shown.get(el); return !d || (/^(inline|contents)$/.test(d.display) && !['absolute', 'fixed'].includes(d.position)); };
    const onlyLinks = (el) => el.children.length > 1 && [...el.childNodes].every((x) => (x.nodeType === 3 ? !/\w/.test(x.data) : x.nodeType !== 1 || ['a', 'button'].includes(x.localName)));
    const pre = (el) => !!c.shown.get(el)?.pre;
    const isWords = (el) => (el.textContent.trim() !== '' || (pre(el) && el.textContent !== '')) && !el.querySelector('[data-imp-opens], [data-imp-tab], [data-imp-id]') && !el.matches('[data-imp-slider], [data-imp-marquee]') && !onlyLinks(el) && [...el.querySelectorAll('*')].every((x) => INLINE.has(x.localName) && flows(x) && !c.values.desktop.get(x)?.before?.content && !c.values.desktop.get(x)?.after?.content);
    const STYLED = /^(color|padding|margin|border|font-|background-color|background-image|text-decoration|letter-spacing|text-transform|-webkit-text-fill-color|-webkit-background-clip|background-clip|white-space)/;
    const writing = (el, c0 = c) => [...el.childNodes].map((n) => {
      if (n.nodeType === 3) return esc(pre(el) ? n.data : n.data.replace(/\s+/g, ' ')).replace(/&quot;/g, '"');
      if (n.nodeType !== 1 || !INLINE.has(n.localName)) return '';
      if (['br', 'wbr'].includes(n.localName)) return `<${n.localName}>`;
      const st = Object.entries(tidy(c0.of(n))).filter(([k, v]) => STYLED.test(k) && !/url\(/.test(v)).map(([k, v]) => `${k}: ${v}`).join('; '), href = n.localName === 'a' ? link(A(n, 'href')) : '', body = writing(n, c0);
      if (n.localName === 'span' && !st) return body;
      return `<${n.localName}${href ? ` href="${esc(href)}"` : ''}${st ? ` style="${esc(st)}"` : ''}>${body}</${n.localName}>`;
    }).join('');
    let count = 0;
    const naming = (el, fallback) => el.getAttribute('aria-label')?.slice(0, 40) || (el.id && !/\d{3,}/.test(el.id) && words(el.id).slice(0, 30)) || NAMES[el.localName] || fallback;
    const make = (type, name, el, x = {}) => { const n = M.N(type, name, '', { tag: el.localName, attrs: attrs(el), ...x }), first = [...el.classList].find((k) => /^[a-z][\w-]{2,30}$/i.test(k)); n.styles = looks(el); if (cb) raw.set(el, structuredClone(n.styles)); nodeOf.set(el, n); const p = [parts(el), opening.has(el) ? `&.is-shown { display: ${opening.get(el)}; opacity: 1; visibility: visible; transform: none; height: auto; max-height: none; pointer-events: auto; }` : ''].filter(Boolean).join('\n'); if (p) n.css = p; const fx = (k) => { try { return JSON.parse(el.getAttribute(`data-imp-${k}`)); } catch { return null; } }; if (el.hasAttribute('data-imp-slider') && fx('slider')) { const o = fx('slider'); for (const w of Object.keys(n.styles)) for (const k of Object.keys(n.styles[w])) if (/^(display|flex|gap|column-gap|grid|align-|justify-|overflow|height|transition|will-change|cursor|touch-action)/.test(k)) delete n.styles[w][k]; n.styles.desktop.display = 'block'; n.styles.desktop.width = '100%'; n.fx.slider = { arrows: !!o.arrows, dots: !!o.dots, autoplay: +o.autoplay || 0 }; } if (el.hasAttribute('data-imp-marquee') && fx('marquee')) { const o = fx('marquee'); n.fx.marquee = { speed: +o.speed || 60, reverse: !!o.reverse }; } if (el.hasAttribute('data-imp-reveal') && !el.closest('[data-imp-slider]')) n.fx.reveal = { type: REVEALS.has(el.getAttribute('data-imp-reveal')) ? el.getAttribute('data-imp-reveal') : 'fade-up', duration: 800 }; if (el.hasAttribute('data-imp-scroll') && fx('scroll')) { const o = {}; for (const [k, v] of Object.entries(fx('scroll'))) if (['x', 'y', 'rotate', 'scale', 'opacity'].includes(k) && Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)) o[k] = v; if (Object.keys(o).length) n.fx.scroll = o; } if (/^(words|chars)$/.test(el.getAttribute('data-imp-text') || '') && M.isText(n)) n.fx.text = { effect: 'rise', by: el.getAttribute('data-imp-text'), stagger: el.getAttribute('data-imp-text') === 'chars' ? 25 : 45, duration: 900 }; if (first) n.cls = slug(first); count++; return n; };
    const turn = (el, depth) => {
      if (count > 4000 || depth > 60) return null;
      const t = el.localName;
      if (el.localName !== 'svg' && !opened.has(el.getAttribute('data-imp-id')) && !hovers.has(el) && Object.keys(WIDTHS).every((w) => c.of(el, w).display === 'none' && (!cb || cb.of(el, w).display === 'none'))) return null;
      if (t === 'svg' && cb) remake.set(el, () => { const v = look.svg?.[el.getAttribute('data-lk')]; if (!v) return cleanSvg(el, inner, cb); const s = inner.importNode(parse(v).querySelector('svg'), true); const from = [s, ...s.querySelectorAll('*')], to = [el, ...el.querySelectorAll('*')]; return from.length === to.length ? cleanSvg(s, inner, null) : ''; });
      if (t === 'svg') { const n = make('svg', 'Drawing', el, { tag: 'div', html: cleanSvg(el, inner, c) }); const w = el.getAttribute('width'), hh = el.getAttribute('height'); if (!n.styles.desktop.width && /^\d+(px)?$/.test(w || '')) n.styles.desktop.width = `${parseInt(w, 10)}px`; if (!n.styles.desktop.height && /^\d+(px)?$/.test(hh || '')) n.styles.desktop.height = `${parseInt(hh, 10)}px`; const size = /^(\d+) (\d+)$/.exec(el.getAttribute('data-imp-size') || ''); if (size && !n.styles.desktop.width) { n.styles.desktop.width = `${size[1]}px`; n.styles.desktop.height ||= `${size[2]}px`; } delete n.attrs.id; return n; }
      if (t === 'picture') { const img = el.querySelector('img'); return img ? turn(img, depth + 1) : null; }
      if (t === 'img') { const n = make('image', el.getAttribute('alt')?.slice(0, 40) || 'Image', el, { tag: undefined }); n.attrs.src = picture(el); n.attrs.alt = el.getAttribute('alt') || ''; for (const k of ['width', 'height']) if (/^\d+$/.test(el.getAttribute(k) || '') && !n.styles.desktop[k] && k === 'width') n.attrs[k] = el.getAttribute(k); delete n.tag; return n; }
      if (t === 'video') { const n = make('video', 'Video', el); delete n.tag; n.attrs.src = media(A(el, 'src') || (el.querySelector('source') ? A(el.querySelector('source'), 'src') : '')); if (A(el, 'poster')) n.attrs.poster = media(A(el, 'poster')); for (const k of ['autoplay', 'loop', 'muted', 'controls', 'playsinline']) if (el.hasAttribute(k)) n.attrs[k] = true; return n; }
      if (t === 'iframe') { const src = absolute(A(el, 'src') || el.getAttribute('data-src') || '', base); if (!src.startsWith('https://') || src.startsWith('https://files.invalid')) return null; const n = make('iframe', 'Page embed', el); delete n.tag; n.attrs.src = src; n.attrs.title ||= 'Embedded page'; for (const k of ['width', 'height']) if (/^\d+%?$/.test(el.getAttribute(k) || '') && !n.styles.desktop[k]) n.styles.desktop[k] = el.getAttribute(k).endsWith('%') ? el.getAttribute(k) : `${el.getAttribute(k)}px`; return n; }
      if (['input', 'textarea', 'select'].includes(t)) { if (el.getAttribute('type') === 'hidden') return null; const n = make('input', el.getAttribute('aria-label') || words(el.getAttribute('name') || '') || 'Field', el); for (const k of FIELD) if (el.hasAttribute(k)) n.attrs[k] = el.getAttribute(k) || true; if (n.attrs.type === 'image') n.attrs.type = 'submit'; if (['submit', 'button'].includes(n.attrs.type) && el.getAttribute('value')) n.attrs.value = el.getAttribute('value'); if (t === 'select') n.html = [...el.options].slice(0, 300).map((o) => `<option value="${esc(o.value)}">${esc(o.textContent.trim())}</option>`).join(''); return n; }
      if (!TAGS.has(t) && !INLINE.has(t)) {
        const n = make('box', words(t) || 'Box', el, { tag: 'div', children: kids(el, depth) }); if (!c.of(el).display) n.styles.desktop.display ||= 'inline'; return n;
      }
      if (isWords(el) && !['ul', 'ol', 'table', 'tr', 'tbody', 'thead', 'dl', 'form'].includes(t)) {
        const deco = c.of(el)['background-color'] || c.of(el)['border-top-width'], kind = /^h[1-6]$/.test(t) ? 'heading' : (t === 'button' || (t === 'a' && deco)) ? 'button' : 'text';
        const says = (k) => (pre(el) ? writing(el, k).replace(/\n$/, '') : writing(el, k).trim()); if (cb) remake.set(el, () => says(cb));
        const n = make(kind, kind === 'heading' ? 'Heading' : kind === 'button' ? el.textContent.trim().slice(0, 30) : t === 'a' ? 'Link' : 'Text', el, { html: pre(el) ? writing(el).replace(/\n$/, '') : writing(el).trim() });
        return n;
      }
      const n = make(t === 'form' ? 'form' : t === 'section' ? 'section' : 'box', naming(el, 'Box'), el, { children: [] });
      if (t === 'form') { const to = absolute(A(el, 'action'), base); if (to.startsWith('https://') && !to.startsWith('https://files.invalid')) { n.attrs.action = to; n.attrs.method = /post/i.test(el.getAttribute('method') || '') ? 'post' : 'get'; } }
      n.children = kids(el, depth);
      // the editor pads out empty boxes unless they have a height
      if (!n.children.length && !['height', 'min-height', 'aspect-ratio'].some((k) => n.styles.desktop[k])) n.styles.desktop['min-height'] = '0px';
      return n;
    };
    const beside = (x) => x && (x.nodeType === 3 ? !!x.data.trim() : /^inline/.test(c.shown.get(x)?.display || '') && x.localName !== 'br' && !['absolute', 'fixed'].includes(c.shown.get(x).position)), rowish = (el) => /flex|grid/.test(c.shown.get(el)?.display || '');
    const kids = (el, depth) => [...el.childNodes].map((x) => {
      if (x.nodeType === 1) return turn(x, depth + 1);
      if (x.nodeType === 3 && x.data && !x.data.trim() && !pre(el) && !rowish(el) && beside(x.previousSibling) && beside(x.nextSibling)) return M.N('text', 'Space', '', { tag: 'span', html: ' ' });
      if (x.nodeType !== 3 || (!x.data.trim() && !(pre(el) && /[^\n]/.test(x.data)))) return null;
      return M.N('text', 'Text', '', { tag: 'span', html: esc(pre(el) ? x.data : x.data.replace(/\s+/g, ' ')).replace(/&quot;/g, '"') });
    }).filter(Boolean);
    const sections = kids(inner.body, 0);
    const top = looks(inner.body), html = tidy(c.of(inner.documentElement));
    for (const k of ['background-color', 'background-image', 'color', 'font-family', 'font-size', 'line-height']) if (html[k] && !(inner.body && siteSets(c, inner.body, k))) top.desktop[k] = html[k];
    if (parseFloat(top.desktop['font-size']) === 0) delete top.desktop['font-size'];
    const ids = new Map(); nodeOf.forEach((n, el) => { const k = el.getAttribute('data-imp-id'); if (k) ids.set(k, n); });
    nodeOf.forEach((n, el) => {
      const tab = (el.getAttribute('data-imp-tab') || '').split(' ').map((k) => ids.get(k)).filter(Boolean), open = ids.get(el.getAttribute('data-imp-opens'));
      if (tab.length > 1) n.actions = tab.map((x, i) => ({ do: i ? 'hide' : 'show', target: x.id })); else if (open) n.actions = [{ do: 'toggle', target: open.id }];
      if (n.actions?.length && /^(page:|#)/.test(n.attrs.href || '')) delete n.attrs.href;
    });
    let sideCss = '';
    if (cb) {
      const block = (sel, m) => (Object.keys(m).length ? `${sel} {\n${Object.entries(m).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}` : ''), root = `:root[data-look="${other}"]`;
      const both = (A, B, into, tag = '') => {
        const css = [];
        for (const s of new Set([...Object.keys(A), ...Object.keys(B)])) {
          const a = A[s] || {}, b = B[s] || {}, rest = {};
          for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
            if (a[k] === b[k] || /^(transition|animation|will-change)/.test(k)) continue; const none = k === 'background-color' && s === 'desktop' ? 'transparent' : undefined, j = pairs.join(a[k] ?? none, b[k] ?? none);
            if (j && (into[s]?.[k] === a[k])) { (into[s] ||= {})[k] = j; continue; }
            const v = b[k] ?? (k === 'font-weight' && /^h[1-6]$/.test(tag) ? 'bold' : s === 'desktop' ? (INHERITS.test(k) ? 'inherit' : 'initial') : B.desktop?.[k] ?? 'initial'); if (!/url\(/.test(v)) rest[k] = v;
          }
          const [w, st] = s.split(':'), body = block(`${root} &${st ? `:${st}` : ''}`, rest); if (body) css.push(w === 'desktop' ? body : `@media (max-width: ${w === 'tablet' ? 991 : 599}px) {\n${body}\n}`);
        }
        return css;
      };
      nodeOf.forEach((n, el) => {
        const css = both(raw.get(el), looks(el, cb), n.styles, el.localName), pa = parts(el), pb = parts(el, cb); if (pa !== pb) css.push((pb || '&::before, &::after { content: none; }').replace(/&::/g, `${root} &::`));
        const again = remake.get(el)?.(); if (again && again !== n.html) { const j = pairs.join(n.html, again); if (j) n.html = j; }
        if (css.length) n.css = [n.css, ...css].filter(Boolean).join('\n');
      });
      for (const sw of inner.body.querySelectorAll('[data-lk-switch]')) {
        const n = nodeOf.get(sw); if (!n) continue;
        n.fx['look-toggle'] = {}; n.name = 'Light and dark switch'; delete n.actions; if (sw.localName === 'a') { delete n.attrs.href; n.tag = 'button'; } if (!sw.textContent.trim()) n.attrs['aria-label'] ||= 'Switch between light and dark'; if (!['button', 'a', 'summary'].includes(sw.localName)) { n.attrs.role = 'button'; n.attrs.tabindex = '0'; }
        const old = (look.lost || []).map(tagged).filter((x) => x && sw.contains(x)).map((x) => nodeOf.get(x)).filter(Boolean), home = [...nodeOf.values()].find((x) => x.children?.some((k) => old.includes(k)));
        if (home) (look.icons || []).forEach((v, i) => { const svg = parse(String(v)).querySelector('svg'); if (!svg || !old[i]) return; const x = structuredClone(old[i]); x.id = M.N('svg', 'x').id; x.html = cleanSvg(inner.importNode(svg, true), inner, null); x.styles.desktop.display = 'none'; x.css = `${root} & { display: block; }`; old[i].css = [old[i].css, `${root} & { display: none; }`].filter(Boolean).join('\n'); home.children.splice(home.children.indexOf(old[i]) + 1, 0, x); });
      }
      const topB = looks(inner.body, cb), htmlB = tidy(cb.of(inner.documentElement)); for (const k of ['background-color', 'background-image', 'color']) if (htmlB[k] && !siteSets(cb, inner.body, k)) topB.desktop[k] = htmlB[k];
      const left = both(structuredClone(top), topB, top); if (left.length) sideCss = left.join('\n').replace(/ &/g, ' body');
    }
    let over = '';
    for (const o of c.over) {
      const a = o.from.map((x) => nodeOf.get(x)).filter(Boolean), b = o.to.filter((x) => nodeOf.has(x)); if (!a.length || !b.length || !o.media.every((m) => c.media.get(m).desktop)) continue;
      const v = tidy(c.settleOne(b[0], o.css)); if (!Object.keys(v).length) continue;
      a.forEach((n) => { n.classes = [...new Set([...(n.classes || []), `on-${o.n}`])]; }); b.forEach((x) => { const n = nodeOf.get(x); n.classes = [...new Set([...(n.classes || []), `to-${o.n}`])]; });
      over += `.on-${o.n}:hover${o.by === ' ' ? ' ' : ` ${o.by} `}.to-${o.n} {\n${Object.entries(note(v)).map(([k, x]) => `  ${k}: ${x} !important;`).join('\n')}\n}\n`;
    }
    return { over, sections, body: top, files, faces: c.faces, css: [...[...used].map((k) => c.frames.get(k)), over, sideCss].join('\n').trim(), title, words: inner.body.textContent.replace(/\s+/g, ' ').trim().length, count };
  } finally { frame.remove(); }
}
const siteSets = (c, el, k) => (c.hits.get(el) || []).some((h) => h.from === 1 && read(h.css).some(([p]) => p === k));
