// Keyboard shortcuts, and the ones people have changed. A changed one is turned back into the usual keys before anything else looks at it
const LIST = [
  ['find', 'Find anything', 'Ctrl K'], ['save', 'Save', 'Ctrl S'], ['undo', 'Undo', 'Ctrl Z'], ['redo', 'Redo', 'Ctrl Y'], ['preview', 'Preview', 'Ctrl P'], ['export', 'Export', 'Ctrl E'], ['publish', 'Publish', 'Ctrl Shift P'], ['close', 'Close this project', 'Ctrl W'],
  ['pages', 'See all pages', 'Ctrl Shift O'], ['logic', 'Logic', 'Ctrl L'], ['run', 'Run the page beside its logic', 'Ctrl Enter'], ['panels', 'Hide or show side panels', 'Ctrl \\'], ['fit', 'Fit to the window', 'Ctrl 0'],
  ['copy', 'Copy', 'Ctrl C'], ['cut', 'Cut', 'Ctrl X'], ['paste', 'Paste', 'Ctrl V'], ['duplicate', 'Duplicate', 'Ctrl D'], ['all', 'Select everything', 'Ctrl A'], ['copystyle', 'Copy style', 'Ctrl Alt C'], ['pastestyle', 'Paste style', 'Ctrl Alt V'], ['group', 'Group', 'Ctrl G'], ['ungroup', 'Ungroup', 'Ctrl Shift G'],
  ['left', 'Line up left', 'Alt A'], ['centre', 'Line up centre across', 'Alt H'], ['right', 'Line up right', 'Alt D'], ['top', 'Line up top', 'Alt W'], ['middle', 'Line up middle', 'Alt V'], ['bottom', 'Line up bottom', 'Alt S'],
  ['forward', 'Bring forward', ']'], ['backward', 'Send back', '['], ['play', 'Play the timeline', 'Space'], ['before', 'Previous frame', ','], ['after', 'Next frame', '.']];
export const SHORTCUTS = LIST.map(([id, label, keys]) => ({ id, label, keys })), byId = new Map(SHORTCUTS.map((s) => [s.id, s]));
const FIXED = ['Escape', 'Enter', 'Tab', 'Shift Tab', 'Ctrl Tab', 'Ctrl Shift Tab', 'Shift Enter', 'Delete', 'Backspace', 'F8', 'F10', 'Alt F4', 'Up', 'Down', 'Left', 'Right', 'Shift Up', 'Shift Down', 'Shift Left', 'Shift Right', 'Ctrl Shift Z'];
const SIGNS = { BracketLeft: '[', BracketRight: ']', Backslash: '\\', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", Minus: '-', Equal: '=', Backquote: '`', Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
let own = {};
// { id: keys }, with '' for one that has none
export function setOwn(o) { own = Object.fromEntries(Object.entries(o || {}).filter(([id, k]) => byId.has(id) && typeof k === 'string' && k !== byId.get(id).keys)); }
export const ownKeys = () => ({ ...own });
export const keysOf = (id) => own[id] ?? byId.get(id).keys;
// what a key press is called, or '' while only Ctrl, Shift or Alt are down
export function pressed(e) {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead', 'Process', 'Unidentified'].includes(e.key)) return '';
  const letter = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : /^(Key|Digit|Numpad)(\w)$/.exec(e.code || '')?.[2], key = letter || SIGNS[e.code] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', key].filter(Boolean).join(' ');
}
const tidy = (k) => { const p = k.split(' '); return ['Ctrl', 'Alt', 'Shift'].filter((m) => p.includes(m)).concat(p.at(-1)).join(' '); };
export const whose = (k) => k && SHORTCUTS.find((s) => tidy(keysOf(s.id) || '-') === tidy(k));
export const isFixed = (k) => FIXED.some((f) => tidy(f) === tidy(k));
const CODES = Object.fromEntries(Object.entries(SIGNS).map(([a, b]) => [b, a]));
function usual(e, keys) {
  const p = keys.split(' '), k = p.at(-1); return { target: e.target, key: k === 'Space' ? ' ' : k, code: CODES[k] || (/^[A-Z]$/.test(k) ? `Key${k}` : /^\d$/.test(k) ? `Digit${k}` : k), ctrlKey: p.includes('Ctrl'), altKey: p.includes('Alt'), shiftKey: p.includes('Shift'), metaKey: false, repeat: e.repeat, preventDefault: () => e.preventDefault(), stopPropagation: () => e.stopPropagation() };
}
// the press as Webby knows it, or null when nothing uses those keys any more
export function asUsual(e, typing) {
  if (!Object.keys(own).length) return e; const k = pressed(e); if (!k) return e;
  if (typing && !e.ctrlKey && !e.metaKey && !(e.altKey && !e.getModifierState?.('AltGraph')) && !/^F\d+$/.test(e.key)) return e; // just writing
  const s = whose(k); if (s) return s.id in own ? usual(e, s.keys) : e;
  return SHORTCUTS.some((x) => x.id in own && tidy(x.keys) === k) ? null : e;
}
// how keys written in a menu or a tip are said now
export const nowKeys = (text) => { if (!Object.keys(own).length || !text) return text; const s = SHORTCUTS.find((x) => x.keys === text); return s ? keysOf(s.id) : text; };
export const nowTip = (text) => (typeof text !== 'string' || !Object.keys(own).length ? text : SHORTCUTS.some((s) => s.keys === text) ? nowKeys(text) || 'No shortcut' : text.replace(/ \(([^()]+)\)$/, (all, k) => { const n = nowKeys(k); return n === k ? all : n ? ` (${n})` : ''; }));
