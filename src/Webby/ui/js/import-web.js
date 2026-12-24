import { S, esc, slug } from './util.js';
import * as M from './model.js';
import { FONTS } from './generate.js';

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
export const clean = (u) => { try { const x = new URL(u); return (x.host + x.pathname).replace(/\/index\.html?$/i, '/').replace(/\/$/, '').toLowerCase(); } catch { return u; } };
export const nameFrom = (u) => { const s = decodeURIComponent(new URL(u).pathname).replace(/\/$/, '').split('/').pop().replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').trim(); return !s || s === 'index' ? 'Home' : s[0].toUpperCase() + s.slice(1); };

const cssUrls = (css, base) => css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/g, (_, a, b, c) => { const v = (a ?? b ?? c ?? '').trim(); if (v.startsWith('#')) return `url("${v}")`; if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(v) && v.length < 60000) return `url("${v.replace(/"/g, '%22')}")`; return `url("${absolute(v, base)}")`; });

async function styles(doc, base, get) {
  const list = [...doc.querySelectorAll('link[rel~=stylesheet i][href], style')].filter((x) => !/^print$/i.test(x.media || '')).map((x) => (x.tagName === 'STYLE' ? { css: x.textContent, base, media: x.media } : { href: absolute(x.getAttribute('href'), base), media: x.media }));
  const load = async (items, depth) => {
    const got = await get(items.filter((i) => i.href).map((i) => i.href));
    let out = '';
    for (const i of items) {
      const at = i.href || i.base; let css = i.css ?? got[i.href]?.text ?? '';
      const more = [];
      css = css.replace(/@charset[^;]*;/gi, '').replace(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?([^;]*);/gi, (_, u, m) => { const href = absolute(u, at); if (href && depth < 3) more.push({ href, media: m.replace(/layer(\([^)]*\))?|supports\([^)]*\)/g, '').trim() }); return ''; });
      const inner = more.length ? await load(more, depth + 1) : '';
      const text = `${inner}\n${cssUrls(css, at)}`;
      out += i.media && !/^(all|screen)$/i.test(i.media) ? `@media ${i.media} {\n${text}\n}\n` : `${text}\n`;
    }
    return out;
  };
  return load(list, 0);
}

const splitTop = (s, sep) => { const out = []; let d = 0, q = '', cur = ''; for (const c of s) { if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if ('(['.includes(c)) d++; else if (')]'.includes(c)) d--; if (c === sep && !d && !q) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out.map((x) => x.trim()).filter(Boolean); };
export function weight(sel) {
  let a = 0, b = 0, c = 0;
  sel = sel.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '').replace(/:(?:not|is|has|matches)\(((?:[^()]|\([^()]*\))*)\)/g, (_, x) => ` ${splitTop(x, ',').sort((p, q) => q.length - p.length)[0] || ''} `);
  sel = sel.replace(/\[[^\]]*\]/g, () => { b++; return ' '; }).replace(/#[\w-]+/g, () => { a++; return ' '; }).replace(/::[\w-]+/g, () => { c++; return ' '; }).replace(/\.[\w\\:/-]+/g, () => { b++; return ' '; }).replace(/:[\w-]+(\([^)]*\))?/g, () => { b++; return ' '; });
  c += (sel.match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return a * 1e6 + b * 1e3 + c;
}
function readSelector(sel) {
  let part = '', state = '';
  sel = sel.replace(/::?(before|after)$/i, (_, p) => { part = p.toLowerCase(); return ''; });
  if (/::/.test(sel)) return null;
  const last = /:(hover|focus-visible|focus-within|focus|active)$/.exec(sel);
  if (last) { if (last[1] === 'focus-within') return null; state = last[1] === 'focus-visible' ? 'focus' : last[1]; sel = sel.slice(0, last.index); }
  if (/:(hover|focus|active|visited|target)/.test(sel.replace(/:not\([^)]*\)/g, '')) || (part && state)) return null;
  return { find: sel.trim() ? (/[>+~\s]$/.test(sel) ? `${sel}*` : sel) : '*', part, state };
}

