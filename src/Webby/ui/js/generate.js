import { collapse, slug, esc } from './util.js';
import { tracksOf, inside, turn } from './motion.js';
import { TYPES, walk } from './model.js';
import { langsOf, langName, isRtl, liveAttrs } from './output.js';

export const BREAKPOINTS = { desktop: { label: 'Desktop', width: 1440 }, tablet: { label: 'Tablet', width: 820, max: 991 }, mobile: { label: 'Phone', width: 390, max: 599 } };
export const STATES = { '': 'Normal', hover: 'Hover', active: 'Pressed', focus: 'Focus' };
export const VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link', 'area', 'col', 'embed', 'track', 'wbr']);

// spring as CSS linear()
function spring(damping, freq) {
  const pts = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push(i === 40 ? 1 : +(1 - Math.exp(-damping * t) * Math.cos(freq * t)).toFixed(3)); }
  return `linear(${pts.join(', ')})`;
}
export const EASINGS = {
  smooth: ['Smooth', 'cubic-bezier(.4,0,.2,1)'], linear: ['Linear', 'linear'], in: ['Ease in', 'cubic-bezier(.55,0,1,.45)'], out: ['Ease out', 'cubic-bezier(0,.55,.45,1)'],
  expo: ['Expo out', 'cubic-bezier(.16,1,.3,1)'], inout: ['In and out', 'cubic-bezier(.76,0,.24,1)'], back: ['Overshoot', 'cubic-bezier(.34,1.56,.64,1)'],
  anticipate: ['Anticipate', 'cubic-bezier(.68,-.6,.32,1.6)'], spring: ['Spring', spring(5.5, 14)], bouncy: ['Bouncy spring', spring(3.6, 22)],
  hold: ['Hold (frame by frame)', 'steps(1, end)'],
};
export const ease = (e) => (EASINGS[e] ? EASINGS[e][1] : e || EASINGS.smooth[1]);

