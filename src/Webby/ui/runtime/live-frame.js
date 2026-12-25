// runs first inside a copied page: finds its files, and keeps it away from the site around it
(() => {
  if (self.origin !== 'null') { document.documentElement.replaceChildren(); window.stop(); throw new Error('This page only runs inside its frame.'); }
  const { home, map } = window.__webbyLive, base = new URL('.', location.href).href, mine = new URL(location.href).origin, kept = new Set(Object.values(map));
  let opts = {}; try { opts = JSON.parse(window.name) || {}; } catch { }
  const text = opts.text || {}, pics = opts.pics || {}, NONE = 'data:,', tell = (m) => parent.postMessage({ webbyLive: 1, ...m }, '*');
  const file = (f) => base + (pics[f] || f);
  const to = (u) => {
    if (u == null) return u;
    const s = String(u); if (!s || /^(data|blob|about|javascript|mailto|tel):|^#/i.test(s)) return s;
    if (kept.has(s)) return file(s);
    let full;
    if (s.startsWith(base)) { const f = s.slice(base.length); if (kept.has(f) || f.startsWith('own/')) return file(f); full = new URL(f.replace(/^s\//, '/'), home).href; } else try { const x = new URL(s, at); full = x.origin === mine ? new URL(x.pathname + x.search, home).href : x.href; } catch { return s; }
    full = full.split('#')[0]; const f = map[full] || map[full.split('?')[0]];
    return f ? file(f) : NONE;
  };

  // the page reads this in place of the real address
  let at = new URL(home), st = null;
  const loc = { assign() {}, replace() {}, reload() {}, toString: () => at.href, ancestorOrigins: [] };
  for (const k of ['href', 'origin', 'protocol', 'host', 'hostname', 'port', 'pathname', 'search', 'hash']) Object.defineProperty(loc, k, { get: () => at[k], set: (v) => { if (k === 'hash') { at.hash = v; location.hash = v; } }, enumerable: true });
  const L = { get location() { return loc; }, set location(v) {} };
  window.__loc = loc; window.__L = (x) => (x === window || x === document ? L : x);
  Object.defineProperty(history, 'state', { get: () => st });
  for (const k of ['pushState', 'replaceState']) history[k] = (s, _, u) => { st = s; if (u != null) try { at = new URL(u, at); } catch { } };

  const store = () => { const m = new Map(), api = { getItem: (k) => m.get(String(k)) ?? null, setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null }; return new Proxy(api, { get: (t, k) => (k === 'length' ? m.size : k in t ? t[k] : m.get(k)), set: (t, k, v) => { m.set(k, String(v)); return true; }, deleteProperty: (t, k) => { m.delete(k); return true; }, ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (t, k) => (m.has(k) ? { value: m.get(k), configurable: true, enumerable: true } : undefined) }); };
  const put = (o, k, v) => { try { Object.defineProperty(o, k, { get: () => v, configurable: true }); } catch { } };
  put(window, 'localStorage', store()); put(window, 'sessionStorage', store()); put(window, 'indexedDB', undefined); put(window, 'caches', undefined);
  put(navigator, 'serviceWorker', { register: () => new Promise(() => {}), addEventListener() {}, getRegistrations: async () => [], getRegistration: async () => undefined, ready: new Promise(() => {}), controller: null });
  const jar = new Map(); try { Object.defineProperty(document, 'cookie', { get: () => [...jar].map(([k, v]) => `${k}=${v}`).join('; '), set: (c) => { const p = String(c).split(';')[0], i = p.indexOf('='); jar.set(p.slice(0, i).trim(), p.slice(i + 1)); } }); } catch { }
  navigator.sendBeacon = () => true;
  for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport']) put(window, k, undefined);
  const Sock = window.WebSocket; if (Sock) window.WebSocket = class extends EventTarget { constructor() { super(); this.readyState = 0; } send() {} close() {} };

  const get = window.fetch; window.fetch = (u, o) => get(to(u instanceof Request ? u.url : u), { signal: o?.signal, credentials: 'omit' });
  const X = XMLHttpRequest.prototype, open = X.open; X.open = function (m, u) { return open.call(this, 'GET', to(u), true); }; X.setRequestHeader = () => {};
  const URLS = { IMG: ['src', 'srcset'], SCRIPT: ['src'], LINK: ['href'], SOURCE: ['src', 'srcset'], VIDEO: ['src', 'poster'], AUDIO: ['src'], TRACK: ['src'] };
  const fix = (a, v) => (a === 'srcset' ? String(v).split(/,\s+/).map((p) => { const [u, ...d] = p.trim().split(/\s+/); return [to(u), ...d].join(' '); }).join(', ') : to(v));
  const set = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (a, v) {
    const k = String(a).toLowerCase(); if (k === 'integrity' || k === 'nonce') return;
    if (URLS[this.tagName]?.includes(k)) { v = fix(k, v); if (this.tagName !== 'SOURCE') set.call(this, 'crossorigin', 'anonymous'); }
    if (k === 'style' && hasUrl(v)) v = inCss(v);
    return set.call(this, a, v);
  };
  for (const [C, names] of [[HTMLImageElement, ['src', 'srcset']], [HTMLScriptElement, ['src']], [HTMLLinkElement, ['href']], [HTMLSourceElement, ['src', 'srcset']], [HTMLMediaElement, ['src']], [HTMLVideoElement, ['poster']]]) for (const p of names) {
    const d = Object.getOwnPropertyDescriptor(C.prototype, p);
    Object.defineProperty(C.prototype, p, { get: d.get, set(v) { if (!(this instanceof HTMLSourceElement)) this.crossOrigin = 'anonymous'; d.set.call(this, fix(p, v)); }, configurable: true, enumerable: true });
  }
  const inCss = (s) => String(s).replace(/@import\s*(["'])([^"']+)\1/g, (_, q, u) => `@import "${to(u)}"`).replace(/url\((["']?)([^)"']+)\1\)/g, (_, q, u) => `url("${to(u)}")`);
  // styles the page writes while it runs
  const D = CSSStyleDeclaration.prototype, setP = D.setProperty, hasUrl = (v) => typeof v === 'string' && /url\(/.test(v);
  D.setProperty = function (p, v, i) { return setP.call(this, p, hasUrl(v) ? inCss(v) : v, i ?? ''); };
  for (const k of ['background', 'backgroundImage', 'maskImage', 'cssText']) Object.defineProperty(D, `__${k}`, { set(v) { this[k] = hasUrl(v) ? inCss(v) : v; } });
  const rule = CSSStyleSheet.prototype.insertRule; CSSStyleSheet.prototype.insertRule = function (r, i) { return rule.call(this, hasUrl(r) ? inCss(r) : r, i ?? 0); };
  new MutationObserver((l) => l.forEach((m) => { for (const n of [m.target, ...m.addedNodes]) if (n.nodeName === 'STYLE') { const a = n.textContent; if (/url\(|@import/.test(a)) { const b = inCss(a); if (b !== a) n.textContent = b; } } else if (n.nodeType === 1 && n !== m.target) for (const el of [n, ...n.querySelectorAll('[style*="url("]')]) { const a = el.getAttribute('style'); if (hasUrl(a)) { const b = inCss(a); if (b !== a) set.call(el, 'style', b); } } })).observe(document, { childList: true, subtree: true });
  const Face = window.FontFace; if (Face) window.FontFace = class extends Face { constructor(n, s, d) { super(n, typeof s === 'string' ? inCss(s) : s, d); } };
  // workers have no page around them, so they get the same address book
  const helper = (home, base, map, self_) => {
    const at = new URL(self_, home), get = self.fetch, load = self.importScripts, open = XMLHttpRequest.prototype.open;
    const to = (u) => { const s = String(u); if (/^(data|blob):/i.test(s) || s.startsWith(base)) return s; let x; try { x = new URL(s, at); } catch { return s; } x.hash = ''; const f = map[x.href] || map[x.href.split('?')[0]]; return f ? base + f : 'data:,'; };
    self.__loc = { href: at.href, origin: at.origin, protocol: at.protocol, host: at.host, hostname: at.hostname, pathname: at.pathname, search: at.search, hash: '', toString: () => at.href };
    self.__L = (x) => (x === self ? { location: self.__loc } : x);
    self.fetch = (u, o) => get(to(u instanceof Request ? u.url : u), { signal: o?.signal, credentials: 'omit' });
    self.importScripts = (...l) => load.apply(self, l.map(to));
    XMLHttpRequest.prototype.open = function (m, u, a = true) { return open.call(this, 'GET', to(u), a); }; XMLHttpRequest.prototype.setRequestHeader = () => {};
  };
  const W = window.Worker, made = new Map(), create = URL.createObjectURL;
  URL.createObjectURL = (b) => { const u = create.call(URL, b); if (b instanceof Blob && b.size < 2e7 && /script|^$/.test(b.type)) { made.set(u, b); if (made.size > 60) made.delete(made.keys().next().value); } return u; };
  if (W) window.Worker = class extends W {
    constructor(u, o) {
      const x = to(u), b = made.get(x), from = x.startsWith('blob:') || x === NONE ? home : new URL(String(u), at).href, start = `(${helper})(${[home, base, map, from].map((v) => JSON.stringify(v)).join(',')});\n`;
      super(create.call(URL, new Blob(b ? [start, b] : [start, o?.type === 'module' ? `import(${JSON.stringify(x)})` : `importScripts(${JSON.stringify(x)})`], { type: 'text/javascript' })), o);
    }
  };

  // words are changed as they are put in, before the page splits or animates them
  const flat = (s) => s.replace(/\s+/g, ' ').trim(), seen = new Set(), mineNow = new Set(Object.values(text).map(flat)), edited = Object.keys(text).length > 0;
  const said = (v) => { if (typeof v !== 'string') return v; const k = flat(v); if (!k) return v; if (opts.edit && !(mineNow.has(k) && !Object.hasOwn(text, k)) && k.length > 1 && k.length < 600 && /\p{L}|\d/u.test(k)) seen.add(k); return edited && Object.hasOwn(text, k) ? v.replace(v.trim(), () => text[k]) : v; };
  if (opts.edit || edited) {
    const make = document.createTextNode; document.createTextNode = function (v) { return make.call(document, said(String(v))); };
    for (const [P, k] of [[Node.prototype, 'textContent'], [Node.prototype, 'nodeValue'], [CharacterData.prototype, 'data'], [HTMLElement.prototype, 'innerText']]) { const d = Object.getOwnPropertyDescriptor(P, k); Object.defineProperty(P, k, { get: d.get, set(v) { if (this.nodeName !== 'STYLE' && this.nodeName !== 'SCRIPT') v = said(v); d.set.call(this, v); }, configurable: true, enumerable: true }); }
    const data = Object.getOwnPropertyDescriptor(CharacterData.prototype, 'data');
    const look = (n) => { if (n.nodeType === 3) { if (/^(STYLE|SCRIPT|NOSCRIPT)$/.test(n.parentNode?.nodeName)) return; const v = data.get.call(n), w = said(v); if (w !== v) data.set.call(n, w); } else if (n.nodeType === 1) n.childNodes.forEach(look); };
    new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach(look))).observe(document, { childList: true, subtree: true });
    const F = CanvasRenderingContext2D.prototype; for (const k of ['fillText', 'strokeText', 'measureText']) { const f = F[k]; F[k] = function (v, ...r) { return f.call(this, said(String(v)), ...r); }; }
  }
  if (opts.edit) {
    let sent = 0; setInterval(() => { if (seen.size !== sent) { sent = seen.size; tell({ words: [...seen] }); } }, 400);
    let pick = false; addEventListener('message', (e) => { if (e.source === parent && e.data?.pick !== undefined) { pick = e.data.pick; document.documentElement.style.cursor = pick ? 'crosshair' : ''; } });
    const now = new Map(Object.entries(text).map(([a, b]) => [flat(b), a]));
    const stop = (e) => { if (!pick) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.type !== 'click') return; for (const el of document.elementsFromPoint(e.clientX, e.clientY)) for (let x = el, i = 0; x && i < 5; x = x.parentElement, i++) { const k = flat(x.textContent); if (k.length > 600) break; const hit = now.get(k) || (seen.has(k) ? k : [...seen].filter((s) => s.length > 2 && (k.includes(s) || k.replace(/\s/g, '') === s.replace(/\s/g, ''))).sort((a, b) => b.length - a.length)[0]); if (hit) { tell({ picked: hit }); return; } } };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((k) => addEventListener(k, stop, true));
  }

  const plain = (u) => (u.host + u.pathname).replace(/\/index\.html?$/i, '/').replace(/\/$/, '').toLowerCase();
  addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]'); if (!a) return;
    const raw = a.getAttribute('href'); if (/^(mailto|tel):/i.test(raw)) return;
    let u; try { u = new URL(raw, at); } catch { return; }
    if (raw.startsWith('#') || (plain(u) === plain(at) && u.hash)) { if (!raw.startsWith('#')) { e.preventDefault(); document.getElementById(u.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }); } return; }
    e.preventDefault(); if (plain(u) === plain(at)) return;
    e.stopImmediatePropagation();
    tell({ go: u.href });
  }, true);
  addEventListener('submit', (e) => e.preventDefault(), true);
  const clear = (el) => /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(el).backgroundColor);
  addEventListener('load', () => { if (clear(document.documentElement) && clear(document.body)) document.documentElement.style.background = '#fff'; tell({ ready: true }); });
  document.addEventListener('DOMContentLoaded', () => { if (Object.keys(pics).length) document.querySelectorAll('img, source, video').forEach((el) => ['src', 'poster'].forEach((k) => { const v = el.getAttribute(k); if (v && pics[v.replace(/^\.\//, '')]) el.setAttribute(k, base + v.replace(/^\.\//, '')); })); });
})();
