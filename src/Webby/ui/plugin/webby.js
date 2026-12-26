// What a plugin talks to. Everything here is a message to Webby, which checks it before doing anything. The guide is docs/plugins.md
(() => {
  const waiting = new Map(), runs = new Map(), hears = {}, up = parent; let next = 1, data = {}, ready;
  const started = new Promise((r) => { ready = r; }), post = (m) => up.postMessage(m, '*');
  const ask = (what, args = {}) => started.then(() => new Promise((yes, no) => { const n = next++; waiting.set(n, { yes, no }); post({ n, what, args }); }));
  const words = (x) => { if (typeof x === 'string') return x; if (x instanceof Error) return x.stack || `${x.name}: ${x.message}`; try { return JSON.stringify(x, null, 1) ?? String(x); } catch { return String(x); } };
  const log = (kind, list) => post({ what: 'log', args: { kind, text: list.map(words).join(' ').slice(0, 4000) } });
  for (const k of ['log', 'info', 'warn', 'error']) { const was = console[k].bind(console); console[k] = (...a) => { was(...a); log(k, a); }; }
  addEventListener('error', (e) => log('error', [e.message ? `${e.message}${e.filename ? ` (${e.filename.split('/').slice(4).join('/')}, line ${e.lineno})` : ''}` : `Couldn’t load ${(e.target?.src || e.target?.href || 'a file').split('/').slice(4).join('/')}`]), true);
  addEventListener('unhandledrejection', (e) => log('error', [e.reason instanceof Error ? e.reason.message : e.reason]));
  addEventListener('securitypolicyviolation', (e) => log('error', [`Blocked: ${e.blockedURI || e.violatedDirective}. ${/connect|img|media/.test(e.violatedDirective) ? 'Add its address to internet in plugin.json.' : 'Plugins can only use their own files.'}`]));
  const run = async (name, fn, ...a) => { try { await fn(...a); } catch (e) { log('error', [`${name}: ${e?.stack || e}`]); } };
  addEventListener('message', (e) => {
    if (e.source !== up) return; const m = e.data || {};
    if (m.n) { const w = waiting.get(m.n); waiting.delete(m.n); if (w) m.error ? w.no(new Error(m.error)) : w.yes(m.result); return; }
    if (m.look) { for (const [k, v] of Object.entries(m.look.colors)) document.documentElement.style.setProperty(`--${k}`, v); document.documentElement.style.colorScheme = m.look.dark ? 'dark' : 'light'; }
    if (m.start) { data = m.start.data || {}; ready(); }
    if (m.run) run('A button', runs.get(m.run) || (() => {}));
    if (m.event) (hears[m.event] || []).forEach((fn) => run(`on ${m.event}`, fn, m.detail));
  });
  // undo works while the plugin's own window has the keyboard, unless something is being typed there
  addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); if (!e.ctrlKey || e.altKey || !['z', 'y'].includes(k) || e.target.closest?.('input, textarea, [contenteditable]')) return; e.preventDefault(); ask('undo', { redo: k === 'y' || e.shiftKey }).catch(() => {}); });
  const edit = (list) => ask('edit', { list });
  window.webby = Object.freeze({
    version: 1,
    // on screen
    panel: (o = {}) => ask('panel', { title: o.title, width: o.width, height: o.height, open: o.open }), open: () => ask('open'), close: () => ask('close'),
    button: (o, fn) => { const run = String(next++); runs.set(run, fn || o.run); return ask('button', { run, label: o.label, icon: o.icon, where: o.where }); },
    toast: (text) => ask('toast', { text: String(text) }),
    // reading
    project: () => ask('project'), page: () => ask('page'), selected: () => ask('selected'), element: (id) => ask('element', { id }),
    // changing. Each call is one step to undo
    edit, insert: (html, o = {}) => edit([{ do: 'insert', html, into: o.into }]).then((r) => r[0]), update: (id, changes) => edit([{ do: 'update', id, ...changes }]).then((r) => r[0]), remove: (id) => edit([{ do: 'remove', id }]), select: (ids) => ask('select', { ids: [].concat(ids || []) }),
    // listening: select, change, page, project
    on: (event, fn) => { (hears[event] ||= []).push(fn); return () => { hears[event] = hears[event].filter((x) => x !== fn); }; },
    // kept on this PC for this plugin
    store: Object.freeze({ get: async (k, or) => { await started; return k in data ? structuredClone(data[k]) : or; }, set: (k, v) => started.then(() => { if (v === undefined) delete data[k]; else data[k] = structuredClone(v); return ask('keep', { text: JSON.stringify(data) }); }) }),
  });
  post({ what: 'hello' });
})();
