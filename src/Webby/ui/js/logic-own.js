// Steps people make out of other steps. One is kept in project.steps as { id, name, nodes, wires, vars, start, ins, outs, gives },
// and a page holds { t: 'own', p: { step, shape, ...what was filled in } }. For the site it's swapped for the steps inside it.
import { shape, visible, inOrder, syncColumns, PART } from './logic-nodes.js';
const low = (s) => String(s ?? '').trim().toLowerCase(), copy = (x) => JSON.parse(JSON.stringify(x));
const label = (f, p) => (f.k === 'v' && ['add', 'sub'].includes(p.op) && f.t === 'val' ? 'Amount' : String((typeof f.l === 'function' ? f.l(p) : f.l) || ''));
// {score}, {item.title} and {price as money} all start with a name
const NAME = /\{([^{}]+)\}/g, starts = (inside, name) => { const t = low(inside), n = low(name); return t === n || t.startsWith(`${n}.`) || t.startsWith(`${n} as `); };
export const mentions = (n, v) => shape(n)?.f.some((f) => (f.t === 'var' ? n.p[f.k] === v.id : [n.p[f.k], n.p[f.k + PART]].some((x) => typeof x === 'string' && [...x.matchAll(NAME)].some((m) => starts(m[1], v.name)))));
function rename(nodes, names) {
  if (names.size) for (const n of nodes) for (const [k, x] of Object.entries(n.p)) if (typeof x === 'string' && !['code', 'err'].includes(k)) n.p[k] = x.replace(NAME, (all, inside) => { for (const [from, to] of names) if (starts(inside, from)) return `{${to}${inside.trim().slice(from.length)}}`; return all; });
}
const has = (n, w, side) => { const d = shape(n); return !!d && (side === 'from' ? (w.into === 'in' ? d.out : d.gives).some((o) => o[0] === w.port) : w.into === 'in' ? d.takes : d.f.some((f) => f.k === w.into)); };

// ---- opening up
// swaps one use for the steps inside it. id and name say what the insides are called here
function open(l, n, def, id, name) {
  const inner = copy(def), at = new Map(inner.nodes.map((x) => [x.id, x])), names = new Map(), vars = new Map();
  for (const v of inner.vars) { const to = name(v.name); names.set(v.name, to); vars.set(v.id, id(v.id)); v.id = id(v.id); v.name = to; }
  for (const i of inner.ins) if (i.t === 'var') { const v = l.vars.find((x) => x.id === n.p[i.k]); if (v && i.name) names.set(i.name, v.name); }
  inner.nodes.forEach((x) => shape(x)?.f.forEach((f) => { if (f.t === 'var' && vars.has(x.p[f.k])) x.p[f.k] = vars.get(x.p[f.k]); })); rename(inner.nodes, names);
  for (const i of inner.ins) for (const [to, k] of i.to) if (at.has(to)) { at.get(to).p[k] = n.p[i.k] ?? i.d ?? ''; if (n.p[i.k + PART]) at.get(to).p[k + PART] = n.p[i.k + PART]; }
  const key = (w) => `${w.from} ${w.port} ${w.to} ${w.into}`;
  const wires = l.wires.flatMap((w) => {
    let all = [w]; const was = w.was || key(w);
    if (w.to === n.id) all = w.into === 'in' ? inner.start.map((s) => ({ ...w, to: id(s), was })) : (inner.ins.find((i) => i.k === w.into)?.to || []).map(([to, k]) => ({ ...w, to: id(to), into: k, was }));
    if (w.from === n.id) all = all.flatMap((x) => (w.into === 'in' ? inner.outs.find((o) => o[0] === w.port)?.[2] || [] : inner.gives.filter((g) => g[0] === w.port).map((g) => [g[2], g[3]])).map(([from, port]) => ({ ...x, from: id(from), port, was })));
    return all;
  });
  // inside lines come first, so what follows the step runs after it
  l.wires = [...inner.wires.map((w) => ({ ...w, from: id(w.from), to: id(w.to), was: '-' })), ...wires]; inner.nodes.forEach((x) => { x.id = id(x.id); });
  l.nodes = l.nodes.filter((x) => x.id !== n.id).concat(inner.nodes); l.vars.push(...inner.vars); return inner.nodes;
}
// every step as the page will run it. lines and gave say which dot on the outside each one inside stands for
export function expand(logic, steps = []) {
  if (!logic?.nodes.some((n) => n.t === 'own')) return logic;
  const l = { ...copy({ vars: logic.vars, nodes: logic.nodes }), wires: inOrder([...logic.wires], logic).map((w) => ({ ...w })), order: 1 }; l.gave = new Map();
  for (let go = 0; go < 2000; go++) {
    const n = l.nodes.find((x) => x.t === 'own'); if (!n) break; const def = steps.find((s) => s.id === n.p.step);
    if (!def || n.id.split('~').length > 8) { l.nodes = l.nodes.filter((x) => x !== n); l.wires = l.wires.filter((w) => w.from !== n.id && w.to !== n.id); continue; }
    for (const [k, , from, port] of def.gives) { const at = `${n.id} ${k}`; l.gave.set(`${n.id}~${from} ${port}`, l.gave.get(at) || at); }
    open(l, n, def, (x) => `${n.id}~${x}`, (x) => `${x} ~${n.id}`);
  }
  syncColumns(l); return l;
}
export const outside = (id) => String(id).split('~')[0];
// put the insides back on the page to change them. Each keeps o, the name it has inside the step
export function unpack(l, n, def, uid) {
  const ids = new Map(), id = (x) => { if (!ids.has(x)) ids.set(x, uid()); return ids.get(x); }, taken = new Set(l.vars.map((v) => low(v.name)));
  const name = (x) => { let t = x; for (let i = 2; taken.has(low(t)); i++) t = `${x} ${i}`; taken.add(low(t)); return t; }; if (!l.order) { inOrder(l.wires, l); l.order = 1; }
  const nodes = open(l, n, def, id, name), back = new Map([...ids].map(([a, b]) => [b, a])); l.wires.forEach((w) => { delete w.was; }); syncColumns(l);
  const x = Math.min(...nodes.map((q) => q.x)), y = Math.min(...nodes.map((q) => q.y)); nodes.forEach((q) => { q.o = back.get(q.id); q.x += n.x - x; q.y += n.y - y; }); l.vars.forEach((v) => { if (back.has(v.id)) v.o = back.get(v.id); }); return nodes;
}

