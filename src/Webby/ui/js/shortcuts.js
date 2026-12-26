// The window for seeing and changing keyboard shortcuts
import { h, icon } from './util.js';
import { dialog, fill, iconBtn } from './controls.js';
import { SHORTCUTS, asUsual, byId, isFixed, keysOf, ownKeys, pressed, setOwn, whose } from './keys.js';
const STAY = [['Next / previous project', 'Ctrl Tab / Ctrl Shift Tab'], ['Pause the page’s logic, or take one step', 'F8 / F10'], ['Move selected keyframes', 'Left / Right, Shift for 10'], ['Zoom the timeline', 'Ctrl + wheel'], ['Move along the timeline', 'Shift + wheel'], ['Line up by hand', 'Drag sideways'], ['Edit text', 'Enter or double-click'], ['Select parent', 'Esc'], ['Delete', 'Del'], ['Nudge free layers', 'Arrow keys, Shift for 10'], ['Ignore snapping', 'Hold Alt while dragging'], ['Keep proportions', 'Hold Shift while resizing'], ['Zoom', 'Ctrl + wheel']];
export function shortcutsDialog(save) {
  let wait = null, clash = null; const box = h('div', { class: 'keys-box' });
  const put = (o) => { setOwn(o); save(ownKeys()); wait = clash = null; paint(); };
  // listens before the window does, so Esc only stops waiting
  const hear = (e) => {
    if (!wait) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.key === 'Escape') { wait = clash = null; return paint(); }
    const k = pressed(e); if (!k) return; const id = wait, s = whose(k);
    if (isFixed(k)) { clash = { id, say: `${k} can’t be changed. Try something else.` }; return paint(); }
    if (s && s.id !== id) { wait = null; clash = { id, k, say: `${k} is used for ${s.label}.`, other: s.id }; return paint(); }
    put({ ...ownKeys(), [id]: k });
  };
  addEventListener('keydown', hear, true);
  const row = (s) => { const mine = s.id in ownKeys(), k = keysOf(s.id); return [h('dt', {}, s.label), h('dd', {}, mine ? iconBtn('rotate-ccw', `Back to ${s.keys}`, () => { const o = ownKeys(), t = whose(s.keys); delete o[s.id]; if (t && t.id !== s.id) o[t.id] = ''; put(o); }, { size: 13 }) : null,
    h('button', { class: `key ${wait === s.id ? 'wait' : ''} ${mine ? 'mine' : ''}`, 'data-key': s.id, 'aria-label': `${s.label}: ${k || 'none'}. Change it`, onclick: () => { wait = wait === s.id ? null : s.id; clash = null; paint(s.id); } }, wait === s.id ? 'Press the keys…' : k || 'None')),
    clash?.id === s.id ? h('div', { class: 'key-clash', role: 'alert' }, h('span', {}, clash.say), clash.other ? h('button', { class: 'btn small', onclick: () => put({ ...ownKeys(), [clash.other]: '', [s.id]: clash.k }) }, 'Use it here instead') : null) : null]; };
  const paint = (focus) => { const top = box.scrollTop; fill(box, h('p', { class: 'hint' }, 'Click one to change its keys.'), h('dl', { class: 'keys' }, SHORTCUTS.map(row).flat()), h('h3', {}, 'These stay the same'), h('dl', { class: 'keys' }, STAY.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]))); box.scrollTop = top; if (focus) box.querySelector(`[data-key="${focus}"]`)?.focus(); };
  paint(); dialog('Keyboard shortcuts', box, [['Put them all back', () => { put({}); return false; }], ['Done', () => {}, 'primary']], { width: 520, onclose: () => { removeEventListener('keydown', hear, true); } });
}