const probe = () => document.createElement('i').style;
const longhands = new Map();
function read(css) {
  let out = longhands.get(css);
  if (!out) { const s = probe(); s.cssText = css; out = []; for (const k of s) if (!k.startsWith('--')) out.push([k, s.getPropertyValue(k), s.getPropertyPriority(k) === 'important']); if (longhands.size > 20000) longhands.clear(); longhands.set(css, out); }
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

class Cascade {
  constructor(frame) { this.frame = frame; this.win = frame.contentWindow; this.doc = frame.contentDocument; this.hits = new Map(); this.frames = new Map(); this.faces = []; this.media = new Map(); this.values = {}; this.n = 0; }
  collect() {
    [...this.doc.styleSheets].forEach((s, i) => this.rules(s.cssRules, [], i ? 1 : 0));
    for (const [w, px] of Object.entries(WIDTHS)) {
      this.frame.style.width = `${px}px`; void this.doc.body.offsetWidth;
      for (const [text, on] of this.media) on[w] = this.win.matchMedia(text).matches;
      const rem = parseFloat(this.win.getComputedStyle(this.doc.documentElement).fontSize) || 16, all = (this.values[w] = new Map());
      const every = [this.doc.documentElement, this.doc.body, ...this.doc.body.querySelectorAll('*')];
      if (every.length > 6000) every.length = 6000;
      every.forEach((el) => all.set(el, this.settle(el, w, rem)));
      if (w === 'desktop') this.shown = new Map(every.map((el) => { const c = this.win.getComputedStyle(el); return [el, { display: c.display, position: c.position }]; }));
    }
  }
  rules(list, media, from) {
    for (const r of list) {
      const t = r.constructor.name;
      if (t === 'CSSStyleRule') this.style(r, media, from);
      else if (t === 'CSSMediaRule') { const m = r.media.mediaText; if (!/prefers-(color-scheme:\s*dark|reduced-motion:\s*reduce|contrast)|print/.test(m)) { this.media.set(m, {}); this.rules(r.cssRules, [...media, m], from); } } else if (t === 'CSSSupportsRule') { if (CSS.supports(r.conditionText)) this.rules(r.cssRules, media, from); } else if (t === 'CSSLayerBlockRule') this.rules(r.cssRules, media, from);
      else if (t === 'CSSKeyframesRule') this.frames.set(r.name, r.cssText); else if (t === 'CSSFontFaceRule') this.faces.push(r.style);
    }
  }
  style(r, media, from) {
    const css = r.style.cssText; if (!css) return;
    const at = this.n++;
    for (const sel of splitTop(r.selectorText, ',')) {
      const q = readSelector(sel); if (!q) continue;
      let els; try { els = this.doc.querySelectorAll(q.find); } catch { continue; }
      const w = weight(sel);
      els.forEach((el) => { if (!this.hits.has(el)) this.hits.set(el, []); this.hits.get(el).push({ from, w, at, css, media, when: q.state || q.part }); });
    }
  }
  settle(el, width, rem) {
    const list = (this.hits.get(el) || []).filter((h) => h.media.every((m) => this.media.get(m)[width])).sort((a, b) => a.from - b.from || a.w - b.w || a.at - b.at), out = {};
    const cs = list.some((h) => h.css.includes('var(')) ? this.win.getComputedStyle(el) : null;
    const flat = (css) => {
      for (let i = 0; i < 6 && css.includes('var('); i++) css = css.replace(/var\(\s*(--[\w-]+)\s*(?:,((?:[^()]|\((?:[^()]|\([^()]*\))*\))*))?\)/g, (_, k, or) => (cs?.getPropertyValue(k).trim() || (or ?? '').trim() || 'unset'));
      return rem === 16 ? css : css.replace(/(?<![\w-])(-?\d*\.?\d+)rem\b/g, (_, n) => `${+(n * rem).toFixed(2)}px`);
    };
    const apply = (css, into, loud) => { for (const [k, v, imp] of read(flat(css))) { if (imp && !loud) into.big[k] = v; else into.all[k] = v; } };
    for (const h of list) { const o = (out[h.when] ||= { all: {}, big: {} }); apply(h.css, o); }
    const inline = el.getAttribute('style'); if (inline) apply(inline, (out[''] ||= { all: {}, big: {} }));
    return Object.fromEntries(Object.entries(out).map(([k, o]) => [k, { ...o.all, ...o.big }]));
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

export async function convert({ url, doc, get, pageFor }) {
  const title = doc.title || '';
  const base = baseOf(doc, url), css = await styles(doc, base, get), frame = await sealed();
  try {
    const inner = frame.contentDocument, sheet = (t) => { const s = inner.createElement('style'); s.textContent = t; inner.head.append(s); };
    doc.querySelectorAll(DROP).forEach((x) => x.remove());
    for (const x of [doc.documentElement, doc.body, ...doc.body.querySelectorAll('*')]) [...x.attributes].forEach((a) => { if (/^on|^autofocus$/i.test(a.name)) x.removeAttribute(a.name); else if (['src', 'srcset', 'href', 'poster', 'data', 'action', 'xlink:href'].includes(a.name) && !(x.namespaceURI?.endsWith('svg') && a.value.startsWith('#'))) { x.setAttribute(`imp-${a.name.replace(':', '-')}`, a.value); x.removeAttribute(a.name); } });
    const put = (to, from) => [...from.attributes].forEach((a) => { try { to.setAttribute(a.name, a.value); } catch { } });
    put(inner.documentElement, doc.documentElement); put(inner.body, doc.body);
    inner.body.append(...[...doc.body.childNodes].map((n) => inner.importNode(n, true)));
    // sheet 0 = browser defaults, sheet 1 = site
    sheet(BROWSER); sheet(css);
    const c = new Cascade(frame); c.collect();
    const files = new Set(), used = new Set(), A = (el, k) => el.getAttribute(`imp-${k}`) || '';
    const link = (v) => { v = v.trim(); if (!v) return ''; if (/^(mailto|tel):[^\s"<>]+$/i.test(v)) return v; if (v.startsWith('#')) return /^#[\w-]*$/.test(v) ? v : ''; const u = absolute(v, base); if (!u) return ''; const p = pageFor(u); if (p) return clean(u) === clean(url) && new URL(u).hash ? new URL(u).hash : `page:${p}`; return u.startsWith('https://files.invalid') ? '' : u; };
    const media = (v) => { const u = absolute(v, base); if (u) files.add(u); return u; };
    const picture = (img) => { const set = (A(img, 'srcset') || img.getAttribute('data-srcset') || '').split(/,\s+/).map((x) => x.trim().split(/\s+/)).filter((x) => x[0]).sort((a, b) => parseFloat(b[1] || 0) - parseFloat(a[1] || 0)); const small = set.find((x) => /w$/.test(x[1] || '') && parseFloat(x[1]) <= 2600) || set[0]; const src = A(img, 'src'); return media((!src || src.startsWith('data:')) ? img.getAttribute('data-src') || small?.[0] || '' : small?.[0] || src); };
    const note = (m) => { for (const v of Object.values(m)) for (const x of String(v).matchAll(/url\("(https?:[^"]+)"\)/g)) files.add(x[1]); (m['animation-name'] || m.animation || '').split(/[\s,]+/).forEach((x) => c.frames.has(x) && used.add(x)); return m; };
    const drop0 = (m) => { for (const k of ['margin-top', 'margin-right', 'margin-bottom', 'margin-left']) if (/^0(px)?$/.test(m[k] || '')) delete m[k]; const sized = ['width', 'height', 'max-width', 'min-width', 'min-height', 'max-height', 'flex-basis', 'flex'].some((k) => m[k]), pads = Object.keys(m).some((k) => /^(padding|border)/.test(k)); if (m['box-sizing'] === 'border-box' || !sized || !pads) delete m['box-sizing']; if (m.display === 'inline' && m.position !== undefined) delete m.display; return m; };
    const looks = (el) => {
      const d = { ...c.of(el) }, out = {};
      // scroll-reveal elements would stay invisible without their script
      const waiting = (m) => m.opacity === '0' && (el.textContent.trim() || el.querySelector('img, svg')) && !/none/.test(m['pointer-events'] || '') && !['absolute', 'fixed'].includes(m.position) && m.visibility !== 'hidden';
      if (waiting(d)) ['opacity', 'transform', 'translate', 'visibility', 'filter'].forEach((k) => delete d[k]);
      out.desktop = drop0(note(tidy(d)));
      let above = c.of(el);
      for (const w of ['tablet', 'mobile']) { const m = c.of(el, w), diff = {}; for (const [k, v] of Object.entries(m)) if (above[k] !== v) diff[k] = v; for (const k of Object.keys(above)) if (!(k in m)) diff[k] = 'initial'; if (waiting(m)) ['opacity', 'transform', 'visibility'].forEach((k) => delete diff[k]); if (Object.keys(diff).length) { const t = note(tidy(diff)); if (Object.keys(t).length) out[w] = t; } above = m; }
      for (const s of ['hover', 'focus', 'active']) { const m = tidy(c.of(el, 'desktop', s)); if (Object.keys(m).length) out[`desktop:${s}`] = note(m); }
      return out;
    };
    const parts = (el) => ['before', 'after'].map((p) => { const m = c.of(el, 'desktop', p); if (!m.content || /^(none|normal)$/.test(m.content)) return ''; return `&::${p} {\n${Object.entries(note({ content: m.content, ...tidy(m) })).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}`; }).filter(Boolean).join('\n');
    const attrs = (el) => { const o = {}; for (const a of el.attributes) if (KEEP.has(a.name) || /^aria-[a-z]+$/.test(a.name)) o[a.name] = a.value || true; if (/^[A-Za-z][\w-]*$/.test(el.id)) o.id = el.id; if (el.tagName === 'A') { const v = link(A(el, 'href')); if (v) o.href = v; if (el.getAttribute('target') === '_blank') o.target = '_blank'; } return o; };
    const flows = (el) => { const d = c.shown.get(el); return !d || (/^(inline|contents)$/.test(d.display) && !['absolute', 'fixed'].includes(d.position)); };
    const onlyLinks = (el) => el.children.length > 1 && [...el.childNodes].every((x) => (x.nodeType === 3 ? !/\w/.test(x.data) : x.nodeType !== 1 || ['a', 'button'].includes(x.localName)));
    const isWords = (el) => el.textContent.trim() !== '' && !onlyLinks(el) && [...el.querySelectorAll('*')].every((x) => INLINE.has(x.localName) && flows(x) && !c.values.desktop.get(x)?.before?.content && !c.values.desktop.get(x)?.after?.content);
    const STYLED = /^(color|padding|margin|border|font-|background-color|background-image|text-decoration|letter-spacing|text-transform|-webkit-text-fill-color|-webkit-background-clip|background-clip|white-space)/;
    const writing = (el) => [...el.childNodes].map((n) => {
      if (n.nodeType === 3) return esc(n.data.replace(/\s+/g, ' ')).replace(/&quot;/g, '"');
      if (n.nodeType !== 1 || !INLINE.has(n.localName)) return '';
      if (['br', 'wbr'].includes(n.localName)) return `<${n.localName}>`;
      const st = Object.entries(tidy(c.of(n))).filter(([k, v]) => STYLED.test(k) && !/url\(/.test(v)).map(([k, v]) => `${k}: ${v}`).join('; '), href = n.localName === 'a' ? link(A(n, 'href')) : '', body = writing(n);
      if (n.localName === 'span' && !st) return body;
      return `<${n.localName}${href ? ` href="${esc(href)}"` : ''}${st ? ` style="${esc(st)}"` : ''}>${body}</${n.localName}>`;
    }).join('');
    let count = 0;
    const naming = (el, fallback) => el.getAttribute('aria-label')?.slice(0, 40) || (el.id && !/\d{3,}/.test(el.id) && words(el.id).slice(0, 30)) || NAMES[el.localName] || fallback;
    const make = (type, name, el, x = {}) => { const n = M.N(type, name, '', { tag: el.localName, attrs: attrs(el), ...x }), first = [...el.classList].find((k) => /^[a-z][\w-]{2,30}$/i.test(k)); n.styles = looks(el); const p = parts(el); if (p) n.css = p; if (first) n.cls = slug(first); count++; return n; };
    const turn = (el, depth) => {
      if (count > 4000 || depth > 60) return null;
      const t = el.localName;
      if (t === 'svg') { const n = make('svg', 'Drawing', el, { tag: 'div', html: cleanSvg(el, inner, c) }); const w = el.getAttribute('width'), hh = el.getAttribute('height'); if (!n.styles.desktop.width && /^\d+(px)?$/.test(w || '')) n.styles.desktop.width = `${parseInt(w, 10)}px`; if (!n.styles.desktop.height && /^\d+(px)?$/.test(hh || '')) n.styles.desktop.height = `${parseInt(hh, 10)}px`; delete n.attrs.id; return n; }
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
        const n = make(kind, kind === 'heading' ? 'Heading' : kind === 'button' ? el.textContent.trim().slice(0, 30) : t === 'a' ? 'Link' : 'Text', el, { html: writing(el).trim() });
        return n;
      }
      const n = make(t === 'form' ? 'form' : t === 'section' ? 'section' : 'box', naming(el, 'Box'), el, { children: [] });
      if (t === 'form') { const to = absolute(A(el, 'action'), base); if (to.startsWith('https://') && !to.startsWith('https://files.invalid')) { n.attrs.action = to; n.attrs.method = /post/i.test(el.getAttribute('method') || '') ? 'post' : 'get'; } }
      n.children = kids(el, depth);
      return n;
    };
    const kids = (el, depth) => [...el.childNodes].map((x) => {
      if (x.nodeType === 1) return turn(x, depth + 1);
      if (x.nodeType !== 3 || !x.data.trim()) return null;
      return M.N('text', 'Text', '', { tag: 'span', html: esc(x.data.replace(/\s+/g, ' ')).replace(/&quot;/g, '"') });
    }).filter(Boolean);
    const sections = kids(inner.body, 0);
    const top = looks(inner.body), html = tidy(c.of(inner.documentElement));
    for (const k of ['background-color', 'background-image', 'color', 'font-family', 'font-size', 'line-height']) if (html[k] && !(inner.body && siteSets(c, inner.body, k))) top.desktop[k] = html[k];
    if (parseFloat(top.desktop['font-size']) === 0) delete top.desktop['font-size'];
    return { sections, body: top, files, faces: c.faces, css: [...used].map((k) => c.frames.get(k)).join('\n'), title, words: inner.body.textContent.replace(/\s+/g, ' ').trim().length, count };
  } finally { frame.remove(); }
}
const siteSets = (c, el, k) => (c.hits.get(el) || []).some((h) => h.from === 1 && read(h.css).some(([p]) => p === k));
