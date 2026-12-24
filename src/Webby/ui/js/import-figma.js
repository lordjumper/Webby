import { esc, slug } from './util.js';
import * as M from './model.js';
import { FONTS } from './generate.js';

export function figmaLink(text) {
  let u; try { u = new URL(text.trim()); } catch { return null; }
  const m = /^\/(?:file|design|proto)\/([A-Za-z0-9]{10,})(?:\/branch\/([A-Za-z0-9]{10,}))?/.exec(u.pathname);
  return u.protocol === 'https:' && /(^|\.)figma\.com$/.test(u.hostname) && m ? { key: m[2] || m[1], node: u.searchParams.get('node-id')?.replace(/-/g, ':') || null } : null;
}
export function framesIn(json) {
  const out = [], add = (n, page) => { if (['FRAME', 'COMPONENT', 'INSTANCE'].includes(n.type) && n.visible !== false && n.absoluteBoundingBox) out.push({ node: n, name: n.name, page, w: n.absoluteBoundingBox.width, h: n.absoluteBoundingBox.height }); else if (['SECTION', 'CANVAS', 'DOCUMENT'].includes(n.type)) (n.children || []).forEach((c) => add(c, n.type === 'CANVAS' ? n.name : page)); };
  if (json.document) add(json.document, '');
  Object.values(json.nodes || {}).forEach((x) => x?.document && add(x.document, ''));
  return out;
}

const r2 = (v) => Math.round(v * 100) / 100, px = (v) => `${r2(v)}px`;
const colour = (c, o = 1) => { const a = r2((c.a ?? 1) * o), h = [c.r, c.g, c.b].map((v) => Math.round(v * 255)); return a >= 1 ? `#${h.map((v) => v.toString(16).padStart(2, '0')).join('')}` : `rgb(${h.join(' ')} / ${a})`; };
const DRAWN = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'LINE', 'REGULAR_POLYGON']);
const seen = (n) => n.visible !== false && (n.opacity ?? 1) > 0;
const isDrawing = (n) => DRAWN.has(n.type) || (['GROUP', 'FRAME', 'INSTANCE', 'COMPONENT'].includes(n.type) && !!n.children?.length && !n.fills?.some((f) => f.type === 'IMAGE') && n.children.filter(seen).every((c) => isDrawing(c) || (['ELLIPSE', 'RECTANGLE'].includes(c.type) && !c.fills?.some((f) => f.type === 'IMAGE'))) && n.children.some((c) => isDrawing(c)));

function gradient(f) {
  const stops = f.gradientStops.map((s) => `${colour(s.color, f.opacity ?? 1)} ${r2(s.position * 100)}%`).join(', '), [a, b] = f.gradientHandlePositions || [];
  if (f.type === 'GRADIENT_RADIAL') return `radial-gradient(circle at ${a ? `${r2(a.x * 100)}% ${r2(a.y * 100)}%` : '50% 50%'}, ${stops})`;
  if (f.type === 'GRADIENT_ANGULAR') return `conic-gradient(${stops})`;
  return `linear-gradient(${a && b ? Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90) : 180}deg, ${stops})`;
}

