import { N } from './model.js';
import { iconBody } from './util.js';
import { state } from './store.js';
import { moreTemplates } from './templates.js';
import { blogKit } from './blog.js';
import { setShape } from './shapes.js';
import { dataOf, allTables, signIns, SIGNINS } from './integrations.js';

const svgIcon = (name) => `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconBody(name)}</svg>`;
export const iconNode = (name, css = '') => N('svg', 'Icon', `width:28px;height:28px;${css}`, { html: svgIcon(name) });
const H = (html, css = '', x = {}) => N('heading', 'Heading', `font-size:clamp(32px, 4.4vw, 60px);font-weight:600;letter-spacing:-0.03em;${css}`, { html, ...x });
const P = (html, css = '', x = {}) => N('text', 'Text', `font-size:18px;color:var(--muted);${css}`, { html, ...x });
const Btn = (html, css = '', x = {}) => N('button', 'Button', `display:inline-block;padding:14px 24px;background:var(--accent);color:var(--on-accent);border-radius:10px;font-weight:600;${css}`, { html, attrs: { href: '#' }, hover: 'filter:brightness(1.12)', ...x });
const Ghost = (html, css = '', x = {}) => Btn(html, `background:transparent;color:var(--ink);border:1px solid var(--line);${css}`, { hover: 'border-color:var(--ink)', ...x });
const Box = (name, css, children = [], x = {}) => N('box', name, css, { children, ...x });
const Stack = (css, children, x = {}) => Box('Stack', `display:flex;flex-direction:column;gap:20px;${css}`, children, x);
const Row = (css, children, x = {}) => Box('Row', `display:flex;align-items:center;gap:16px;flex-wrap:wrap;${css}`, children, x);
const Grid = (n, css, children, x = {}) => Box('Grid', `display:grid;grid-template-columns:repeat(${n}, minmax(0, 1fr));gap:24px;${css}`, children, { tablet: `grid-template-columns:repeat(${Math.min(n, 2)}, minmax(0, 1fr))`, mobile: 'grid-template-columns:minmax(0, 1fr)', ...x });
const Sec = (name, css, children, x = {}) => N('section', name, `display:flex;flex-direction:column;gap:32px;padding:120px 6vw;${css}`, { children, mobile: 'padding-top:72px;padding-bottom:72px', ...x });
const Img = (css = '', x = {}) => N('image', 'Image', `width:100%;aspect-ratio:4 / 3;object-fit:cover;border-radius:12px;${css}`, { attrs: { src: '', alt: '' }, ...x });
const Card = (children, css = '', x = {}) => Box('Card', `display:flex;flex-direction:column;gap:12px;padding:32px;background:var(--surface);border-radius:16px;${css}`, children, x);
const Shape3D = (fx, css = '', x = {}) => N('model', '3D object', `width:100%;height:480px;${css}`, { fx: { w3d: { shape: 'knot', material: 'glossy', color: 'var(--accent)', spin: 0.3, ...fx } }, ...x });
const Field = (label, attrs, tag = 'input') => N('input', label, 'width:100%;padding:14px 16px;background:var(--bg);border:1px solid var(--line);border-radius:10px;', { tag, attrs: { placeholder: label, 'aria-label': label, ...attrs }, focus: 'border-color:var(--accent)', ...(tag === 'textarea' ? { html: '' } : {}) });
const PALETTE = ['#0a1226', '#2456ff', '#ff6a5c', '#ffd8a8'];
const shader = (type, name, colors, css = '', x = {}) => N('section', name, `display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;min-height:80vh;padding:120px 6vw;text-align:center;${css}`, { children: [], fx: { shader: { type, colors, speed: 1, scale: 1, grain: 0.05, mouse: true } }, ...x });
const BLOBS = [
  'M421,302Q408,354,362,389Q316,424,258,427Q200,430,146,401Q92,372,79,311Q66,250,86,194Q106,138,155,104Q204,70,262,72Q320,74,370,106Q420,138,427,194Q434,250,421,302Z',
  'M438,315Q437,380,380,410Q323,440,264,421Q205,402,144,396Q83,390,66,320Q49,250,71,184Q93,118,157,96Q221,74,284,71Q347,68,389,118Q431,168,435,209Q439,250,438,315Z',
  'M406,306Q419,362,370,396Q321,430,262,441Q203,452,163,406Q123,360,87,305Q51,250,80,190Q109,130,164,97Q219,64,279,74Q339,84,384,126Q429,168,411,209Q393,250,406,306Z',
];
const item = (title, body, open) => N('box', title, 'padding:22px 0;border-width:0 0 1px 0;border-style:solid;border-color:var(--line)', { tag: 'details', attrs: open ? { open: true } : {}, children: [N('text', 'Question', 'font-weight:600;font-size:19px', { tag: 'summary', html: title }), P(body, 'padding-top:12px;font-size:17px;max-width:65ch')] });

