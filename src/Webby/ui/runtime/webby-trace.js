// Tells Webby's logic editor what the page is doing while "Run" is on. It is only added to that view, never to a finished site.
(() => {
  const HOME = 'https://app.webby.example'; if (parent === window) return;
  let str = String, keys = [], no = 0, paused = false, due = 0, full = true; const waiting = [], vars = {}, vals = {}, errs = {}, runs = new Map(), recs = new WeakMap(), told = new WeakSet();
  const short = (v) => { const rows = Array.isArray(v) && v.some((x) => x && typeof x === 'object'), s = rows ? `${v.length} row${v.length === 1 ? '' : 's'}` : str(v); return s.length > 160 ? `${s.slice(0, 159)}…` : s; };
  const out = {}; const note = (k, id, v) => { (out[k] ||= {})[id] = v; soon(); };
  const soon = () => { due ||= setTimeout(send, 40); };
  function send() {
    due = 0; const m = { webbyTrace: 1, page: T.page, first: full, vals: out.vals, vars: out.vars, errs: out.errs, runs: [...runs.values()], paused, at: waiting[0]?.id || '' };
    full = false; runs.clear(); for (const k in out) delete out[k]; parent.postMessage(m, HOME);
  }
  const touch = (r) => { if (r) { runs.set(r.no, r); soon(); } };
  const T = window.WebbyTrace = {
    page: '', get paused() { return paused; }, set paused(v) { paused = v; },
    begin(list, toText) { str = toText; keys = list.map((v) => v.key); for (const v of list) note('vars', v.id, vars[v.id] = short(v.now)); soon(); },
    // the start of one run: what set it off, and everything that follows
    fire(id, run, timed) { const r = { no: ++no, by: id, timed: !!timed, steps: [], wires: [], set: {}, err: '', count: 0 }; recs.set(run, r); touch(r); },
    // gives back a promise when the step has to wait its turn
    step(id, from, port, run) {
      const go = () => { const r = recs.get(run); if (!r) return; r.count++; if (from && !r.steps.includes(from)) r.steps.push(from); if (r.steps.length < 400 && !r.steps.includes(id)) r.steps.push(id); const w = `${from} ${port} ${id} in`; if (from && r.wires.length < 400 && !r.wires.includes(w)) r.wires.push(w); touch(r); };
      if (!paused) return go(); return new Promise((done) => { waiting.push({ id, go: () => { go(); done(); } }); soon(); });
    },
    carry(from, port, to, into, v) { const k = `${from} ${port}`, s = short(v); if (vals[k] !== s) note('vals', k, vals[k] = s); },
    put(id, name, v, run) { const s = short(v), r = recs.get(run); if (vars[id] !== s) note('vars', id, vars[id] = s); if (r) { delete r.set[name]; r.set[name] = s; touch(r); } },
    oops(id, e, run) { if (e && typeof e === 'object') { if (told.has(e)) return; told.add(e); } const s = String(e?.message || e).slice(0, 200), r = recs.get(run); if (id) note('errs', id, errs[id] = s); if (r) { r.err = s; touch(r); } },
  };
  addEventListener('keydown', (e) => { if (!['F8', 'F10'].includes(e.key)) return; e.preventDefault(); e.stopImmediatePropagation(); parent.postMessage({ webbyTrace: 1, key: e.key }, HOME); }, true);
  addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== HOME || !e.data?.webbyTell) return; const k = e.data.webbyTell;
    if (k === 'pause') paused = true;
    if (k === 'play') { paused = false; waiting.splice(0).forEach((w) => w.go()); }
    if (k === 'step') { paused = true; waiting.shift()?.go(); }
    if (k === 'forget') { for (const x of keys) try { localStorage.removeItem(x); } catch { } parent.postMessage({ webbyTrace: 1, forgot: true }, HOME); return; }
    soon();
  });
})();