export function convertFrames(frames) {
  const draw = new Map(), fills = new Map(), fonts = new Set(), want = (map, k, n) => map.set(k, [...(map.get(k) || []), n]);

  const paint = (n, node, s) => {
    const live = (n.fills || []).filter((f) => f.visible !== false), layers = [];
    live.forEach((f, i) => {
      if (f.type === 'SOLID') { if (i === 0) s['background-color'] = colour(f.color, f.opacity ?? 1); else layers.unshift(`linear-gradient(${colour(f.color, f.opacity ?? 1)}, ${colour(f.color, f.opacity ?? 1)})`); } else if (/^GRADIENT/.test(f.type)) layers.unshift(gradient(f));
      else if (f.type === 'IMAGE' && f.imageRef) { want(fills, f.imageRef, node); Object.assign(s, { 'background-size': f.scaleMode === 'FIT' ? 'contain' : 'cover', 'background-position': 'center', 'background-repeat': f.scaleMode === 'TILE' ? 'repeat' : 'no-repeat' }); }
    });
    if (layers.length) s['background-image'] = layers.join(', ');
  };
  const trim = (n, s) => {
    const line = (n.strokes || []).find((x) => x.visible !== false && x.type === 'SOLID');
    if (line && n.strokeWeight) { const w = n.individualStrokeWeights; s['border-style'] = n.strokeDashes ? 'dashed' : 'solid'; s['border-width'] = w ? [w.top, w.right, w.bottom, w.left].map(px).join(' ') : px(n.strokeWeight); s['border-color'] = colour(line.color, line.opacity ?? 1); }
    if (n.rectangleCornerRadii) s['border-radius'] = n.rectangleCornerRadii.map(px).join(' '); else if (n.cornerRadius) s['border-radius'] = px(n.cornerRadius); else if (n.type === 'ELLIPSE') s['border-radius'] = '50%';
    const fx = (n.effects || []).filter((e) => e.visible !== false), shade = fx.filter((e) => /SHADOW/.test(e.type)).map((e) => `${e.type === 'INNER_SHADOW' ? 'inset ' : ''}${px(e.offset?.x || 0)} ${px(e.offset?.y || 0)} ${px(e.radius || 0)}${e.spread ? ` ${px(e.spread)}` : ''} ${colour(e.color)}`);
    if (shade.length) s[n.type === 'TEXT' ? 'text-shadow' : 'box-shadow'] = shade.join(', ');
    const blur = fx.find((e) => e.type === 'LAYER_BLUR'), glass = fx.find((e) => e.type === 'BACKGROUND_BLUR');
    if (blur) s.filter = `blur(${px(blur.radius / 2)})`; if (glass) s['backdrop-filter'] = `blur(${px(glass.radius / 2)})`;
    if ((n.opacity ?? 1) < 1) s.opacity = String(r2(n.opacity));
    if (n.blendMode && !['PASS_THROUGH', 'NORMAL'].includes(n.blendMode)) s['mix-blend-mode'] = n.blendMode.toLowerCase().replace(/_/g, '-').replace('linear-burn', 'color-burn').replace('linear-dodge', 'plus-lighter');
    if (n.clipsContent) s.overflow = 'hidden';
    if (n.rotation && Math.abs(n.rotation) > 0.001) s.rotate = `${r2((-n.rotation * 180) / Math.PI)}deg`;
  };
  const type = (t, s = {}) => {
    if (t.fontFamily) { fonts.add(t.fontFamily); s['font-family'] = `"${t.fontFamily.replace(/["\\]/g, '')}", ${FONTS[t.fontFamily] || 'sans-serif'}`; }
    if (t.fontWeight) s['font-weight'] = String(t.fontWeight); if (t.fontSize) s['font-size'] = px(t.fontSize); if (t.italic) s['font-style'] = 'italic';
    if (t.lineHeightPx && t.fontSize) s['line-height'] = String(r2(t.lineHeightPx / t.fontSize)); if (t.letterSpacing) s['letter-spacing'] = t.fontSize ? `${Math.round((t.letterSpacing / t.fontSize) * 1000) / 1000}em` : px(t.letterSpacing);
    const cap = { UPPER: 'uppercase', LOWER: 'lowercase', TITLE: 'capitalize' }[t.textCase]; if (cap) s['text-transform'] = cap;
    const under = { UNDERLINE: 'underline', STRIKETHROUGH: 'line-through' }[t.textDecoration]; if (under) s['text-decoration'] = under;
    return s;
  };
  const ink = (list) => { const f = (list || []).find((x) => x.visible !== false && x.type === 'SOLID'); return f ? colour(f.color, f.opacity ?? 1) : ''; };
  const words = (n) => {
    const raw = n.characters || '', marks = n.characterStyleOverrides || [], table = n.styleOverrideTable || {}, runs = [];
    [...raw].reduce((i, ch) => { const k = marks[i] || 0; if (runs.at(-1)?.k === k) runs.at(-1).t += ch; else runs.push({ k, t: ch }); return i + ch.length; }, 0);
    return runs.map(({ k, t }) => {
      const body = esc(t).replace(/&quot;/g, '"').replace(/\r?\n|\u2028/g, '<br>'), o = k && table[k]; if (!o) return body;
      const s = type(o), c = ink(o.fills); if (c) s.color = c;
      return Object.keys(s).length ? `<span style="${esc(Object.entries(s).map(([p, v]) => `${p}: ${v}`).join('; '))}">${body}</span>` : body;
    }).join('');
  };

  const build = (n, up, depth) => {
    if (!seen(n) || !n.absoluteBoundingBox || depth > 40) return null;
    const b = n.absoluteBoundingBox, flow = up?.layoutMode && up.layoutMode !== 'NONE' && n.layoutPositioning !== 'ABSOLUTE', s = {}, phone = {}, name = n.name.slice(0, 40) || 'Layer';
    let node;
    if (isDrawing(n)) { node = M.N('image', name, '', { attrs: { src: '', alt: '' } }); want(draw, n.id, node); s.width = px(b.width); s.height = px(b.height); if ((n.opacity ?? 1) < 1) s.opacity = '1'; } else if (n.type === 'TEXT') {
      const big = (n.style?.fontSize || 16) >= 28; type(n.style || {}, s);
      node = M.N(big ? 'heading' : 'text', name, '', { html: words(n), ...(big ? { tag: (n.style.fontSize >= 44 ? 'h1' : 'h2') } : {}) });
      const c = ink(n.fills); if (c) s.color = c;
      const al = { CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'justify' }[n.style?.textAlignHorizontal]; if (al) s['text-align'] = al;
      if (n.style?.textAutoResize !== 'WIDTH_AND_HEIGHT') { s.width = px(b.width); s['max-width'] = '100%'; } else s['white-space'] = 'pre-wrap';
      if (big) phone['font-size'] = `clamp(28px, 9vw, ${px(n.style.fontSize)})`;
      trim(n, s);
    } else {
      node = M.N('box', name, '', { children: [] });
      paint(n, node, s); trim(n, s);
      if (n.layoutMode && n.layoutMode !== 'NONE') {
        s.display = 'flex'; if (n.layoutMode === 'VERTICAL') s['flex-direction'] = 'column'; if (n.layoutWrap === 'WRAP') s['flex-wrap'] = 'wrap';
        const at = { MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end', SPACE_BETWEEN: 'space-between', BASELINE: 'baseline' };
        s['align-items'] = at[n.counterAxisAlignItems || 'MIN']; if (n.primaryAxisAlignItems && n.primaryAxisAlignItems !== 'MIN') s['justify-content'] = at[n.primaryAxisAlignItems];
        if (n.itemSpacing) s.gap = px(n.itemSpacing);
        for (const k of ['Top', 'Right', 'Bottom', 'Left']) if (n[`padding${k}`]) { s[`padding-${k.toLowerCase()}`] = px(n[`padding${k}`]); if (n[`padding${k}`] > 32 && /Left|Right/.test(k)) phone[`padding-${k.toLowerCase()}`] = '20px'; }
        if (n.layoutMode === 'HORIZONTAL' && b.width > 420 && (n.children || []).length > 1) phone['flex-wrap'] = 'wrap';
        node.children = (n.children || []).map((c) => build(c, n, depth + 1)).filter(Boolean);
      } else if (n.children?.length) {
        node.free = true; s.position = 'relative';
        node.children = n.children.map((c) => build(c, n, depth + 1)).filter(Boolean);
        Object.assign(phone, { display: 'flex', 'flex-direction': 'column', gap: '16px', height: 'auto', width: '100%', 'min-height': '0' });
        node.children.sort((x, y) => (x._order ?? 0) - (y._order ?? 0));
      }
      const v = n.layoutSizingVertical; if (v !== 'HUG') { s[node.children.length && n.layoutMode && n.layoutMode !== 'NONE' ? 'min-height' : 'height'] = px(b.height); }
      if (n.layoutSizingHorizontal !== 'HUG') { s.width = px(b.width); s['max-width'] = '100%'; }
    }
    if (flow) {
      const row = up.layoutMode === 'HORIZONTAL';
      if (n.layoutSizingHorizontal === 'FILL' || (row ? n.layoutGrow === 1 : n.layoutAlign === 'STRETCH')) { delete s.width; if (row) { s.flex = '1 1 0'; s['min-width'] = '0'; if (up.absoluteBoundingBox.width > 420) phone.flex = '1 1 100%'; } else s.width = '100%'; } else if (row && s.width) s['flex-shrink'] = n.type === 'TEXT' ? '1' : '0';
      if (n.layoutSizingVertical === 'FILL' && row) { delete s.height; delete s['min-height']; s['align-self'] = 'stretch'; }
      if (row && s['flex-shrink'] === '0' && b.width > 330) Object.assign(phone, { width: '100%', 'flex-shrink': '1' });
    } else if (up) {
      const p = up.absoluteBoundingBox; Object.assign(s, { position: 'absolute', left: px(b.x - p.x), top: px(b.y - p.y), width: s.width || px(b.width) });
      Object.assign(phone, { position: 'relative', left: 'auto', top: 'auto', ...(isDrawing(n) ? {} : { width: '100%' }) });
      if (node.type === 'box' && !node.children.length && !(n.fills || []).some((f) => f.type === 'IMAGE')) phone.display = 'none';
    }
    Object.defineProperty(node, '_order', { value: b.y * 10 + b.x / 100, enumerable: false });
    node.styles.desktop = s; if (Object.keys(phone).length) node.styles.mobile = phone; node.cls = slug(name).slice(0, 30);
    if (node.free) delete node.styles.mobile?.position;
    return node;
  };

  const pages = frames.map((f) => {
    const n = f.node, box = n.absoluteBoundingBox, kids = (n.children || []).filter((c) => seen(c) && c.absoluteBoundingBox), bg = ink(n.fills);
    const stacked = [...kids].sort((a, b) => a.absoluteBoundingBox.y - b.absoluteBoundingBox.y);
    const neat = kids.length > 1 && stacked.every((c, i) => c.absoluteBoundingBox.width >= box.width * 0.9 && (!i || c.absoluteBoundingBox.y >= stacked[i - 1].absoluteBoundingBox.y + stacked[i - 1].absoluteBoundingBox.height - 2) && !isDrawing(c) && c.type !== 'TEXT');
    let sections;
    if (neat && (!n.layoutMode || n.layoutMode === 'NONE' || n.layoutMode === 'VERTICAL')) {
      sections = stacked.map((c, i) => { const s = build(c, null, 1), y = c.absoluteBoundingBox.y, before = i ? stacked[i - 1].absoluteBoundingBox.y + stacked[i - 1].absoluteBoundingBox.height : box.y, gap = Math.round(y - before); s.type = 'section'; s.tag = 'section'; wide(s, box.width); if (gap > 1) s.styles.desktop['margin-top'] = px(gap); return s; });
    } else { const s = build(n, null, 0); s.type = 'section'; s.tag = 'section'; wide(s, box.width); sections = [s]; }
    return { name: f.name, sections, bg };
  });
  return { pages, draw, fills, fonts };
}
function wide(s, w) {
  const d = s.styles.desktop; d.width = '100%'; delete d['max-width'];
  if (!s.free) { for (const k of ['left', 'right']) { const p = parseFloat(d[`padding-${k}`]); if (p >= 60) d[`padding-${k}`] = `max(24px, calc((100% - ${px(w - 2 * p)}) / 2))`; } return; }
  s.children.forEach((c) => { const x = parseFloat(c.styles.desktop.left), cw = parseFloat(c.styles.desktop.width); if (x <= 1 && cw >= w - 2) Object.assign(c.styles.desktop, { left: '0', width: '100%', 'max-width': 'none' }); else c.styles.desktop.left = `calc(50% ${x - w / 2 < 0 ? '-' : '+'} ${px(Math.abs(x - w / 2))})`; });
}
