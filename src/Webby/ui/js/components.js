// project.components: [{ id, name, node }]
// comp = component id on the root, cid = id inside the component
import { uid, clone, slug } from './util.js';
import { walk, classNames } from './model.js';

const FLOAT = ['position', 'left', 'top', 'right', 'bottom'];
const OWN = ['html', 'attrs', 'tr', 'hidden', 'screens'];
const floats = (n) => n.styles?.desktop?.position === 'absolute';
export const defOf = (pr, id) => (pr.components || []).find((c) => c.id === id);

function each(top, fn) {
  const go = (n, key, prefix, inner) => {
    fn(n, key, inner);
    (n.children || []).forEach((c) => { go(c, prefix + c.cid, c.comp ? `${prefix}${c.cid}/` : prefix, inner || !!c.comp); });
  };
  go(top, '', '', false);
}
function nameAll(top) {
  const scope = (root) => {
    const seen = new Set(), inner = [];
    const go = (n) => (n.children || []).forEach((c) => {
      if (!c.cid || seen.has(c.cid)) c.cid = uid();
      seen.add(c.cid);
      if (c.comp) inner.push(c); else go(c);
    });
    go(root); inner.forEach(scope);
  };
  scope(top);
}
const refs = (rest, map) => {
  if (rest.actions) rest.actions = rest.actions.map((a) => (map(a.target) ? { ...a, target: map(a.target) } : a));
  const h = rest.attrs?.href;
  if (h?.startsWith('el:') && map(h.slice(3))) rest.attrs = { ...rest.attrs, href: `el:${map(h.slice(3))}` };
};
const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

// for comparing: it still points into the project, so clone it before keeping it
function freeze(top, shared) {
  nameAll(top);
  const keys = new Map(), old = new Map(), out = new Map();
  each(top, (n, k) => keys.set(n.id, k));
  if (shared) walkFrozen(shared, (f) => old.set(f.k, f));
  let result;
  each(top, (n, k, inner) => {
    const { id, cls, children, cid, locked, own, ...rest } = n, f = rest;
    if (!k) { delete f.comp; if (floats(n)) { f.styles = { ...f.styles, desktop: { ...f.styles.desktop } }; FLOAT.forEach((p) => delete f.styles.desktop[p]); } }
    if (own) {
      if (inner) f.own = true;
      else { const was = old.get(k); if (was) OWN.forEach((p) => { if (p in was.n) f[p] = was.n[p]; else delete f[p]; }); }
    }
    refs(f, (id2) => (keys.has(id2) ? `cid:${keys.get(id2)}` : null));
    const node = { k, n: sorted(f), _cls: cls, ...(children ? { c: [] } : {}) };
    out.set(n, node);
    if (!k) result = node;
  });
  each(top, (n) => { if (n.children) out.get(n).c = n.children.map((c) => out.get(c)); });
  return result;
}
const walkFrozen = (f, fn) => { fn(f); (f.c || []).forEach((c) => walkFrozen(c, fn)); };
const same = (f) => JSON.stringify(f, (k, v) => (k === '_cls' ? undefined : v));

function thaw(def, top, used) {
  const local = new Map(), ids = new Map();
  each(top, (n, k, inner) => local.set(k, { n, inner }));
  walkFrozen(def.node, (f) => ids.set(f.k, local.get(f.k)?.n.id || uid()));
  const name = (want) => { const base = (want || 'item').replace(/-\d+$/, '') || 'item'; let c = base; for (let i = 2; used.has(c); i++) c = `${base}-${i}`; used.add(c); return c; };
  const build = (f, inner) => {
    const was = local.get(f.k), old = was?.n, n = old || {}, keep = { ...old };
    Object.keys(n).forEach((k) => delete n[k]);
    Object.assign(n, { id: ids.get(f.k), cls: keep.cls || name(f._cls || slug(f.n.name)) }, clone(f.n));
    if (f.k) n.cid = f.k.split('/').pop(); else { n.comp = def.id; if (keep.cid) n.cid = keep.cid; }
    if (keep.locked) n.locked = true;
    refs(n, (t) => (t?.startsWith?.('cid:') ? ids.get(t.slice(4)) : null));
    if (!inner && keep.own) { n.own = true; OWN.forEach((p) => { if (p in keep) n[p] = keep[p]; else delete n[p]; }); }
    if (!f.k && keep.styles && floats(keep)) FLOAT.forEach((p) => { if (keep.styles.desktop[p]) n.styles.desktop[p] = keep.styles.desktop[p]; });
    if (f.c) n.children = f.c.map((c) => build(c, inner || !!(f.k && f.n.comp)));
    return n;
  };
  return build(def.node, false);
}

