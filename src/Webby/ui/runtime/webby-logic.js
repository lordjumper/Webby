// Runs the logic made in Webby's logic editor. Text is only ever shown as text, never run as code or added as HTML.
(() => {
  const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches, LIMIT = 100000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const str = (v) => (Array.isArray(v) ? v.map(str).join(', ') : v === true ? 'yes' : v === false ? 'no' : v == null ? '' : typeof v === 'number' ? String(+v.toFixed(10)) : typeof v === 'object' ? JSON.stringify(v) : String(v));
  const num = (v) => { const n = typeof v === 'number' ? v : Array.isArray(v) ? v.length : v === true ? 1 : Number(str(v).trim() || 0); return Number.isFinite(n) ? n : Number(str(v).replace(/[\s,$£€¥₹%]/g, '')) || 0; };
  const list = (v) => (Array.isArray(v) ? v : str(v).split(str(v).includes('\n') ? '\n' : ',').map((x) => x.trim()).filter(Boolean));
  const yes = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === 'number' ? v !== 0 : v === true || !/^\s*(no|false|off|0)?\s*$/i.test(str(v)));
  const low = (v) => str(v).trim().toLowerCase();
  const numeric = (v) => typeof v === 'number' || (str(v).trim() !== '' && Number.isFinite(Number(str(v).trim())));
  const same = (a, b) => (numeric(a) && numeric(b) ? num(a) === num(b) : low(a) === low(b));
  // a table is a list of rows, and every row has an id
  const part = (o, k) => (o && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined), newId = () => Math.random().toString(36).slice(2, 10);
  const table = (v) => { const seen = new Set(); return (Array.isArray(v) ? v : []).filter((r) => r && typeof r === 'object' && !Array.isArray(r)).map((r) => { let id = str(part(r, 'id')); while (!id || seen.has(id)) id = newId(); seen.add(id); return { ...r, id }; }); };
  const unpack = (text) => { try { return JSON.parse(text); } catch { return text; } };
  const dig = (x, path) => { for (const k of str(path).split('.').map((q) => q.trim()).filter(Boolean)) x = Array.isArray(x) && !/^\d+$/.test(k) ? x.map((q) => q?.[k]) : x?.[k]; return x ?? ''; };
  const isRow = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const kinds = { table, number: num, yesno: yes, list: (v) => [...list(v)], text: str };
  const within = (n, max) => Math.min(max, Math.max(0, Math.floor(num(n)) || 0));
  const TESTS = {
    is: same, not: (a, b) => !same(a, b), more: (a, b) => num(a) > num(b), less: (a, b) => num(a) < num(b), least: (a, b) => num(a) >= num(b), most: (a, b) => num(a) <= num(b),
    has: (a, b) => (Array.isArray(a) ? a.some((x) => same(x, b)) : low(a).includes(low(b))), oneof: (a, b) => list(b).some((x) => same(x, a)),
    empty: (a) => (Array.isArray(a) ? !a.length : !str(a).trim()), full: (a) => (Array.isArray(a) ? a.length > 0 : !!str(a).trim()), yes, no: (a) => !yes(a), number: numeric,
    starts: (a, b) => low(a).startsWith(low(b)), ends: (a, b) => low(a).endsWith(low(b)), email: (a) => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(str(a).trim()),
  };
  const MATHS = { add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => (b ? a / b : 0), mod: (a, b) => (b ? ((a % b) + b) % b : 0), pow: (a, b) => a ** b, min: Math.min, max: Math.max, round: (a) => Math.round(a), down: (a) => Math.floor(a), up: (a) => Math.ceil(a), pct: (a, b) => (a * b) / 100, abs: Math.abs, sqrt: (a) => (a > 0 ? Math.sqrt(a) : 0) };
  const WORDS = { upper: (t) => t.toUpperCase(), lower: (t) => t.toLowerCase(), trim: (t) => t.trim(), length: (t) => [...t].length, reverse: (t) => [...t].reverse().join(''), letter: (t, n) => [...t][num(n) - 1] || '', first: (t, n) => [...t].slice(0, within(n, 1e6)).join(''), last: (t, n) => { const k = within(n, 1e6); return k ? [...t].slice(-k).join('') : ''; }, title: (t) => t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (x) => x.toUpperCase()), swap: (t, a, b) => (str(a) ? t.split(str(a)).join(str(b)) : t), split: (t, by) => t.split(str(by) || ' ').map((x) => x.trim()).filter(Boolean) };
  const shuffle = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };
  const LISTS = { count: (l) => l.length, item: (l, n) => l[num(n) - 1] ?? '', random: (l) => l[Math.floor(Math.random() * l.length)] ?? '', place: (l, v) => l.findIndex((x) => same(x, v)) + 1, shuffle, join: (l, by) => l.map(str).join(str(by)) };
  const sorted = (l) => [...l].sort((a, b) => (numeric(a) && numeric(b) ? num(a) - num(b) : str(a).localeCompare(str(b), undefined, { numeric: true, sensitivity: 'base' })));
  Object.assign(LISTS, { find: (l, v) => l.filter((x) => low(x).includes(low(v))), sum: (l) => l.reduce((a, x) => a + num(x), 0), big: (l) => sorted(l).at(-1) ?? '', small: (l) => sorted(l)[0] ?? '', sort: sorted, back: (l) => [...l].reverse(), unique: (l) => l.filter((x, i) => l.findIndex((y) => same(x, y)) === i) });
  const places = (v, n) => num(v).toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n });
  const FORMATS = {
    money: (v, n) => `${num(v) < 0 ? '-' : ''}${str(n) || '$'}${places(Math.abs(num(v)), 2)}`, commas: (v) => num(v).toLocaleString('en-US', { maximumFractionDigits: 10 }), fixed: (v, n) => places(v, str(n).trim() ? within(n, 10) : 2).replace(/,/g, ''), percent: (v) => `${str(num(v))}%`,
    clock: (v) => { const s = Math.max(0, Math.floor(num(v))); return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, zeros: (v, n) => str(v).padStart(within(n, 100) || 2, '0'),
  };
  const day = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
  const TIMES = { day, hour: () => new Date().getHours(), minute: () => new Date().getMinutes(), weekday: () => new Date().toLocaleDateString(document.documentElement.lang || undefined, { weekday: 'long' }), seconds: () => Date.now() / 1000,
    date: () => new Date().toLocaleDateString(lang(), { day: 'numeric', month: 'long', year: 'numeric' }), month: () => new Date().toLocaleDateString(lang(), { month: 'long' }), year: () => new Date().getFullYear(), until: (v) => { const m = /^(\d{4})-(\d\d?)-(\d\d?)/.exec(str(v).trim()); return m ? Math.floor(Date.UTC(m[1], m[2] - 1, m[3]) / 864e5) - day() : 0; } };
  const lang = () => document.documentElement.lang || undefined, mouse = { x: 0, y: 0 };
  addEventListener('pointermove', (e) => { mouse.x = Math.round(e.clientX); mouse.y = Math.round(e.clientY); }, { passive: true });
  const SCREEN = { phone: () => innerWidth < 600 || matchMedia('(hover: none) and (pointer: coarse)').matches, dark: () => (document.documentElement.dataset.theme || document.documentElement.dataset.look || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark', w: () => innerWidth, h: () => innerHeight, mx: () => mouse.x, my: () => mouse.y, lang: () => navigator.language };
  // only ordinary web addresses, and files that belong to the site
  const safeUrl = (v, kinds = /^(https?|mailto|tel|file):$/) => { let u; try { u = new URL(str(v).trim(), location.href); } catch { return ''; } return kinds.test(u.protocol) && (u.protocol !== 'file:' || location.protocol === 'file:') ? u.href : ''; };
  const safeFile = (v) => (/^data:(image|audio)\//i.test(str(v).trim()) ? str(v).trim() : str(v).trim() && safeUrl(v, /^(https?|file|blob):$/));
  function toast(words) {
    let box = document.querySelector('.webby-messages'); if (!box) { box = document.createElement('div'); box.className = 'webby-messages'; box.setAttribute('role', 'status'); Object.assign(box.style, { position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', zIndex: 2147483000, display: 'grid', gap: '8px', justifyItems: 'center', width: 'max-content', maxWidth: 'calc(100vw - 32px)', pointerEvents: 'none' }); document.body.append(box); }
    [...box.children].filter((x) => x.textContent === words).forEach((x) => x.remove());
    const m = document.createElement('div'); m.className = 'webby-message'; m.textContent = words; Object.assign(m.style, { padding: '12px 18px', borderRadius: '10px', background: 'var(--ink, #17181b)', color: 'var(--bg, #fff)', fontSize: '16px', lineHeight: '1.4', boxShadow: '0 14px 30px -12px rgb(0 0 0 / .5)' }); box.append(m); while (box.children.length > 3) box.firstChild.remove();
    m.animate?.([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: CALM ? 0 : 180 }); setTimeout(() => m.remove(), Math.min(9000, 2600 + words.length * 45));
  }
  const ask = (q, yesText, noText) => new Promise((done) => {
    const d = document.createElement('dialog'), p = document.createElement('p'), bar = document.createElement('div'); d.className = 'webby-ask'; p.textContent = q; Object.assign(p.style, { margin: '0 0 20px', fontSize: '18px', lineHeight: '1.45' }); Object.assign(bar.style, { display: 'flex', gap: '10px', justifyContent: 'flex-end' });
    Object.assign(d.style, { width: 'min(420px, calc(100vw - 32px))', margin: 'auto', padding: '24px', border: '1px solid var(--line, #ddd)', borderRadius: '14px', background: 'var(--bg, #fff)', color: 'var(--ink, #17181b)', boxShadow: '0 30px 60px -20px rgb(0 0 0 / .5)' });
    const b = (words, back, main) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = words; Object.assign(x.style, { padding: '11px 20px', borderRadius: '9px', fontWeight: 600, cursor: 'pointer', border: '1px solid var(--line, #ddd)', background: main ? 'var(--ink, #17181b)' : 'transparent', color: main ? 'var(--bg, #fff)' : 'inherit' }); x.onclick = () => d.close(back); return x; };
    bar.append(b(noText || 'No', 'no'), b(yesText || 'Yes', 'yes', true)); d.append(p, bar); d.onclose = () => { d.remove(); done(d.returnValue === 'yes' ? 'yes' : 'no'); }; document.body.append(d); d.showModal(); bar.lastChild.focus();
  });
  function confetti() {
    if (CALM) return; const box = document.createElement('div'); box.setAttribute('aria-hidden', 'true'); Object.assign(box.style, { position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 2147483000 }); document.body.append(box);
    for (let i = 0; i < 90; i++) { const s = document.createElement('i'), side = i % 2 ? 1 : -1; Object.assign(s.style, { position: 'absolute', left: side > 0 ? '-12px' : '100%', top: '70%', width: '9px', height: '14px', background: ['#ff4d6d', '#ffc300', '#2ec4b6', '#3a86ff', '#8338ec'][i % 5] }); box.append(s); const x = side * (80 + Math.random() * innerWidth * 0.75), up = -(0.25 + Math.random() * 0.45) * innerHeight, turn = Math.random() * 900 - 450; s.animate([{ transform: 'none' }, { transform: `translate(${x * 0.7}px, ${up}px) rotate(${turn / 2}deg)`, easing: 'cubic-bezier(.4,0,.9,.6)', offset: 0.35 }, { transform: `translate(${x}px, ${innerHeight * 0.4}px) rotate(${turn}deg)` }], { duration: 1700 + Math.random() * 1300, easing: 'cubic-bezier(.1,.7,.4,1)', fill: 'forwards' }); }
    setTimeout(() => box.remove(), 3100);
  }
  const MOVES = {
    shake: [[0, -8, 8, -6, 6, -3, 0].map((x) => ({ transform: `translateX(${x}px)` })), 420], pop: [[1, 1.14, 0.97, 1].map((s) => ({ transform: `scale(${s})` })), 320],
    flash: [[1, 0.2, 1, 0.2, 1].map((o) => ({ opacity: o })), 600], spin: [[{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], 600], drop: [[{ transform: 'translateY(-24px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 380],
  };
  const move = (el, name, delay = 0) => { const m = MOVES[name]; if (m && el?.animate) el.animate(m[0], { duration: CALM ? 0 : m[1], delay: CALM ? 0 : delay, easing: 'cubic-bezier(.2,.8,.3,1)', composite: 'add' }); };
  let audio;
  const SOUNDS = { good: [523, 659, 784], bad: [220, 165], tick: [880], win: [523, 659, 784, 1047] };
  function sound(name) {
    try {
      audio ||= new AudioContext(); audio.resume();
      (SOUNDS[name] || SOUNDS.tick).forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.1; o.type = name === 'bad' ? 'sawtooth' : 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2); });
    } catch { }
  }
  const FIELD = 'input,textarea,select', PRESS = 'button,a,input,label,select,textarea,summary,[role=button]';
  const read = (el) => (!el ? '' : el.matches('input[type=checkbox],input[type=radio]') ? el.checked : el.matches('form') ? Object.fromEntries(new FormData(el)) : el.matches(FIELD) ? el.value : el.textContent.trim());
  const write = (el, v, live) => {
    if (el.matches('input[type=checkbox],input[type=radio]')) el.checked = yes(v);
    else if (el.matches(FIELD)) el.value = str(v);
    else { if (live && !el.matches(PRESS) && !el.hasAttribute('aria-live')) el.setAttribute('aria-live', 'polite'); if (el.textContent !== str(v)) el.textContent = str(v); }
  };
  // a board is rows of tiles; a single row works too
  const tiles = (el, row) => { if (!el) return []; const kids = [...el.children]; return kids.some((k) => k.children.length) ? [...(kids[Math.max(0, num(row) - 1)]?.children || [])] : kids; };
  function marks(guess, answer) {
    const g = [...low(guess)], a = [...low(answer)], left = {}, out = g.map((c, i) => (c === a[i] ? 'right' : 'miss'));
    a.forEach((c, i) => { if (g[i] !== c) left[c] = (left[c] || 0) + 1; });
    g.forEach((c, i) => { if (out[i] === 'miss' && left[c]) { out[i] = 'near'; left[c]--; } });
    return out;
  }

  const EXIT = Symbol('exit'), goes = (name, values) => ({ [EXIT]: str(name), values });
  const portKey = (name) => `go_${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_')}`;
  // where an element sits inside another, so its twin can be found in a copy
  const pathIn = (box, e) => { const p = []; for (; e && e !== box; e = e.parentElement) { if (!e.parentElement) return null; p.unshift([...e.parentElement.children].indexOf(e)); } return e ? p : null; };
  const walkTo = (box, p) => p.reduce((e, i) => e?.children[i], box);

  function start(graph, own = {}) {
    const nodes = new Map(graph.nodes.map((n) => [n.id, n])), vars = new Map(), byName = new Map(), next = new Map(), feed = new Map(), watch = new Map(), called = new Map(), stops = new AbortController(), hear = { signal: stops.signal };
    const T = window.WebbyTrace; // only there while Webby is watching the page run
    for (const [from, port, to, into] of graph.wires) { if (into === 'in') { const k = `${from}.${port}`; next.set(k, [...(next.get(k) || []), to]); } else feed.set(`${to}.${into}`, [from, port]); }
    for (const v of graph.vars) {
      const kind = kinds[v.type] || str, x = { ...v, kind, start: kind(v.value), key: `webby-logic:${v.id}` }; x.now = Array.isArray(x.start) ? [...x.start] : x.start;
      if (v.keep) try { const s = localStorage.getItem(x.key); if (s !== null) x.now = kind(JSON.parse(s)); } catch { }
      vars.set(v.id, x); byName.set(low(v.name), x);
    }
    T?.begin([...vars.values()], str);
    const el = (n, ctx, k = 'el') => { const q = n.p[k], c = ctx?.copy; return !q ? null : (c && (c.matches(q) ? c : c.querySelector(q))) || document.querySelector(q); };
    const drawn = new WeakMap(), asked = new WeakMap(), opened = new Map(), makes = new Map(), fns = new Map(), done = new Set(), turn = new Map(), pauses = new Map();
    for (const [id, make] of Object.entries(own)) try { fns.set(id, make(goes)); } catch (e) { console.error('Webby logic: a custom step could not start.', e); }
    const AS = { money: (v) => FORMATS.money(v, ''), commas: FORMATS.commas, percent: FORMATS.percent, clock: FORMATS.clock, whole: (v) => Math.round(num(v)), capitals: (v) => str(v).toUpperCase() };
    // {total} is a value, and {total as money} is the same value made nice to read
    const lookup = (name, more) => {
      const k = low(name); if (more && Object.hasOwn(more, k)) return { now: more[k] }; const v = byName.get(k); if (v) return v;
      // {item.title} is one part of a row
      const dot = k.lastIndexOf('.'), box = dot > 0 && lookup(k.slice(0, dot), more)?.now; if (isRow(box)) { const key = Object.keys(box).find((q) => low(q) === k.slice(dot + 1)); return { now: key ? box[key] : '' }; }
      const m = /^(.+?)\s+as\s+(\w+)$/.exec(k), x = m && AS[m[2]] && lookup(m[1], more); return x ? { now: AS[m[2]](x.now) } : null;
    };
    const fill = (t, more) => {
      if (typeof t !== 'string' || !t.includes('{')) return t ?? '';
      const only = /^\{([^{}]+)\}$/.exec(t.trim()), v = only && lookup(only[1], more); if (v) return v.now;
      return t.replace(/\{([^{}]+)\}/g, (all, name) => { const x = lookup(name, more); return x ? str(x.now) : all; });
    };
    const get = (n, k, ctx) => { const f = feed.get(`${n.id}.${k}`); if (!f) return fill(n.p[k]); let v = value(nodes.get(f[0]), f[1], ctx); const as = n.p[`${k}>as`]; if (as) v = fill(as, { this: v }); T?.carry(f[0], f[1], n.id, k, v); return v; };
    // a step that does several of the same thing: each part looks like a step of its own, and reads its own boxes
    const CHECK = ['a', 'op', 'b'], MORE = { set: ['var', 'op', 'n', 'v'], text: ['el', 'v'], show: ['el', 'op'], class: ['el', 'op', 'v'], able: ['el', 'op'], setrow: ['col', 'op', 'v'], if: CHECK, test: CHECK }, split = new Map();
    const partsOf = (n) => { let l = split.get(n.id); if (!l) split.set(n.id, l = [n, ...Array.from({ length: n.p.more || 0 }, (_, i) => ({ ...n, nth: i + 2, p: { ...n.p, ...Object.fromEntries(MORE[n.t].map((k) => [k, n.p[`${k}_${i + 2}`]])) } }))]); return l; };
    const reads = (n, p, ctx) => (k) => get(n, p.nth && MORE[n.t].includes(k) ? `${k}_${p.nth}` : k, ctx);
    const holds = (n, ctx) => { const ok = (p) => { const g = reads(n, p, ctx); return !!TESTS[p.p.op || 'is'](g('a'), g('b')); }; return n.p.all === 'any' ? partsOf(n).some(ok) : partsOf(n).every(ok); };
    const value = (n, port, ctx) => {
      if (!n) return '';
      if (`${n.id}.${port}` in ctx.out) return ctx.out[`${n.id}.${port}`];
      if (ctx.deep > 60) return '';
      ctx.deep++;
      try { const f = VALUES[n.t]; return f ? f(n, (k) => get(n, k, ctx), ctx, port) : ''; } finally { ctx.deep--; }
    };
    const VALUES = {
      me: (n, g, ctx, port) => (port === 'in' ? !!me : str(me?.[port])),
      value: (n) => vars.get(n.p.var)?.now ?? '', words: (n, g) => { const v = n.p.v ?? ''; return typeof v === 'string' && /\{this[ .}]/i.test(v) ? fill(v, { this: g('x') }) : g('v'); }, field: (n, g, ctx) => { const v = read(el(n, ctx)); return typeof v === 'object' ? Object.values(v).join(', ') : v; },
      math: (n, g) => MATHS[n.p.op || 'add'](num(g('a')), num(g('b'))), test: (n, g, ctx) => holds(n, ctx),
      both: (n, g) => (n.p.op === 'or' ? yes(g('a')) || yes(g('b')) : n.p.op === 'not' ? !yes(g('a')) : yes(g('a')) && yes(g('b'))),
      random: (n, g) => { const a = Math.ceil(num(g('a'))), b = Math.floor(num(g('b'))); return Math.min(a, b) + Math.floor(Math.random() * (Math.abs(b - a) + 1)); },
      change: (n, g) => WORDS[n.p.op || 'upper'](str(g('v')), g('n'), g('m')), format: (n, g) => FORMATS[n.p.op || 'money'](g('v'), g('n')), limit: (n, g) => Math.max(num(g('a')), Math.min(num(g('b')), num(g('v')))),
      choose: (n, g) => (yes(g('a')) ? g('b') : g('c')), screen: (n) => SCREEN[n.p.op || 'phone'](), address: (n) => new URLSearchParams(location.search).get(str(n.p.name)) || '',
      about: (n, g, ctx) => {
        const e = el(n, ctx), op = n.p.op || 'shown'; if (!e) return op === 'shown' || op === 'class' ? false : 0; const b = e.getBoundingClientRect();
        return { shown: () => b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden', count: () => [...e.children].filter((x) => !x.hasAttribute('data-original')).length, w: () => Math.round(b.width), h: () => Math.round(b.height), x: () => Math.round(b.left), y: () => Math.round(b.top), class: () => e.classList.contains(str(g('v')).trim().replace(/^\./, '')) }[op]();
      },
      touching: (n, g, ctx) => { const a = el(n, ctx)?.getBoundingClientRect(), b = el(n, ctx, 'el2')?.getBoundingClientRect(); return !!a && !!b && a.width > 0 && b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; },
      // a custom step with nothing in front of it works like a sum: it runs when its answer is needed
      code: (n, g, ctx, port) => { if (led.has(n.id)) return ''; try { const x = runCode(n, g, ctx); if (x?.then) { x.catch(() => {}); return ''; } return port === 'v_' ? x : x?.[port.slice(2)] ?? ''; } catch (e) { oops(n, e, ctx); return ''; } }, rows: (n, g, ctx, port) => { const l = found(n, g); return port === 'count' ? l.length : port === 'first' ? l[0]?.id ?? '' : l; },
      cell: (n, g, ctx, port) => { const some = g('among'), l = Array.isArray(some) ? some.filter(isRow) : rowsOf(n), i = at(l, g('id'), n.p.find), r = l[i]; return port === 'place' ? i + 1 : port === 'next' ? (i < 0 ? '' : l[i + 1]?.id ?? '') : port === 'prev' ? l[i - 1]?.id ?? '' : part(r, n.p.col || 'id') ?? ''; }, list: (n, g) => LISTS[n.p.op || 'item'](list(g('v')), g('n')), time: (n, g) => TIMES[n.p.op || 'day'](g('v')),
    };
    const led = new Set(graph.wires.filter((w) => w[3] === 'in').map((w) => w[2])), oops = (n, e, ctx) => { console.error('Webby logic: a custom step went wrong.', e); T?.oops(n.id, e, ctx?.run); };
    // a typed 5 is handed over as the number 5, and an empty box leaves the input to its own default
    const given = (v) => (typeof v === 'string' && v.trim() !== '' && String(Number(v)) === v.trim() ? Number(v) : v === '' ? undefined : v);
    const runCode = (n, g, ctx) => fns.get(n.id)?.(...n.p.ins.map(([k, isEl]) => (isEl ? el(n, ctx, k) : given(g(k)))));
    // ---- tables
    const rowsOf = (n) => { const v = vars.get(n.p.var); return v?.type === 'table' ? v.now : []; }, at = (l, id, by) => (by === 'n' ? (Number(id) >= 1 && Number(id) <= l.length ? Math.floor(Number(id)) - 1 : -1) : l.findIndex((r) => r.id === str(id)));
    const found = (n, g) => {
      let l = rowsOf(n); const c = n.p.col, op = n.p.op || 'is', v = ['yes', 'no', 'empty', 'full'].includes(op) || !c ? '' : g('v');
      if (c) l = l.filter((r) => (c === '*' ? Object.keys(r).filter((k) => k !== 'id').some((k) => TESTS[op](r[k], v)) : TESTS[op](part(r, c) ?? '', v)));
      const by = n.p.by; return by ? [...l].sort((a, b) => { const x = part(a, by) ?? '', y = part(b, by) ?? ''; return numeric(x) && numeric(y) ? num(x) - num(y) : str(x).localeCompare(str(y), undefined, { numeric: true, sensitivity: 'base' }); }) : l;
    };
    // a row goes in at a spot named by another row
    const seatRow = (l, row, op, to) => { const i = at(l, to), k = op === 'start' ? 0 : op === 'end' || i < 0 ? l.length : op === 'after' ? i + 1 : i; return [...l.slice(0, k), row, ...l.slice(k)]; };
    const TABLES = {
      addrow: (l, n, g, ctx) => { const row = { ...Object.fromEntries((n.p.cols || []).map((c) => [c, g(`c_${c}`)])), id: newId() }; ctx.out[`${n.id}.id`] = row.id; return seatRow(l, row, n.p.op || 'end', ['after', 'before'].includes(n.p.op) ? g('at') : ''); },
      setrow: (l, n, g) => { const i = at(l, g('id'), n.p.find), c = n.p.col || 'id'; if (i < 0 || c === 'id') return l; const was = part(l[i], c) ?? ''; return l.map((r, k) => (k === i ? { ...r, [c]: n.p.op === 'flip' ? !yes(was) : n.p.op === 'add' ? num(was) + num(g('v')) : n.p.op === 'sub' ? num(was) - num(g('v')) : n.p.op === 'append' ? (Array.isArray(was) ? [...was, g('v')] : str(was) + str(g('v'))) : g('v') } : r)); },
      moverow: (l, n, g) => { const id = g('id'), i = at(l, id), op = n.p.op || 'before'; if (i < 0) return l; const rest = l.filter((_, k) => k !== i); if (op === 'up' || op === 'down') { const k = Math.max(0, Math.min(rest.length, i + (op === 'up' ? -1 : 1))); return [...rest.slice(0, k), l[i], ...rest.slice(k)]; } const to = ['before', 'after'].includes(op) ? g('to') : ''; return str(to) === str(id) ? l : seatRow(rest, l[i], op, to); },
      cutrow: (l, n, g) => { const v = g('v'), c = n.p.col || 'id'; return l.filter((r) => !same(part(r, c) ?? '', v)); },
    };
    // ---- copies of an element
    const originals = new Map();
    const original = (e) => {
      if (!e) return null; if (e.hasAttribute('data-copy')) return [...originals.keys()].find((o) => e.parentElement === o.parentElement) || null;
      if (!originals.has(e)) { originals.set(e, e.cloneNode(true)); e.setAttribute('data-original', ''); e.setAttribute('aria-hidden', 'true'); e.inert = true; e.style.setProperty('display', 'none', 'important'); } return e;
    };
    const copiesOf = (o) => (o?.parentElement ? [...o.parentElement.children].filter((x) => x.hasAttribute('data-copy') && x.webbyOf === o) : []);
    const sight = (e, on) => {
      const hidden = getComputedStyle(e).display === 'none'; e.classList.toggle('is-hidden', !on); e.classList.toggle('is-shown', on);
      if (on && hidden) e.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: CALM ? 0 : 200 });
    };
    let copying = null; const isCopied = (e) => (copying ||= all.filter((n) => n.t === 'make' && n.p.el)).some((n) => e.matches(n.p.el));
    const placeOf = (e, it) => { const c = it.closest('[data-copy]'); if (c && (e === c || !e.contains(c) || e.contains(c))) return copiesOf(c.webbyOf).indexOf(c) + 1; let k = it; while (k && k.parentElement !== e) { if (k === e) return [...(e.parentElement?.children || [])].indexOf(e) + 1; k = k.parentElement; } return k ? [...e.children].indexOf(k) + 1 : 0; };
    const seat = (it) => { const c = it.closest('[data-copy]'); return { tag: c ? c.webbyTag : '', copy: c }; };
    let refocus = null;
    // the steps that listen to something in here, looked up once and not for every copy
    const heard = new Map(), heardIn = (o) => { let l = heard.get(o); if (!l) heard.set(o, l = all.filter((m) => EVENTS[m.t] && m.p.el && (o.matches(m.p.el) || originals.get(o).querySelector(m.p.el)))); return l; };
    function makeCopy(n, g, ctx) {
      const o = original(el(n, null)); if (!o) return; const c = originals.get(o).cloneNode(true), list_ = copiesOf(o), item = g('item'), more = { ...(isRow(item) ? Object.fromEntries(Object.entries(item).map(([k, v]) => [low(k), v])) : {}), item, number: list_.length + 1 };
      c.setAttribute('data-copy', ''); c.webbyOf = o; c.webbyTag = g('tag') !== '' ? g('tag') : isRow(item) ? item.id : list_.length + 1;
      const texts = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); while (texts.nextNode()) { const x = texts.currentNode; if (x.data.includes('{')) x.data = str(fill(x.data, more)); }
      for (const e of [c, ...c.querySelectorAll('*')]) for (const a of ['value', 'placeholder', 'alt', 'title', 'aria-label', 'src', 'href']) { const v = e.getAttribute(a); if (!v || !/\{|%7B/i.test(v)) continue; const now = str(fill(v.replace(/%7B/gi, '{').replace(/%7D/gi, '}'), more)); if (a === 'src') e.setAttribute(a, safeFile(now)); else if (a === 'href') e.setAttribute(a, safeUrl(now) || '#'); else { e.setAttribute(a, now); if (a === 'value') e.value = now; } }
      (list_.at(-1) || o).after(c);
      // the same clicks work in the copy
      for (const m of heardIn(o)) for (const e of o.matches(m.p.el) ? [c] : c.querySelectorAll(m.p.el)) EVENTS[m.t](m, e);
      if (refocus && refocus.o === o && String(refocus.tag) === String(c.webbyTag)) { walkTo(c, refocus.path)?.focus?.({ preventScroll: true }); refocus = null; }
      ctx.copy = c;
    }
    function drop(e) { const f = document.activeElement; if (e.hasAttribute('data-copy') && f && e.contains(f)) { const p = pathIn(e, f); if (p) { refocus = { o: e.webbyOf, tag: e.webbyTag, path: p }; setTimeout(() => { refocus = null; }, 500); } } e.remove(); }
    // messages. Steps with the same address or channel share one line, so a page never hears itself
    const lines = new Map(), ears = new Map(); let tuning = 0, me = null;
    const line = (op, to) => {
      const key = `${op} ${to}`; if (lines.has(key)) return lines.get(key);
      const l = { on: new Set(), state: '', end: () => {}, send: async () => false, ready: false }; let tries = 0, again = 0, over = false; lines.set(key, l);
      const say = (port, x) => { if (over) return; if (port !== 'out') { if (l.state === port) return; l.state = port; l.ready = port === 'open'; if (l.ready) { tries = 0; l.wake?.(); } } l.on.forEach((f) => f(port, x)); };
      const later = (join) => { say('lost'); clearTimeout(again); if (!over) again = setTimeout(join, Math.min(30000, 1000 * 2 ** tries++) * (0.75 + Math.random() / 2)); };
      const opened = () => (l.ready ? true : new Promise((done) => { const t = setTimeout(() => done(false), 10000), was = l.wake; l.wake = () => { was?.(); clearTimeout(t); done(true); }; }));
      let shut = () => {};
      if (op === 'live') { const join = () => { if (over) return; let s; try { s = new EventSource(to); } catch { return later(join); } shut = () => s.close(); s.onopen = () => say('open'); s.onmessage = (e) => say('out', unpack(e.data)); s.onerror = () => { if (s.readyState === 2) later(join); else say('lost'); }; }; join(); }
      if (op === 'socket') {
        let s; const join = () => { if (over) return; try { s = new WebSocket(to); } catch { return later(join); } shut = () => s.close(); s.onopen = () => say('open'); s.onmessage = async (e) => say('out', unpack(typeof e.data === 'string' ? e.data : await e.data.text())); s.onclose = () => later(join); }; join();
        l.send = async (v) => { if (!await opened() || s.readyState !== 1) return false; s.send(typeof v === 'object' ? JSON.stringify(v) : str(v)); return true; };
      }
      if (op === 'page') { const s = new BroadcastChannel(`webby ${to}`); shut = () => s.close(); s.onmessage = (e) => say('out', e.data); l.send = async (v) => { s.postMessage(v); return true; }; setTimeout(() => say('open')); }
      if (op === 'room') {
        const sb = window.webby?.supabase; if (sb) { const s = sb.channel(`webby ${to}`, { config: { broadcast: { self: false, ack: true } } }); shut = () => sb.removeChannel(s); s.on('broadcast', { event: 'message' }, (m) => say('out', m.payload?.v ?? '')).subscribe((x) => say(x === 'SUBSCRIBED' ? 'open' : 'lost')); l.send = async (v) => await opened() && await s.send({ type: 'broadcast', event: 'message', payload: { v } }) === 'ok'; }
        else setTimeout(() => say('lost'));
      }
      l.end = () => { over = true; clearTimeout(again); lines.delete(key); shut(); };
      return l;
    };
    const lineTo = (n, g) => { const op = n.p.op || (n.t === 'hears' ? 'live' : 'socket'), to = op === 'live' ? safeUrl(g('url'), /^https?:$/) : op === 'socket' ? safeUrl(g('url'), /^wss?:$/) : str(g('name')).trim() || 'main'; return [op, to]; };
    // an address or channel can hold a {value}, so look again when one changes
    function tune() {
      for (const [n, ear] of ears) {
        const [op, to] = lineTo(n, (k) => get(n, k, { out: {}, deep: 0, run: { left: LIMIT } })); if (ear.to === to) continue; const old = ear.line; old?.on.delete(ear.f); ear.to = to; ear.line = null;
        if (to) { const l = ear.line = line(op, to); l.on.add(ear.f); if (l.state) { const now = l.state; queueMicrotask(() => ear.f(now)); } } if (old && !old.on.size) old.end();
      }
    }
    // the database and signing in, through webby-data.js. When something fails, the reason goes out with it
    const site = () => { if (!window.webby) throw new Error('This page has no database or sign-in.'); return window.webby; };
    const tried = (f) => async (n, g, ctx) => { const key = `${n.id}.error`; ctx.out[key] = ''; try { return await f(n, g, ctx) || 'out'; } catch (e) { ctx.out[key] = e.message; return 'failed'; } finally { ctx.run.left = LIMIT; } };
    const cell = (type, v) => (str(v).trim() === '' ? null : type === 'yesno' ? yes(v) : type === 'number' || type === 'integer' ? (Number.isFinite(Number(v)) ? Number(v) : str(v)) : str(v));
    async function put(v, to, ctx) {
      if (!v) return;
      // only lists and tables need writing out to see whether they changed
      const old = v.now, plain = (x) => x === null || typeof x !== 'object'; v.now = v.kind(to); let text;
      if (plain(old) && plain(v.now) ? Object.is(old, v.now) : (text = JSON.stringify(v.now)) === JSON.stringify(old)) return;
      T?.put(v.id, v.name, v.now, ctx.run);
      if (v.keep) try { localStorage.setItem(v.key, text ?? JSON.stringify(v.now)); } catch { }
      if (ears.size) { clearTimeout(tuning); tuning = setTimeout(tune, 400); }
      for (const id of watch.get(v.id) || []) await follow(id, 'out', { ...ctx, out: { ...ctx.out, [`${id}.value`]: v.now } });
    }
    const CHANGE = {
      set: (v, x) => x, add: (v, x) => num(v.now) + num(x), sub: (v, x) => num(v.now) - num(x), append: (v, x) => (Array.isArray(v.now) ? [...v.now, x] : str(v.now) + str(x)),
      pop: (v) => (Array.isArray(v.now) ? v.now.slice(0, -1) : [...str(v.now)].slice(0, -1).join('')), drop: (v, x) => list(v.now).filter((y) => !same(x, y)), put: (v, x, n) => { const l = [...list(v.now)], i = num(n) - 1; if (i >= 0 && i < 100000) { while (l.length < i) l.push(''); l[i] = x; } return l; }, cut: (v, x, n) => list(v.now).filter((_, i) => i !== num(n) - 1), flip: (v) => !yes(v.now), reset: (v) => (Array.isArray(v.start) ? [...v.start] : v.start),
    };
    // each step returns the way out to follow
    // a table is saved so that Open a file can read it back
    const asFile = (v) => (isRow(v) || (Array.isArray(v) && v.some((x) => typeof x === 'object')) ? JSON.stringify(v, null, 2) : str(v));
    const STEPS = {
      if: (n, g, ctx) => (holds(n, ctx) ? 'yes' : 'no'),
      repeat: async (n, g, ctx) => { const k = within(g('n'), 10000); for (let i = 1; i <= k && !ctx.run.over; i++) { ctx.out[`${n.id}.count`] = i; await follow(n.id, 'each', ctx); if (ctx.brk) { ctx.brk = false; break; } } return 'done'; },
      each: async (n, g, ctx) => { let i = 0; for (const x of [...list(g('v'))]) { if (ctx.run.over) break; ctx.out[`${n.id}.item`] = x; ctx.out[`${n.id}.count`] = ++i; await follow(n.id, 'each', ctx); if (ctx.brk) { ctx.brk = false; break; } } return 'done'; },
      break: (n, g, ctx) => { ctx.brk = true; return 'stop'; },
      switch: (n, g) => { const v = g('v'); return (n.p.cases || []).find(([, l]) => same(v, l))?.[0] || 'else'; },
      turns: (n) => { const i = turn.get(n.id) || 0; turn.set(n.id, (i + 1) % (num(n.p.n) || 2)); return `t${i}`; },
      once: (n) => { if (done.has(n.id)) return 'stop'; done.add(n.id); },
      settle: async (n, g, ctx) => { const me = {}; pauses.set(n.id, me); await sleep(Math.min(6e4, Math.max(0, num(g('n')) * 1000))); ctx.run.left = LIMIT; if (pauses.get(n.id) !== me) return 'stop'; },
      ask: (n, g) => ask(str(g('v')), n.p.yes, n.p.no),
      message: (n, g) => toast(str(g('v'))), confetti: () => confetti(), log: (n, g) => { console.log(str(g('v'))); },
      copytext: async (n, g) => { const v = str(g('v')); try { await navigator.clipboard.writeText(v); } catch { const a = document.createElement('textarea'); a.value = v; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } },
      make: (n, g, ctx) => makeCopy(n, g, ctx),
      empty: (n, g, ctx) => { const e = el(n, ctx), op = n.p.op || 'all'; if (!e) return; if (op === 'it') return void drop(ctx.copy && isCopied(e) ? ctx.copy : e); const l = isCopied(e) ? copiesOf(original(el(n, null))) : [...e.children].filter((x) => !x.hasAttribute('data-original')); (op === 'last' ? l.slice(-1) : l).forEach(drop); },
      look: (n, g, ctx) => {
        const e = el(n, ctx), op = n.p.op || 'x', v = num(g('v')); if (!e) return; const pos = (e.style.translate || '0px 0px').split(' '), [k, to] = { x: ['translate', `${v}px ${pos[1] || '0px'}`], y: ['translate', `${pos[0]} ${v}px`], size: ['scale', String(v / 100)], turn: ['rotate', `${v}deg`], fade: ['opacity', String(Math.min(1, Math.max(0, v / 100)))], w: ['width', `${v}px`], wp: ['width', `${Math.max(0, v)}%`], h: ['height', `${v}px`] }[op];
        const was = getComputedStyle(e)[k]; e.style[k] = to; e.animate?.([{ [k]: was === 'none' ? { translate: '0px 0px', scale: '1', rotate: '0deg' }[k] : was }, { [k]: to }], { duration: CALM ? 0 : Math.min(60, num(n.p.s ?? 0.3)) * 1000, easing: 'cubic-bezier(.2,.8,.3,1)' });
      },
      picture: (n, g, ctx) => {
        const e = el(n, ctx), u = safeFile(g('v')), spare = !!n.p.b || feed.has(`${n.id}.b`); if (!e || (!u && !spare)) return; const i = e.matches('img') ? e : e.querySelector('img'), at = i || e;
        if (!drawn.has(at)) drawn.set(at, i ? i.getAttribute('src') || '' : e.style.backgroundImage);
        const back = (x) => { e.style.backgroundImage = `url("${x.replace(/["\\\n]/g, encodeURIComponent)}")`; }, me = {}; asked.set(at, me); if (i) { i.onerror = null; i.removeAttribute('srcset'); i.closest('picture')?.querySelectorAll('source').forEach((s) => s.remove()); }
        if (!spare) { if (i) i.src = u; else back(u); return; }
        // the first that loads, then the one in the design
        const rest = [u, safeFile(g('b'))].filter(Boolean), own = drawn.get(at);
        if (i) { const next = () => { const x = rest.shift(); if (!x) i.onerror = null; if (x || own) i.src = x || own; else i.removeAttribute('src'); }; i.onerror = next; next(); return; }
        const next = () => { if (asked.get(at) !== me) return; const x = rest.shift(); if (!x) { e.style.backgroundImage = own; return; } const t = new Image(); t.onload = () => { if (asked.get(at) === me) back(x); }; t.onerror = next; t.src = x; }; next();
      },
      link: (n, g, ctx) => { const e = el(n, ctx), a = e?.matches('a') ? e : e?.querySelector('a'), u = safeUrl(g('v')); if (a && u) a.href = u; },
      media: (n, g, ctx) => { const e = el(n, ctx), m = e?.matches('video,audio') ? e : e?.querySelector('video,audio'), op = n.p.op || 'flip'; if (!m) return; if (op === 'again') m.currentTime = 0; if (op === 'pause' || (op === 'flip' && !m.paused)) m.pause(); else m.play().catch(() => {}); },
      fetch: async (n, g, ctx) => {
        const key = `${n.id}.out`, u = safeUrl(g('url'), /^https?:$/), how = { send: 'POST', put: 'PUT', delete: 'DELETE' }[n.p.op], says = how && how !== 'DELETE'; ctx.out[key] = ''; ctx.out[`${n.id}.status`] = 0; if (!u) return 'failed';
        try {
          const a = new AbortController(), t = setTimeout(() => a.abort(), 20000), v = says ? g('v') : null, res = await fetch(u, { signal: a.signal, ...(how ? { method: how } : {}), ...(says ? { headers: { 'content-type': typeof v === 'string' && !/^[{[]/.test(v.trim()) ? 'text/plain' : 'application/json' }, body: typeof v === 'string' ? v : JSON.stringify(v) } : {}) }), body = await res.text(); clearTimeout(t); ctx.run.left = LIMIT; ctx.out[`${n.id}.status`] = res.status;
          ctx.out[key] = dig(unpack(body), n.p.path); return res.ok ? 'out' : 'failed';
        } catch { return 'failed'; }
      },
      tellout: async (n, g, ctx) => { const [op, to] = lineTo(n, g), v = g('v'); if (!to) return 'failed'; try { return await line(op, to).send(v) ? 'out' : 'failed'; } catch { return 'failed'; } finally { ctx.run.left = LIMIT; } },
      getrows: tried(async (n, g, ctx) => {
        const o = (k, v) => { ctx.out[`${n.id}.${k}`] = v; }, all = (l) => { o('out', l); o('first', l[0] ?? ''); o('count', l.length); }; all([]); const t = site().data(n.p.table), col = n.p.col, v = col ? g('v') : ''; if (col && str(v).trim() === '') return;
        if (col === 'id') return all([await t.get(str(v).trim())]);
        all(await t.list({ limit: Math.max(1, Math.min(100, Math.floor(num(g('n'))) || 20)), sort: `${n.p.order === 'up' ? '' : '-'}${n.p.sort || 'created_at'}`, mine: n.p.whose === 'mine', where: col ? { [col]: cell(n.p.types?.[col], v) } : {} }));
      }),
      saverow: tried(async (n, g, ctx) => {
        const w = site(), t = w.data(n.p.table), row = {}, id = `${n.id}.id`; ctx.out[id] = '';
        for (const [k, type] of Object.entries(n.p.types || {})) if (`f_${k}` in n.p || feed.has(`${n.id}.f_${k}`)) row[k] = cell(type, g(`f_${k}`));
        if (n.p.op === 'change') { const to = str(g('id')).trim(); if (!to) throw new Error('There’s no row id.'); await t.change(to, row); ctx.out[id] = to; return; }
        // the new row's id only comes back to people who may read it
        const made = await t.add(row, undefined, n.p.read === 'anyone' || (n.p.read !== 'admin' && !!await w.auth.user())); ctx.out[id] = made?.id ?? '';
      }),
      deleterow: tried(async (n, g) => { const id = str(g('id')).trim(); if (!id) throw new Error('There’s no row id.'); await site().data(n.p.table).remove(id); }),
      signin: tried(async (n, g) => {
        const a = site().auth, op = n.p.op || 'with', email = str(g('email')).trim(), here = location.href.split('#')[0]; if (op === 'with') { await a.signInWith(n.p.who, here); return 'stop'; }
        if (op === 'link') { await a.magicLink(email, undefined, here); return 'mail'; }
        if (op === 'up') { if (!(await a.signUp(email, str(g('password')), undefined, here))?.session) return 'mail'; } else await a.signIn(email, str(g('password')));
        me = await a.user();
      }),
      signout: async () => { try { await site().auth.signOut(); } catch (e) { toast(e.message); } return 'stop'; },
      steer: (n, g, ctx) => {
        const e = el(n, ctx); if (!e || e.webbySteer) return; e.webbySteer = true; const down = new Set(), speed = num(g('n')) || 300, op = n.p.op || 'both', keys = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }; let x = 0, y = 0, last = 0, going = false;
        const tick = (t) => {
          if (!down.size || stops.signal.aborted || !e.isConnected) { going = false; return; } const s = Math.min(0.05, (t - last) / 1000) * speed; last = t; const box = e.parentElement.getBoundingClientRect(), me = e.getBoundingClientRect();
          let dx = 0, dy = 0; for (const k of down) { dx += keys[k][0]; dy += keys[k][1]; } dx = op === 'y' ? 0 : dx * s; dy = op === 'x' ? 0 : dy * s;
          x += Math.max(Math.min(0, box.left - me.left), Math.min(Math.max(0, box.right - me.right), dx)); y += Math.max(Math.min(0, box.top - me.top), Math.min(Math.max(0, box.bottom - me.bottom), dy)); e.style.translate = `${x}px ${y}px`; requestAnimationFrame(tick);
        };
        addEventListener('keydown', (k) => { if (!keys[k.key] || k.ctrlKey || k.altKey || k.metaKey || k.target.closest?.('input,textarea,select,[contenteditable=true]') || (op === 'x' && keys[k.key][1]) || (op === 'y' && keys[k.key][0])) return; k.preventDefault(); down.add(k.key); if (!going) { going = true; last = performance.now(); requestAnimationFrame(tick); } }, hear);
        addEventListener('keyup', (k) => down.delete(k.key), hear); addEventListener('blur', () => down.clear(), hear);
      },
      code: async (n, g, ctx) => {
        let x; try { x = await runCode(n, g, ctx); } catch (e) { oops(n, e, ctx); return 'stop'; } ctx.run.left = LIMIT;
        const exit = x && typeof x === 'object' && EXIT in x ? x[EXIT] : null, v = exit === null ? x : x.values;
        for (const k of n.p.gives) ctx.out[`${n.id}.v_${k}`] = k === '' ? v ?? '' : v?.[k] ?? '';
        return exit === null ? 'out' : portKey(exit);
      },
      wait: async (n, g, ctx) => { await sleep(Math.min(864e5, Math.max(0, num(g('n')) * 1000))); ctx.run.left = LIMIT; },
      call: async (n, g, ctx) => { for (const id of called.get(low(n.p.name)) || []) await follow(id, 'out', ctx); },
      ...Object.fromEntries(Object.entries(TABLES).map(([k, f]) => [k, (n, g, ctx) => { const v = vars.get(n.p.var); return v?.type === 'table' ? put(v, MORE[k] ? partsOf(n).reduce((l, p) => f(l, p, reads(n, p, ctx), ctx), v.now) : f(v.now, n, g, ctx), ctx).then(() => 'out') : 'out'; }])),
      onecopy: (n, g, ctx) => { const e = el(n, null), o = e && isCopied(e) ? original(e) : null, c = o && copiesOf(o).find((x) => str(x.webbyTag) === str(g('tag'))); if (!c) return 'none'; ctx.copy = c; return 'out'; },
      openfile: (n, g, ctx) => new Promise((done) => {
        const i = document.createElement('input'), end = (way, text = '', name = '') => { let x = text; try { if (/^\s*[[{]/.test(text)) x = JSON.parse(text); } catch { } ctx.out[`${n.id}.out`] = x; ctx.out[`${n.id}.name`] = name; ctx.run.left = LIMIT; i.remove(); done(way); };
        i.type = 'file'; i.accept = '.txt,.json,.csv,.md,text/*,application/json'; i.style.display = 'none'; i.oncancel = () => end('none');
        i.onchange = async () => { const f = i.files[0]; if (!f || f.size > 2e7) { if (f) toast('That file is too big.'); return end('none'); } try { end('out', await f.text(), f.name); } catch { end('none'); } }; document.body.append(i); i.click();
      }),
      savefile: (n, g) => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([asFile(g('v'))], { type: 'text/plain;charset=utf-8' })); a.href = u; a.download = str(g('name')).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim().slice(0, 120) || 'file.txt'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); },
      set: (n, g, ctx) => { const v = vars.get(n.p.var); return v && put(v, CHANGE[n.p.op || 'set'](v, g('v'), g('n')), ctx).then(() => 'out'); },
      show: (n, g, ctx) => { const e = el(n, ctx); if (e) sight(e, n.p.op === 'flip' ? getComputedStyle(e).display === 'none' : n.p.op !== 'hide'); },
      // things that get copied are left alone: the original stays hidden, and its copies go with the box they're in
      toscreen: (n) => { const { show = [], hide = [] } = n.p.to || {}, all = (l, on) => l.forEach((q) => { const e = document.querySelector(q); if (e && !isCopied(e)) sight(e, on); }); all(hide, false); all(show, true); },
      text: (n, g, ctx) => { const e = el(n, ctx); if (e) write(e, g('v'), !ctx.timed); },
      class: (n, g, ctx) => { const c = str(g('v')).trim().replace(/^\./, ''), e = el(n, ctx); if (e && /^[\w-]+$/.test(c) && n.p.op === 'only') [...(e.parentElement?.children || [])].forEach((x) => { if (x !== e) x.classList.remove(c); }); if (e && /^[\w-]+$/.test(c)) e.classList[{ off: 'remove', flip: 'toggle' }[n.p.op] || 'add'](c); },
      colour: (n, g, ctx) => { el(n, ctx)?.style.setProperty({ text: 'color', edge: 'border-color' }[n.p.op] || 'background', n.p.v || ''); },
      move: (n, g, ctx) => { const e = el(n, ctx); if (e) n.p.op === 'own' ? window.Webby?.playClick?.(e) : move(e, n.p.op || 'shake'); },
      able: (n, g, ctx) => { const e = el(n, ctx); if (!e) return; (e.matches('button,input,select,textarea') ? [e] : [...e.querySelectorAll('button,input,select,textarea')]).forEach((x) => { x.disabled = n.p.op !== 'on'; }); },
      focus: (n, g, ctx) => { const e = el(n, ctx); if (!e) return; if (n.p.op === 'clear') write(e, ''); e.focus(); if (e.matches('textarea,input') && typeof e.value === 'string') { const a = g('at'), k = a === '' ? e.value.length : within(a, e.value.length); try { e.setSelectionRange(k, k); } catch { } } },
      scroll: (n, g, ctx) => { el(n, ctx)?.scrollIntoView({ behavior: CALM ? 'auto' : 'smooth', block: 'center' }); },
      sound: (n, g) => { if (n.p.op !== 'own') return sound(n.p.op || 'good'); const u = safeFile(g('v')); if (u) new Audio(u).play().catch(() => {}); },
      go: (n, g) => { if (n.p.to === 'again') return location.reload(); let u; try { u = new URL(n.p.to === 'url' ? str(g('url')).trim() : n.p.to || '', location.href); } catch { return; } if (/^(https?|mailto|tel|file):$/.test(u.protocol) && (u.protocol !== 'file:' || location.protocol === 'file:')) {
        const where = n.p.where; if (where !== 'tab' && where !== 'window') { location.href = u.href; return; } if (where === 'tab') { window.open(u.href, '_blank', 'noopener'); return; }
        // the same step uses its window again. Clearing opener stops the other page from steering this one
        const was = opened.get(n.id); if (was && !was.closed) { was.location.href = u.href; was.focus(); return; } const size = (k, d) => Math.min(4000, Math.max(100, Math.round(num(g(k))) || d));
        const w = window.open(u.href, '_blank', `popup,width=${size('w', 520)},height=${size('h', 400)}`); if (w) { w.opener = null; opened.set(n.id, w); }
      } },
      typing: async (n, g, ctx) => {
        const v = vars.get(n.p.var), key = str(feed.has(`${n.id}.key`) || n.p.key ? g('key') : ctx.pressed ?? ''), most = within(g('n'), 1000) || 5; if (!v) return 'stop';
        const now = [...str(v.now)];
        if (/^(enter|go|submit|↵|⏎)$/i.test(key)) return now.length >= most ? 'sent' : 'short';
        if (/^(backspace|delete|del|⌫|←)$/i.test(key)) { if (!now.length) return 'stop'; await put(v, now.slice(0, -1).join(''), ctx); return 'typed'; }
        if ([...key].length !== 1 || !/[\p{L}\p{N}]/u.test(key) || now.length >= most) return 'stop';
        await put(v, str(v.now) + key.toUpperCase(), ctx); return 'typed';
      },
      fill: (n, g, ctx) => {
        const v = g('v'), many = Array.isArray(v) || str(v).includes('\n'), parts = many ? list(v) : [...str(v)];
        tiles(el(n, ctx), g('row')).forEach((t, i) => { const was = t.textContent, x = str(parts[i] ?? ''); if (was !== x) { t.textContent = x; if (x && !many) move(t, 'pop'); } if (many) t.classList.toggle('is-hidden', i >= parts.length); });
      },
      check: (n, g, ctx) => {
        const guess = str(g('a')), answer = str(g('b')), m = marks(guess, answer), colour = { right: n.p.right || '#2f8f5b', near: n.p.near || '#b98900', miss: n.p.miss || '#5b6067' }, said = { right: 'right', near: 'in the word, wrong place', miss: 'not in the word' };
        const paint = (e, k) => { e.classList.remove('is-right', 'is-near', 'is-miss'); e.classList.add(`is-${k}`); Object.assign(e.style, { backgroundColor: colour[k], borderColor: colour[k], color: '#fff' }); };
        tiles(el(n, ctx), g('row')).forEach((t, i) => { if (!m[i]) return; setTimeout(() => { paint(t, m[i]); move(t, 'pop'); }, CALM ? 0 : i * 110); t.setAttribute('role', 'img'); t.setAttribute('aria-label', `${[...guess][i]}, ${said[m[i]]}`); });
        const rank = ['is-miss', 'is-near', 'is-right'];
        el(n, ctx, 'keys')?.querySelectorAll('button').forEach((b) => { [...low(guess)].forEach((c, i) => { if (low(b.textContent) !== c) return; if (rank.findIndex((r) => b.classList.contains(r)) < rank.indexOf(`is-${m[i]}`)) paint(b, m[i]); }); });
        ctx.out[`${n.id}.count`] = m.filter((x) => x === 'right').length;
        return low(guess) !== '' && low(guess) === low(answer) ? 'right' : 'wrong';
      },
    };
    async function step(id, ctx, from, port) {
      const n = nodes.get(id), f = n && STEPS[n.t]; if (!f || ctx.run.over || ctx.brk) return;
      const hold = T?.step(id, from, port, ctx.run); if (hold) await hold;
      if (--ctx.run.left < 0) { ctx.run.over = true; T?.oops(id, 'This went round and round without stopping. Add a Wait to it.', ctx.run); return console.warn('Webby logic: stopped a loop that never ends. Add a Wait to it.'); }
      let way; try { if (n.p.more && MORE[n.t] && !TABLES[n.t] && MORE[n.t] !== CHECK) for (const p of partsOf(n)) await f(p, reads(n, p, ctx), ctx); else way = await f(n, (k) => get(n, k, ctx), ctx); } catch (e) { T?.oops(id, e, ctx.run); throw e; }
      if (typeof way !== 'string') return follow(id, 'out', ctx);
      if (way !== 'stop') return follow(id, way, ctx);
    }
    async function follow(id, port, ctx) { for (const to of next.get(`${id}.${port}`) || []) await step(to, ctx, id, port); }
    const fire = (n, out = {}, x = {}, port = 'out') => { const run = { left: LIMIT }; if (T) { if (x.timed && T.paused) return; T.fire(n.id, run, x.timed); for (const [k, v] of Object.entries(out)) T.carry(n.id, k, '', '', v); } return follow(n.id, port, { out: Object.fromEntries(Object.entries(out).map(([k, v]) => [`${n.id}.${k}`, v])), deep: 0, run, ...x }).catch((e) => console.error('Webby logic:', e)); };

    const list_ = (map, k, id) => map.set(k, [...(map.get(k) || []), id]), all = [...nodes.values()], keyed = all.some((n) => n.t === 'key');
    // "Ctrl K" and "Shift Enter" as well as "Enter"
    const combo = (s) => { const p = str(s).trim() === '+' ? ['+'] : low(s).split(/[\s+]+/).filter(Boolean), has = (...k) => p.some((x) => k.includes(x)); return { ctrl: has('ctrl', 'cmd', 'control', 'command'), alt: has('alt', 'option'), shift: has('shift'), key: p.filter((x) => !['ctrl', 'cmd', 'control', 'command', 'alt', 'option', 'shift'].includes(x))[0] || '' }; };
    const pressed = (k, n) => {
      const name = k.key === ' ' ? 'Space' : k.key; if (k.isComposing || ['Control', 'Shift', 'Alt', 'Meta'].includes(name)) return ''; const mod = k.ctrlKey || k.metaKey; if (!str(n.p.key).trim()) return mod || k.altKey ? '' : name;
      const c = combo(n.p.key), alias = { esc: 'escape', del: 'delete', up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright', return: 'enter' }[c.key] || c.key; return alias === low(name) && c.ctrl === mod && c.alt === k.altKey && (c.shift === k.shiftKey || (!c.shift && [...name].length === 1)) ? name : '';
    };
    // dragging things in a list into a new order
    const sortable = (n, e) => {
      const o = e.webbyOf, handle = (n.p.el2 && (e.querySelector(n.p.el2) || (e.matches(n.p.el2) ? e : null))) || e, mates = () => (o ? copiesOf(o) : [...(e.parentElement?.children || [])].filter((x) => x.matches(n.p.el))), tag = (x) => (x ? x.webbyTag ?? '' : '');
      const done = () => { const l = mates(), i = l.indexOf(e); fire(n, { tag: tag(e), before: tag(l[i + 1]), place: i + 1 }, { copy: o ? e : null }); }, put = (l, to) => { const rest = l.filter((x) => x !== e); rest[to] ? rest[to].before(e) : rest.at(-1)?.after(e); };
      handle.style.touchAction = 'none'; if (!handle.style.cursor) handle.style.cursor = 'grab';
      handle.addEventListener('pointerdown', (d) => {
        if (d.button || (handle === e && d.target.closest(PRESS) && d.target.closest(PRESS) !== e)) return; const was = mates(), from = was.indexOf(e); let on = false, x0 = d.clientX, y0 = d.clientY; const ends = new AbortController(), hear = { signal: ends.signal };
        const move = (m) => {
          if (!on && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return; if (!on) { on = true; e.classList.add('is-dragging'); e.style.zIndex = 5; e.style.position ||= 'relative'; getSelection()?.removeAllRanges(); } m.preventDefault();
          e.style.translate = 'none'; const l = mates(), wide = l.length > 1 && Math.abs(l[0].getBoundingClientRect().top - l[1].getBoundingClientRect().top) < 4, rest = l.filter((q) => q !== e);
          const to = rest.filter((q) => { const b = q.getBoundingClientRect(); return wide ? m.clientY > b.bottom || (m.clientY > b.top && m.clientX > b.left + b.width / 2) : m.clientY > b.top + b.height / 2; }).length;
          if (to !== l.indexOf(e)) { const a = e.getBoundingClientRect(); put(l, to); const b = e.getBoundingClientRect(); x0 += b.left - a.left; y0 += b.top - a.top; } e.style.translate = `${wide ? m.clientX - x0 : 0}px ${m.clientY - y0}px`;
        };
        const end = (cancel) => () => { ends.abort(); if (!on) return; e.classList.remove('is-dragging'); e.style.zIndex = ''; e.style.translate = ''; if (cancel) return put(mates(), from); addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true, signal: AbortSignal.timeout(50) }); if (mates().indexOf(e) !== from) done(); };
        addEventListener('pointermove', move, { ...hear, passive: false }); addEventListener('pointerup', end(false), hear); addEventListener('pointercancel', end(true), hear); addEventListener('keydown', (k) => { if (k.key === 'Escape') end(true)(); }, hear); if (handle !== e || !d.target.closest(FIELD)) d.preventDefault();
      }, hear);
      if (!handle.matches(PRESS) && handle !== e) { handle.tabIndex = 0; handle.setAttribute('role', 'button'); if (!handle.hasAttribute('aria-label')) handle.setAttribute('aria-label', 'Move'); }
      handle.addEventListener('keydown', (k) => { if (k.target !== handle) return; const by = { ArrowUp: -1, ArrowDown: 1 }[k.key]; if (!by) return; k.preventDefault(); k.stopPropagation(); const l = mates(), i = l.indexOf(e), to = Math.max(0, Math.min(l.length - 1, i + by)); if (to === i) return; put(l, to); handle.focus({ preventScroll: true }); done(); }, hear);
    };
    const EVENTS = {
      sorted: sortable,
      key: (n, e) => e.addEventListener('keydown', (k) => {
        const name = pressed(k, n); if (!name) return; const f = k.target.closest?.(FIELD), op = n.p.op || 'any', v = f ? str(f.value ?? '') : ''; if (op !== 'any' && !f) return;
        if (op === 'empty' && v !== '') return; if (op === 'start' && (f.selectionStart || f.selectionEnd)) return; if (op === 'end' && f.selectionStart !== v.length) return;
        if (n.p.key) { k.preventDefault(); k.stopPropagation(); } const s = seat(e); fire(n, { text: name, tag: s.tag, left: v.slice(0, f?.selectionStart ?? v.length), right: v.slice(f?.selectionEnd ?? v.length) }, { pressed: name, copy: s.copy });
      }, hear),
      click: (n, e) => {
        if (!e.matches(PRESS) && !e.querySelector(PRESS)) { e.tabIndex = 0; e.setAttribute('role', 'button'); e.addEventListener('keydown', (k) => { if (k.target === e && ['Enter', ' '].includes(k.key)) { k.preventDefault(); e.click(); } }, hear); }
        e.addEventListener('click', (k) => {
          const hit = k.target.closest?.(PRESS), it = hit && e.contains(hit) ? hit : e.matches(PRESS) || !e.querySelector(PRESS) ? e : null; if (!it) return;
          if (it.matches('a') && /^(#|$)/.test(it.getAttribute('href') || '')) k.preventDefault();
          if (keyed && k.detail && !it.matches(FIELD)) it.blur(); // so Enter doesn't press it again
          const text = it.matches(FIELD) ? str(read(it)) : it.textContent.trim(); const s = seat(it); fire(n, { text, tag: s.tag, place: placeOf(e, it) }, { pressed: text, copy: s.copy });
        }, hear);
      },
      enter: (n, e) => { const go = (k) => { k.preventDefault(); const s = seat(e); fire(n, { text: e.matches('form') ? str(e.querySelector(FIELD)?.value) : read(e), tag: s.tag }, { copy: s.copy }); }; if (e.matches('form')) e.addEventListener('submit', go, hear); else e.addEventListener('keydown', (k) => { if (k.key === 'Enter' && !k.isComposing && !(k.shiftKey && e.matches('textarea'))) go(k); }, hear); },
      type: (n, e) => { e.addEventListener('input', (k) => { const s = seat(e), x = e.matches(FIELD) ? e : k.target; fire(n, { text: read(x), tag: s.tag }, { copy: s.copy }); }, hear); },
      hover: (n, e) => { const go = (port) => (k) => { if (k.pointerType === 'touch') return; const s = seat(e); fire(n, { text: str(read(e)), tag: s.tag }, { copy: s.copy }, port); }; e.addEventListener('pointerenter', go('out'), hear); e.addEventListener('pointerleave', go('leave'), hear); },
      seen: (n, e) => { const o = new IntersectionObserver((l) => { if (!l.at(-1).isIntersecting) return; fire(n, {}, { copy: seat(e).copy }); if (n.p.op !== 'each') o.disconnect(); }, { threshold: 0 }); o.observe(e); stops.signal.addEventListener('abort', () => o.disconnect()); },
      swipe: (n, e) => { let a; if (!e.style.touchAction) e.style.touchAction = 'pan-y pinch-zoom'; e.addEventListener('pointerdown', (k) => { a = [k.clientX, k.clientY]; }, hear); addEventListener('pointerup', (k) => { if (!a) return; const x = k.clientX - a[0], y = k.clientY - a[1]; a = null; if (Math.max(Math.abs(x), Math.abs(y)) > 40) fire(n, {}, { copy: seat(e).copy }, Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up'); }, hear); addEventListener('pointercancel', () => { a = null; }, hear); },
    };
    all.filter((n) => n.t === 'make').forEach((n) => original(el(n, null)));
    for (const n of all) {
      if (n.t === 'changed') list_(watch, n.p.var, n.id);
      else if (n.t === 'named') list_(called, low(n.p.name), n.id);
      else if (EVENTS[n.t] && (n.t !== 'key' || n.p.el)) { const e = el(n, null); if (e) EVENTS[n.t](n, e); }
      else if (n.t === 'scrolled') { let busy = false; const go = () => { busy = false; const m = document.documentElement.scrollHeight - innerHeight; fire(n, { percent: m > 0 ? Math.round((scrollY / m) * 100) : 0 }, { timed: true }); }; addEventListener('scroll', () => { if (!busy) { busy = true; requestAnimationFrame(go); } }, { ...hear, passive: true }); }
      else if (n.t === 'key') addEventListener('keydown', (k) => {
        const t = k.target, name = pressed(k, n), held = k.ctrlKey || k.metaKey || k.altKey; if (!name) return; if (held || (name === 'Escape' && n.p.key)) { if (n.p.key && held) k.preventDefault(); return void fire(n, { text: name }, { pressed: name }); }
        if (t.closest?.('input,textarea,select,[contenteditable=true]') || (['Enter', ' '].includes(k.key) && t.closest?.('a,button,summary,[role=button]'))) return;
        if (n.p.key && /^(space|arrow)/i.test(name)) k.preventDefault();
        fire(n, { text: name }, { pressed: name });
      }, hear);
      else if (n.t === 'hears') ears.set(n, { f: (port, x) => fire(n, port === 'out' ? { out: dig(x, n.p.path) } : {}, port === 'out' ? { timed: true } : {}, port) });
      else if (n.t === 'away') document.addEventListener('visibilitychange', () => fire(n, {}, {}, document.hidden ? 'out' : 'back'), hear);
      else if (n.t === 'every') { let i = 0; const ctx = () => ({ out: {}, deep: 0, run: { left: LIMIT } }); const t = setInterval(() => { if ((!n.p.on && !feed.has(`${n.id}.on`)) || yes(get(n, 'on', ctx()))) fire(n, { count: ++i }, { timed: true }); }, Math.max(50, num(n.p.n || 1) * 1000)); stops.signal.addEventListener('abort', () => clearInterval(t)); }
    }
    if (ears.size) tune();
    stops.signal.addEventListener('abort', () => { clearTimeout(tuning); ears.clear(); [...lines.values()].forEach((l) => l.end()); });
    all.filter((n) => n.t === 'load').forEach((n) => fire(n));
    if (all.some((n) => n.t === 'signed' || n.t === 'me')) window.webby?.auth.watch((who) => { if (stops.signal.aborted) return; me = who; all.filter((n) => n.t === 'signed').forEach((n) => fire(n, who ? { name: str(who.name), email: str(who.email), id: str(who.id) } : {}, {}, who ? 'out' : 'no')); });
    return { stop: () => stops.abort(), read: (name) => byName.get(low(name))?.now };
  }
  window.WebbyLogic = { start: (graph, own) => { const go = () => { window.WebbyLogic.page = start(graph, own); }; document.readyState === 'loading' ? addEventListener('DOMContentLoaded', go) : go(); }, marks };
})();
