// Making and changing a value: text, a number, yes or no, a list, or a table with rows and columns
import { h, icon, uid, drag } from './util.js';
import { dialog, menu, iconBtn, toast, toggle, row, seg } from './controls.js';
import { KINDS } from './logic-nodes.js';
const LOOKS = { text: ['type', 'Words, such as a name or a message'], number: ['hash', 'Something to count or add up, such as a score'], yesno: ['toggle-left', 'On or off, such as whether a game is running'], list: ['list', 'Several things in order, such as words to pick from'], table: ['table-2', 'Rows with columns, such as products with a name and a price'] };
const yes = (v) => v === true || /^(yes|true|1)$/i.test(String(v ?? '').trim()), text = (v) => (Array.isArray(v) ? v.join('\n') : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v ?? ''));
// what a column holds, going by what's in it
const guess = (vals) => { const l = vals.map((v) => String(v ?? '').trim()).filter(Boolean); return !l.length ? 'text' : l.every((v) => /^(yes|no)$/i.test(v)) ? 'yesno' : l.every((v) => isFinite(v)) ? 'number' : 'text'; };
// what a spreadsheet, or a few lines of text, puts on the clipboard
export function cells(t, wide) {
  t = t.replace(/\r\n?/g, '\n').replace(/\n$/, ''); const lines = t.split('\n'), cut = t.includes('\t') ? '\t' : wide && lines.length > 1 && lines.every((l) => l.includes(',')) ? ',' : ''; if (!cut) return lines.map((l) => [l.trim()]);
  const out = []; let r = [], c = '', q = false;
  for (let i = 0; i <= t.length; i++) { const x = t[i]; if (q && x !== undefined) { if (x !== '"') c += x; else if (t[i + 1] === '"') { c += x; i++; } else q = false; } else if (x === '"' && !c.trim()) { q = true; c = ''; } else if (x === cut || x === '\n' || x === undefined) { r.push(c.trim()); c = ''; if (x !== cut) { out.push(r); r = []; } } else c += x; }
  return out;
}