// ---- making one
export const within = (steps, id, seen = new Set()) => { if (seen.has(id)) return seen; seen.add(id); (steps.find((s) => s.id === id)?.nodes || []).forEach((n) => { if (n.t === 'own') within(steps, n.p.step, seen); }); return seen; };
// where a run of steps ends, looking past the ones that repeat
function ends(nodes, wires, from) {
  const out = [], seen = new Set(), at = new Map(nodes.map((n) => [n.id, n]));
  const go = (id) => { if (seen.has(id)) return; seen.add(id); for (const [port] of shape(at.get(id)).out) { if (port === 'each') continue; const to = wires.filter((w) => w.from === id && w.port === port && w.into === 'in'); to.length ? go(to.at(-1).to) : out.push([id, port]); } };
  from.forEach(go); return out;
}
// looks at the chosen steps and works out what goes in and what comes out. was is the step they came from, if there is one
export function draft(logic, ids, nameOf, was) {
  const l = { vars: copy(logic.vars), nodes: copy(logic.nodes), wires: inOrder(copy(logic.wires), logic) }, inn = new Set(ids), nodes = l.nodes.filter((n) => inn.has(n.id) && shape(n)), at = new Map(l.nodes.map((n) => [n.id, n])), mine = new Map(), used = new Set();
  const wires = l.wires.filter((w) => at.has(w.from) && at.has(w.to) && has(at.get(w.from), w, 'from') && has(at.get(w.to), w, 'to'));
  for (const n of nodes) { const k = n.o && !used.has(n.o) ? n.o : n.id; used.add(k); mine.set(n.id, k); }
  const inside = wires.filter((w) => inn.has(w.from) && inn.has(w.to)), coming = wires.filter((w) => !inn.has(w.from) && inn.has(w.to)), going = wires.filter((w) => inn.has(w.from) && !inn.has(w.to)), ins = [];
  const event = (n) => shape(n).g === 'event', led = new Set(inside.filter((w) => w.into === 'in').map((w) => w.to)), entries = [...new Set(coming.filter((w) => w.into === 'in').map((w) => w.to))];
  // a dot that feeds nothing but sums is worked out when it's needed, so it isn't a place to start
  const start = entries.length ? entries : nodes.filter((n) => shape(n).takes && !led.has(n.id) && !(n.t === 'code' && inside.some((w) => w.from === n.id && w.into !== 'in'))).map((n) => n.id).slice(0, nodes.some(event) ? 0 : undefined);
  const add = (x) => { const old = was?.ins.find((p) => p.t === x.t && p.to.some((a) => x.to.some((b) => a[0] === b[0] && a[1] === b[1]))); ins.push({ ...x, ...(old ? { k: old.k, l: old.l, on: true } : { k: `${x.t[0]}_${x.to[0].join('_')}` }) }); };
  const fed = new Map(); for (const w of coming) if (w.into !== 'in') { const k = `${w.from} ${w.port}`; fed.set(k, [...(fed.get(k) || []), w]); }
  for (const [from, ws] of fed) { const n = at.get(ws[0].to), f = shape(n).f.find((x) => x.k === ws[0].into), s = at.get(ws[0].from); add({ t: 'val', l: label(f, n.p) || shape(s).gives.find((g) => g[0] === ws[0].port)?.[1] || 'Value', d: '', from, must: true, on: true, to: ws.map((w) => [mine.get(w.to), w.into]) }); }
  const els = new Map(); for (const n of nodes) for (const f of shape(n).f) if (f.t === 'el' && n.p[f.k]) els.set(n.p[f.k], [...(els.get(n.p[f.k]) || []), [mine.get(n.id), f.k]]);
  for (const [id, to] of els) add({ t: 'el', l: nameOf(id) || 'Element', d: '', put: id, must: true, on: true, to });
  const vars = []; for (const v of l.vars) {
    if (!nodes.some((n) => mentions(n, v))) continue; const shared = l.nodes.some((n) => !inn.has(n.id) && mentions(n, v)), to = nodes.flatMap((n) => shape(n).f.filter((f) => f.t === 'var' && n.p[f.k] === v.id).map((f) => [mine.get(n.id), f.k]));
    if (shared || !v.o && was?.ins.some((i) => i.t === 'var' && low(i.name) === low(v.name))) { const old = was?.ins.find((i) => i.t === 'var' && (low(i.name) === low(v.name) || i.to.some((a) => to.some((b) => a[0] === b[0] && a[1] === b[1])))); ins.push({ t: 'var', k: old?.k || `v_${v.id}`, l: old?.l || v.name, name: v.name, d: '', put: v.id, must: true, on: true, to, ...(v.type === 'table' ? { kind: 'table' } : {}) }); } else vars.push(v);
  }
  const plugged = new Set(wires.filter((w) => inn.has(w.to) && w.into !== 'in').map((w) => `${w.to} ${w.into}`));
  for (const n of nodes) for (const f of visible(n)) if (f.t === 'val' && !plugged.has(`${n.id} ${f.k}`)) { const name = label(f, n.p); add({ t: 'val', l: !name || name.length < 5 && !/number|text/i.test(name) ? `${shape(n).l}${name ? `: ${name.toLowerCase()}` : ''}` : name, d: n.p[f.k] ?? f.d, put: n.p[f.k] ?? f.d, on: false, to: [[mine.get(n.id), f.k]] }); }
  const names = new Map(); for (const i of ins) { const k = low(i.l), c = names.get(k) || 0; names.set(k, c + 1); if (c) i.l = `${i.l} ${c + 1}`; }
  // ways out
  const outs = [], put = (w) => { const k = `o_${mine.get(w.from)}_${w.port}`, old = was?.outs.find((o) => o[2].some(([a, b]) => a === mine.get(w.from) && b === w.port)); if (outs.some((o) => o.from.includes(`${w.from} ${w.port}`))) return; const n = at.get(w.from), o = shape(n).out.find((x) => x[0] === w.port); outs.push({ k: old?.[0] || k, l: old?.[1] || (o[1] === 'Next' || o[1] === 'Then' ? 'Next' : o[1]), from: [`${w.from} ${w.port}`], to: [[mine.get(w.from), w.port]] }); };
  going.filter((w) => w.into === 'in').forEach(put); const real = new Map([...mine].map(([a, b]) => [b, a]));
  for (const o of was?.outs || []) if (o[0] !== 'out') for (const [a, port] of o[2]) if (real.has(a)) put({ from: real.get(a), port });
  if (!outs.length && start.length) { const e = ends(nodes, inside, start); if (e.length) outs.push({ k: 'out', l: 'Next', from: e.map((x) => x.join(' ')), to: e.map(([a, b]) => [mine.get(a), b]) }); }
  const same = new Map(); for (const o of outs) { const k = low(o.l), c = same.get(k) || 0; same.set(k, c + 1); if (c) o.l = `${o.l} ${c + 1}`; }
  const gives = []; for (const n of nodes) for (const [port, l1] of shape(n).gives) { const old = was?.gives.find((g) => g[2] === mine.get(n.id) && g[3] === port), out = going.some((w) => w.from === n.id && w.port === port && w.into !== 'in'); gives.push({ k: old?.[0] || `g_${mine.get(n.id)}_${port}`, l: old?.[1] || l1, from: `${n.id} ${port}`, to: [mine.get(n.id), port], must: out, on: out || !!old, of: shape(n).l }); }
  return { nodes, wires: inside, vars, start, entries, ins, outs, gives, mine, coming, going };
}
// what's saved in the project
export function finish(d, id, name) {
  const on = d.ins.filter((i) => i.on), x = Math.min(...d.nodes.map((n) => n.x)), y = Math.min(...d.nodes.map((n) => n.y)), vid = new Map(d.vars.map((v) => [v.id, v.o || v.id])), blank = new Set(on.flatMap((i) => (i.t === 'val' ? [] : i.to.map((t) => t.join(' ')))));
  const nodes = copy(d.nodes).map(({ g, o, ...n }) => { const k = d.mine.get(n.id); shape(n).f.forEach((f) => { if (f.t === 'var' && vid.has(n.p[f.k])) n.p[f.k] = vid.get(n.p[f.k]); if (blank.has(`${k} ${f.k}`)) n.p[f.k] = ''; }); return { ...n, id: k, x: n.x - x, y: n.y - y }; });
  return { id, name, nodes, wires: d.wires.map((w) => ({ from: d.mine.get(w.from), port: w.port, to: d.mine.get(w.to), into: w.into })), vars: d.vars.map(({ o, ...v }) => ({ ...copy(v), id: vid.get(v.id) })), start: d.start.map((s) => d.mine.get(s)),
    ins: on.map(({ k, l, t, d: def, to, kind, name: n }) => ({ k, l, t, d: def, to, ...(kind ? { kind } : {}), ...(n ? { name: n } : {}) })), outs: d.outs.map((o) => [o.k, o.l, o.to]), gives: d.gives.filter((g) => g.on).map((g) => [g.k, g.l, ...g.to]) };
}
export const shapeOf = (def) => ({ l: def.name, takes: def.start.length > 0, event: def.nodes.some((n) => shape(n)?.g === 'event'), f: def.ins.map(({ k, l, t, d, kind }) => ({ k, l, t, d, ...(kind ? { kind } : {}) })), out: def.outs.map((o) => [o[0], o[1]]), gives: def.gives.map((g) => [g[0], g[1]]) });
// put the new step where its insides were
export function collapse(l, d, def, id) {
  const inn = new Set(d.nodes.map((n) => n.id)), group = d.nodes[0].g, n = { id, t: 'own', x: Math.min(...d.nodes.map((q) => q.x)), y: Math.min(...d.nodes.map((q) => q.y)), p: { step: def.id, shape: shapeOf(def) }, ...(group && l.nodes.some((q) => q.g === group && !inn.has(q.id)) ? { g: group } : {}) }, had = new Set(), wires = []; if (!l.order) { inOrder(l.wires, l); l.order = 1; }
  for (const i of d.ins) if (i.on) n.p[i.k] = i.put ?? i.d;
  for (const w of l.wires) {
    const a = inn.has(w.from), b = inn.has(w.to); let x = w; if (a && b) continue;
    if (b) x = { ...w, to: id, into: w.into === 'in' ? 'in' : d.ins.find((i) => i.from === `${w.from} ${w.port}`)?.k }; if (a) x = { ...w, from: id, port: w.into === 'in' ? d.outs.find((o) => o.from.includes(`${w.from} ${w.port}`))?.k : d.gives.find((g) => g.from === `${w.from} ${w.port}`)?.k };
    const k = JSON.stringify([x.from, x.port, x.to, x.into]); if (x.into && x.port && !had.has(k)) { had.add(k); wires.push(x); }
  }
  const gone = new Set(d.vars.map((v) => v.id)); l.wires = wires; l.nodes = l.nodes.filter((q) => !inn.has(q.id)); l.nodes.push(n); l.vars = l.vars.filter((v) => !gone.has(v.id)); return n;
}
// every use follows a change to the step. Lines come off dots that are gone
export function refresh(project, def) {
  let lost = 0; for (const l of [...project.pages.map((p) => p.logic), ...(project.steps || [])]) for (const n of l?.nodes || []) if (n.t === 'own' && n.p.step === def.id) { n.p.shape = shapeOf(def); for (const i of def.ins) n.p[i.k] ??= i.d; const keep = l.wires.filter((w) => (w.from !== n.id || has(n, w, 'from')) && (w.to !== n.id || has(n, w, 'to'))); lost += l.wires.length - keep.length; l.wires = keep; }
  return lost;
}
export const usesOf = (project, id) => [...project.pages.map((p) => p.logic), ...(project.steps || [])].reduce((k, l) => k + (l?.nodes || []).filter((n) => n.t === 'own' && n.p.step === id).length, 0);