const words = (s) => { const t = s.replace(/_/g, ' '); return t[0].toUpperCase() + t.slice(1); };
const D = () => dataOf(state.project), firstTable = () => D().tables[0]?.name || '';
const tableOf = (name) => allTables(D()).find((t) => t.name === name);
const Submit = (label, css = '') => Btn(label, `align-self:flex-start;${css}`, { tag: 'button', attrs: { type: 'submit' } });
export function fieldFor(f) {
  const label = words(f.name), a = { name: f.name, ...(f.required ? { required: true } : {}), ...(f.max ? { maxlength: String(f.max) } : {}) };
  if (f.type === 'yesno') return N('box', label, 'display:flex;align-items:center;gap:10px', { tag: 'label', children: [N('input', label, 'width:20px;height:20px', { attrs: { type: 'checkbox', name: f.name } }), N('text', 'Label', '', { tag: 'span', html: label })] });
  if (f.type === 'longtext' || ['message', 'question'].includes(f.name)) return Field(label, { ...a, rows: '5' }, 'textarea');
  if (f.type === 'choice') { const s = Field(label, a, 'select'); delete s.attrs.placeholder; s.html = `<option value="">${label}</option>${(f.options || []).map((o) => `<option>${o.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</option>`).join('')}`; return s; }
  return Field(label, { ...a, type: { email: 'email', url: 'url', number: 'number', integer: 'number', date: 'date' }[f.type] || (f.name === 'email' ? 'email' : 'text'), ...(f.type === 'number' ? { step: 'any' } : {}) });
}
export const fieldsFor = (o) => (o.connect ? D().apis.find((x) => x.name === o.connect)?.params || [] : (tableOf(o.table)?.fields || []).filter((f) => !f.locked && f.type !== 'link')).map(fieldFor);
export const recordCard = (table) => Card((tableOf(table)?.fields || [{ name: 'title' }, { name: 'text' }]).filter((f) => !f.hidden).map((f, i) => (i ? P(words(f.name), 'font-size:16px', { name: words(f.name), fx: { 'show-field': { field: f.name } } }) : H(words(f.name), 'font-size:24px', { tag: 'h3', name: words(f.name), fx: { 'show-field': { field: f.name } } }))), '', { name: 'Record' });
const DataForm = (name, o, button) => N('form', name, 'display:flex;flex-direction:column;gap:14px;width:100%;max-width:520px', { attrs: { method: 'post' }, fx: { save: o }, children: [...(fieldsFor(o).length ? fieldsFor(o) : [Field('Message', { name: 'message', rows: '5' }, 'textarea')]), Submit(button)] });
const providerButton = (p) => Ghost(`Continue with ${SIGNINS[p]?.[0] || 'Google'}`, 'width:100%;text-align:center', { tag: 'button', name: `${SIGNINS[p]?.[0] || 'Google'} button`, attrs: {}, fx: { 'signin-with': { provider: p } } });
const AUTH = { signin: ['Sign in', 'Sign in'], signup: ['Create an account', 'Create account'], magic: ['Sign in by email', 'Email me a link'], forgot: ['Reset your password', 'Send reset link'], newpassword: ['Choose a new password', 'Save password'] };
export const authFields = (kind) => [...(kind === 'newpassword' ? [] : [Field('Email', { type: 'email', name: 'email', required: true, autocomplete: 'email' })]), ...(['signin', 'signup', 'newpassword'].includes(kind) ? [Field('Password', { type: 'password', name: 'password', required: true, minlength: kind === 'signin' ? '' : '10', autocomplete: kind === 'signin' ? 'current-password' : 'new-password' })] : []), Submit(AUTH[kind][1], 'width:100%')];
function AuthBox(kind) {
  const d = D(), mail = !d.db || d.db === 'supabase', social = ['signin', 'signup'].includes(kind) ? (signIns(d).length ? signIns(d) : mail ? [] : ['google']) : [];
  return Box(AUTH[kind][0], 'display:flex;flex-direction:column;gap:14px;width:100%;max-width:400px', [H(AUTH[kind][0], 'font-size:32px', { tag: 'h2' }), ...social.map(providerButton),
    ...(mail ? [N('form', 'Email form', 'display:flex;flex-direction:column;gap:14px;width:100%', { attrs: { method: 'post' }, fx: { 'auth-form': { kind } }, children: authFields(kind) })] : [])]);
}

const theme = (v, head, body) => ({ colors: [['bg', 'Background'], ['surface', 'Surface'], ['ink', 'Text'], ['muted', 'Muted text'], ['line', 'Lines'], ['accent', 'Accent'], ['on-accent', 'On accent']].map(([key, name], i) => ({ key, name, value: v[i] })), fonts: { head, body } });
const kit = blogKit({ N, H, P, Btn, Ghost, Box, Stack, Row, Grid, Sec, Field, theme });
export const addBlog = kit.addBlog;

export const ELEMENTS = [
  { group: 'Layout', items: [
    ['section', 'Section', 'rows-3', () => Sec('Section', '', [])],
    ['stack', 'Stack', 'align-vertical-space-around', () => Stack('padding:16px', [])],
    ['row', 'Row', 'align-horizontal-space-around', () => Row('padding:16px', [])],
    ['grid', 'Grid', 'layout-grid', () => Grid(3, 'padding:16px', [Card([]), Card([]), Card([])])],
    ['free', 'Free layers', 'layers', () => N('section', 'Free layers', 'position:relative;height:640px;overflow:hidden', { free: true, children: [] })],
    ['box', 'Box', 'square', () => Box('Box', 'padding:32px;background:var(--surface);border-radius:16px')],
  ] },
  { group: 'Basics', items: [
    ['heading', 'Heading', 'heading', () => H('Write a headline')],
    ['text', 'Text', 'type', () => P('Write something here. Double-click to edit.', 'max-width:60ch')],
    ['button', 'Button', 'mouse-pointer-click', () => Btn('Button')],
    ['image', 'Image', 'image', () => Img()],
    ['video', 'Video', 'clapperboard', () => N('video', 'Video', 'width:100%;aspect-ratio:16 / 9;object-fit:cover;border-radius:12px;background-color:var(--surface)', { attrs: { src: '', autoplay: true, muted: true, loop: true, playsinline: true } })],
    ['icon', 'Icon', 'star', () => iconNode('star')],
    ['shape', 'Shape', 'shapes', () => { const n = Box('Shape', 'width:160px;height:160px;background:var(--accent)'); setShape(n, 'circle'); return n; }],
    ['divider', 'Divider', 'minus', () => N('box', 'Divider', 'width:100%;height:1px;background:var(--line)')],
  ] },
  { group: '3D and motion', items: [
    ['model', '3D model', 'box', () => Shape3D({ material: 'original', src: '' }, '', { name: '3D model' })],
    ['shape3d', '3D shape', 'torus', () => Shape3D({ material: 'chrome', color: '#d6d9e0' }, '', { name: '3D shape' })],
    ['frames', 'Frame by frame', 'film', () => N('frames', 'Frame animation', 'width:100%;max-width:480px;aspect-ratio:1 / 1', { fx: { frames: { images: [], fps: 12, mode: 'loop' } } })],
    ['lottie', 'Lottie', 'sparkles', () => N('lottie', 'Lottie', 'width:320px;aspect-ratio:1 / 1', { fx: { lottie: { src: '', loop: true, mode: 'auto', speed: 1 } } })],
    ['kinetic', 'Animated text', 'whole-word', () => H('Words that arrive one by one', 'font-size:clamp(40px, 6vw, 88px)', { name: 'Animated text', fx: { text: { effect: 'rise', by: 'chars', stagger: 28, duration: 900 } } })],
    ['scrolltext', 'Scroll-lit text', 'text-select', () => H('This paragraph lights up word by word as you scroll through it, so people read it at your pace.', 'font-size:clamp(28px, 3.6vw, 52px);max-width:26ch;line-height:1.25', { name: 'Scroll-lit text', tag: 'p', fx: { text: { scrub: true, by: 'words' } } })],
    ['counter', 'Counter', 'hash', () => N('heading', 'Counter', 'font-size:72px;font-weight:600;letter-spacing:-0.04em;font-variant-numeric:tabular-nums', { tag: 'p', html: '1,250+', fx: { counter: { from: 0, duration: 1800 } } })],
    ['draw', 'Line drawing', 'signature', () => N('svg', 'Line drawing', 'width:100%;max-width:560px;color:var(--ink)', { html: '<svg viewBox="0 0 560 200" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M10 150C60 20 110 20 120 100s-60 80-40 20S190 20 210 90s-30 90 10 60 40-120 80-110-20 130 30 110 50-120 90-100-30 110 20 100 40-60 100-90"/><path d="M20 182C160 168 380 168 540 178"/></svg>', fx: { draw: { duration: 2400, stagger: 300 } } })],
    ['morph', 'Morphing blob', 'droplet', () => N('svg', 'Morphing blob', 'width:360px;color:var(--accent)', { html: `<svg viewBox="0 0 500 500" fill="currentColor"><path d="${BLOBS[0]}"/></svg>`, fx: { morph: { shapes: BLOBS.slice(1), duration: 2200, hold: 100 } } })],
    ['marquee', 'Marquee', 'move-horizontal', () => N('box', 'Marquee', 'width:100%;gap:56px;padding:24px 0', { fx: { marquee: { speed: 70, pause: true } }, children: ['Design', 'Motion', 'Three dimensions', 'Code'].map((t) => N('text', t, 'font-family:var(--font-head);font-size:48px;font-weight:600;white-space:nowrap', { html: t })) })],
  ] },
  { group: 'Backgrounds', items: [
    ['sh-mesh', 'Soft gradient', 'blend', () => shader('mesh', 'Gradient background', ['#fbd9c5', '#f2805a', '#8fc7d9', '#f7f1e8'])],
    ['sh-aurora', 'Aurora', 'sunrise', () => shader('aurora', 'Aurora background', ['#050d14', '#0fae8b', '#2f6bd8', '#c9f5dd'], 'color:#ffffff')],
    ['sh-liquid', 'Liquid', 'waves', () => shader('liquid', 'Liquid background', ['#1b0f14', '#c9402f', '#f3a35c', '#ffe9cf'], 'color:#ffffff')],
    ['sh-waves', 'Light waves', 'audio-waveform', () => shader('waves', 'Wave background', PALETTE, 'color:#ffffff')],
    ['sh-grid', 'Reactive dots', 'grip', () => shader('grid', 'Dot background', ['#0c0d0f', '#4a4f57', '#ffffff', '#6fd3ff'], 'color:#ffffff')],
    ['sh-stars', 'Star flight', 'rocket', () => shader('stars', 'Star background', ['#04050a', '#ffffff', '#9ec5ff', '#ffffff'], 'color:#ffffff')],
    ['sh-halftone', 'Halftone', 'circle-dot', () => shader('halftone', 'Halftone background', ['#f3efe6', '#d8452b', '#f0a12c', '#ffffff'])],
    ['sh-ripple', 'Ripple', 'target', () => shader('ripple', 'Ripple background', ['#07161c', '#0f5c6b', '#5fd0c5', '#ffffff'], 'color:#ffffff')],
    ['particles', 'Particles', 'network', () => N('section', 'Particles', 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;min-height:80vh;padding:120px 6vw;background:#0d1117;color:#ffffff;text-align:center', { fx: { particles: { type: 'network', count: 90, size: 2, speed: 1, color: '#8fb8ff' } } })],
  ] },
  { group: 'Scroll scenes', items: [
    ['pin', 'Pinned scene', 'pin', () => N('section', 'Pinned scene', 'height:300vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;padding:0 6vw;text-align:center', { fx: { scene: { type: 'pin' } }, children: [
      H('This stays put while you scroll', 'font-size:clamp(40px, 7vw, 104px);max-width:14ch', { fx: { scroll: { scale: [0.6, 1.15], opacity: [0.2, 1] } } }), P('Anything inside follows the scene as it plays.')] })],
    ['horizontal', 'Sideways scroll', 'gallery-horizontal', () => N('section', 'Sideways scroll', 'align-items:center;gap:32px', { fx: { scene: { type: 'horizontal' } }, children: ['One', 'Two', 'Three', 'Four'].map((t, i) => Card([H(t), P('Swap this panel for anything you like.')], `width:min(76vw, 720px);height:64vh;justify-content:flex-end;padding:40px;${i % 2 ? 'background:var(--accent);color:var(--on-accent)' : ''}`)) })],
    ['stackcards', 'Stacking cards', 'gallery-vertical-end', () => N('section', 'Stacking cards', 'display:flex;flex-direction:column;gap:32px;padding:80px 6vw', { fx: { scene: { type: 'stack' } }, children: ['First', 'Second', 'Third'].map((t, i) => Card([H(t), P('Each card slides over the last.')], `min-height:70vh;padding:48px;border-radius:28px;justify-content:space-between;${['', 'background:var(--ink);color:var(--bg);', 'background:var(--accent);color:var(--on-accent);'][i]}`)) })],
    ['progress', 'Scroll progress', 'loader', () => N('box', 'Scroll progress', 'position:fixed;top:0;left:0;width:100%;height:4px;background:var(--accent);z-index:100', { fx: { progress: { on: true } } })],
  ] },
  { group: 'Glass', items: [
    ['glass', 'Liquid glass', 'droplets', () => N('box', 'Liquid glass', 'width:320px;max-width:100%;height:200px;border-radius:40px;background:rgb(255 255 255 / .08);box-shadow:0 18px 50px rgb(0 0 0 / .18)', { fx: { glass: { type: 'liquid' } } })],
    ['glassbtn', 'Glass button', 'mouse-pointer-click', () => Btn('Glass button', 'background:rgb(255 255 255 / .12);color:inherit;border-radius:99px;padding:18px 34px', { name: 'Glass button', fx: { glass: { type: 'liquid', edge: 20, bend: 30 } }, hover: 'scale:1.05' })],
    ['glassrib', 'Ribbed glass', 'align-justify', () => N('box', 'Ribbed glass', 'width:320px;max-width:100%;height:240px;border-radius:16px;background:rgb(255 255 255 / .06)', { fx: { glass: { type: 'ribbed' } } })],
  ] },
  { group: 'Interactive', items: [
    ['tilt', 'Tilt card', 'rotate-3d', () => Card([iconNode('gem', 'color:var(--accent)'), H('Tilt card', 'font-size:28px', { tag: 'h3' }), P('Leans towards the pointer.')], 'position:relative;max-width:360px', { name: 'Tilt card', fx: { tilt: { max: 14, glare: true } } })],
    ['spot', 'Spotlight card', 'lightbulb', () => Card([H('Spotlight', 'font-size:28px;color:#ffffff', { tag: 'h3' }), P('A soft light follows the pointer.', 'color:#a9b0bb')], 'position:relative;max-width:360px;background:#14171c;border:1px solid #272c34', { name: 'Spotlight card', fx: { spotlight: { color: 'rgb(130 180 255 / .22)', size: 320 } } })],
    ['magnet', 'Magnetic button', 'magnet', () => Btn('Pull me', 'padding:20px 36px;border-radius:999px', { name: 'Magnetic button', fx: { magnetic: { strength: 0.4 } } })],
    ['slider', 'Slider', 'gallery-horizontal-end', () => N('box', 'Slider', 'width:100%;gap:16px', { fx: { slider: { arrows: true, dots: true, autoplay: 0 } }, children: [1, 2, 3].map((i) => Box(`Slide ${i}`, 'display:flex;align-items:center;justify-content:center;width:100%;height:440px;background:var(--surface);border-radius:16px', [H(`Slide ${i}`)])) })],
    ['tabs', 'Tabs', 'panel-top', () => N('box', 'Tabs', 'width:100%', { fx: { tabs: { on: true } }, children: ['Overview', 'Details', 'Support'].map((t) => Box(t, 'display:flex;flex-direction:column;gap:12px;padding:8px 0', [H(t, 'font-size:28px', { tag: 'h3' }), P('Rename this layer to rename its tab.')])) })],
    ['accordion', 'Accordion', 'list-collapse', () => Box('Accordion', 'width:100%', [item('First question', 'A clear, short answer.', true), item('Second question', 'Another answer.')])],
    ['compare', 'Before and after', 'flip-horizontal-2', () => N('box', 'Before and after', 'width:100%;aspect-ratio:16 / 9;border-radius:16px', { fx: { compare: { on: true } }, children: [Img('', { name: 'Before' }), Img('', { name: 'After' })] })],
    ['trail', 'Image trail', 'mouse-pointer-2', () => N('section', 'Image trail', 'display:flex;align-items:center;justify-content:center;min-height:80vh', { fx: { trail: { spacing: 90 } }, children: [H('Move around in here'), ...[1, 2, 3, 4].map((i) => N('image', `Trail image ${i}`, '', { attrs: { src: '', alt: '' } }))] })],
    ['modal', 'Pop-up', 'app-window', () => {
      const close = Btn('Close', 'align-self:flex-start');
      const modal = N('box', 'Pop-up', 'display:none;position:fixed;inset:0;z-index:50;background:rgb(0 0 0 / .55);padding:24px;overflow:auto', { css: '&.is-shown { display: grid; place-items: center; }', children: [Card([H('Pop-up title', 'font-size:32px'), P('Put a message, a form or a video here.'), close], 'width:min(560px, 100%);background:var(--bg)')] });
      close.actions = [{ do: 'hide', target: modal.id }];
      return Box('Pop-up and trigger', '', [Btn('Open pop-up', '', { actions: [{ do: 'show', target: modal.id }] }), modal]);
    }],
  ] },
  { group: 'Visitor choices', items: [
    ['looktoggle', 'Light and dark switch', 'sun-moon', () => N('button', 'Light and dark switch', 'width:44px;height:44px;padding:11px;border-radius:99px;color:var(--ink)', { tag: 'button', html: svgIcon('sun').replace('<svg ', '<svg class="w-sun" ') + svgIcon('moon').replace('<svg ', '<svg class="w-moon" '), attrs: { 'aria-label': 'Switch between light and dark' }, hover: 'background:var(--surface)', fx: { 'look-toggle': {} } })],
    ['langs', 'Language links', 'languages', () => N('embed', 'Language links', 'display:flex;flex-wrap:wrap;gap:16px;font-size:16px', { classes: ['w-langs'], attrs: { 'aria-label': 'Language', role: 'navigation' }, fx: { langs: {} } })],
  ] },
  { group: 'Data and accounts', items: [
    ['datalist', 'Record list', 'table-properties', () => Grid(3, '', [recordCard(firstTable())], { name: 'Record list', fx: { list: { table: firstTable(), limit: 12, sort: '-created_at' } } })],
    ['dataform', 'Save to table', 'database', () => DataForm('Save form', { table: firstTable() }, 'Save')],
    ['service', 'Service form', 'plug', () => DataForm('Service form', { connect: D().apis.find((a) => a.params?.length)?.name || '' }, 'Send')],
    ['ask', 'Ask AI', 'bot-message-square', () => { const f = DataForm('Question form', { connect: D().apis.find((a) => a.params?.some((p) => p.name === 'question'))?.name || 'ask' }, 'Ask'); f.children = [Field('Ask a question', { name: 'question', rows: '3', required: true }, 'textarea'), Submit('Ask')]; return Box('Ask AI', 'display:flex;flex-direction:column;gap:20px;width:100%;max-width:640px', [f, P('The answer appears here.', 'color:var(--ink)', { name: 'Answer', fx: { answer: { on: true } } })]); }],
    ['pay', 'Pay button', 'credit-card', () => Btn('Buy now', 'align-self:flex-start', { name: 'Pay button', tag: 'button', attrs: {}, fx: { connect: { name: D().apis.find((a) => a.redirect)?.name || 'checkout' } } })],
    ['signin', 'Sign in', 'log-in', () => AuthBox('signin')],
    ['signup', 'Sign up', 'user-plus', () => AuthBox('signup')],
    ['magic', 'Email link', 'mail', () => AuthBox('magic')],
    ['forgot', 'Forgot password', 'key-round', () => AuthBox('forgot')],
    ['newpass', 'New password', 'lock-keyhole', () => AuthBox('newpassword')],
    ['members', 'Signed-in area', 'user-check', () => Box('Signed-in area', 'display:flex;align-items:center;gap:16px', [P('Name', 'color:var(--ink)', { name: 'Person’s name', fx: { me: { on: true } } }), Ghost('Sign out', 'padding:10px 18px', { tag: 'button', attrs: {}, fx: { signout: { on: true } } })], { fx: { for: { who: 'in' } } })],
    ['guests', 'Signed-out area', 'user-x', () => Box('Signed-out area', 'padding:16px', [], { fx: { for: { who: 'out' } } })],
    ['remove', 'Delete button', 'trash-2', () => Ghost('Delete', 'padding:8px 14px;font-size:15px', { tag: 'button', name: 'Delete button', attrs: {}, fx: { delete: { on: true } } })],
  ] },
  { group: 'Blog', items: kit.items },
  { group: 'Forms and embeds', items: [
    ['booking', 'Booking calendar', 'calendar-days', () => N('iframe', 'Booking calendar', 'width:100%;height:700px;border-radius:12px', { attrs: { src: '', title: 'Booking calendar', loading: 'lazy' } })],
    ['survey', 'Typeform or survey', 'list-checks', () => N('iframe', 'Survey', 'width:100%;height:560px;border-radius:12px', { attrs: { src: '', title: 'Survey', loading: 'lazy' } })],
    ['music', 'Spotify or audio', 'music', () => N('iframe', 'Music', 'width:100%;height:152px;border-radius:12px', { attrs: { src: '', title: 'Music player', loading: 'lazy' } })],
    ['form', 'Form', 'clipboard-list', () => N('form', 'Form', 'display:flex;flex-direction:column;gap:14px;width:100%;max-width:520px', { attrs: { method: 'post', action: '' }, children: [Field('Your name', { name: 'name', required: true }), Field('Email', { type: 'email', name: 'email', required: true }), Field('Message', { name: 'message', rows: 5 }, 'textarea'), Btn('Send', 'align-self:flex-start', { tag: 'button', attrs: { type: 'submit' } })] })],
    ['input', 'Field', 'text-cursor-input', () => Field('Your answer', { type: 'text', name: 'field' })],
    ['youtube', 'YouTube / Vimeo', 'circle-play', () => N('iframe', 'Video embed', 'width:100%;aspect-ratio:16 / 9;border-radius:12px', { attrs: { src: '', title: 'Video', allowfullscreen: true, loading: 'lazy' } })],
    ['map', 'Map or page', 'map-pin', () => N('iframe', 'Page embed', 'width:100%;height:420px;border-radius:12px', { attrs: { src: 'https://www.openstreetmap.org/export/embed.html?bbox=-0.14%2C51.49%2C-0.10%2C51.52&layer=mapnik', title: 'Map', loading: 'lazy' } })],
    ['embed', 'Custom code', 'code', () => N('embed', 'Custom code', 'width:100%', { html: '<p>Your own HTML goes here. Open the code panel to edit it.</p>' })],
  ] },
];

const navLinks = (list) => list.map((t) => N('button', t, 'color:inherit;font-size:16px', { html: t, attrs: { href: '#' }, hover: 'opacity:.6' }));
const Nav = (brand, links, cta, css = '') => {
  const menu = Box('Menu', 'display:flex;align-items:center;gap:32px', [...navLinks(links), Btn(cta, 'padding:10px 18px;font-size:16px')], { mobile: 'display:none;position:absolute;top:100%;left:0;right:0;flex-direction:column;align-items:flex-start;padding:24px 6vw;background:var(--bg);border-width:0 0 1px 0;border-style:solid;border-color:var(--line)', css: '@media (max-width: 599px) { &.is-shown { display: flex; } }' });
  const burger = N('button', 'Menu button', 'display:none;width:44px;height:44px;padding:10px', { tag: 'button', html: svgIcon('menu'), attrs: { 'aria-label': 'Menu' }, mobile: 'display:block', actions: [{ do: 'toggle', target: menu.id }] });
  return N('section', 'Navigation', `display:flex;align-items:center;justify-content:space-between;padding:18px 6vw;position:sticky;top:0;z-index:20;background:var(--bg);${css}`, { tag: 'header', children: [N('button', 'Logo', 'font-family:var(--font-head);font-weight:700;font-size:20px;letter-spacing:-0.02em', { html: brand, attrs: { href: '#' } }), menu, burger] });
};
const Footer = (brand, line, links) => N('section', 'Footer', 'display:flex;justify-content:space-between;gap:32px;flex-wrap:wrap;padding:56px 6vw;border-width:1px 0 0 0;border-style:solid;border-color:var(--line)', { tag: 'footer', children: [Stack('gap:6px', [N('text', 'Brand', 'font-family:var(--font-head);font-weight:700;font-size:20px', { html: brand }), P(line, 'font-size:16px')]), Row('gap:28px', navLinks(links))] });

export const BLOCKS = [
  ['b-nav', 'Navigation', () => Nav('Brand', ['Work', 'About', 'Contact'], 'Get started')],
  ['b-hero-split', 'Hero with 3D', () => N('section', 'Hero', 'display:grid;grid-template-columns:1.1fr 1fr;align-items:center;gap:48px;min-height:88vh;padding:80px 6vw', { tablet: 'grid-template-columns:minmax(0, 1fr)', children: [
    Stack('gap:24px;align-items:flex-start', [H('Say the one thing that matters', 'font-size:clamp(44px, 6.4vw, 96px);line-height:1', { tag: 'h1', fx: { text: { effect: 'rise', by: 'words', stagger: 70 } } }), P('Follow it with a sentence that explains who it is for and why they should care.', 'font-size:20px;max-width:46ch'), Row('', [Btn('Get started'), Ghost('See how it works')])]),
    Shape3D({ material: 'holo', color: '#dfe6f5', mouse: 1, scrollSpin: 0.5 }, 'height:min(72vh, 640px)')] })],
  ['b-hero-shader', 'Hero with aurora', () => { const s = shader('aurora', 'Hero', ['#050d14', '#0fae8b', '#2f6bd8', '#c9f5dd'], 'color:#ffffff;min-height:100vh'); s.children = [H('A headline over living light', 'font-size:clamp(44px, 7.5vw, 116px);line-height:1;max-width:13ch', { tag: 'h1', fx: { text: { effect: 'blur', by: 'chars', stagger: 24 } } }), P('The background reacts to the pointer and runs on the graphics card.', 'color:rgb(255 255 255 / .75);font-size:20px;max-width:44ch'), Btn('Call to action', 'background:#ffffff;color:#06121a', { fx: { magnetic: { strength: 0.35 } } })]; return s; }],
  ['b-features', 'Feature bento', () => Sec('Features', '', [H('Three reasons to stay', 'max-width:16ch'), Grid(3, '', [
    Card([iconNode('zap', 'color:var(--accent)'), H('Quick to start', 'font-size:26px', { tag: 'h3' }), P('Explain the first benefit in one or two plain sentences.')], 'grid-column:span 2;min-height:300px;justify-content:space-between', { mobile: 'grid-column:auto' }),
    Card([iconNode('shield-check'), H('Safe by default', 'font-size:26px', { tag: 'h3' }), P('What people worry about, answered.', 'color:inherit;opacity:.8')], 'justify-content:space-between;background:var(--accent);color:var(--on-accent)'),
    Card([iconNode('layers', 'color:var(--accent)'), H('Grows with you', 'font-size:26px', { tag: 'h3' }), P('How it holds up a year from now.')], 'justify-content:space-between;min-height:260px'),
    Card([iconNode('heart-handshake', 'color:var(--accent)'), H('Real support', 'font-size:26px', { tag: 'h3' }), P('Who answers when something goes wrong, and how fast.')], 'grid-column:span 2;justify-content:space-between', { mobile: 'grid-column:auto' }),
  ], { fx: { reveal: { type: 'fade-up', duration: 800, stagger: 90 } } })])],
  ['b-split', 'Text and image', () => Sec('Text and image', 'display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));align-items:center;gap:6vw', [Img('aspect-ratio:4 / 5', { fx: { reveal: { type: 'wipe-up', duration: 1100 } } }), Stack('align-items:flex-start', [H('Tell the story behind it'), P('Use this space for the longer version. Two or three sentences are usually enough before people want to see something.', 'max-width:52ch'), Ghost('Read more')])], { tablet: 'grid-template-columns:minmax(0, 1fr)' })],
  ['b-stats', 'Numbers', () => Sec('Numbers', '', [Grid(3, 'gap:48px', [['1,250+', 'projects finished'], ['98%', 'would recommend us'], ['14', 'countries']].map(([a, b]) => Stack('gap:4px', [N('heading', 'Number', 'font-size:clamp(48px, 6vw, 88px);font-weight:600;letter-spacing:-0.04em;font-variant-numeric:tabular-nums', { tag: 'p', html: a, fx: { counter: { from: 0, duration: 1800 } } }), P(b)])))])],
  ['b-quote', 'Quote', () => Sec('Quote', 'align-items:center;text-align:center', [H('“A quote from someone your visitors would trust, kept short enough to read in one breath.”', 'font-weight:500;max-width:24ch', { tag: 'blockquote', fx: { text: { scrub: true, by: 'words' } } }), P('Name, role')])],
  ['b-pricing', 'Pricing', () => Sec('Pricing', 'align-items:center', [H('Simple pricing', 'text-align:center'), Grid(3, 'width:100%;max-width:1100px', [['Starter', '$0', 'For trying things out'], ['Studio', '$24', 'For people who ship weekly'], ['Company', '$80', 'For teams that need control']].map(([n, p, d], i) => Card([H(n, 'font-size:22px;letter-spacing:0', { tag: 'h3' }), N('text', 'Price', 'font-family:var(--font-head);font-size:56px;font-weight:600;letter-spacing:-0.04em;line-height:1.1', { html: p }), P(d, i === 1 ? 'color:inherit;opacity:.75' : ''), i === 1 ? Btn('Choose Studio', 'margin-top:24px;text-align:center') : Ghost(`Choose ${n}`, 'margin-top:24px;text-align:center')], i === 1 ? 'background:var(--ink);color:var(--bg)' : '')))])],
  ['b-faq', 'Questions', () => Sec('Questions', 'display:grid;grid-template-columns:1fr 1.6fr;gap:6vw', [H('Good questions'), Box('Accordion', '', [item('How long does it take?', 'Give a real number here. People trust specifics.', true), item('Can I change my mind later?', 'Explain what happens and what it costs.'), item('Who do I talk to?', 'Name a person or a team, and how to reach them.')])], { tablet: 'grid-template-columns:minmax(0, 1fr)' })],
  ['b-contact', 'Contact', () => Sec('Contact', 'display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:6vw;background:var(--surface)', [Stack('', [H('Start a conversation'), P('Say what happens after someone presses send, and how soon they will hear back.', 'max-width:40ch')]), make('form')], { tablet: 'grid-template-columns:minmax(0, 1fr)' })],
  ['b-footer', 'Footer', () => Footer('Brand', 'One line about what you do.', ['Privacy', 'Terms', 'Instagram'])],
];

export function make(key) {
  for (const g of ELEMENTS) { const e = g.items.find((i) => i[0] === key); if (e) return e[3](); }
  const b = BLOCKS.find((x) => x[0] === key);
  return b ? b[2]() : null;
}

export const TEMPLATES = [
  { key: 'blank', name: 'Blank', note: 'An empty page', theme: null, sections: () => [] },
  { key: 'launch', name: 'Launch', note: '3D product page', theme: theme(['#0b0d0e', '#15181a', '#f2f4f3', '#98a19e', '#262b2d', '#c8f560', '#10130a'], 'Space Grotesk', 'Space Grotesk'), smooth: true, sections: () => {
    const scene = make('pin');
    scene.name = 'Turntable'; scene.styles.desktop.height = '260vh';
    scene.children = [
      Shape3D({ shape: 'torus', material: 'chrome', color: '#e7ebe6', spin: 0.1, scrollSpin: 1.4, scrollTilt: 50, scrollZoom: 0.7, orbit: false }, 'position:absolute;inset:0;height:100%'),
      H('Turned from a single block.', 'position:relative;font-size:clamp(40px, 7vw, 108px);line-height:1;max-width:11ch;mix-blend-mode:difference;color:#ffffff', { fx: { scroll: { y: [160, -160], opacity: [-0.3, 1.6] } } }),
    ];
    return [Nav('Orbit', ['Design', 'Specs', 'Journal'], 'Pre-order', 'background:rgb(11 13 14 / .72);backdrop-filter:blur(14px)'),
      N('section', 'Hero', 'display:flex;flex-direction:column;justify-content:flex-end;gap:24px;min-height:calc(100vh - 80px);padding:0 6vw 64px 6vw', { fx: { shader: { type: 'waves', colors: ['#0b0d0e', '#c8f560', '#4ea58c', '#f2f4f3'], speed: 0.7, scale: 1, grain: 0.06, mouse: true } }, children: [
        H('A speaker shaped by sound', 'font-size:clamp(52px, 9.5vw, 156px);line-height:.94;letter-spacing:-0.05em;max-width:9ch', { tag: 'h1', fx: { text: { effect: 'rise', by: 'chars', stagger: 26, duration: 1000 } } }),
        Row('justify-content:space-between', [P('Orbit fills the room from the middle of it. Ships in March.', 'max-width:34ch;font-size:20px'), Btn('Pre-order for $349', 'border-radius:999px;padding:18px 30px', { fx: { magnetic: { strength: 0.3 } } })])] }),
      scene,
      Sec('Statement', 'padding-top:160px;padding-bottom:160px', [H('Most speakers point at you. Orbit doesn’t. Nine drivers sit on a ring, so every seat in the room gets the same record.', 'font-size:clamp(28px, 4vw, 60px);line-height:1.2;font-weight:500;max-width:24ch', { tag: 'p', fx: { text: { scrub: true, by: 'words' } } })]),
      BLOCKS.find((b) => b[0] === 'b-stats')[2](), make('b-faq'),
      Footer('Orbit', 'Made in small batches.', ['Support', 'Privacy', 'Press'])];
  } },
  { key: 'studio', name: 'Studio', note: 'Portfolio with sideways scroll', theme: theme(['#e9ebe6', '#dadfd6', '#1c2a22', '#5b6b61', '#c3cbc0', '#1d5a3c', '#f2f5ee'], 'Bricolage Grotesque', 'Hanken Grotesk'), smooth: true, sections: () => {
    const h = make('horizontal'); h.name = 'Projects';
    h.children = [['Harbour library', '#1d5a3c', '#eef2e9'], ['Field notes', '#d9b24c', '#2b230c'], ['Night market', '#1c2a22', '#e9ebe6'], ['Salt house', '#b9c9d6', '#1b2933']].map(([t, bg, fg], i) => Box(t, `position:relative;display:flex;flex-direction:column;justify-content:space-between;width:min(80vw, 680px);height:70vh;padding:36px;background:${bg};color:${fg};border-radius:4px`, [Shape3D({ shape: ['cube', 'capsule', 'gem', 'cylinder'][i], material: 'matte', color: bg, rotX: 14, rotY: 30, mouse: 1, scrollSpin: 0.4, orbit: false }, 'flex:1;height:auto;min-height:0'), H(t, 'font-size:44px', { tag: 'h3' })]));
    return [Nav('Marlow & Finch', ['Projects', 'Studio', 'Contact'], 'Say hello'),
      Sec('Intro', 'min-height:82vh;justify-content:flex-end', [H('We design quiet buildings for loud cities', 'font-size:clamp(48px, 8.4vw, 136px);line-height:.95;letter-spacing:-0.045em;font-weight:700;max-width:12ch', { tag: 'h1', fx: { text: { effect: 'twist', by: 'words', stagger: 80, duration: 1100 } } }), P('An architecture practice of eleven people, working from an old rope factory.', 'font-size:22px;max-width:38ch', { fx: { reveal: { type: 'fade-up', delay: 500, duration: 900 } } })]),
      h, make('b-split'), make('marquee'), make('b-contact'), Footer('Marlow & Finch', 'The Ropeworks, Unit 4', ['Instagram', 'Email'])];
  } },
  kit.template,
  ...moreTemplates({ N, H, P, Btn, Ghost, Box, Stack, Row, Grid, Sec, Card, Shape3D, Field, iconNode, svgIcon, item, theme, make }),
];
