import { h, icon, parseUnit, iconNames, iconBody, clone } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import * as C from './components.js';
import { FONTS, STATES, BREAKPOINTS, EASINGS } from './generate.js';
import { computed, playOnce, elOf, editText, alignTo, stickTo, sideNow, moveTo, spotOf } from './canvas.js';
import { num, seg, select, toggle, range, text, color, gradient, parseGradient, parseColor, fontPicker, row, cols, iconBtn, popover, closePopover, menu, toast, confirmBox } from './controls.js';
import { pickAsset, importAssets } from './left.js';
import { openCode } from './code.js';
import { editLive } from './live.js';
import { PROJECT_URL } from './host.js';
import { fileName, LANGUAGES, SAID, langName, isLang, langsOf, translate, checkRedirects } from './output.js';
import { translateDialog } from './screens.js';
import { dataOf, allTables, signIns, SIGNINS, usesServer } from './integrations.js';
import { fieldsFor, recordCard, authFields } from './elements.js';
import { gallery } from './presets.js';
import { doesTab } from './does.js';
import { screenMenu, screensFor } from './page-screens.js';
import { SHAPES, kindOf, setShape, shapeStyles } from './shapes.js';
const { state, primary, root, setStyle, setStyles, cascaded, ownStyle } = st;

let host, tab = 'design', collapsed = { more: true }, dirty = false;
// settings most people never need wait behind More, unless they're in use
let every = false; const opened = {}, has = (...l) => l.some((p) => cascaded(primary(), p));
export const showEvery = (v) => { every = !!v; if (host && state.project) draw(); };
function more(key, ...items) {
  items = items.filter((x) => x && x[2]); const rest = items.filter((x) => !x[0]), all = every || opened[key];
  return [items.filter((x) => all || x[0]).map((x) => x[2]), rest.length && !every ? h('button', { class: 'morebtn', 'aria-expanded': String(!!all), title: all ? 'Show fewer settings' : `Show ${rest.map((x) => x[1]).join(', ')}`, onclick: () => { opened[key] = !all; draw(); } }, icon(all ? 'chevron-up' : 'chevron-down', 13), h('span', {}, all ? 'Less' : 'More'), all ? null : h('small', {}, rest.map((x) => x[1]).join(', '))) : null];
}
// every setting there is for what's selected, for the search box
export function settingsIndex() {
  const keep = [every, collapsed, tab], n = primary(), isRoot = n === root(), out = [], had = new Set(); every = true; collapsed = {};
  try {
    for (const [k, f] of [['design', design], ['motion', motion], ['does', does], ['settings', settings]]) for (const sec of h('div', {}, f(n, isRoot)).querySelectorAll('.sec')) {
      const title = sec.querySelector('.sec-t').textContent, add = (label, prop = '') => { const id = `${k}|${title}|${label}`; if (label && /[a-z]/i.test(label) && !had.has(id)) { had.add(id); out.push({ tab: k, sec: sec.dataset.k, title, label, prop }); } }; add(title);
      sec.querySelectorAll('.lb, .grip').forEach((x) => add(x.textContent, (x.title || '').split(/[:(\n]/)[0].trim()));
    }
  } finally { [every, collapsed, tab] = keep; }
  return out;
}
export function goSetting({ tab: t, sec, label = '' }) {
  tab = t; collapsed[sec] = false; opened[sec] = true; draw(); const box = host.querySelector(`.sec[data-k="${sec}"]`); if (!box) return;
  const at = [...box.querySelectorAll('.lb, .grip')].find((x) => x.textContent === label), el = at?.closest('.row, .numbox') || box; el.scrollIntoView({ block: 'center' }); el.classList.add('found'); setTimeout(() => el.classList.remove('found'), 1600); if (at) (el.querySelector('input:not([type=range]), select') || el.querySelector('button:not(.lb), input'))?.focus({ preventScroll: true });
}
export function initInspector(el) {
  host = el;
  st.on('doc', queue); st.on('sel', () => { dirty = true; draw(); }); st.on('assets', queue); st.on('timeline', queue);
  host.addEventListener('focusout', () => setTimeout(() => { if (dirty) queue(); }));
}
let q = 0;
function queue() {
  dirty = true;
  if (q) return;
  q = requestAnimationFrame(() => { q = 0; const a = document.activeElement; if (host.contains(a) && a.matches('input:not([type=range]), textarea') && !document.querySelector('.drag-shield')) return; if (a?.type === 'range' && host.contains(a) && a.matches(':active')) return; draw(); });
}
export const showTab = (t) => { tab = t; draw(); };

function section(key, title, body, extra) {
  const shut = collapsed[key];
  return h('section', { class: `sec ${shut ? 'shut' : ''}`, 'data-k': key }, h('header', {}, h('button', { class: 'sec-t', 'aria-expanded': String(!shut), onclick: () => { collapsed[key] = !shut; draw(); } }, title), extra), shut ? null : h('div', { class: 'sec-b' }, body));
}
const ph = (p) => { const v = cascaded(primary(), p) || computed(primary().id, p); return v.length > 26 ? '' : v.replace(/^(-?\d+\.\d+)(px)$/, (_, n, u) => `${Math.round(n * 10) / 10}${u}`); };
function prop(label, p, ctl) {
  const own = ownStyle(primary(), p), keyed = state.timeline.open && st.activeAnim()?.tracks[p];
  return h('div', { class: 'row' }, h('button', { class: `lb ${own ? 'set' : ''} ${keyed ? 'keyed' : ''}`, title: own ? `${p}: ${own}\nClick to reset` : p, onclick: () => own && setStyle(p, '') }, label), h('div', { class: 'ct' }, ctl));
}
const N = (label, p, x = {}) => num({ label, title: p, value: ownStyle(primary(), p), ph: ph(p), set: (v) => setStyle(p, v), ...x });
const SEL = (p, options) => select({ value: ownStyle(primary(), p), ph: options.find((o) => (o[0] ?? o) === ph(p))?.[1] || ph(p) || 'Default', options, set: (v) => setStyle(p, v) });
const SEG = (p, options) => seg({ value: ownStyle(primary(), p) || ph(p), options, set: (v) => setStyle(p, v) });
const COL = (p) => color({ value: ownStyle(primary(), p), ph: ph(p), set: (v) => setStyle(p, v) });

function draw() {
  if (!host || !state.project) return;
  dirty = false;
  const top = host.querySelector('.insp-body')?.scrollTop || 0;
  const n = primary(), isRoot = n === root(), T = M.TYPES[n.type];
  const states = h('div', { class: 'statebar' }, select({ value: state.st, options: Object.entries(STATES), set: st.setSt }), state.bp !== 'desktop' ? h('span', { class: 'bpnote' }, `Editing ${BREAKPOINTS[state.bp].label.toLowerCase()} only`) : null);
  const body = { design, motion, does, settings }[tab](n, isRoot);
  host.replaceChildren(
    h('div', { class: 'insp-head' }, icon(T.icon, 16), h('strong', {}, state.sel.length > 1 ? `${state.sel.length} elements` : n.name), tab === 'design' ? states : null),
    h('nav', { class: 'tabs' }, [['design', 'Design'], ['motion', 'Motion'], ['does', 'Actions'], ['settings', 'Settings']].map(([k, l]) => h('button', { class: tab === k ? 'on' : '', onclick: () => showTab(k) }, l))),
    h('div', { class: 'insp-body' }, body));
  host.querySelector('.insp-body').scrollTop = top;
}

function design(n, isRoot) {
  const cont = M.isContainer(n), txt = M.isText(n), p = isRoot ? null : M.parentOf(root(), n.id);
  const pos = ph('position'), loose = ['absolute', 'fixed'].includes(pos);
  return [
    n === st.root() && n.children.some((x) => x.live?.only) && section('t', 'Moving background', [h('button', { class: 'btn small', onclick: () => editLive(n.children.find((x) => x.live?.only)) }, icon('sparkles', 14), 'Edit the effect')]),
    n.type === 'live' && section('t', 'Copied page', [h('button', { class: 'btn small', onclick: () => editLive(n) }, icon('pencil', 14), n.live.only ? 'Edit the effect' : 'Edit the page'), h('p', { class: 'hint' }, n.live.only ? 'This runs the original site’s own drawing. You can change its colours, size, amount and speed.' : 'Change its 3D, colours, layout, words, pictures and code. The page runs in a sealed frame: it can’t see the rest of your site or reach the internet, so its forms don’t send.')]),
    shapeable(n) && n.type === 'box' ? shapeSec(n) : null,
    cont && layoutSec(n),
    isRoot ? null : section('size', 'Size', [
      cols(N('W', 'width'), N('H', 'height')), ['image', 'video'].includes(n.type) ? prop('Fit', 'object-fit', SEL('object-fit', [['cover', 'Fill and crop'], ['contain', 'Show all'], ['fill', 'Stretch']])) : null,
      ...more('size', [has('min-width', 'max-width', 'min-height', 'max-height'), 'smallest and largest', [cols(N('Min W', 'min-width'), N('Max W', 'max-width')), cols(N('Min H', 'min-height'), N('Max H', 'max-height'))]],
      [has('aspect-ratio'), 'ratio', prop('Ratio', 'aspect-ratio', SEL('aspect-ratio', [['auto', 'Auto'], ['1 / 1', 'Square'], ['4 / 3', '4 : 3'], ['3 / 2', '3 : 2'], ['16 / 9', '16 : 9'], ['4 / 5', '4 : 5'], ['9 / 16', '9 : 16']]))],
      cont && [has('overflow'), 'overflow', prop('Overflow', 'overflow', SEL('overflow', [['visible', 'Visible'], ['hidden', 'Clip'], ['auto', 'Scroll']]))]),
    ]),
    isRoot ? null : section('pos', 'Position', [
      ...more('pos', [['sticky', 'fixed'].includes(cascaded(n, 'position')), 'place', prop('Place', 'position', SEL('position', [['static', 'In the flow'], ['relative', 'In flow, can offset'], ['absolute', 'Free (layered)'], ['sticky', 'Sticky'], ['fixed', 'Fixed to screen']]))],
      [true, '', n.live ? null : lineUp(n, p, loose)],
      loose && [true, '', row('Stays with', seg({ value: sideNow(n), off: false, options: [['left', null, 'Left'], ['centre', null, 'Centre'], ['right', null, 'Right']], set: stickTo }))],
      pos !== 'static' && [loose || has('left', 'top'), 'offset', cols(loose && /50%|vw|auto|^$/.test(cascaded(n, 'left')) && elOf(n.id) ? num({ label: 'L', title: 'left', value: `${Math.round(spotOf(n).x)}px`, set: (v) => (/^-?[\d.]+px$|^0$/.test(v) ? moveTo(n, parseFloat(v)) : setStyle('left', v)) }) : N('L', 'left'), N('T', 'top'))],
      pos !== 'static' && [has('right', 'bottom'), 'right and bottom', cols(N('R', 'right'), N('B', 'bottom'))], pos !== 'static' && [loose || has('z-index'), 'layer', cols(N('Layer', 'z-index', { unit: '' }), h('div', { class: 'seg' }, [['back', 'send-to-back', 'Send to back'], ['down', 'arrow-down', 'Send backward'], ['up', 'arrow-up', 'Bring forward'], ['front', 'bring-to-front', 'Bring to front']].map(([k, i, t]) => h('button', { title: t, 'aria-label': t, onclick: () => st.arrange(k) }, icon(i, 15)))))],
      p && /grid/.test(computed(p.id, 'display')) && [has('grid-column', 'grid-row'), 'columns and rows', cols(N('Cols', 'grid-column', { unit: '' }), N('Rows', 'grid-row', { unit: '' }))],
      p && /flex/.test(computed(p.id, 'display')) && [has('flex-grow', 'flex-shrink'), 'grow and shrink', cols(N('Grow', 'flex-grow', { unit: '' }), N('Shrink', 'flex-shrink', { unit: '' }))]),
    ]),
    section('space', 'Spacing', spacing()),
    (txt || cont || n.type === 'input') && section('type', 'Text', [
      prop('Font', 'font-family', fontPicker({ value: ownStyle(n, 'font-family'), ph: ph('font-family'), fonts: Object.keys(FONTS), set: (v) => setStyle('font-family', v) })),
      cols(N('Size', 'font-size'), SEL('font-weight', [['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold'], ['800', 'Extra bold'], ['900', 'Black']])),
      prop('Colour', 'color', COL('color')),
      prop('Align', 'text-align', SEG('text-align', [['left', 'text-align-start', 'Left'], ['center', 'text-align-center', 'Centre'], ['right', 'text-align-end', 'Right'], ['justify', 'text-align-justify', 'Justify']])),
      ...more('type', [has('line-height', 'letter-spacing'), 'line height and letter spacing', cols(N('Line', 'line-height', { unit: '', step: 0.05 }), N('Track', 'letter-spacing', { unit: 'em', step: 0.01 }))],
      [has('font-style', 'text-decoration', 'text-transform'), 'italic and underline', prop('Style', 'font-style', h('div', { class: 'seg' }, [['font-style', 'italic', 'normal', 'italic', 'Italic'], ['text-decoration', 'underline', 'none', 'underline', 'Underline'], ['text-decoration', 'line-through', 'none', 'strikethrough', 'Strikethrough'], ['text-transform', 'uppercase', 'none', 'case-upper', 'Capitals']].map(([pr, on, , ic, t]) => { const is = cascaded(n, pr) === on; return h('button', { class: is ? 'on' : '', title: t, 'aria-label': t, onclick: () => setStyle(pr, is ? '' : on) }, icon(ic, 15)); })))],
      txt && [cascaded(n, 'background-clip') === 'text', 'gradient text', fillText(n)]),
    ]),
    section('fill', 'Fill', fill(n)),
    shapeable(n) && n.type !== 'box' ? shapeSec(n) : null,
    section('border', 'Border', [
      cols(N('Round', 'border-radius', { min: 0 }), N('Width', 'border-width', { min: 0, set: (v) => setStyles({ 'border-width': v, ...(v && !cascaded(n, 'border-style') ? { 'border-style': 'solid' } : {}), ...(v && !cascaded(n, 'border-color') ? { 'border-color': 'var(--line)' } : {}) }) })),
      cascaded(n, 'border-width') ? [prop('Style', 'border-style', SEL('border-style', [['none', 'None'], ['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['double', 'Double']])), prop('Colour', 'border-color', COL('border-color'))] : null,
    ]),
    section('fx', 'Effects', [
      row('Opacity', range({ value: parseFloat(cascaded(n, 'opacity') || 1), set: (v) => setStyle('opacity', v === 1 ? '' : String(v)) })),
      prop('Shadow', 'box-shadow', SEL('box-shadow', [['none', 'None'], ['0 1px 2px rgb(0 0 0 / .08), 0 4px 12px rgb(0 0 0 / .06)', 'Soft'], ['0 8px 30px rgb(0 0 0 / .14)', 'Lifted'], ['0 30px 80px rgb(0 0 0 / .3)', 'Floating'], ['6px 6px 0 var(--ink)', 'Hard'], ['0 0 60px var(--accent)', 'Glow'], ['inset 0 2px 8px rgb(0 0 0 / .2)', 'Inset']])),
      ownStyle(n, 'box-shadow') ? row('', text({ value: ownStyle(n, 'box-shadow'), mono: true, set: (v) => setStyle('box-shadow', v) })) : null,
      n.type === 'live' || isRoot ? null : glassRows(n),
      ...more('fx', [has('filter'), 'colour and blur', [cols(fnNum('Blur', 'filter', 'blur', 'px'), fnNum('Hue', 'filter', 'hue-rotate', 'deg', 5)),
      cols(fnNum('Bright', 'filter', 'brightness', '', 0.05), fnNum('Vivid', 'filter', 'saturate', '', 0.05)),
      cols(fnNum('Grey', 'filter', 'grayscale', '', 0.05), fnNum('Contrast', 'filter', 'contrast', '', 0.05))]],
      [has('mix-blend-mode'), 'blend', prop('Blend', 'mix-blend-mode', SEL('mix-blend-mode', ['normal', 'multiply', 'screen', 'overlay', 'difference', 'exclusion', 'darken', 'lighten', 'color-dodge', 'color-burn', 'soft-light', 'hard-light', 'luminosity', 'color'].map((b) => [b, SAY(b)])))],
      [has('clip-path') && !n.shape, 'mask', prop('Mask', 'clip-path', SEL('clip-path', [['none', 'None'], ['circle(50%)', 'Circle'], ['polygon(50% 0, 100% 100%, 0 100%)', 'Triangle'], ['polygon(50% 0, 100% 50%, 50% 100%, 0 50%)', 'Diamond'], ['polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)', 'Hexagon'], ['polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)', 'Star'], ['polygon(0 0, 100% 0, 100% 85%, 0 100%)', 'Slanted edge'], ['polygon(12% 0, 100% 0, 88% 100%, 0 100%)', 'Slant']]))]),
    ]),
    isRoot ? null : section('xf', 'Transform', [
      cols(N('Rotate', 'rotate', { unit: 'deg', ph: ph('rotate').replace('none', '0deg') }), N('Scale', 'scale', { unit: '', step: 0.05, ph: ph('scale').replace('none', '1') })),
      ...more('xf', [has('translate'), 'move', cols(moveNum('X', 0), moveNum('Y', 1))],
      [has('transform'), 'tip, turn and skew', [cols(fnNum('Tip X', 'transform', 'rotateX', 'deg'), fnNum('Turn Y', 'transform', 'rotateY', 'deg')),
      cols(fnNum('Skew', 'transform', 'skewX', 'deg'), fnNum('Depth', 'transform', 'perspective', 'px', 50))]],
      [has('transform-origin'), 'origin', prop('Origin', 'transform-origin', select({ value: ownStyle(n, 'transform-origin'), ph: 'Centre', options: ['center', 'top', 'bottom', 'left', 'right', 'top left', 'top right', 'bottom left', 'bottom right'].map((x) => [x, SAY(x)]), set: (v) => setStyle('transform-origin', v) }))]),
    ]),
    section('more', 'Any CSS property', moreCss(n), iconBtn('code', 'Write CSS for this element', () => openCode('css', 'element'))),
    h('div', { class: 'everyrow' }, row('Show every setting', toggle({ value: every, label: 'Show every setting', set: (v) => { showEvery(v); st.emit('pref', { allSettings: v }); } }))),
  ];
}
const SAY = (v) => { const s = v.replace('-', ' ').replace('color', 'colour').replace('center', 'centre'); return s[0].toUpperCase() + s.slice(1); };
// a plain box can be any shape; pictures and video can be cut to one
const shapeable = (n) => !!n.shape || ['image', 'video'].includes(n.type) || (n.type === 'box' && !n.children.length && !n.live && Object.keys(n.fx).every((k) => ['glass', 'reveal', 'scroll', 'tilt', 'pointer', 'magnetic'].includes(k)));
function shapeSec(n) {
  const cur = kindOf(n) || (n.shape ? '' : cascaded(n, 'border-radius') === '50%' ? 'circle' : ''), set = (k, o, key) => st.commit(() => st.selected().filter(shapeable).forEach((x) => setShape(x, k, o)), key && `shape:${key}:${state.sel}`);
  const S = SHAPES[cur], now = S ? shapeStyles(cur, n.shape || {}).o : {}, cutOff = cascaded(n, 'clip-path') && (cascaded(n, 'box-shadow') || cascaded(n, 'border-width'));
  return section('shape', 'Shape', [
    h('div', { class: 'shapes', role: 'group', 'aria-label': 'Shape' }, Object.entries(SHAPES).map(([k, s]) => h('button', { class: k === cur ? 'on' : '', title: s.label, 'aria-label': s.label, 'aria-pressed': String(k === cur), onclick: () => set(k) }, h('i', { style: { cssText: Object.entries(k === 'rounded' ? { 'border-radius': '5px' } : shapeStyles(k).css).map(([p, v]) => `${p}:${v}`).join(';') + (k === 'pill' ? ';height:11px' : '') } })))),
    S ? S.opts.map(([key, label, min, max, step, unit]) => row(label, range({ value: now[key], min, max, step, unit, set: (v) => set(cur, { [key]: v }, key) }))) : null,
    cutOff ? h('p', { class: 'hint' }, 'Borders and shadows are cut off by this shape.') : null,
  ]);
}
const GLASS = { frosted: ['Frosted', { blur: 14 }], liquid: ['Liquid', { blur: 2, bend: 46, edge: 34, fringe: 0.15 }], bubble: ['Bubble', { blur: 0, bend: 60, edge: 40 }], ribbed: ['Ribbed', { blur: 2, bend: 26, size: 26 }], wavy: ['Wobbly', { blur: 1, bend: 14, size: 90 }], drops: ['Raindrops', { blur: 5, bend: 40, size: 46 }], blocks: ['Blocks', { blur: 3, size: 22 }] };
function glassRows(n) {
  if (!M.isContainer(n) && n.type !== 'button') return null;
  const g = n.fx.glass, kind = g ? (Object.hasOwn(GLASS, g.type) ? g.type : 'liquid') : '', D = kind ? GLASS[kind][1] : {}, plain = !g && st.readFn('backdrop-filter', 'blur');
  const pick = (v) => st.commit(() => st.selected().forEach((x) => {
    if (!v) { delete x.fx.glass; const d = x.styles.desktop; if (x.wasFill && d['background-color'] === x.wasFill[1]) { if (x.wasFill[0]) d['background-color'] = x.wasFill[0]; else delete d['background-color']; } delete x.wasFill; return; }
    const from = x.fx.glass; x.fx.glass = { ...(from?.shine !== undefined ? { shine: from.shine } : {}), type: v }; delete x.styles.desktop['backdrop-filter']; delete x.styles.desktop['-webkit-backdrop-filter'];
    // you can only see through it if its fill lets you
    const c = parseColor(computed(x.id, 'background-color')); if (c && c.a > 0.5) { const thin = `rgb(${c.r} ${c.g} ${c.b} / 0.18)`; x.wasFill = [x.styles.desktop['background-color'] || '', thin]; x.styles.desktop['background-color'] = thin; }
  }));
  const R = (label, key, min, max, step, unit) => (key in D ? fxRange('glass', label, key, min, max, D[key], step, unit) : null);
  return [row('Glass', select({ value: kind, ph: 'None', options: Object.entries(GLASS).map(([k, [l]]) => [k, l]), set: pick })),
    g ? [R('Bend', 'bend', 0, 200, 1, 'px'), R('Edge', 'edge', 4, 120, 1, 'px'), R('Size', 'size', 6, 240, 1, 'px'), R('Rainbow edge', 'fringe', 0, 1, 0.01, ''), R('Blur', 'blur', 0, 40, 0.5, 'px'), fxRange('glass', 'Shine', 'shine', 0, 1, 0.7), h('p', { class: 'hint' }, 'Put it over a picture or some colour. The fill colour tints it.')] : plain ? row('Glass blur', num({ value: plain, unit: 'px', min: 0, set: (v) => st.styleFn('backdrop-filter', 'blur', parseFloat(v) ? v : '') })) : null];
}
const fnNum = (label, p, fn, unit, step = 1) => num({ label, title: `${p} ${fn}`, value: st.readFn(p, fn), ph: ['brightness', 'saturate', 'contrast'].includes(fn) ? '1' : `0${unit}`, unit, step, set: (v) => { const u = parseUnit(v); const order = fn === 'perspective'; const cur = cascaded(primary(), p); if (order && u && u.n) setStyle(p, `perspective(${v}) ${cur.replace(/perspective\([^)]*\)/, '')}`.trim()); else st.styleFn(p, fn, !u || (u.n === 0 && !['brightness', 'saturate', 'contrast'].includes(fn)) ? '' : v); } });
function moveNum(label, i) {
  const parts = (cascaded(primary(), 'translate') || '').split(' ').filter(Boolean);
  return num({ label, title: `Move ${label}`, value: parts[i] || '', ph: '0', set: (v) => { const a = [parts[0] || '0px', parts[1] || '0px']; a[i] = v || '0px'; setStyle('translate', a.every((x) => parseFloat(x) === 0) && !state.timeline.rec ? '' : a.join(' ')); } });
}
function layoutSec(n) {
  const disp = ph('display'), dir = ph('flex-direction'), mode = M.isFree(n) ? 'free' : disp.includes('grid') ? 'grid' : disp.includes('flex') ? (dir.startsWith('row') ? 'row' : 'stack') : disp === 'none' ? 'none' : 'block';
  const set = (m) => {
    if (m === 'free') { const el = elOf(n.id), hh = el.offsetHeight; st.commit(() => { n.free = true; Object.assign(n.styles.desktop, { position: cascaded(n, 'position') || 'relative' }); if (!n.children.length || !n.styles.desktop.height) n.styles.desktop.height = `${Math.max(hh, 320)}px`; const base = el.getBoundingClientRect(); n.children.forEach((c) => { const r = elOf(c.id)?.getBoundingClientRect(); if (r) { st.floatIn(c, r.left - base.left, r.top - base.top, r.width, base.width); c.styles.desktop.width = `${Math.round(r.width)}px`; } }); }); return; }
    st.commit(() => { if (n.free) { delete n.free; n.children.forEach(st.unfloat); } });
    setStyles(m === 'grid' ? { display: 'grid', 'grid-template-columns': cascaded(n, 'grid-template-columns') || 'repeat(3, minmax(0, 1fr))', gap: cascaded(n, 'gap') || '24px' } : m === 'none' ? { display: 'none' } : m === 'block' ? { display: 'block' } : { display: 'flex', 'flex-direction': m === 'row' ? 'row' : 'column', gap: cascaded(n, 'gap') || '16px' });
  };
  const flex = mode === 'row' || mode === 'stack', count = /repeat\((\d+)/.exec(cascaded(n, 'grid-template-columns'))?.[1];
  const A = [['flex-start', 'Start'], ['center', 'Centre'], ['flex-end', 'End']];
  const xProp = mode === 'row' ? 'justify-content' : 'align-items', yProp = mode === 'row' ? 'align-items' : 'justify-content', norm = (v) => ({ normal: 'flex-start', stretch: 'flex-start', start: 'flex-start', end: 'flex-end' })[v] || v;
  return section('layout', 'Layout', [
    seg({ value: mode, off: false, options: [['stack', 'align-vertical-space-around', 'Stack'], ['row', 'align-horizontal-space-around', 'Row'], ['grid', 'layout-grid', 'Grid'], ['free', 'layers', 'Free: place things anywhere'], ['block', 'square', 'Plain block'], ['none', 'eye-off', 'Hide at this size']], set }),
    flex ? h('div', { class: 'cols top' }, h('div', { class: 'matrix', role: 'group', 'aria-label': 'Align children' }, A.flatMap(([y, yl]) => A.map(([x, xl]) => h('button', { class: norm(ph(xProp)) === x && norm(ph(yProp)) === y ? 'on' : '', title: `${yl}, ${xl}`, 'aria-label': `${yl} ${xl}`, onclick: () => setStyles({ [xProp]: x, [yProp]: y }) })))),
      h('div', { class: 'stackctl' }, N('Gap', 'gap', { min: 0 }), ...more('layout', [/space/.test(cascaded(n, 'justify-content')), 'spread', select({ value: ownStyle(n, 'justify-content'), ph: 'Spread: none', options: [['space-between', 'Space between'], ['space-around', 'Space around'], ['space-evenly', 'Space evenly']], set: (v) => setStyle('justify-content', v) })], [has('flex-wrap'), 'wrap', SEL('flex-wrap', [['nowrap', 'One line'], ['wrap', 'Wrap lines']])]))) : null,
    mode === 'grid' ? [cols(num({ label: 'Columns', value: count || '', ph: '–', unit: '', min: 1, max: 12, set: (v) => setStyle('grid-template-columns', v ? `repeat(${Math.max(1, parseInt(v) || 1)}, minmax(0, 1fr))` : '') }), N('Gap', 'gap', { min: 0 })), ...more('layout', [cascaded(n, 'grid-template-columns') && !count, 'tracks', prop('Tracks', 'grid-template-columns', text({ value: ownStyle(n, 'grid-template-columns'), ph: 'e.g. 2fr 1fr', mono: true, set: (v) => setStyle('grid-template-columns', v) }))], [has('align-items'), 'align', prop('Align', 'align-items', SEL('align-items', [['stretch', 'Stretch'], ['start', 'Top'], ['center', 'Centre'], ['end', 'Bottom']]))])] : null,
  ]);
}
const LINES = [['left', 'align-start-vertical', 'Left (Alt A)'], ['centre', 'align-center-vertical', 'Centre across (Alt H)'], ['right', 'align-end-vertical', 'Right (Alt D)'], ['top', 'align-start-horizontal', 'Top (Alt W)'], ['middle', 'align-center-horizontal', 'Middle (Alt V)'], ['bottom', 'align-end-horizontal', 'Bottom (Alt S)'], ['fill', 'maximize', 'Fill']];
function lineUp(n, p, loose) {
  // up and down only means something when the box has a way to do it
  const plain = !loose && p && !/flex|grid/.test(computed(p.id, 'display'));
  const some = (keys) => h('div', { class: 'seg' }, LINES.filter(([k]) => keys.includes(k)).map(([k, i, t]) => { const say = k === 'fill' ? (loose ? 'Fill the box it’s in' : 'Full width') : t; return h('button', { title: say, 'aria-label': say, onclick: () => alignTo(k) }, icon(i, 15)); }));
  return [row('Line up', some(['left', 'centre', 'right', 'fill'])), plain ? null : row('Up and down', some(['top', 'middle', 'bottom']))];
}
let link = true;
function spacing() {
  const group = (name) => h('div', { class: 'sp' }, h('span', { class: 'lb' }, name === 'padding' ? 'Inside' : 'Outside'), h('div', { class: 'sp4' }, ['top', 'right', 'bottom', 'left'].map((s) => N({ top: '↑', right: '→', bottom: '↓', left: '←' }[s], `${name}-${s}`, { min: name === 'padding' ? 0 : -Infinity, set: (v) => { const opp = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[s]; setStyles({ [`${name}-${s}`]: v, ...(link && name === 'padding' ? { [`${name}-${opp}`]: v } : {}) }); } }))));
  return [group('padding'), ...more('space', [has('margin-top', 'margin-right', 'margin-bottom', 'margin-left'), 'outside', group('margin')], [!link, 'mirror sides', row('Mirror sides', toggle({ value: link, label: 'Mirror inside spacing on opposite sides', set: (v) => { link = v; draw(); } }))])];
}
function fillText(n) {
  const on = cascaded(n, 'background-clip') === 'text';
  return row('Gradient text', toggle({ value: on, label: 'Gradient text', set: (v) => setStyles(v ? { 'background-image': cascaded(n, 'background-image') || 'linear-gradient(90deg, var(--accent) 0%, var(--ink) 100%)', 'background-clip': 'text', '-webkit-background-clip': 'text', color: 'transparent' } : { 'background-image': '', 'background-clip': '', '-webkit-background-clip': '', color: '' }) }));
}
function fill(n) {
  const img = cascaded(n, 'background-image'), kind = parseGradient(img) ? 'gradient' : /url\(/.test(img) ? 'image' : 'color';
  const url = /url\(["']?([^"')]+)/.exec(img)?.[1];
  const sh = n.fx.shader, pt = n.fx.particles;
  return [
    prop('Colour', 'background-color', COL('background-color')),
    row('Over it', select({ value: kind === 'color' ? '' : kind, ph: 'Nothing', options: [['gradient', 'Gradient'], ['image', 'Image']], set: async (v) => { if (!v) return setStyles({ 'background-image': '', 'background-size': '', 'background-position': '' }); if (v === 'gradient') return setStyle('background-image', 'linear-gradient(135deg, var(--accent) 0%, var(--ink) 100%)'); const a = await pickAsset('images'); if (a) setStyles({ 'background-image': `url("${a}")`, 'background-size': 'cover', 'background-position': 'center' }); else draw(); } })),
    kind === 'gradient' ? gradient({ value: img, set: (v) => setStyle('background-image', v) }) : null,
    kind === 'image' ? [row('Image', h('button', { class: 'in', onclick: async () => { const a = await pickAsset('images'); if (a) setStyle('background-image', `url("${a}")`); } }, url?.split('/').pop() || 'Choose')), prop('Size', 'background-size', SEL('background-size', [['cover', 'Fill'], ['contain', 'Fit'], ['auto', 'Original']])), prop('Place', 'background-position', SEL('background-position', ['center', 'top', 'bottom', 'left', 'right'].map((x) => [x, SAY(x)]))), prop('Tile', 'background-repeat', SEL('background-repeat', [['no-repeat', 'Once'], ['repeat', 'Repeat']])), prop('Scroll', 'background-attachment', SEL('background-attachment', [['scroll', 'With the page'], ['fixed', 'Stay fixed']]))] : null,
    M.isContainer(n) ? more('fill', [sh, 'live shader', [
      row('Live shader', select({ value: sh?.type || '', ph: 'None', options: SHADERS, set: (v) => st.setFx('shader', v ? { colors: ['#0b1020', '#2f6bff', '#ff5c8a', '#ffd166'], speed: 1, scale: 1, grain: 0.04, mouse: true, ...sh, type: v } : null) })),
      sh ? [h('div', { class: 'four' }, [0, 1, 2, 3].map((i) => color({ value: sh.colors[i], clear: false, set: (v) => st.edit((x) => { x.fx.shader.colors[i] = v; }, `sh${i}`) }))), fxRange('shader', 'Speed', 'speed', 0, 4, 1), fxRange('shader', 'Zoom', 'scale', 0.2, 4, 1), fxRange('shader', 'Grain', 'grain', 0, 0.3, 0.04), row('Follow pointer', toggle({ value: sh.mouse !== false, label: 'Follow pointer', set: (v) => st.edit((x) => { x.fx.shader.mouse = v; }) }))] : null]],
      [pt, 'particles', [      row('Particles', select({ value: pt?.type || '', ph: 'None', options: [['network', 'Connected dots'], ['fireflies', 'Fireflies'], ['snow', 'Snow'], ['rise', 'Rising embers'], ['confetti', 'Confetti']], set: (v) => st.setFx('particles', v ? { count: 80, size: 2, speed: 1, color: '#ffffff', ...pt, type: v } : null) })),
      pt ? [row('Colour', color({ value: pt.color, clear: false, set: (v) => st.edit((x) => { x.fx.particles.color = v; }, 'ptc') })), fxRange('particles', 'Amount', 'count', 5, 300, 80, 1), fxRange('particles', 'Size', 'size', 0.5, 12, 2), fxRange('particles', 'Speed', 'speed', 0, 5, 1)] : null]]) : null,
  ];
}
const SHADERS = [['mesh', 'Soft gradient'], ['aurora', 'Aurora'], ['liquid', 'Liquid'], ['waves', 'Light waves'], ['grid', 'Reactive dots'], ['stars', 'Star flight'], ['halftone', 'Halftone'], ['ripple', 'Ripple']];
function moreCss(n) {
  const cur = n.styles[st.styleKey()] || {};
  const known = /^(width|height|min-|max-|aspect|object-fit|overflow$|position|top|left|right|bottom|z-index|padding|margin|font-|line-height|letter|color$|text-(align|decoration|transform)|mask-image$|background|border-(radius|width|style|color)|opacity|box-shadow|filter|backdrop|mix-blend|clip-path|rotate|scale|translate|transform|display|flex-(direction|wrap|grow|shrink)|gap|justify-content|align-(items|self)|grid-(column|row|template-columns)$)/;
  const add = h('input', { class: 'in mono', placeholder: 'property: value', spellcheck: false, 'aria-label': 'Add a CSS property', onkeydown: (e) => { if (e.key !== 'Enter') return; const [p, ...v] = add.value.split(':'); if (!v.length) return; const val = v.join(':').replace(/;\s*$/, '').trim(); if (!CSS.supports(p.trim(), val)) return toast(`The browser doesn't recognise "${add.value}".`); add.blur(); setStyle(p.trim(), val); } });
  return [...Object.entries(cur).filter(([k]) => !known.test(k)).map(([k, v]) => h('div', { class: 'row' }, h('span', { class: 'lb mono', title: k }, k), h('div', { class: 'ct' }, text({ value: v, mono: true, set: (x) => setStyle(k, x) }), iconBtn('x', `Remove ${k}`, () => setStyle(k, ''), { size: 13 })))), add];
}

const fxRange = (fx, label, key, min, max, def, step = 0.01, unit = '') => row(label, range({ value: primary().fx[fx]?.[key] ?? def, min, max, step, unit, set: (v) => st.edit((n) => { if (n.fx[fx]) n.fx[fx][key] = v; }, `${fx}.${key}`) }));
const fxToggle = (fx, label, key, def = false) => row(label, toggle({ value: primary().fx[fx]?.[key] ?? def, label, set: (v) => st.edit((n) => { n.fx[fx][key] = v; }) }));
const fxSelect = (fx, label, key, options, def) => row(label, select({ value: primary().fx[fx]?.[key] ?? def, options, set: (v) => st.edit((n) => { n.fx[fx][key] = v; }) }));
const replay = (kind) => iconBtn('play', 'Play it now', () => playOnce(primary().id, kind), { size: 14 });

const POINTERS = [['default', 'Arrow'], ['pointer', 'Hand'], ['grab', 'Open hand'], ['crosshair', 'Cross'], ['text', 'Text'], ['move', 'Move'], ['zoom-in', 'Zoom in'], ['zoom-out', 'Zoom out'], ['help', 'Help'], ['wait', 'Busy'], ['not-allowed', 'Not allowed'], ['ew-resize', 'Sideways arrows'], ['none', 'Hidden']];
const pointerOf = (n) => { const v = n.styles.desktop.cursor || ''; return v.startsWith('url(') ? 'image' : v; };
const pictureRow = (fx) => row('Picture', h('button', { class: 'btn small', onclick: async () => { const p = await pickAsset('images'); if (p) st.edit((x) => { x.fx[fx].src = p; }); } }, primary().fx[fx]?.src?.split('/').pop() || 'Choose'), primary().fx[fx]?.src && fx === 'cursor-over' ? iconBtn('x', 'Remove picture', () => st.edit((x) => { delete x.fx[fx].src; }), { size: 13 }) : null);
function cursorRows(n) {
  const c = n.fx.cursor, type = c?.type || 'ring';
  return [
    fxSelect('cursor', 'Shape', 'type', [['ring', 'Ring'], ['both', 'Ring and dot'], ['dot', 'Dot'], ['blob', 'Large'], ['image', 'My picture']], 'ring'), type === 'image' ? pictureRow('cursor') : null,
    type === 'image' ? null : row('Colour', color({ value: c?.color, clear: false, set: (v) => st.edit((x) => { x.fx.cursor.color = v; }, 'cuc') })),
    fxRange('cursor', 'Size', 'size', 6, 160, { ring: 34, both: 38, dot: 14, blob: 56, image: 40 }[type], 1, 'px'), fxRange('cursor', 'Follow speed', 'speed', 0.03, 1, 0.2), fxRange('cursor', 'Trail', 'trail', 0, 12, 0, 1),
    fxSelect('cursor', 'Over links', 'over', [['grow', 'Grow'], ['shrink', 'Shrink'], ['fill', 'Fill in'], ['stick', 'Wrap around it'], ['none', 'Stay the same']], 'grow'),
    type === 'image' ? null : fxToggle('cursor', 'Invert colours', 'blend', true), fxToggle('cursor', 'Hide pointer', 'hide'),
    state.project.pages.length > 1 ? h('button', { class: 'btn small', onclick: () => { st.commit(() => state.project.pages.forEach((p) => { p.root.fx.cursor = clone(root().fx.cursor); })); toast('Every page has this cursor now.'); } }, 'Use on every page') : null,
    h('p', { class: 'hint' }, 'Shown with a mouse only. Try it in Preview.'),
  ];
}
function overRows(n) {
  const c = n.fx['cursor-over'];
  return [row('Words', text({ value: c?.label || '', ph: 'None', set: (v) => st.edit((x) => { x.fx['cursor-over'].label = v.slice(0, 40); }) })), pictureRow('cursor-over'),
    row('Colour', color({ value: c?.color, set: (v) => st.edit((x) => { if (v) x.fx['cursor-over'].color = v; else delete x.fx['cursor-over'].color; }, 'coc') })), fxRange('cursor-over', 'Size', 'size', 6, 240, c?.label ? 88 : 96, 1, 'px')];
}

function motion(n, isRoot) {
  const f = n.fx;
  const simple = (key, title, on, body) => section(`m-${key}`, title, f[key] ? body : [], toggle({ value: !!f[key], label: title, set: (v) => st.setFx(key, v ? clone(on) : null) }));
  return [
    isRoot ? null : section('m-reveal', 'Appear on scroll', [
      row('Effect', select({ value: f.reveal?.type || '', ph: 'None', options: [['fade', 'Fade'], ['fade-up', 'Rise'], ['fade-down', 'Drop'], ['fade-left', 'From right'], ['fade-right', 'From left'], ['zoom-in', 'Grow'], ['zoom-out', 'Settle'], ['blur', 'Focus'], ['flip', 'Flip up'], ['swing', 'Swing open'], ['wipe-up', 'Wipe up'], ['wipe-right', 'Wipe across'], ['iris', 'Iris']], set: (v) => { st.setFx('reveal', v ? { duration: 800, delay: 0, ...f.reveal, type: v } : null); if (v) requestAnimationFrame(() => playOnce(n.id, 'reveal')); } })),
      f.reveal ? [fxRange('reveal', 'Time', 'duration', 100, 3000, 800, 50, 'ms'), fxRange('reveal', 'Wait', 'delay', 0, 2000, 0, 50, 'ms'), M.isContainer(n) ? fxRange('reveal', 'One by one', 'stagger', 0, 400, 0, 10, 'ms') : null, fxToggle('reveal', 'Every time', 'repeat')] : h('p', { class: 'hint' }, 'The quickest way to bring something in as people reach it.'),
    ], f.reveal ? replay('reveal') : null),
    M.isText(n) ? section('m-text', 'Text animation', [
      row('Effect', select({ value: f.text ? (f.text.scrub ? 'scrub' : f.text.effect || 'rise') : '', ph: 'None', options: [['rise', 'Rise'], ['drop', 'Drop and bounce'], ['spring', 'Spring in'], ['blur', 'Focus in'], ['flip', 'Flip'], ['slide', 'Slide in'], ['twist', 'Twist'], ['fade', 'Fade'], ['wave', 'Wave (loops)'], ['type', 'Typewriter'], ['scramble', 'Scramble'], ['scrub', 'Light up with scroll']], set: (v) => { st.setFx('text', v ? { by: 'words', stagger: 45, duration: 900, ...f.text, effect: v === 'scrub' ? 'fade' : v, scrub: v === 'scrub' } : null); if (v && v !== 'scrub') requestAnimationFrame(() => playOnce(n.id, 'text')); } })),
      f.text ? [fxSelect('text', 'Split by', 'by', [['words', 'Words'], ['chars', 'Letters']], 'words'), f.text.scrub ? null : [fxRange('text', 'Spacing', 'stagger', 5, 300, 45, 5, 'ms'), fxRange('text', 'Time', 'duration', 100, 3000, 900, 50, 'ms'), fxSelect('text', 'Starts', 'trigger', [['view', 'When seen'], ['hover', 'On hover']], 'view'), fxSelect('text', 'Order', 'from', [['first', 'From the start'], ['last', 'From the end'], ['center', 'From the middle'], ['random', 'Random']], 'first'), fxToggle('text', 'Loop', 'loop')]] : null,
    ], f.text && !f.text.scrub ? replay('text') : null) : null,
    isRoot ? null : section('m-scroll', 'Move with scroll', [
      ...[['y', 'Up and down', 'px', 300], ['x', 'Sideways', 'px', 600], ['rotate', 'Rotate', 'deg', 180], ['scale', 'Scale', '', 0], ['opacity', 'Opacity', '', 0], ['blur', 'Blur', 'px', 0], ['skew', 'Skew', 'deg', 0]].map(([k, l, u]) => {
        const v = f.scroll?.[k], base = k === 'scale' || k === 'opacity' ? 1 : 0, stp = base ? 0.05 : 1;
        const set = (i, x) => st.edit((m) => { const o = (m.fx.scroll ||= {}); const a = o[k] || [base, base]; a[i] = x === '' ? base : parseFloat(x) || 0; if (a[0] === base && a[1] === base) delete o[k]; else o[k] = a; if (!Object.keys(o).filter((q) => q !== 'smooth').length) delete m.fx.scroll; }, `scroll.${k}.${i}`);
        return h('div', { class: 'row' }, h('span', { class: `lb ${v ? 'set' : ''}` }, l), h('div', { class: 'ct cols' }, num({ label: 'In', value: v ? `${v[0]}${u}` : '', ph: `${base}${u}`, unit: u, step: stp, set: (x) => set(0, x) }), num({ label: 'Out', value: v ? `${v[1]}${u}` : '', ph: `${base}${u}`, unit: u, step: stp, set: (x) => set(1, x) })));
      }),
      f.scroll ? fxRange('scroll', 'Tightness', 'smooth', 0.02, 1, 0.12) : h('p', { class: 'hint' }, 'In is the value as the element enters the screen, Out as it leaves.'),
    ], h('button', { class: 'link', onclick: () => st.setFx('scroll', { y: [80, -80] }) }, 'Parallax')),
    section('keys', 'Keyframe animations', [
      ...(n.anims || []).map((a) => h('div', { class: `animrow ${a.id === state.timeline.animId && state.timeline.open ? 'on' : ''}` },
        h('button', { class: 'grow', onclick: () => { Object.assign(state.timeline, { open: true, animId: a.id, time: 0, key: null }); st.emit('timeline'); } }, icon('diamond', 13), h('span', {}, a.name), h('small', {}, { load: 'On load', view: 'When seen', hover: 'On hover', click: 'On click', scroll: 'With scroll' }[a.trigger])),
        iconBtn('trash-2', `Delete ${a.name}`, () => { st.commit(() => { n.anims = n.anims.filter((x) => x !== a); }); if (state.timeline.animId === a.id) { state.timeline.animId = n.anims[0]?.id || null; st.emit('timeline'); } }, { size: 14 }))),
      h('div', { class: 'cols' }, h('button', { class: 'btn small', onclick: () => st.addAnim() }, icon('plus', 14), 'New'), h('button', { class: 'btn small', onclick: (e) => popover(e.currentTarget, h('div', { class: 'mvs inpop' }, gallery(closePopover)), { width: 372, side: 'left' }) }, 'From preset')),
      n.anims?.length ? null : h('p', { class: 'hint' }, 'For full control over when and how things move. Pick a preset to start from, or New for an empty one.'),
    ]),
    isRoot ? null : simple('tilt', 'Tilt towards pointer', { max: 12, glare: true }, [fxRange('tilt', 'Angle', 'max', 2, 40, 12, 1, '°'), fxToggle('tilt', 'Shine', 'glare')]),
    isRoot ? null : simple('magnetic', 'Magnetic', { strength: 0.35 }, [fxRange('magnetic', 'Pull', 'strength', 0.05, 1, 0.35)]),
    isRoot ? null : simple('pointer', 'Drift with pointer', { depth: 20 }, [fxRange('pointer', 'Depth', 'depth', -120, 120, 20, 1, 'px')]),
    M.isContainer(n) && !isRoot ? simple('spotlight', 'Pointer spotlight', { color: 'rgb(255 255 255 / .16)', size: 420 }, [row('Light', color({ value: f.spotlight?.color, clear: false, set: (v) => st.edit((x) => { x.fx.spotlight.color = v; }, 'spc') })), fxRange('spotlight', 'Size', 'size', 80, 1200, 420, 10, 'px')]) : null,
    M.isText(n) ? simple('counter', 'Count up', { from: 0, duration: 1800 }, [fxRange('counter', 'Time', 'duration', 200, 6000, 1800, 100, 'ms')]) : null,
    isRoot ? simple('cursor', 'Custom cursor', { type: 'ring', color: '#ffffff' }, cursorRows(n)) : null,
    isRoot ? null : simple('cursor-over', 'Cursor over this', { label: 'View' }, overRows(n)),
    section('m-point', 'Mouse pointer', [row('Pointer', select({ value: pointerOf(n), ph: 'Automatic', options: [...POINTERS, ['image', 'My picture']], set: async (v) => { if (v !== 'image') return st.setStyle('cursor', v); const p = await pickAsset('images'); if (p) st.setStyle('cursor', `url("${p}") 4 4, auto`); } })), pointerOf(n) === 'image' ? h('p', { class: 'hint' }, 'Browsers only show pointer pictures up to 128 pixels wide, and 32 looks best.') : null]),
  ];
}
// click actions from before sentences, and the ones menus and pop-ups come with, are kept as they are
const does = (n) => doesTab(n, section, n.actions?.length ? section('m-act', 'Also when clicked', actions(n)) : null);
function actions(n) {
  const all = [];
  M.walk(root(), (x) => { if (x !== root()) all.push([x.id, x.name + (x.html && M.isText(x) ? `: ${x.html.replace(/<[^>]+>/g, '').slice(0, 18)}` : '')]); });
  if (!n.actions?.length) return [h('p', { class: 'hint' }, 'Show, hide, scroll to or animate any element with a click.')];
  return n.actions.map((a, i) => h('div', { class: 'actrow' }, select({ value: a.do, options: [['toggle', 'Show or hide'], ['show', 'Show'], ['hide', 'Hide'], ['play', 'Play click animation'], ['scroll', 'Scroll to'], ['class', 'Toggle a class'], ['pick', 'Make it the active one']], set: (v) => st.edit((x) => { x.actions[i].do = v; }) }), select({ value: a.target, ph: 'This element', options: all, set: (v) => st.edit((x) => { x.actions[i].target = v; }) }), a.do === 'class' || a.do === 'pick' ? text({ value: a.value, ph: 'is-active', set: (v) => st.edit((x) => { x.actions[i].value = v; }) }) : null, iconBtn('x', 'Remove action', () => st.edit((x) => { x.actions.splice(i, 1); }), { size: 13 })));
}
function settings(n, isRoot) { return isRoot ? pageSettings() : [componentPart(n), typeSettings(n), linkSettings(n), general(n)]; }
function componentPart(n) {
  const path = M.pathTo(root(), n.id), top = C.copyOf(path), def = top && C.defOf(state.project, top.comp);
  if (!def) return null;
  const all = C.copies(state.project).get(def.id), here = n !== top && !n.children;
  return section('s-comp', 'Linked component', [
    row('Name', text({ value: def.name, set: (v) => st.commit(() => { C.defOf(state.project, def.id).name = v || def.name; }) })),
    h('p', { class: 'hint' }, all.length > 1 ? `${all.length} copies on ${new Set(all.map((x) => x.page.id)).size} page${new Set(all.map((x) => x.page.id)).size === 1 ? '' : 's'}. Changes here show up in all of them.` : 'The only copy so far. Add more from Insert.'),
    here ? [row('Different here', toggle({ value: n.own, label: 'Different here', set: (v) => st.commit(() => { if (v) n.own = true; else delete n.own; }) })), h('p', { class: 'hint' }, 'Keeps this copy’s own words, link and picture. Its look still follows the rest.')] : null,
    h('button', { class: 'btn small', onclick: () => st.commit(() => C.unlink(top)) }, icon('unlink', 14), 'Unlink this copy'),
  ]);
}
const setAttr = (k, v) => (state.lang && SAID.includes(k) && typeof v === 'string') ? st.edit((n) => translate({ node: n, key: k, from: n.attrs[k] || '' }, state.lang, v), `attr:${k}`) : st.edit((n) => { if (v === '' || v === false) { if (k === 'alt' || k === 'src') n.attrs[k] = ''; else delete n.attrs[k]; } else n.attrs[k] = v; }, `attr:${k}`);
const A = (label, k, x = {}) => row(label, text({ value: (state.lang && SAID.includes(k) ? primary().tr?.[state.lang]?.attrs?.[k] : null) ?? primary().attrs[k] ?? '', set: (v) => setAttr(k, v), ...x }));
const AT = (label, k) => row(label, toggle({ value: !!primary().attrs[k], label, set: (v) => setAttr(k, v) }));
const fileRow = (label, value, kind, set) => row(label, h('button', { class: 'in filebtn', onclick: async () => { const a = await pickAsset(kind); if (a) set(a); } }, h('span', { class: value ? '' : 'dimtext' }, value ? value.split('/').pop() : 'Choose a file')), value ? iconBtn('x', 'Clear', () => set(''), { size: 13 }) : null);

function general(n) {
  return [
    section('s-gen', 'Element', [
      row('Name', text({ value: n.name, set: (v) => st.edit((x) => { x.name = v || x.name; }) })),
      M.isContainer(n) || M.isText(n) ? row('Tag', select({ value: n.tag || M.TYPES[n.type].tag, options: M.isText(n) ? ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'div', 'a', 'button', 'summary', 'label', 'blockquote', 'li'] : ['div', 'section', 'header', 'footer', 'nav', 'main', 'article', 'aside', 'ul', 'ol', 'li', 'form', 'details', 'figure', 'a'], set: (v) => st.edit((x) => { x.tag = v; }) })) : null,
      row('Class', text({ value: n.cls, mono: true, set: (v) => renameClass(n, v) })),
      row('More classes', text({ value: (n.classes || []).join(' '), mono: true, set: (v) => st.edit((x) => { x.classes = v.split(/\s+/).filter(Boolean); }) })),
      A('ID', 'id', { mono: true }),
      row('Starts hidden', toggle({ value: !!n.away, label: 'Starts hidden, until an action shows it', set: (v) => st.edit((x) => { if (v) x.away = true; else delete x.away; }) })),
      row('Screens', h('button', { class: 'in filebtn', title: 'Which screens of this page it is on, while you edit', onclick: (e) => screenMenu(e.currentTarget) }, h('span', { class: screensFor(n).length ? 'clip' : 'dimtext' }, screensFor(n).map((s) => s.name).join(', ') || 'Every screen'))),
      row('Lock', toggle({ value: n.locked, label: 'Lock', set: (v) => st.edit((x) => { x.locked = v; }) })),
    ]),
    section('s-attr', 'Attributes', [
      ...Object.entries(n.attrs).filter(([k]) => !['src', 'href', 'alt', 'id', 'target'].includes(k)).map(([k, v]) => h('div', { class: 'row' }, h('span', { class: 'lb mono' }, k), h('div', { class: 'ct' }, v === true ? h('span', { class: 'dimtext' }, 'on') : text({ value: v, mono: true, set: (x) => setAttr(k, x) }), iconBtn('x', `Remove ${k}`, () => setAttr(k, false), { size: 13 })))),
      addPair('name=value', (k, v) => setAttr(k, v || true)),
    ]),
    section('s-code', 'Code for this element', h('div', { class: 'cols' }, [['html', 'HTML'], ['css', 'CSS'], ['js', 'JavaScript']].map(([k, l]) => h('button', { class: 'btn small', onclick: () => openCode(k, 'element') }, l)))),
  ];
}
const addPair = (hint, fn) => { const i = h('input', { class: 'in mono', placeholder: `Add ${hint}`, spellcheck: false, onkeydown: (e) => { if (e.key === 'Enter' && i.value.trim()) { const [k, ...v] = i.value.split('='); if (!/^[\w:@.-]+$/.test(k.trim())) return toast('Attribute names can only use letters, numbers and dashes.'); i.blur(); fn(k.trim(), v.join('=').replace(/^"|"$/g, '')); } } }); return i; };
export function renameClass(n, v) {
  v = v.trim().replace(/^\./, '');
  if (!/^[a-zA-Z_][\w-]*$/.test(v)) return toast('Class names start with a letter and use letters, numbers and dashes.');
  if (v !== n.cls && M.classNames(state.project).has(v)) return toast(`.${v} is already used by another element.`);
  st.commit(() => { n.cls = v; });
}
function linkSettings(n) {
  if (n.type === 'form' || ['input', 'iframe', 'video'].includes(n.type) || n.tag === 'summary' || n.tag === 'button') return null;
  const href = n.attrs.href || '', kind = !href ? '' : href.startsWith('page:') ? 'page' : href.startsWith('el:') ? 'el' : href.startsWith('mailto:') ? 'mail' : 'url';
  const secs = []; M.walk(root(), (x, p) => { if (p === root()) secs.push([x.id, x.name]); });
  return section('s-link', 'Link', [
    row('Goes to', select({ value: kind, ph: 'Nowhere', options: [['page', 'A page'], ['el', 'A section here'], ['url', 'A web address'], ['mail', 'An email address']], set: (v) => setAttr('href', { page: `page:${state.project.pages[0].id}`, el: `el:${secs[0]?.[0] || ''}`, url: '#', mail: 'mailto:' }[v] || '') })),
    kind === 'page' ? row('Page', select({ value: href.slice(5), options: state.project.pages.map((p) => [p.id, p.name]), set: (v) => setAttr('href', `page:${v}`) })) : null,
    kind === 'el' ? row('Section', select({ value: href.slice(3), options: secs, set: (v) => setAttr('href', `el:${v}`) })) : null,
    kind === 'url' ? row('Address', text({ value: href, ph: 'https://', set: (v) => setAttr('href', v || '#') })) : null,
    kind === 'mail' ? row('Email', text({ value: href.slice(7), ph: 'name@example.com', set: (v) => setAttr('href', `mailto:${v}`) })) : null,
    kind === 'url' ? row('New tab', toggle({ value: n.attrs.target === '_blank', label: 'Open in a new tab', set: (v) => setAttr('target', v ? '_blank' : '') })) : null,
  ]);
}
const SHAPES3D = [['cube', 'Cube'], ['sphere', 'Sphere'], ['torus', 'Ring'], ['knot', 'Knot'], ['cone', 'Cone'], ['cylinder', 'Cylinder'], ['capsule', 'Capsule'], ['gem', 'Gem'], ['ico', 'Icosahedron']];
function typeSettings(n) {
  const f = n.fx, out = [];
  if (n.type === 'image') out.push(section('t', 'Image', [fileRow('File', n.attrs.src, 'images', (v) => setAttr('src', v)), row('Or address', text({ value: /^https?:/.test(n.attrs.src) ? n.attrs.src : '', ph: 'https://', set: (v) => setAttr('src', v) })), A('Description', 'alt', { ph: 'What the image shows' })]));
  if (n.type === 'video') out.push(section('t', 'Video', [fileRow('File', n.attrs.src, 'video', (v) => setAttr('src', v)), fileRow('Cover image', n.attrs.poster, 'images', (v) => setAttr('poster', v)), AT('Autoplay', 'autoplay'), AT('Muted', 'muted'), AT('Loop', 'loop'), AT('Controls', 'controls'), AT('Inline on phones', 'playsinline')]));
  if (n.type === 'iframe') out.push(section('t', 'Embed', [row('Address', text({ value: n.attrs.src, ph: 'YouTube, Calendly, Typeform, any page', set: (v) => setAttr('src', embedUrl(v)) })), A('Title', 'title')]));
  if (n.type === 'svg') out.push(section('t', 'Graphic', [row('Icon', h('button', { class: 'in', onclick: (e) => iconPicker(e.currentTarget) }, 'Choose an icon')), row('Colour', COL('color')), h('span', { class: 'lb' }, 'SVG code'), text({ value: n.html, mono: true, area: 6, set: (v) => { const clean = v.replace(/<script[\s\S]*?<\/script>/gi, ''); if (!/<svg[\s>]/.test(clean)) return toast('Paste code that includes an <svg> element.'); st.edit((x) => { x.html = clean; }); } }),
    row('Draw itself', toggle({ value: !!f.draw, label: 'Draw itself', set: (v) => { st.setFx('draw', v ? { duration: 2000, stagger: 120 } : null); } })), f.draw ? [fxRange('draw', 'Time', 'duration', 200, 8000, 2000, 100, 'ms'), fxToggle('draw', 'Follow scroll', 'scrub'), fxToggle('draw', 'Loop', 'loop'), h('button', { class: 'btn small', onclick: () => playOnce(n.id, 'draw') }, icon('play', 13), 'Play')] : null,
    f.morph ? [h('span', { class: 'lb' }, 'Shapes to morph through, one path per line'), text({ value: f.morph.shapes.join('\n'), mono: true, area: 5, set: (v) => st.edit((x) => { x.fx.morph.shapes = v.split('\n').map((s) => (/\bd="([^"]+)"/.exec(s)?.[1] || s).trim()).filter(Boolean); }) }), fxRange('morph', 'Time', 'duration', 200, 8000, 1800, 100, 'ms'), fxRange('morph', 'Hold', 'hold', 0, 4000, 300, 100, 'ms'), h('button', { class: 'btn small', onclick: () => playOnce(n.id, 'morph') }, icon('play', 13), 'Play')] : null]));
  if (n.type === 'model') {
    const o = f.w3d, W = (l, k, a, b, d, s, u) => fxRange('w3d', l, k, a, b, d, s, u);
    out.push(section('t', '3D object', [
      fileRow('Model', o.src, 'models', (v) => st.edit((x) => { x.fx.w3d.src = v; if (v) x.fx.w3d.material = 'original'; })), h('p', { class: 'hint' }, 'FBX, OBJ, GLB, GLTF or STL. Textures next to the file come along.'),
      o.src ? null : fxSelect('w3d', 'Shape', 'shape', SHAPES3D, 'knot'),
      fxSelect('w3d', 'Material', 'material', [['original', 'From the file'], ['matte', 'Matte'], ['glossy', 'Glossy'], ['metal', 'Brushed metal'], ['chrome', 'Chrome'], ['glass', 'Glass'], ['holo', 'Iridescent'], ['wire', 'Wireframe']], 'original'),
      o.material !== 'original' || !o.src ? row('Colour', color({ value: o.color || '#8a8f98', clear: false, set: (v) => st.edit((x) => { x.fx.w3d.color = v; }, 'w3dc') })) : null,
      A('Description', 'alt', { ph: 'For screen readers' }),
    ]), section('t2', 'Pose and camera', [W('Zoom', 'zoom', 0.3, 3, 1), W('Tip', 'rotX', -180, 180, 0, 1, '°'), W('Turn', 'rotY', -180, 180, 0, 1, '°'), W('Roll', 'rotZ', -180, 180, 0, 1, '°'), W('Height', 'offsetY', -1, 1, 0), W('Lens', 'fov', 12, 90, 35, 1, '°')]),
    section('t3', 'Movement', [W('Spin', 'spin', -4, 4, 0.3), W('Float', 'float', 0, 3, 0), W('Follow pointer', 'mouse', 0, 3, 0), W('Turns with scroll', 'scrollSpin', -3, 3, 0), W('Tips with scroll', 'scrollTilt', -90, 90, 0, 1, '°'), W('Grows with scroll', 'scrollZoom', -1, 2, 0), fxToggle('w3d', 'Drag to turn', 'orbit', true), o.src ? [row('Animation clip', num({ value: String(o.clip ?? 0), unit: '', min: -1, set: (v) => st.edit((x) => { x.fx.w3d.clip = parseInt(v) || 0; }) })), W('Clip speed', 'clipSpeed', 0, 3, 1)] : null]),
    section('t4', 'Light', [fxSelect('w3d', 'Setup', 'light', [['studio', 'Studio'], ['soft', 'Soft'], ['dramatic', 'Dramatic'], ['flat', 'Flat']], 'studio'), W('Brightness', 'brightness', 0.1, 3, 1), fxToggle('w3d', 'Shadow', 'shadow', true)]));
  }
  if (n.type === 'frames') out.push(framesSettings(n));
  if (n.type === 'lottie') out.push(section('t', 'Lottie', [fileRow('File', f.lottie.src, 'lottie', (v) => st.edit((x) => { x.fx.lottie.src = v; })), row('Or address', text({ value: /^https?:/.test(f.lottie.src) ? f.lottie.src : '', ph: 'https://….json', set: (v) => st.edit((x) => { x.fx.lottie.src = v; }) })), fxSelect('lottie', 'Plays', 'mode', [['auto', 'By itself'], ['hover', 'On hover'], ['scroll', 'With scroll']], 'auto'), fxRange('lottie', 'Speed', 'speed', 0.1, 4, 1), fxToggle('lottie', 'Loop', 'loop', true)]));
  out.push(...dataSettings(n));
  if (n.type === 'form' && !f.save && !f['auth-form']) out.push(section('t', 'Form', [row('Sends to', text({ value: n.attrs.action, ph: 'https://formspree.io/f/…', set: (v) => setAttr('action', v) })), h('p', { class: 'hint' }, 'A static site needs a form service or your own server to receive answers. Paste its address here.'), row('Method', select({ value: n.attrs.method || 'post', options: [['post', 'POST'], ['get', 'GET']], set: (v) => setAttr('method', v) }))]));
  if (n.type === 'input') out.push(section('t', 'Field', [row('Kind', select({ value: n.tag || 'input', options: [['input', 'One line'], ['textarea', 'Paragraph'], ['select', 'Drop-down']], set: (v) => st.edit((x) => { x.tag = v; if (v !== 'input') delete x.attrs.type; if (v === 'select' && !x.html) x.html = '<option>First</option><option>Second</option>'; if (v !== 'select') x.html = ''; }) })), (n.tag || 'input') === 'input' ? row('Type', select({ value: n.attrs.type || 'text', options: ['text', 'email', 'tel', 'number', 'date', 'url', 'password', 'checkbox', 'radio', 'range', 'file', 'color'], set: (v) => setAttr('type', v) })) : null, n.tag === 'select' ? [h('span', { class: 'lb' }, 'Options, one per line'), text({ area: 4, value: [...(n.html || '').matchAll(/<option[^>]*>(.*?)<\/option>/g)].map((m) => m[1]).join('\n'), set: (v) => st.edit((x) => { x.html = v.split('\n').filter(Boolean).map((o) => `<option>${o.replace(/</g, '&lt;')}</option>`).join(''); }) })] : null, A('Name', 'name'), A('Hint', 'placeholder'), A('Label', 'aria-label'), AT('Required', 'required')]));
  if (n.type === 'embed') out.push(section('t', 'Custom code', [h('button', { class: 'btn small', onclick: () => openCode('html', 'element') }, 'Edit HTML'), h('p', { class: 'hint' }, 'Scripts run in Preview and on the finished site, not while designing.')]));
  if (f.marquee) out.push(section('t', 'Marquee', [fxRange('marquee', 'Speed', 'speed', 5, 400, 60, 5), fxToggle('marquee', 'Other way', 'reverse'), fxToggle('marquee', 'Pause on hover', 'pause')]));
  if (f.slider) out.push(section('t', 'Slider', [fxToggle('slider', 'Arrows', 'arrows', true), fxToggle('slider', 'Dots', 'dots', true), fxRange('slider', 'Change every', 'autoplay', 0, 10000, 0, 500, 'ms')]));
  if (f.scene) out.push(section('t', 'Scroll scene', [fxSelect('scene', 'Kind', 'type', [['pin', 'Pinned'], ['horizontal', 'Sideways'], ['stack', 'Stacking cards']], 'pin'), f.scene.type === 'pin' ? row('Length', N('H', 'height', { unit: 'vh', step: 10 })) : null, h('p', { class: 'hint' }, 'Anything inside with "Move with scroll" or a scroll animation follows this scene.')]));
  if (f.trail) out.push(section('t', 'Image trail', [fxRange('trail', 'Spacing', 'spacing', 20, 300, 90, 5, 'px')]));
  if (f.tabs) out.push(section('t', 'Tabs', h('p', { class: 'hint' }, 'All tabs are visible while you design. Each child becomes a tab named after its layer.')));
  if (M.isText(n)) out.push(section('t0', 'Content', h('button', { class: 'btn small', onclick: () => editText(n.id) }, icon('pencil', 13), 'Edit text')));
  return out;
}
function dataSettings(n) {
  const f = n.fx, d = dataOf(state.project), out = [], openData = h('button', { class: 'btn small', onclick: () => st.emit('data') }, 'Open Data');
  const every = allTables(d), tables = every.map((t) => [t.name, t.name]), fx = (k, p, v) => st.edit((x) => { x.fx[k] = { ...x.fx[k], [p]: v }; }), pagesList = state.project.pages.map((p) => [p.id, p.name]);
  const from = (k, o, names) => select({ value: o.connect ? `c:${o.connect}` : o.table ? `t:${o.table}` : '', ph: 'Choose', options: [...tables.map(([t]) => [`t:${t}`, t]), ...names.map((a) => [`c:${a.name}`, `${a.name} (service)`])], set: (v) => st.edit((x) => { const { table, connect, ...rest } = x.fx[k]; x.fx[k] = { ...rest, ...(v.startsWith('t:') ? { table: v.slice(2) } : v ? { connect: v.slice(2) } : {}) }; }) });
  const refill = (label, make) => h('button', { class: 'btn small', onclick: () => st.commit(() => { const keep = n.children.filter((c) => c.attrs.type === 'submit'), next = make(); n.children = []; next.forEach((c) => { M.adopt(state.project, c); n.children.push(c); }); n.children.push(...keep); }) }, label);
  if (f.list) out.push(section('d1', 'Record list', [row('Shows', from('list', f.list, d.apis.filter((a) => !a.redirect && !a.quiet))), !tables.length && !d.apis.length ? [h('p', { class: 'hint' }, 'Add a table first.'), openData] : null,
    f.list.table ? [row('Order', select({ value: f.list.sort || '-created_at', options: [['-created_at', 'Newest first'], ['created_at', 'Oldest first'], ...(every.find((t) => t.name === f.list.table)?.fields || []).filter((x) => !x.hidden).map((x) => [x.name, x.name])], set: (v) => fx('list', 'sort', v) })), row('Only their own', toggle({ value: f.list.mine, label: 'Only their own', set: (v) => fx('list', 'mine', v) }))] : null,
    row('At most', num({ value: String(f.list.limit || 20), unit: '', min: 1, max: 100, set: (v) => fx('list', 'limit', Math.max(1, Math.min(100, parseInt(v, 10) || 20))) })), row('When empty', text({ value: f.list.empty, ph: 'Nothing here yet.', set: (v) => fx('list', 'empty', v) })), refill('Rebuild card from table', () => [recordCard(f.list.table)]), h('p', { class: 'hint' }, 'The first card is the design. It repeats for every record.')]));
  if (f['show-field']) { let list = null; M.walk(root(), (x) => { if (x.fx.list && M.contains(x, n.id)) list = x.fx.list; }); const names = (every.find((t) => t.name === list?.table)?.fields || []).filter((x) => !x.hidden).map((x) => x.name); out.push(section('d2', 'Shows a field', [row('Field', names.length ? select({ value: f['show-field'].field, options: [...names, 'created_at'], set: (v) => fx('show-field', 'field', v) }) : text({ value: f['show-field'].field, mono: true, ph: 'title', set: (v) => fx('show-field', 'field', v) }))])); }
  else if (n.type !== 'input' && !Object.keys(f).some((k) => ['list', 'save', 'connect', 'me', 'signout'].includes(k)) && (() => { let inside = false; M.walk(root(), (x) => { if (x.fx.list && x !== n && M.contains(x, n.id)) inside = true; }); return inside; })()) out.push(section('d2', 'Data', h('button', { class: 'btn small', onclick: () => st.setFx('show-field', { field: 'title' }) }, 'Show a field here')));
  if (f.post) out.push(section('d7', 'Part of a post', [row('Shows', select({ value: f.post.part, options: [['title', 'Title'], ['date', 'Date'], ['author', 'Author'], ['tags', 'Tags'], ['summary', 'Summary'], ['cover', 'Cover picture'], ['body', 'Text']], set: (v) => fx('post', 'part', v) })), h('p', { class: 'hint' }, 'The site’s server fills this in for each post.')]));
  if (f.writer || f.comments) out.push(section('d8', f.writer ? 'Writing screen' : 'Comments', [h('p', { class: 'hint' }, f.writer ? 'Only admins can use it on the finished site. Press Preview to try the editor.' : 'Choose who can comment, or turn comments off, under Data > Blog.'), openData]));
  if (f.save) out.push(section('d3', 'Form', [row('Sends to', from('save', f.save, d.apis.filter((a) => a.params?.length))), !tables.length && !d.apis.length ? [h('p', { class: 'hint' }, 'Add a table or a service first.'), openData] : null, row('Afterwards says', text({ value: f.save.thanks, ph: 'Thank you. It’s been sent.', set: (v) => fx('save', 'thanks', v) })), refill('Rebuild fields', () => fieldsFor(f.save))]));
  if (n.type === 'form' && !f.save && !f['auth-form'] && (tables.length || d.apis.length)) out.push(section('d3', 'Data', h('button', { class: 'btn small', onclick: () => st.setFx('save', tables.length ? { table: tables[0][0] } : { connect: d.apis[0].name }) }, 'Save to a table or service')));
  if (f['auth-form']) out.push(section('d4', 'Account form', [row('Does', select({ value: f['auth-form'].kind, options: [['signin', 'Sign in'], ['signup', 'Sign up'], ['magic', 'Email a link'], ['forgot', 'Forgot password'], ['newpassword', 'New password']], set: (v) => st.commit(() => { n.fx['auth-form'].kind = v; n.children = []; authFields(v).forEach((c) => { M.adopt(state.project, c); n.children.push(c); }); }) })), row('Then go to', select({ value: f['auth-form'].next, ph: 'The usual page', options: pagesList, set: (v) => fx('auth-form', 'next', v) })), d.db !== 'supabase' ? [h('p', { class: 'hint' }, 'Email and password sign-in needs Supabase. Other databases use Google, Microsoft and similar.'), openData] : null]));
  if (f['signin-with']) out.push(section('d5', 'Sign-in button', [row('With', select({ value: f['signin-with'].provider, options: (signIns(d).length ? signIns(d) : Object.keys(SIGNINS)).map((p) => [p, SIGNINS[p][0]]), set: (v) => fx('signin-with', 'provider', v) })), row('Then go to', select({ value: f['signin-with'].next, ph: 'The usual page', options: pagesList, set: (v) => fx('signin-with', 'next', v) })), signIns(d).includes(f['signin-with'].provider) ? null : [h('p', { class: 'hint' }, 'Switch this on under Data > Accounts.'), openData]]));
  if (f.connect) out.push(section('d6', 'Service button', [row('Uses', select({ value: f.connect.name, ph: 'Choose', options: d.apis.map((a) => a.name), set: (v) => fx('connect', 'name', v) })), d.apis.some((a) => a.name === f.connect.name) ? null : [h('p', { class: 'hint' }, 'Add the service first, such as Stripe checkout.'), openData]]));
  if (f.for) out.push(section('d7', 'Who sees this', [row('Shown to', select({ value: f.for.who, options: [['in', 'Signed-in people'], ['out', 'Signed-out visitors']], set: (v) => fx('for', 'who', v) })), h('p', { class: 'hint' }, 'This hides it from view only. Keep anything private in a table.')]));
  else if (d.db && d.auth.on && M.isContainer(n)) out.push(section('d7', 'Who sees this', h('button', { class: 'btn small', onclick: () => st.setFx('for', { who: 'in' }) }, 'Only show to some people')));
  return out;
}
export function embedUrl(v) {
  let m = /(?:youtube\.com\/(?:watch\?.*?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/.exec(v); if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
  m = /vimeo\.com\/(?:video\/)?(\d+)/.exec(v); if (m) return `https://player.vimeo.com/video/${m[1]}`;
  m = /^(https:\/\/open\.spotify\.com\/)(?!embed)(.+)/.exec(v); if (m) return `${m[1]}embed/${m[2]}`;
  m = /<iframe[^>]+src="([^"]+)"/.exec(v); return m ? m[1] : v;
}
function framesSettings(n) {
  const o = n.fx.frames, imgs = o.images || [];
  const put = (list) => st.edit((x) => { x.fx.frames.images = list; });
  let from = -1;
  return section('t', 'Frames', [
    h('div', { class: 'frames' }, imgs.map((src, i) => h('div', { class: 'fr', draggable: true, title: `Frame ${i + 1}: drag to reorder`, style: { backgroundImage: `url("${PROJECT_URL}${src}")` }, ondragstart: () => { from = i; }, ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); const l = [...imgs]; l.splice(i, 0, l.splice(from, 1)[0]); put(l); } }, h('small', {}, i + 1), h('button', { title: 'Duplicate frame (hold longer)', 'aria-label': 'Duplicate frame', onclick: () => { const l = [...imgs]; l.splice(i, 0, src); put(l); } }, '+'), h('button', { title: 'Remove frame', 'aria-label': 'Remove frame', onclick: () => put(imgs.filter((_, k) => k !== i)) }, '×')))),
    h('button', { class: 'btn small', onclick: async () => { const a = await importAssets('images'); if (a.length) put([...imgs, ...a]); } }, icon('plus', 14), 'Add images'),
    h('p', { class: 'hint' }, 'Pick all the images at once. They are ordered by the numbers in their names.'),
    fxRange('frames', 'Frames a second', 'fps', 1, 60, 12, 1), fxSelect('frames', 'Plays', 'mode', [['loop', 'Over and over'], ['pingpong', 'Back and forth'], ['once', 'Once'], ['hover', 'On hover'], ['scroll', 'With scroll']], 'loop'), A('Description', 'alt'),
  ]);
}
function redirectPart(pr) {
  const list = pr.redirects || [], bad = new Map(checkRedirects(pr).bad.map((b) => [b.i, b.why])), put = (i, k) => (v) => st.commit(() => { state.project.redirects[i][k] = v; });
  return section('p-move', 'Redirects', [
    h('p', { class: 'hint' }, 'Send old addresses to new ones, so links people saved still work. They take effect on Vercel and Netlify.'),
    ...list.map((r, i) => h('div', { class: 'moved' }, h('div', { class: 'row' }, text({ value: r.from, mono: true, ph: '/old-page', set: put(i, 'from') }), iconBtn('x', 'Remove redirect', () => st.commit(() => { state.project.redirects.splice(i, 1); }), { size: 13 })), h('div', { class: 'row' }, icon('corner-down-right', 13), text({ value: r.to, mono: true, ph: '/new-page or https://', set: put(i, 'to') })), row('Only for now', toggle({ value: r.temporary, label: 'Only for now', set: put(i, 'temporary') })), bad.has(i) ? h('small', { class: 'moved-bad' }, bad.get(i)) : null)),
    h('button', { class: 'btn small', onclick: () => st.commit(() => { (state.project.redirects ||= []).push({ from: '', to: '' }); }) }, icon('plus', 14), 'Add a redirect'),
  ]);
}
function iconPicker(anchor) {
  const grid = h('div', { class: 'icongrid' }), names = iconNames();
  const fillIt = (s = '') => grid.replaceChildren(...names.filter((x) => x.includes(s.toLowerCase().replace(/ /g, '-'))).slice(0, 160).map((x) => h('button', { title: x, 'aria-label': x, onclick: () => { closePopover(); st.edit((n) => { n.html = `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconBody(x)}</svg>`; }); } }, icon(x, 18))));
  fillIt();
  popover(anchor, [h('input', { class: 'in', placeholder: `Search ${names.length} icons`, oninput: (e) => fillIt(e.target.value) }), grid], { width: 280, side: 'left' }).querySelector('input').focus();
}
function pageSettings() {
  const p = st.page(), pr = state.project, set = (o, k) => (v) => st.commit(() => { o[k] = v; }, `${k}`);
  return [
    section('p1', 'This page', [
      row('Name', text({ value: p.name, set: (v) => st.commit(() => { p.name = v || p.name; p.root.name = p.name; }) })),
      pr.pages[0] === p ? row('Address', h('span', { class: 'dimtext' }, 'index.html (home page)')) : p.id === pr.notFound ? row('Address', h('span', { class: 'dimtext' }, 'Shown when an address doesn’t exist')) : row('Address', text({ value: p.slug, mono: true, set: (v) => { const s = v.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, ''); if (!s || s === 'index' || pr.pages.some((x) => x !== p && x.slug === s)) return toast('That address is taken or not valid.'); const old = p.slug; if (s === old) return; set(p, 'slug')(s); toast(`Now at ${s}.html.`, ['Redirect the old address', () => st.commit(() => { (state.project.redirects ||= []).push({ from: `/${old}.html`, to: `/${s}.html` }); })]); } })),
      row('Title', text({ value: p.title, ph: `${p.name} | ${pr.name}`, set: set(p, 'title') })), h('span', { class: 'lb' }, 'Description for search and sharing'), text({ area: 3, value: p.desc, set: set(p, 'desc') }), fileRow('Share image', p.image, 'images', set(p, 'image')),
      dataOf(pr).db && dataOf(pr).auth.on ? [row('Must sign in', toggle({ value: p.guard, label: 'Must sign in', set: set(p, 'guard') })), h('p', { class: 'hint' }, 'Sends visitors to your sign-in page. What you type on the page itself is still public, so keep private things in a table.')] : null,
    ]),
    section('p2', 'Whole site', [
      row('Site name', text({ value: pr.name, set: (v) => st.commit(() => { pr.name = v || pr.name; }) })), row('Web address', text({ value: pr.url, ph: 'https://example.com', set: (v) => set(pr, 'url')(v.replace(/\/+$/, '')) })), fileRow('Icon', pr.favicon, 'images', set(pr, 'favicon')), row('Language', text({ value: pr.lang, set: (v) => set(pr, 'lang')(v || 'en') })),
      row('Smooth scrolling', toggle({ value: pr.smooth, label: 'Smooth scrolling', set: set(pr, 'smooth') })), row('Fade between pages', toggle({ value: pr.transitions, label: 'Fade between pages', set: set(pr, 'transitions') })),
      pr.copied?.length ? [row('Open the original site', toggle({ value: !!pr.leave, label: 'Open the original site', set: set(pr, 'leave') })), h('p', { class: 'hint' }, `Copied from ${pr.copied.join(', ')}. Links to pages you haven’t copied do nothing. Switch this on to send visitors to the original instead.`)] : null,
    ]),
    section('p-lang', 'Languages', [
      h('p', { class: 'hint' }, `The site is written in ${langName(pr.lang || 'en')}. Each language you add gets its own pages, such as /fr/.`),
      ...langsOf(pr).map((l) => h('div', { class: 'row' }, h('span', { class: 'grow' }, l.name, h('small', { class: 'dimtext' }, ` /${l.code}/`)), h('button', { class: 'btn small', onclick: () => translateDialog(l.code) }, 'Translate'), iconBtn('x', `Remove ${l.name}`, async () => { if (await confirmBox('Remove language', `Remove ${l.name} and everything translated into it?`, 'Remove', true)) { if (state.lang === l.code) state.lang = ''; st.commit(() => { state.project.langs = state.project.langs.filter((x) => x.code !== l.code); state.project.pages.forEach((q) => { if (q.tr) delete q.tr[l.code]; M.walk(q.root, (n) => { if (n.tr) delete n.tr[l.code]; }); }); }); } }, { size: 13 }))),
      select({ value: '', ph: 'Add a language', options: LANGUAGES.filter((c) => c !== (pr.lang || 'en') && !langsOf(pr).some((l) => l.code === c)).map((c) => [c, langName(c)]), set: (c) => { if (isLang(c)) st.commit(() => { (state.project.langs ||= []).push({ code: c, name: langName(c) }); }); } }),
      langsOf(pr).length ? h('p', { class: 'hint' }, 'Switch language in the top bar and type straight onto the page, or use Translate. Add Language links from Insert so visitors can change too.') : null,
    ]),
    redirectPart(pr),
    section('p3', 'Libraries', [
      h('p', { class: 'hint' }, 'Added automatically when an element needs them. Turn one on to use it in your own code.'),
      ...[['data', 'Data and accounts'], ['anime', 'anime.js'], ['3d', 'three.js'], ['lenis', 'Lenis'], ['lottie', 'Lottie']].map(([k, l]) => row(l, toggle({ value: pr.libs[k], label: l, set: (v) => st.commit(() => { pr.libs[k] = v; }) }))),
      ...pr.external.map((u, i) => h('div', { class: 'row' }, h('span', { class: 'grow mono clip', title: u }, u), iconBtn('x', 'Remove library', () => st.commit(() => { pr.external.splice(i, 1); }), { size: 13 }))),
      (() => { const i = h('input', { class: 'in mono', placeholder: 'Add any .js or .css address', onkeydown: (e) => { if (e.key === 'Enter') { if (!/^https:\/\/\S+$/.test(i.value.trim())) return toast('Use a full address that starts with https://'); const v = i.value.trim(); i.blur(); st.commit(() => { pr.external.push(v); }); } } }); return i; })(),
    ]),
    section('p4', 'Code', [h('div', { class: 'cols' }, h('button', { class: 'btn small', onclick: () => openCode('css', 'page') }, 'Page code'), h('button', { class: 'btn small', onclick: () => openCode('css', 'site') }, 'Site code'))]),
  ];
}