export const FONTS = {
  'System UI': 'system-ui, sans-serif', Georgia: 'serif', 'Courier New': 'monospace',
  Inter: 'sans-serif', 'DM Sans': 'sans-serif', Manrope: 'sans-serif', 'Plus Jakarta Sans': 'sans-serif', Outfit: 'sans-serif', Sora: 'sans-serif', Figtree: 'sans-serif', 'Work Sans': 'sans-serif',
  'Space Grotesk': 'sans-serif', 'Bricolage Grotesque': 'sans-serif', 'Hanken Grotesk': 'sans-serif', 'Instrument Sans': 'sans-serif', Syne: 'sans-serif', Unbounded: 'sans-serif', Archivo: 'sans-serif', 'Archivo Black': 'sans-serif', Anton: 'sans-serif', 'Bebas Neue': 'sans-serif', Oswald: 'sans-serif', Poppins: 'sans-serif', Montserrat: 'sans-serif', Rubik: 'sans-serif',
  'Instrument Serif': 'serif', Fraunces: 'serif', 'Playfair Display': 'serif', 'DM Serif Display': 'serif', Newsreader: 'serif', Lora: 'serif', 'EB Garamond': 'serif', 'Cormorant Garamond': 'serif', Bitter: 'serif',
  'JetBrains Mono': 'monospace', 'Space Mono': 'monospace', 'IBM Plex Mono': 'monospace', Caveat: 'cursive', Pacifico: 'cursive', 'Permanent Marker': 'cursive',
};
const LOCAL = new Set(['System UI', 'Georgia', 'Courier New']);
const ONE_WEIGHT = new Set(['Archivo Black', 'Anton', 'Bebas Neue', 'Instrument Serif', 'DM Serif Display', 'Pacifico', 'Permanent Marker']);
const RANGES = { Poppins: '300;400;500;600;700;800', 'IBM Plex Mono': '300;400;500;600;700', 'Space Mono': '400;700', 'Space Grotesk': '300..700', Fraunces: '300..900', 'Playfair Display': '400..900', Lora: '400..700', 'EB Garamond': '400..800', 'Cormorant Garamond': '300;400;500;600;700', Newsreader: '300..800', 'Instrument Sans': '400..700', Syne: '400..800', Unbounded: '300..900', 'Bricolage Grotesque': '300..800', Manrope: '300..800', 'Plus Jakarta Sans': '300..800', Sora: '300..800', Figtree: '300..900', Oswald: '300..700', Caveat: '400..700', 'JetBrains Mono': '300..800', Rubik: '300..900' };
export const fontStack = (name) => {
  if (!name || name.startsWith('var(')) return name;
  if (name === 'System UI') return 'system-ui, sans-serif';
  return `"${name}", ${FONTS[name] || 'sans-serif'}`;
};
export function googleFontsUrl(project) {
  const used = new Set([project.theme.fonts.head, project.theme.fonts.body]);
  project.pages.forEach((p) => walk(p.root, (n) => Object.values(n.styles).forEach((s) => { const m = /^"([^"]+)"/.exec(s['font-family'] || ''); if (m) used.add(m[1]); })));
  const list = [...used].filter((f) => FONTS[f] && !LOCAL.has(f));
  if (!list.length) return '';
  return 'https://fonts.googleapis.com/css2?' + list.sort().map((f) => `family=${f.replace(/ /g, '+')}${ONE_WEIGHT.has(f) ? '' : `:wght@${RANGES[f] || '300..900'}`}`).join('&') + '&display=swap';
}

export const BASE_CSS = `*, *::before, *::after { box-sizing: border-box; }
* { margin: 0; }
html { -webkit-text-size-adjust: 100%; scroll-behavior: smooth; }
body { min-height: 100vh; background: var(--bg); color: var(--ink); font-family: var(--font-body); line-height: 1.6; -webkit-font-smoothing: antialiased; overflow-x: clip; }
h1, h2, h3, h4, h5, h6 { font-family: var(--font-head); line-height: 1.1; text-wrap: balance; }
p { text-wrap: pretty; }
img, video, svg, iframe { display: block; max-width: 100%; }
img { height: auto; }
iframe { border: 0; }
a { color: inherit; text-decoration: none; }
button, input, textarea, select { font: inherit; color: inherit; }
button { background: none; border: 0; cursor: pointer; }
summary { cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
ul, ol { padding-left: 1.2em; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
[hidden], .is-hidden { display: none !important; }
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  *, *::before, *::after { animation-duration: .01ms !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; }
}
`;

const FILL = `:where([data-shader], [data-particles], [data-spotlight]) { position: relative; isolation: isolate; }
.w-fill { position: absolute; inset: 0; width: 100%; height: 100%; max-width: none; z-index: -1; pointer-events: none; border-radius: inherit; }`;
const CURSOR_CSS = `.w-cursor { position: fixed; left: 0; top: 0; z-index: 9999; pointer-events: none; transition: opacity .2s; }
.w-cursor.is-blend { mix-blend-mode: difference; }
.w-cursor > i { position: absolute; display: grid; border-radius: 50%; translate: -50% -50%; box-sizing: border-box; background: center / contain no-repeat; }
.w-cursor-ring > i, .w-cursor-both > i { border: 1.5px solid var(--cursor); }
.w-cursor-dot > i, .w-cursor-blob > i, .w-cursor.is-fill > i { background-color: var(--cursor); }
.w-cursor-point > i { width: 7px; height: 7px; background-color: var(--cursor); }
.w-cursor-tail > i { width: 9px; height: 9px; background-color: var(--cursor); }
.w-cursor-image > i, .w-cursor.has-image > i { border: 0; border-radius: 0 !important; background-color: transparent; }
.w-cursor.has-label, .w-cursor.has-image { mix-blend-mode: normal; }
.w-cursor > span { position: absolute; translate: -50% -50%; max-width: 160px; width: max-content; text-align: center; font: 600 14px/1.15 var(--font-body); color: #fff; mix-blend-mode: difference; }
.w-nocursor, .w-nocursor *:not(input, textarea, select) { cursor: none !important; }`;
const FEATURE_CSS = {
  reveal: `.js [data-reveal]:not(.is-revealed) { opacity: 0; }`,
  text: `.js [data-text]:not(.is-revealed) { opacity: 0; }`,
  shader: FILL, particles: FILL,
  glass: `[data-glass] { -webkit-backdrop-filter: blur(12px) saturate(1.3); backdrop-filter: blur(12px) saturate(1.3); }`,
  spotlight: `${FILL}
.w-spot { position: absolute; inset: 0; pointer-events: none; border-radius: inherit; opacity: 0; transition: opacity .4s; }`,
  tilt: `[data-tilt] { transform-style: preserve-3d; }
.w-glare { position: absolute; inset: 0; pointer-events: none; border-radius: inherit; }`,
  scene: `:where([data-scene]) { position: relative; }
.w-pin { position: sticky; top: 0; margin-bottom: auto; height: 100vh; width: 100%; overflow: hidden; display: inherit; flex-direction: inherit; align-items: inherit; justify-content: inherit; gap: inherit; grid-template-columns: inherit; }
[data-scene*="horizontal"] > .w-pin { display: flex; flex-direction: row; justify-content: flex-start; }
[data-scene*="horizontal"] .w-track { display: flex; align-items: inherit; gap: inherit; flex: none; will-change: transform; padding: 0 6vw; }
[data-scene*="horizontal"] .w-track > * { flex: none; }
[data-scene*="stack"] > * { position: sticky; top: 12vh; transform-origin: 50% 0; }`,
  marquee: `[data-marquee] { overflow: hidden; }
[data-marquee] > .w-track { display: flex; align-items: center; gap: inherit; width: max-content; }
[data-marquee] > .w-track > * { flex: none; }`,
  slider: `:where([data-slider]) { position: relative; }
[data-slider] > .w-track { display: flex; gap: inherit; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
[data-slider] > .w-track > * { flex: none; scroll-snap-align: start; }
.w-arrow { position: absolute; top: 50%; width: 44px; height: 44px; margin-top: -22px; border-radius: 50%; background: var(--surface); border: 1px solid var(--line); z-index: 2; }
.w-arrow::before { content: ""; position: absolute; inset: 0; margin: auto; width: 9px; height: 9px; border: solid var(--ink); border-width: 2px 2px 0 0; rotate: 45deg; translate: -2px; }
.w-prev { left: 16px; } .w-next { right: 16px; } .w-prev::before { rotate: -135deg; translate: 2px; }
.w-dots { display: flex; justify-content: center; gap: 4px; margin-top: 16px; }
.w-dots button { padding: 8px 4px; }
.w-dots button::before { content: ""; display: block; width: 8px; height: 8px; border-radius: 8px; background: var(--line); transition: width .3s, background .3s; }
.w-dots .is-on::before { width: 24px; background: var(--ink); }`,
  tabs: `.w-tabs { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 24px; border-bottom: 1px solid var(--line); }
.w-tabs button { padding: 12px 16px; color: var(--muted); border-bottom: 2px solid transparent; margin-bottom: -1px; }
.w-tabs .is-on { color: var(--ink); border-color: var(--accent); }`,
  frames: `:where([data-frames]) { position: relative; }
[data-frames] > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; visibility: hidden; }
[data-frames] > .is-on { visibility: visible; }`,
  compare: `:where([data-compare]) { position: relative; overflow: hidden; --split: 50%; }
[data-compare] { cursor: ew-resize; touch-action: pan-y; user-select: none; }
[data-compare] > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
[data-compare] > img:last-of-type { clip-path: inset(0 0 0 var(--split)); }
[data-compare]::after { content: ""; position: absolute; top: 0; bottom: 0; left: var(--split); width: 2px; margin-left: -1px; background: #fff; box-shadow: 0 0 12px rgb(0 0 0 / .4); }`,
  trail: `:where([data-trail]) { position: relative; overflow: hidden; }
[data-trail] > img { position: absolute; width: 220px; height: 280px; object-fit: cover; margin: -140px 0 0 -110px; opacity: 0; pointer-events: none; border-radius: 8px; }`,
  cursor: CURSOR_CSS,
  'cursor-over': CURSOR_CSS,
  progress: `[data-progress] { transform-origin: 0 50%; }`,
  w3d: `:where([data-w3d]) { position: relative; }
[data-w3d].is-error::after { content: "3D model could not be loaded"; position: absolute; inset: 0; display: grid; place-items: center; font-size: 14px; opacity: .6; }`,
  data: `.js [data-for]:not(.is-allowed) { display: none !important; }
.js [data-guard] { visibility: hidden; }
[data-list] { overflow-wrap: anywhere; }
[data-list] [hidden] { display: none !important; }
.w-more { grid-column: 1 / -1; justify-self: center; align-self: center; padding: 12px 22px; border: 1px solid var(--line); border-radius: 10px; }
[aria-busy="true"] { opacity: .6; }
.w-note { font-size: 15px; color: #b3261e; overflow-wrap: anywhere; }
.w-note.is-good { color: var(--accent); }
[data-answer] { white-space: pre-wrap; overflow-wrap: anywhere; }`,
  blog: `.w-tag { display: inline-block; margin: 0 6px 6px 0; padding: 3px 12px; border: 1px solid var(--line); border-radius: 99px; font-size: 14px; color: inherit; text-decoration: none; }
.w-tag:hover { border-color: currentColor; }
.w-tagged { font-size: 18px; } .w-tagged a { text-decoration: underline; }
.w-part:empty, [data-has="no"], [data-post-id=""] [data-comments] { display: none !important; }
.w-post > * + *, .w-body > * + * { margin-top: 1.1em; }
.w-post :is(h2, h3), .w-body :is(h2, h3) { font-family: var(--font-head); line-height: 1.2; letter-spacing: -0.02em; margin-top: 1.7em; }
.w-post h2, .w-body h2 { font-size: 1.6em; } .w-post h3, .w-body h3 { font-size: 1.25em; }
.w-post a, .w-body a { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
.w-post :is(ul, ol), .w-body :is(ul, ol) { padding-left: 1.4em; } .w-post ul, .w-body ul { list-style: disc; } .w-post ol, .w-body ol { list-style: decimal; } .w-post li + li, .w-body li + li { margin-top: .4em; }
.w-post blockquote, .w-body blockquote { font-family: var(--font-head); font-size: 1.3em; line-height: 1.4; color: var(--ink); }
.w-post pre, .w-body pre { padding: 18px 20px; overflow-x: auto; background: var(--surface); border-radius: 10px; font: 0.85em/1.6 ui-monospace, Consolas, monospace; white-space: pre; }
.w-post :not(pre) > code, .w-body :not(pre) > code { padding: 2px 6px; background: var(--surface); border-radius: 5px; font: 0.88em ui-monospace, Consolas, monospace; }
.w-post hr, .w-body hr { border: 0; border-top: 1px solid var(--line); margin: 2.4em 0; }
.w-post figure, .w-body figure { margin: 2em 0; } .w-post img, .w-body img { width: 100%; height: auto; border-radius: 12px; }
.w-video iframe { width: 100%; aspect-ratio: 16 / 9; border: 0; border-radius: 12px; }`,
  writer: `.ww { font-size: 16px; color: var(--ink); } .ww [hidden] { display: none !important; }
.ww-bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; padding-bottom: 20px; }
.ww-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ww-btn { padding: 9px 16px; border: 1px solid var(--line); border-radius: 8px; background: transparent; color: var(--ink); font: 500 15px/1.3 var(--font-body); text-decoration: none; cursor: pointer; }
.ww-btn:hover { border-color: var(--ink); } .ww-btn:disabled { opacity: .5; } .ww-btn.is-main { background: var(--accent); border-color: var(--accent); color: var(--on-accent); } .ww-btn.is-on { border-color: var(--ink); } .ww-btn.is-quiet { border-color: transparent; } .ww-bar > .is-quiet:first-child { margin-left: -16px; }
.ww :is(button, a, input, textarea, .ww-area):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ww-say { min-height: 1.5em; padding-top: 14px; color: #b3261e; position: sticky; bottom: 0; background: var(--bg); } .ww-say.is-good { color: var(--ink); }
.ww-rows { border-top: 1px solid var(--line); }
.ww-row { display: grid; grid-template-columns: minmax(0, 1fr) auto 120px; gap: 16px; align-items: center; width: 100%; padding: 18px 4px; border: 0; border-bottom: 1px solid var(--line); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.ww-row:hover .ww-name { color: var(--accent); } .ww-name { font-size: 18px; font-weight: 600; overflow-wrap: anywhere; } .ww-day { color: var(--muted); text-align: right; }
.ww-state { padding: 3px 10px; border: 1px dashed var(--muted); border-radius: 99px; font-size: 14px; color: var(--muted); } .ww-state.is-live { border: 1px solid var(--ink); color: var(--ink); }
.ww-rows > p { padding: 24px 4px; color: var(--muted); } .ww-comment { display: grid; gap: 10px; padding: 20px 4px; border-bottom: 1px solid var(--line); } .ww-said { white-space: pre-wrap; overflow-wrap: anywhere; }
.ww-edit { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 48px; align-items: start; } @media (max-width: 900px) { .ww-edit { grid-template-columns: minmax(0, 1fr); } .ww-row { grid-template-columns: minmax(0, 1fr) auto; } .ww-day { display: none; } }
.ww-title { display: block; width: 100%; padding: 0; border: 0; background: none; color: var(--ink); font: 600 clamp(30px, 4vw, 48px)/1.15 var(--font-head); letter-spacing: -0.03em; resize: none; overflow: hidden; }
.ww-title:focus-visible { outline: none !important; } .ww-title::placeholder { color: var(--muted); opacity: .7; }
.ww-tools { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; gap: 2px; align-items: center; margin: 20px 0 0; padding: 6px 0; background: var(--bg); border-block: 1px solid var(--line); }
.ww-tools i { width: 1px; height: 20px; margin: 0 6px; background: var(--line); } .ww-btn.is-tool { padding: 6px 10px; border-color: transparent; font-size: 14px; } .ww-btn.is-tool:hover { background: var(--surface); } .ww-btn.is-tool[aria-pressed="true"] { background: var(--ink); color: var(--bg); }
.ww-ask { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; padding: 14px; background: var(--surface); } .ww-ask label { flex: 1 1 260px; } .ww-ask small { flex-basis: 100%; color: #b3261e; }
.ww-area { min-height: 420px; padding: 24px 0 80px; font-size: 19px; line-height: 1.65; overflow-wrap: anywhere; } .ww-area:focus-visible { outline: none !important; } .ww-area figure { cursor: pointer; } .ww-area .w-video { display: grid; place-items: center; aspect-ratio: 16 / 9; background: var(--surface); border-radius: 12px; }
.ww-side { display: grid; gap: 20px; } .ww label, .ww-cover { display: grid; gap: 6px; } .ww label > span, .ww-cover > span { font-size: 14px; color: var(--muted); } .ww-cover img { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; border-radius: 8px; }
.ww label :is(input, textarea) { width: 100%; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--ink); font: 400 16px/1.4 var(--font-body); }`,
  'look-toggle': `[data-look-toggle] svg { width: 100%; height: 100%; }
[data-look-toggle] .w-sun, :root[data-look="dark"] [data-look-toggle] .w-moon { display: none; }
:root[data-look="dark"] [data-look-toggle] .w-sun { display: block; }`,
  langs: `.w-langs a { opacity: .65; } .w-langs a:hover, .w-langs a[aria-current] { opacity: 1; }
.w-langs a[aria-current] { font-weight: 600; }`,
  consent: `.w-consent { position: fixed; left: 16px; right: 16px; bottom: 16px; z-index: 9998; max-width: 560px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 16px 20px; background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 12px; font-size: 15px; }
.w-consent p { flex: 1 1 260px; }
.w-consent button { padding: 8px 14px; border: 1px solid var(--line); border-radius: 8px; }`,
  lottie: `[data-lottie] > svg { max-width: none; }`,
};
export const DATA_FX = new Set(['list', 'show-field', 'save', 'auth-form', 'signin-with', 'signout', 'connect', 'answer', 'delete', 'for', 'me', 'post', 'post-link', 'comments', 'writer']);
const NEEDS_ANIME = (name, o) => ['draw', 'morph', 'counter'].includes(name) || (name === 'text' && !['type', 'scramble'].includes(o.effect));

export function themeCss(project, assetPrefix = '', look = '') {
  const faces = (project.fonts || []).map((f) => `@font-face { font-family: "${f.family}"; src: url("${assetPrefix}${f.file}"); font-weight: ${f.weight || '100 900'};${f.style ? ` font-style: ${f.style};` : ''} font-display: swap; }\n`).join('');
  const t = project.theme;
  const d = project.dark?.on ? project.dark : null, other = d && (d.base === 'dark' ? 'light' : 'dark');
  const vars = (alt) => t.colors.map((c) => `  --${c.key}: ${(alt && d.colors[c.key]) || c.value};`).join('\n'), scheme = (s) => (d ? `  color-scheme: ${s};\n` : '');
  const main = `${faces}:root {\n${scheme(look === 'other' ? other : d?.base)}${vars(look === 'other' && d)}\n  --font-head: ${fontStack(t.fonts.head)};\n  --font-body: ${fontStack(t.fonts.body)};\n}\n`;
  if (!d || look) return main;
  const alt = `${scheme(other)}${vars(true)}\n`;
  return `${main}\n/* ${other === 'dark' ? 'Dark' : 'Light'} version */\n:root[data-look="${other}"] {\n${alt}}\n${d.auto === false ? '' : `@media (prefers-color-scheme: ${other}) {\n:root:not([data-look]) {\n${alt}}\n}\n`}`;
}
export const SCROLLBARS = { slim: 'Slim', bold: 'Bold', line: 'Thin line', hidden: 'Hidden', system: 'Browser default' };
export const scrollbarOf = (project) => ({ style: 'slim', thumb: 'var(--muted)', track: 'var(--bg)', ...(project.theme.scrollbar || {}) });
export function scrollbarCss(project) {
  const { style, thumb, track } = scrollbarOf(project);
  if (style === 'system') return '';
  if (style === 'hidden') return 'html { scrollbar-width: none; }\n';
  const [size, gap, round] = { slim: [12, 3, 99], bold: [16, 0, 0], line: [6, 0, 0] }[style];
  return `::-webkit-scrollbar { width: ${size}px; height: ${size}px; }
::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: ${track}; }
::-webkit-scrollbar-thumb { background: ${thumb}; border: ${gap}px solid ${track}; border-radius: ${round}px; }
::-webkit-scrollbar-thumb:hover { background: var(--accent); }
@supports not selector(::-webkit-scrollbar) { html { scrollbar-color: ${thumb} ${track}; scrollbar-width: ${style === 'bold' ? 'auto' : 'thin'}; } }
`;
}
const fixUrls = (v, prefix) => (prefix && v.includes('assets/') ? v.replace(/url\((["']?)assets\//g, `url($1${prefix}assets/`) : v);
function block(sel, styles, prefix, indent = '') {
  const e = Object.entries(collapse(styles)).filter(([, v]) => v !== '' && v != null);
  if (!e.length) return '';
  return `${indent}${sel} {\n${e.map(([k, v]) => `${indent}  ${k}: ${fixUrls(String(v), prefix)};`).join('\n')}\n${indent}}\n`;
}
const reindent = (css, pad) => css.trim().split('\n').map((l) => pad + l).join('\n');

const animName = (n, a, prop) => `${n.cls}-${slug(a.name) || 'anim'}-${slug(prop)}`;
// up: the box this sits in, when that box plays an animation on each thing inside it
function animCss(node, sel, up) {
  let out = ''; const by = { base: [], click: [], hover: [], upclick: [], uphover: [] }, above = up ? (up.anims || []).filter((a) => a.each) : [], own = node.anims || [];
  for (const a of own) for (const [prop, keys] of tracksOf(a)) out += `@keyframes ${animName(node, a, prop)} {\n${keys.map((k) => `  ${+((k.t / a.duration) * 100).toFixed(2)}% { ${prop}: ${k.v}; animation-timing-function: ${ease(k.e || a.ease)}; }`).join('\n')}\n}\n`;
  const add = (owner, a) => {
    const from = owner === node ? '' : 'up', kind = ['hover', 'click'].includes(a.trigger) ? from + a.trigger : 'base', sc = a.trigger === 'scroll', wait = sc ? 0 : a.delay || 0;
    for (const [prop] of tracksOf(a)) by[kind].push({ css: `${animName(owner, a, prop)} ${a.duration}ms linear ${from ? `calc(${wait}ms + var(--w-i, 0) * ${a.each}ms)` : `${wait}ms`} ${sc ? 1 : a.loop || 1} ${a.direction || 'normal'} both`, state: a.trigger === 'view' ? `var(--play${from ? '-up' : ''}, running)` : sc ? 'paused' : 'running' });
  };
  above.forEach((a) => add(up, a)); own.filter((a) => !a.each).forEach((a) => add(node, a));
  if (above.length) {
    const l = inside(up), many = l.length === 1 && Object.keys({ ...up.fx, ...node.fx }).some((k) => DATA_FX.has(k));
    if (many) for (let i = 1; i < 24; i++) out += `${sel}:nth-child(${i + 1}) { --w-i: ${i}; }\n`; else { const i = turn(l.indexOf(node), l.length, above[0].from); if (i > 0) out += `${sel} { --w-i: ${i}; }\n`; }
  }
  const rule = (s, l) => { if (l.length) out += block(s, { animation: l.map((x) => x.css).join(', '), ...(l.some((x) => x.state !== 'running') ? { 'animation-play-state': l.map((x) => x.state).join(', ') } : {}) }); };
  rule(sel, by.base);
  if (own.some((a) => a.trigger === 'view' && !a.each)) out += `.js ${sel}:not(.is-in) { --play: paused; }\n`;
  if (own.some((a) => a.trigger === 'view' && a.each)) out += `.js ${sel}:not(.is-in) { --play-up: paused; }\n`;
  // pointed at, clicked, or both, here or on the box around it
  const kinds = ['hover', 'click', 'uphover', 'upclick'].filter((k) => by[k].length), sets = Array.from({ length: 2 ** kinds.length - 1 }, (_, i) => kinds.filter((_, b) => (i + 1) & (1 << b))).sort((a, b) => a.length - b.length);
  for (const on of sets) { const s = (q, p) => q + (on.includes(`${p}click`) ? '.is-playing' : '') + (on.includes(`${p}hover`) ? ':hover' : ''), high = on.some((k) => k.startsWith('up')); rule(`${high ? `${s(`.${up.cls}`, 'up')} ` : ''}${s(sel, '')}`, [...by.base, ...['upclick', 'uphover', 'click', 'hover'].filter((k) => on.includes(k)).flatMap((k) => by[k])]); }
  return out;
}

export function treeCss(root, { prefix = '', anims = true, includeHidden = false, forceState = null } = {}) {
  const media = { tablet: '', mobile: '' };
  let base = '', motion = '';
  walk(root, (n, up) => {
    if (n.hidden && !includeHidden) return false;
    const sel = `.${n.cls}`;
    const states = Object.keys(n.styles).filter((k) => k.includes(':') && Object.keys(n.styles[k]).length);
    const own = { ...n.styles.desktop };
    if (states.length && !own.transition) {
      const props = new Set(states.flatMap((k) => Object.keys(collapse(n.styles[k]))));
      own.transition = [...props].map((p) => `${p} .3s ease`).join(', ');
    }
    base += block(sel, own, prefix);
    for (const st of ['hover', 'focus', 'active']) {
      const s = n.styles[`desktop:${st}`];
      const force = forceState && forceState.id === n.id && forceState.state === st;
      if (s) base += block(`${sel}:${st === 'focus' ? 'focus-visible' : st}${force ? `, ${sel}` : ''}`, s, prefix);
    }
    for (const bp of ['tablet', 'mobile']) {
      if (n.styles[bp]) media[bp] += block(sel, n.styles[bp], prefix, '  ');
      for (const st of ['hover', 'focus', 'active']) if (n.styles[`${bp}:${st}`]) media[bp] += block(`${sel}:${st === 'focus' ? 'focus-visible' : st}`, n.styles[`${bp}:${st}`], prefix, '  ');
    }
    if (n.css && n.css.trim()) base += `${sel} {\n${reindent(fixUrls(n.css, prefix), '  ')}\n}\n`;
    if (anims && (n.anims?.length || up?.anims?.some((a) => a.each))) motion += animCss(n, sel, up);
  });
  return base + (media.tablet ? `\n@media (max-width: ${BREAKPOINTS.tablet.max}px) {\n${media.tablet}}\n` : '') + (media.mobile ? `\n@media (max-width: ${BREAKPOINTS.mobile.max}px) {\n${media.mobile}}\n` : '') + (motion ? `\n/* Animations */\n${motion}` : '');
}

export function featureCss(features) {
  return [...new Set([...features].map((f) => FEATURE_CSS[f]).filter(Boolean).flatMap((c) => c.startsWith(FILL) ? [FILL, c.slice(FILL.length).trim()] : [c]))].filter(Boolean).join('\n') + '\n';
}
export const ALL_FEATURE_CSS = featureCss(Object.keys(FEATURE_CSS));

export function linkedIds(project) {
  const set = new Set();
  project.pages.forEach((p) => walk(p.root, (n) => { const m = /^(?:el|page):.*?([a-z0-9]+)$/.exec(n.attrs.href || ''); if (m && (n.attrs.href.startsWith('el:') || n.attrs.href.includes('#'))) set.add(m[1]); }));
  return set;
}

export function describe(node, env, parent) {
  const T = TYPES[node.type] || TYPES.box;
  const said = env.lang && node.tr?.[env.lang];
  if (said) node = { ...node, html: said.html ?? node.html, name: said.name ?? node.name, attrs: { ...node.attrs, ...said.attrs } };
  let tag = node.tag || T.tag;
  const attrs = { class: [node.cls, ...(node.classes || [])].join(' ') };
  const asset = (p) => { if (p && p.startsWith('assets/')) { env.assets.add(p); return env.asset(p); } return p; };
  for (const [k, v] of Object.entries(node.attrs || {})) {
    if (v === '' && k !== 'alt' && k !== 'value') continue;
    if (v === false || v == null) continue;
    attrs[k] = k === 'href' ? env.href(v) : ['src', 'poster', 'data'].includes(k) ? asset(v) : v;
  }
  if (node.live) {
    const a = liveAttrs(node.live); env.lives?.add(node.live.dir); env.features.add('live');
    Object.assign(attrs, a, { src: env.asset(a.src.split('?')[0]) + `?${a.src.split('?')[1]}`, 'data-live': JSON.stringify({ pages: Object.fromEntries(env.project.pages.filter((p) => p.from).map((p) => [p.from, env.href(`page:${p.id}`)])), out: node.live.out || [], ...(Object.keys(node.live.links || {}).length ? { links: Object.fromEntries(Object.entries(node.live.links).map(([k, v]) => [k, /^page:/.test(v) ? env.href(v) : /^https?:\/\//i.test(v) ? v : '']).filter((x) => x[1])) } : {}), ...(node.live.only ? { follow: 1 } : {}), ...(node.live.flip && env.project.dark?.on ? { flip: node.live.flip, auto: env.project.dark.auto !== false } : {}) }) });
  }
  if (attrs.href && tag !== 'a') tag = 'a';
  if (tag === 'a' && attrs.target === '_blank' && !attrs.rel) attrs.rel = 'noopener';
  if (env.linked.has(node.id) && !attrs.id) attrs.id = node.cls;
  if (tag === 'button' && !attrs.type) attrs.type = 'button';
  if (tag === 'img') { attrs.alt = attrs.alt ?? ''; attrs.loading = attrs.loading || 'lazy'; }

  const d = { tag, attrs, wraps: [], children: node.children || [] };
  if (T.leaf) { d.children = []; d.html = T.raw === false ? '' : (node.html || '').replace(/(["'(])(assets\/[^"')]+)/g, (_, q, p) => q + asset(p)).replace(/(<a\b[^>]*\shref=")(page:[\w-]+|https?:[^"]+)(?=")/g, (_, a, v) => { const u = v.replace(/&amp;/g, '&'), to = env.href(u); return a + (to === u ? v : esc(to)); }); }
  const data = (name, value) => { attrs[`data-${name}`] = value; };

  for (const [name, raw] of Object.entries(node.fx || {})) {
    if (!raw) continue;
    let o = { ...raw };
    if (DATA_FX.has(name)) {
      env.features.add('data'); env.libs.add('data');
      if (['post', 'post-link', 'comments', 'writer'].includes(name) || o.table?.startsWith('blog_')) env.features.add('blog');
      if (name === 'writer') { env.features.add('writer'); env.libs.add('writer'); }
      if (name === 'post' && o.part === 'body') attrs.class += ' w-body';
      if (o.next) o.next = env.href(`page:${o.next}`);
      if (name === 'signin-with') attrs.type = 'button';
      data(name, JSON.stringify(o)); continue;
    }
    env.features.add(name);
    if (name === 'look-toggle') o = { base: env.project.dark?.base || 'light', auto: env.project.dark?.auto !== false };
    if (name === 'langs') {
      const all = [{ code: '', name: langName(env.project.lang || 'en') }, ...langsOf(env.project)];
      d.html = all.map((l) => { const code = l.code || env.project.lang || 'en', on = (env.lang || '') === l.code; return `<a href="${esc(env.langHref?.(l.code) ?? '#')}" hreflang="${esc(code)}" lang="${esc(code)}"${isRtl(code) ? ' dir="rtl"' : ''}${on ? ' aria-current="true"' : ''}>${esc(l.name || langName(code))}</a>`; }).join('');
      continue;
    }
    if (name === 'frames') {
      d.html = (o.images || []).map((p, i) => `<img src="${esc(asset(p))}" alt=""${i ? '' : ' class="is-on"'}>`).join('');
      delete o.images;
      attrs.role = 'img'; if (node.attrs.alt) attrs['aria-label'] = node.attrs.alt; delete attrs.alt;
    }
    if (o.src) o.src = asset(o.src);
    if (name === 'w3d') { env.libs.add('3d'); attrs.role = 'img'; attrs['aria-label'] = node.attrs.alt || node.name; delete attrs.alt; }
    if (name === 'lottie') env.libs.add('lottie');
    if (NEEDS_ANIME(name, o)) env.libs.add('anime');
    if (['marquee', 'slider'].includes(name)) d.wraps = ['w-track'];
    if (name === 'scene') { if (o.type === 'pin') d.wraps = ['w-pin']; if (o.type === 'horizontal') d.wraps = ['w-pin', 'w-track']; }
    data(name, JSON.stringify(o));
  }
  if (parent && parent.fx && parent.fx.tabs) attrs['data-tab'] = node.name;
  if (node.actions && node.actions.length) {
    env.features.add('actions');
    data('actions', JSON.stringify(node.actions.map((a) => { const t = a.target && env.find(a.target); return { do: a.do, ...(t ? { target: `.${t.cls}` } : {}), ...(a.value ? { value: a.value } : {}) }; })));
  }
  for (const a of node.anims || []) {
    const names = tracksOf(a).map(([p]) => animName(node, a, p));
    if (!names.length) continue;
    if (a.trigger === 'view') { env.features.add('view-anim'); data('view-anim', a.repeat ? 'repeat' : 'once'); }
    if (a.trigger === 'click') { env.features.add('click-anim'); data('click-anim', ''); }
    if (a.trigger === 'scroll') { env.features.add('scroll-anim'); attrs['data-scroll-anim'] = [attrs['data-scroll-anim'], ...names].filter(Boolean).join(' '); }
  }
  return d;
}

export const attrString = (attrs) => Object.entries(attrs).map(([k, v]) => (v === '' && k !== 'alt' && k !== 'value') || v === true ? ` ${k}` : k.startsWith('data-') && String(v).includes('"') ? ` ${k}='${String(v).replace(/&/g, '&amp;').replace(/'/g, '&#39;')}'` : ` ${k}="${esc(v)}"`).join('');

function switchedOff(node, project) {
  const f = node.fx || {}, d = project?.data;
  if (f.comments) return !d?.blog?.comments;
  if (!d?.db || !d.auth?.on) return false;
  return !!(f['auth-form'] && (d.db !== 'supabase' || (d.blog?.on && !d.auth.email))) || !!(f['signin-with'] && d.blog?.on && !d.auth.providers.includes(f['signin-with'].provider));
}
export function renderHtml(node, env, depth = 0, parent = null) {
  if (node.hidden || switchedOff(node, env.project)) return '';
  const d = describe(node, env, parent); if (node.away) d.attrs.class += ' is-hidden'; // until a step shows it
  const pad = '  '.repeat(depth);
  const open = `${pad}<${d.tag}${attrString(d.attrs)}>`;
  if (VOID.has(d.tag)) return open + '\n';
  if (d.html !== undefined) return `${open}${d.html}</${d.tag}>\n`;
  if (!d.children.length) return `${open}</${d.tag}>\n`;
  let out = open + '\n', dd = depth + 1;
  for (const w of d.wraps) out += `${'  '.repeat(dd++)}<div class="${w}">\n`;
  for (const c of d.children) out += renderHtml(c, env, dd, node);
  for (const _ of d.wraps) out += `${'  '.repeat(--dd)}</div>\n`;
  return `${out}${pad}</${d.tag}>\n`;
}