function inside(pr) {
  const deps = new Map((pr.components || []).map((c) => { const s = new Set(); walkFrozen(c.node, (f) => { if (f.k && f.n.comp) s.add(f.n.comp); }); return [c.id, s]; }));
  const reach = (a, b, seen = new Set()) => a === b || (!seen.has(a) && !!seen.add(a) && [...(deps.get(a) || [])].some((d) => reach(d, b, seen)));
  return (a, b) => reach(a, b);
}

export function copies(pr) {
  const out = new Map((pr.components || []).map((c) => [c.id, []]));
  pr.pages.forEach((page) => walk(page.root, (node) => { if (node.comp) out.get(node.comp)?.push({ node, page }); }));
  return out;
}
function tidy(pr) {
  const has = inside(pr), known = new Set((pr.components || []).map((c) => c.id));
  const go = (n, above) => {
    if (n.comp && (!known.has(n.comp) || above.some((a) => has(n.comp, a)))) unlinkNode(n);
    if (n.own && !n.comp && !above.length) delete n.own;
    const next = n.comp ? [...above, n.comp] : above;
    (n.children || []).forEach((c) => go(c, next));
  };
  pr.pages.forEach((p) => go(p.root, []));
}
function unlinkNode(top) {
  delete top.comp;
  const go = (n) => (n.children || []).forEach((c) => { if (!c.comp) { delete c.own; go(c); } });
  go(top);
}

export function sync(pr, pageId) {
  if (!pr.components?.length) { pr.pages.forEach((p) => walk(p.root, (n) => { if (n.comp) unlinkNode(n); })); return; }
  tidy(pr);
  for (let round = 0; round < 8; round++) {
    let moved = false, all = copies(pr);
    for (const def of pr.components) {
      const list = all.get(def.id);
      if (!list.length) continue;
      const now = same(def.node), diff = list.map((x) => ({ ...x, f: freeze(x.node, def.node) })).filter((x) => same(x.f) !== now);
      if (!diff.length) continue;
      moved = true;
      const from = diff.find((x) => x.page.id === pageId) || diff[0];
      def.node = clone(from.f);
      const next = same(def.node), used = classNames(pr);
      list.forEach((x) => { if (x.node !== from.node && same(freeze(x.node, def.node)) !== next) thaw(def, x.node, used); });
      all = copies(pr); // changing one can add or remove others inside it
    }
    if (!moved) return;
  }
}

export function link(pr, node, name) {
  const def = { id: uid(), name: name || node.name, node: null };
  node.comp = def.id; delete node.own;
  def.node = freeze(node);
  (pr.components ||= []).push(def);
  return def;
}
export const unlink = unlinkNode;
export const plain = (n) => { const c = clone(n); walk(c, (x) => { delete x.comp; delete x.cid; delete x.own; }); return c; };
export function removeDef(pr, id) { copies(pr).get(id)?.forEach((x) => unlinkNode(x.node)); pr.components = pr.components.filter((c) => c.id !== id); }
export const instance = (pr, id) => thaw(defOf(pr, id), { id: uid(), cls: '', styles: { desktop: {} } }, classNames(pr));
export const copyOf = (path) => path.filter((n) => n.comp).at(-1) || null;
export function everywhere(pr, id, page, node) {
  const at = page.root.children.indexOf(node), last = at === page.root.children.length - 1;
  let n = 0;
  pr.pages.forEach((p) => {
    if (p === page) return;
    let has = false; walk(p.root, (x) => { if (x.comp === id) has = true; });
    if (has) return;
    const c = instance(pr, id);
    p.root.children.splice(at <= 0 ? 0 : last ? p.root.children.length : Math.min(at, p.root.children.length), 0, c); n++;
  });
  return n;
}
export function linkRepeats(pr, pages, ends = [['header', 0], ['footer', -1]]) {
  let n = 0;
  for (const [what, at] of ends) {
    const groups = new Map();
    pages.forEach((p) => { const x = p.root.children.at(at); if (!x || x.comp) return; const probe = clone(x); walk(probe, (y) => { delete y.cid; }); let i = 0; walk(probe, (y) => { y.cid = `n${i++}`; }); const k = same(freeze(probe)); groups.set(k, [...(groups.get(k) || []), x]); });
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      list.forEach((x) => { let i = 0; walk(x, (y) => { y.cid = `n${i++}`; }); delete x.cid; });
      const def = link(pr, list[0], what === 'header' ? 'Header' : 'Footer');
      list.slice(1).forEach((x) => { x.comp = def.id; }); n++;
    }
  }
  return n;
}