// S: { cols: [{ key, name, kind }], rows: [{ id, v: { key: value } }] }
function sheet(S, { table, touch, extra }) {
  const box = h('div', { class: `sheet ${table ? 'table' : ''}` }); let most = 200, ids = false;
  const blank = () => ({ id: uid(), v: Object.fromEntries(S.cols.map((c) => [c.key, c.kind === 'yesno' ? 'no' : ''])) }), what = table ? 'row' : 'item';
  const focus = (i, key, end) => { if (i >= most) { most = i + 200; draw(); } const e = box.querySelector(`[data-r="${i}"] [data-c="${key}"]`); e?.focus(); if (end) e?.setSelectionRange?.(e.value.length, e.value.length); e?.scrollIntoView({ block: 'nearest' }); };
  const change = (fn) => { fn(); touch(); draw(); }, shift = (i, to) => change(() => S.rows.splice(to, 0, S.rows.splice(i, 1)[0]));
  const add = (i = S.rows.length, key = S.cols[0].key) => { change(() => S.rows.splice(i, 0, blank())); focus(i, key); };
  const paste = (e, i, c) => {
    const t = e.clipboardData.getData('text/plain'); if (!/[\n\t]/.test(t.replace(/\r?\n$/, ''))) return; e.preventDefault(); const got = cells(t, S.cols.length > 1), from = S.cols.indexOf(c);
    change(() => got.forEach((r, y) => { while (S.rows.length <= i + y) S.rows.push(blank()); r.forEach((v, x) => { const col = S.cols[from + x]; if (col) S.rows[i + y].v[col.key] = col.kind === 'yesno' ? (yes(v) ? 'yes' : 'no') : v; }); })); focus(i + got.length - 1, c.key); toast(`Filled in ${got.length} ${what}s.`);
  };
  const keys = (e, i, c) => {
    const to = { ArrowUp: -1, ArrowDown: 1 }[e.key], t = e.target, free = t.localName !== 'textarea' || !t.value.includes('\n');
    if (to && e.altKey) { e.preventDefault(); if (S.rows[i + to]) { shift(i, i + to); focus(i + to, c.key); } } else if (to && free && S.rows[i + to]) { e.preventDefault(); focus(i + to, c.key); }
    else if (e.key === 'Enter' && !e.shiftKey && t.localName === 'textarea' && !e.isComposing) { e.preventDefault(); S.rows[i + 1] ? focus(i + 1, c.key, true) : add(i + 1, table ? S.cols[0].key : c.key); }
    else if (e.key === 'Backspace' && t.value === '' && S.rows.length > 1 && S.cols.every((x) => x.kind === 'yesno' || !String(S.rows[i].v[x.key] ?? '').trim())) { e.preventDefault(); change(() => S.rows.splice(i, 1)); focus(Math.max(0, i - 1), c.key, true); }
  };
  const cell = (r, i, c) => {
    const at = { 'data-c': c.key, 'aria-label': `${c.name || 'Item'}, ${what} ${i + 1}`, onkeydown: (e) => keys(e, i, c) };
    if (c.kind === 'yesno') { const on = yes(r.v[c.key]); return h('button', { class: `sh-yes ${on ? 'on' : ''}`, role: 'checkbox', 'aria-checked': String(on), ...at, onclick: () => { change(() => { r.v[c.key] = on ? 'no' : 'yes'; }); focus(i, c.key); } }, h('i', {}, on ? icon('check', 12) : null), on ? 'Yes' : 'No'); }
    const odd = (v) => c.kind === 'number' && v.trim() && !isFinite(v), e = h('textarea', { class: `${c.kind === 'number' ? 'num' : ''}`, rows: 1, spellcheck: false, inputMode: c.kind === 'number' ? 'decimal' : 'text', ...at, onpaste: (x) => paste(x, i, c), oninput: () => { r.v[c.key] = e.value; e.classList.toggle('odd', !!odd(e.value)); e.title = odd(e.value) ? 'This isn’t a number' : ''; touch(); } });
    e.value = String(r.v[c.key] ?? ''); if (odd(e.value)) { e.classList.add('odd'); e.title = 'This isn’t a number'; } return e;
  };
  const grip = (i) => h('button', { class: 'sh-no', title: 'Drag to move. Alt and the arrow keys work too', 'aria-label': `Move ${what} ${i + 1}`, onkeydown: (e) => { const to = e.altKey && { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (to && S.rows[i + to]) { e.preventDefault(); shift(i, i + to); box.querySelector(`[data-r="${i + to}"] .sh-no`)?.focus(); } }, onpointerdown: (e) => {
    if (e.button) return; let at = i; const mark = () => box.querySelector(`[data-r="${at}"]`)?.classList.add('moving'); mark();
    drag(e, { cursor: 'grabbing', move: (dx, dy, ev) => { const over = [...box.querySelectorAll('[data-r]')].find((x) => { const r = x.getBoundingClientRect(); return ev.clientY >= r.top && ev.clientY < r.bottom; }), to = over ? Number(over.dataset.r) : at; if (to !== at) { shift(at, to); at = to; mark(); } }, up: () => draw() });
  } }, h('span', {}, i + 1), icon('grip-vertical', 13));
  const colMenu = (at, c) => { const i = S.cols.indexOf(c), kind = (k) => change(() => { c.kind = k; c.set = true; if (k === 'yesno') S.rows.forEach((r) => { r.v[c.key] = yes(r.v[c.key]) ? 'yes' : 'no'; }); }), move = (d) => change(() => S.cols.splice(i + d, 0, S.cols.splice(i, 1)[0]));
    menu(at, [...KINDS.slice(0, 3).map(([k, l]) => [l, () => kind(k), { on: c.kind === k }]), '-', ['Move left', () => move(-1), { icon: 'arrow-left', off: !i }], ['Move right', () => move(1), { icon: 'arrow-right', off: i === S.cols.length - 1 }], '-', ['Delete column', () => change(() => S.cols.splice(i, 1)), { icon: 'trash-2', danger: true, off: S.cols.length === 1 }]]); };
  const newCol = () => { let name = 'name', i = 1; while (S.cols.some((c) => c.name.toLowerCase() === name)) name = `column ${++i}`; const c = { key: uid(), name, kind: 'text' }; change(() => { S.cols.push(c); S.rows.forEach((r) => { r.v[c.key] = ''; }); }); const e = box.querySelector(`[data-h="${c.key}"]`); e.focus(); e.select(); };
  function draw() {
    const top = box.querySelector('.sh-in')?.scrollTop || 0, side = box.querySelector('.sh-in')?.scrollLeft || 0, head = table || S.cols.length > 1;
    const body = h('div', { class: 'sh-in', style: { gridTemplateColumns: `44px ${ids ? '96px ' : ''}repeat(${S.cols.length}, minmax(${table ? 130 : 150}px, 1fr)) 34px` } },
      head ? h('div', { class: 'sh-row sh-head' }, h('span'), ids ? h('span', { class: 'sh-name' }, 'id') : null, S.cols.map((c) => (table ? h('span', { class: 'sh-col' }, h('input', { value: c.name, 'data-h': c.key, 'aria-label': 'Column name', placeholder: 'Column name', maxLength: 40, oninput: (e) => { c.name = e.target.value; touch(); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); S.rows.length ? focus(0, c.key) : add(0, c.key); } } }), iconBtn('chevron-down', `Options for ${c.name}`, (e) => colMenu(e.currentTarget, c), { size: 13 })) : h('span', { class: 'sh-name clip' }, c.name))), table ? iconBtn('plus', 'Add a column', newCol, { size: 15 }) : h('span')) : null,
      S.rows.slice(0, most).map((r, i) => h('div', { class: 'sh-row', 'data-r': i }, grip(i), ids ? h('button', { class: 'sh-id clip', title: 'Copy this id', onclick: () => navigator.clipboard.writeText(r.id).then(() => toast('Copied.'), () => {}) }, r.id) : null, S.cols.map((c) => cell(r, i, c)), iconBtn('x', `Delete ${what} ${i + 1}`, () => change(() => S.rows.splice(i, 1)), { size: 13 }))));
    box.replaceChildren(body, h('div', { class: 'sh-foot' }, h('button', { class: 'btn small', onclick: () => add() }, icon('plus', 14), table ? 'Add row' : 'Add item'), extra?.(change), S.rows.length > most ? h('button', { class: 'btn small', onclick: () => { most = Infinity; draw(); } }, `Show all ${S.rows.length}`) : null, h('span', { class: 'grow' }), table ? h('button', { class: 'link', onclick: () => { ids = !ids; draw(); } }, ids ? 'Hide row ids' : 'Show row ids') : null));
    body.scrollTop = top; body.scrollLeft = side;
  }
  draw(); return box;
}

