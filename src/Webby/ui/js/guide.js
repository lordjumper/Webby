// Five small steps for someone opening Webby for the first time. Each ticks itself off when it's done.
import { h, icon, $ } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { iconBtn } from './controls.js';
const { state } = st;
let card = null, at = 0, start = null, lit = null;
const look = () => { let count = 0, moves = 0, all = ''; for (const p of state.project?.pages || []) M.walk(p.root, (n) => { count++; moves += (n.anims?.length || 0) + (n.fx.reveal ? 1 : 0) + (n.fx.text ? 1 : 0) + (n.fx.scroll ? 1 : 0); all += (n.html || '') + JSON.stringify(n.styles); }); return { count, moves, all }; };
const STEPS = [
  ['Add something', 'Click Heading on the left, or drag it onto the page.', '#rail button[title=Insert]', (a, b) => b.count > a.count],
  ['Make it yours', 'Double-click the words to change them. Colours, sizes and fonts are on the right.', '#right-main', (a, b) => b.all !== a.all && b.count === a.count],
  ['Make it move', 'Select it, open the timeline and pick a movement.', '#top [aria-label="Animation timeline"]', (a, b) => b.moves > a.moves],
  ['Try it out', 'Press Preview to use the page as a visitor would.', '#top [title="Ctrl P"]', () => $('#app').classList.contains('previewing')],
  ['Put it online', 'When you’re happy, Publish sends it to your own Vercel or Netlify, and Export saves the files.', '#top [title="Ctrl Shift P"]', () => false],
];
export const guideOn = () => !!card;
export function startGuide() {
  if (card) return; at = 0; start = look(); card = h('aside', { class: 'guide', 'aria-label': 'Getting started' }); document.body.append(card);
  new MutationObserver((_, o) => (card ? tick() : o.disconnect())).observe($('#app'), { attributes: true, attributeFilter: ['class'] }); draw();
}
function stop() { card?.remove(); card = null; light(null); st.emit('pref', { guided: true }); }
const light = (sel) => { lit?.classList.remove('lit-up'); lit = sel && $(sel); lit?.classList.add('lit-up'); };
function tick() {
  if (!card || !state.project) return; if ($('#app').classList.contains('away')) { card.hidden = true; return; } card.hidden = false;
  if (STEPS[at][3](start, look())) { at++; start = look(); draw(); } else light(STEPS[at][2]);
}
function draw() {
  const last = at === STEPS.length - 1;
  card.replaceChildren(h('header', {}, h('strong', {}, 'Getting started'), h('small', {}, `${at + 1} of ${STEPS.length}`), iconBtn('x', 'Close the guide', stop, { size: 14 })),
    h('ol', {}, STEPS.map(([title, text], i) => h('li', { class: i < at ? 'done' : i === at ? 'now' : '', 'aria-current': i === at ? 'step' : undefined }, h('i', {}, i < at ? icon('check', 12) : String(i + 1)), h('div', {}, h('b', {}, title), i === at ? h('p', {}, text) : null)))),
    h('footer', {}, last ? h('button', { class: 'btn small primary', onclick: stop }, 'Got it') : h('button', { class: 'link', onclick: () => { at++; start = look(); draw(); } }, 'Skip this step')));
  light(STEPS[at][2]);
}
let soon = 0; const later = () => { if (card && !soon) soon = setTimeout(() => { soon = 0; tick(); }, 250); };
['doc', 'timeline', 'sel', 'page'].forEach((e) => st.on(e, later));