// g: { graph, edit, rename }
export function valueDialog(g, v, then, first) {
  let kind = v?.type || first || 'text', now = v?.value ?? '', keep = !!v?.keep, dirty = false, S = null; const touch = () => { dirty = true; };
  const name = h('input', { class: 'in', value: v?.name || '', placeholder: 'score', maxlength: 40, oninput: touch }), box = h('div', { class: 'vl-box' }), tiles = h('div', { class: 'vl-kinds', role: 'radiogroup', 'aria-label': 'Kind' }), about = h('p', { class: 'hint' }), others = g.graph().vars.filter((x) => x.type === 'list' && x.id !== v?.id);
  const asSheet = (k) => {
    const key = v?.id || 'new'; if (k === 'list') { const l = Array.isArray(now) ? now : text(now).split('\n').map((x) => x.trim()).filter(Boolean); return { cols: [{ key, name: v?.name || 'This list', kind: 'text' }], rows: (l.length ? l : ['']).map((x) => ({ id: uid(), v: { [key]: String(x) } })) }; }
    if (v?.type === 'table' && now === v.value) { const cols = (v.cols || []).map((c) => ({ key: uid(), name: c, was: c, kind: v.kinds?.[c] || guess(now.map((r) => r[c])), set: !!v.kinds?.[c] })); return { cols, rows: now.map((r) => ({ id: r.id, v: Object.fromEntries(cols.map((c) => [c.key, r[c.was] ?? ''])) })) }; }
    const c = { key: uid(), name: 'name', kind: 'text' }, l = Array.isArray(now) ? now : text(now).split('\n').filter((x) => x.trim()); return { cols: [c], rows: (l.length ? l : ['']).map((x) => ({ id: uid(), v: { [c.key]: String(x) } })) };
  };
  // trailing empty ones go, but a gap in the middle stays, or everything after it would get a new number
  const column = (key) => { const l = S.rows.map((r) => String(r.v[key] ?? '').trim()); while (l.length && !l.at(-1)) l.pop(); return l; };
  const read = () => (kind === 'list' ? column(S.cols[0].key) : kind === 'table' ? column(S.cols[0].key) : now);
  const beside = (change) => { const left = others.filter((x) => !S.cols.some((c) => c.key === x.id)); return others.length ? h('button', { class: 'btn small', title: 'For lists that go together, such as names and prices. Moving or deleting an item does it in all of them', onclick: (e) => menu(e.currentTarget, [...left.map((x) => [x.name, () => change(() => { S.cols.push({ key: x.id, name: x.name, kind: 'text' }); while (S.rows.length < x.value.length) S.rows.push({ id: uid(), v: {} }); S.rows.forEach((r, i) => { r.v[x.id] = String(x.value[i] ?? ''); }); wide(); }), { icon: 'plus' }]), ...(left.length && S.cols.length > 1 ? ['-'] : []), ...S.cols.slice(1).map((c) => [`Put ${c.name} away`, () => { if (JSON.stringify(column(c.key)) !== JSON.stringify(others.find((x) => x.id === c.key).value)) return toast('Save first, so its changes aren’t lost.'); change(() => S.cols.splice(S.cols.indexOf(c), 1)); wide(); }, { icon: 'x' }])]) }, icon('columns-2', 14), 'Show beside') : null; };
  const wide = () => { const d = box.closest('.dialog'); if (d) d.style.width = `${kind === 'table' ? 780 : kind === 'list' ? Math.min(900, 480 + (S.cols.length - 1) * 160) : 480}px`; };
  const show = () => {
    tiles.replaceChildren(...KINDS.map(([k, l]) => h('button', { class: k === kind ? 'on' : '', role: 'radio', 'aria-checked': String(k === kind), 'data-kind': k, onclick: () => { if (k === kind) return; const was = read(); now = v && k === v.type && !dirty ? v.value : was; touch(); kind = k; show(); tiles.querySelector('.on').focus(); } }, icon(LOOKS[k][0], 17), l))); about.textContent = `${LOOKS[kind][1]}.`;
    S = ['list', 'table'].includes(kind) ? asSheet(kind) : null;
    if (S) box.replaceChildren(sheet(S, { table: kind === 'table', touch, extra: kind === 'list' ? beside : null }), h('p', { class: 'hint' }, kind === 'list' ? 'Steps find an item by its number on the left. Press Enter for the next one, or paste several at once.' : 'Steps find a row by its number or its id. You can paste straight from a spreadsheet.'));
    else if (kind === 'yesno') { now = yes(now); box.replaceChildren(seg({ value: now ? 'yes' : 'no', off: false, options: [['yes', null, 'Yes'], ['no', null, 'No']], set: (x) => { now = x === 'yes'; touch(); show(); } })); }
    else { now = kind === 'number' ? text(now).trim() && isFinite(text(now)) ? text(now) : '' : text(now); const i = h(kind === 'number' ? 'input' : 'textarea', { class: 'in vl-text', 'aria-label': 'Starts as', ...(kind === 'number' ? { type: 'number', step: 'any', placeholder: '0' } : { rows: 1, placeholder: 'Empty' }), oninput: () => { now = i.value; touch(); } }); i.value = now; box.replaceChildren(i); }
    wide();
  };
  const keepBox = () => { const t = toggle({ value: keep, label: 'Remember between visits', set: (x) => { keep = x; touch(); t.replaceWith(keepBox()); } }); return t; };
  const save = () => {
    const n = name.value.replace(/[{}]/g, '').trim(), all = g.graph().vars; if (!n) { toast('Give it a name.'); name.focus(); return false; }
    if (all.some((x) => x.id !== v?.id && x.name.toLowerCase() === n.toLowerCase())) { toast(`There is already a value called ${n}.`); return false; }
    let value = now, cols, kinds, moved = [];
    if (kind === 'number') value = Number(now) || 0; if (kind === 'list') value = column(S.cols[0].key);
    if (kind === 'table') {
      S.cols.forEach((c) => { c.name = c.name.replace(/[{}.]/g, '').trim(); }); const names = S.cols.map((c) => c.name.toLowerCase());
      if (names.some((x) => !x)) { toast('Give every column a name.'); return false; } if (names.includes('id')) { toast('Every row already has an id, so call that column something else.'); return false; } if (new Set(names).size < names.length) { toast('Two columns have the same name.'); return false; }
      const words = S.cols.filter((c) => c.kind !== 'yesno'), full = (r) => (words.length ? words : S.cols).some((c) => String(r.v[c.key] ?? '').trim()) || S.cols.some((c) => c.kind === 'yesno' && yes(r.v[c.key]));
      cols = S.cols.map((c) => c.name); kinds = Object.fromEntries(S.cols.filter((c) => c.set).map((c) => [c.name, c.kind])); moved = S.cols.filter((c) => c.was && c.was !== c.name); value = S.rows.filter(full).map((r) => ({ id: r.id, ...Object.fromEntries(S.cols.map((c) => [c.name, String(r.v[c.key] ?? '')])) }));
    }
    let made; g.edit((l) => {
      made = v && l.vars.find((q) => q.id === v.id); if (made) { if (made.name !== n) g.rename(l.nodes, made.name, n); } else l.vars.push(made = { id: uid() });
      Object.assign(made, { name: n, type: kind, value, keep }); if (cols) made.cols = cols; else delete made.cols; if (kinds && Object.keys(kinds).length) made.kinds = kinds; else delete made.kinds;
      if (kind === 'list') S.cols.slice(1).forEach((c) => { const x = l.vars.find((q) => q.id === c.key); if (x) x.value = column(c.key); });
      if (moved.length) renameCols(l, made.id, new Map(moved.map((c) => [c.was, c.name])));
    }); then?.(made);
  };
  dialog(v ? 'Change value' : 'New value', [h('label', { class: 'field' }, 'Name', name, h('small', {}, 'Write {name} in any text box to use it. {name as money} makes it look like $5.00.')), h('div', { class: 'field' }, 'Kind', tiles, about), h('div', { class: 'field' }, 'Starts as', box), row('Remember it', keepBox())], [['Cancel', () => {}], [v ? 'Save' : 'Add', save, 'primary']], { width: 480, stay: () => dirty && !!S });
  show(); name.focus(); name.select();
}
// steps that use a column follow its new name
function renameCols(l, id, to) {
  for (const n of l.nodes) {
    if (n.p.var !== id) continue; for (const k of n.t === 'rows' ? ['col', 'by'] : ['col']) if (to.has(n.p[k])) n.p[k] = to.get(n.p[k]);
    if (n.t !== 'addrow') continue; const p = {}; for (const [k, v] of Object.entries(n.p)) p[k.startsWith('c_') && to.has(k.slice(2)) ? `c_${to.get(k.slice(2))}` : k] = v; n.p = p; l.wires.forEach((w) => { if (w.to === n.id && w.into.startsWith('c_') && to.has(w.into.slice(2))) w.into = `c_${to.get(w.into.slice(2))}`; });
  }
}
