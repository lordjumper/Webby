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

  // three.js announces every scene and renderer to its developer tools, so this stands in for them
  const E = { three: opts.three || {}, look: opts.look || {}, tints: opts.tints || {}, fonts: opts.fonts || {}, links: opts.links || {}, draw: opts.draw || {}, speed: opts.speed ?? 1 };
  const scenes = [], cams = [], outs = [], last = new WeakMap(), ownClass = (o, m) => { let C = o?.constructor; while (C?.prototype && !Object.hasOwn(C.prototype, m)) C = Object.getPrototypeOf(C); return C?.prototype ? C : null; };
  let busy = 0, frameNo = 0;
  const label = (o) => `${o.type}${o.name && o.name.length < 60 && !/[0-9a-f]{8}-/i.test(o.name) ? `:${o.name}` : ''}${o.geometry?.attributes?.position ? `#${o.geometry.attributes.position.count}` : ''}`.replace(/[|~]/g, '_');
  const topOf = (o) => { while (o.parent) o = o.parent; return o; };
  const keyOf = (o) => { const p = []; while (o.parent) { const l = label(o); p.unshift(`${l}~${o.parent.children.filter((c) => label(c) === l).indexOf(o)}`); o = o.parent; } return [scenes.indexOf(o), ...p].join('|'); };
  const walkTo = (s, segs) => segs.reduce((o, g) => { if (!o) return null; const i = g.lastIndexOf('~'), l = g.slice(0, i); return o.children.filter((c) => label(c) === l)[+g.slice(i + 1)]; }, s);
  const found = new Map(), missed = new Map();
  const get3 = (k) => {
    if (/^cam\d+$/.test(k)) return cams[+k.slice(3)]; if (/^out\d+$/.test(k)) return outs[+k.slice(3)];
    const had = found.get(k); if (had && (had.isScene || scenes.includes(topOf(had)))) return had;
    if (frameNo - (missed.get(k) ?? -99) < 30) return null;
    const [i, ...segs] = k.split('|'); let o = scenes[+i] && walkTo(scenes[+i], segs);
    if (!o && segs.length) { const l = scenes.map((s) => walkTo(s, segs)).filter(Boolean); if (l.length === 1) [o] = l; }
    if (o) found.set(k, o); else missed.set(k, frameNo); return o;
  };
  const swapIn = (t, k, v, undo) => { const old = t[k]; if (old === v) return; t[k] = v; undo.push(() => { t[k] = old; }); };
  const tint = (c, v, undo) => { const old = c.clone(); c.set(v); undo.push(() => c.copy(old)); };
  const hexVec = (v) => `#${[v.x, v.y, v.z].map((n) => Math.round(Math.min(1, Math.max(0, n)) * 255).toString(16).padStart(2, '0')).join('')}`;
  const loaded = new Map();
  const ownFile = (path, like, kind) => {
    const id = `${kind}|${path}|${like.uuid}`; if (loaded.has(id)) return loaded.get(id); loaded.set(id, null);
    if (!/^own\/[\w.-]+$/.test(path)) return null;
    if (kind === 'tex') { const T = ownClass(like, 'transformUv'), im = new Image(); im.onload = () => { const t = new T(im); for (const k of ['wrapS', 'wrapT', 'flipY', 'colorSpace', 'encoding', 'channel', 'rotation']) if (like[k] !== undefined) t[k] = like[k]; for (const k of ['repeat', 'offset', 'center']) t[k]?.copy(like[k]); t.needsUpdate = true; loaded.set(id, t); }; im.src = base + path; return null; }
    get(base + path, { credentials: 'omit' }).then((r) => r.arrayBuffer()).then((b) => {
      const [n, m] = new Uint32Array(b, 0, 2), G = ownClass(like, 'setAttribute'), A = ownClass(Object.values(like.attributes).find((x) => ownClass(x, 'copyArray')), 'copyArray'), g = new G(); if (!A || b.byteLength !== 8 + n * 32 + m * 4) return;
      const p = new Float32Array(b.slice(8, 8 + n * 12)); if (!like.boundingSphere) like.computeBoundingSphere(); const s = like.boundingSphere, k = s.radius || 1;
      for (let i = 0; i < p.length; i += 3) { p[i] = p[i] * k + s.center.x; p[i + 1] = p[i + 1] * k + s.center.y; p[i + 2] = p[i + 2] * k + s.center.z; }
      g.setAttribute('position', new A(p, 3)); g.setAttribute('normal', new A(new Float32Array(b.slice(8 + n * 12, 8 + n * 24)), 3)); g.setAttribute('uv', new A(new Float32Array(b.slice(8 + n * 24, 8 + n * 32)), 2)); g.setIndex(new A(new Uint32Array(b.slice(8 + n * 32)), 1));
      if (like.groups?.length) g.addGroup(0, m, 0); loaded.set(id, g);
    }).catch(() => {});
    return null;
  };
  const again = new WeakSet(), mats = (o) => [].concat(o.material || []).filter(Boolean);
  function change(o, e, undo) {
    const mv = ['x', 'y', 'z'].some((a) => e[`pos.${a}`] || e[`rot.${a}`]) || (e.scale !== undefined && e.scale !== 1);
    if (mv && o.position) {
      const p = o.position.clone(), r = o.rotation.clone(), q = o.quaternion.clone(), s = o.scale.clone(), m = o.matrixAutoUpdate === false ? o.matrix.clone() : null;
      if (m) o.matrix.decompose(o.position, o.quaternion, o.scale);
      for (const a of ['x', 'y', 'z']) { o.position[a] += +e[`pos.${a}`] || 0; if (e[`rot.${a}`]) o.rotation[a] += (+e[`rot.${a}`] * Math.PI) / 180; }
      if (e.scale !== undefined) o.scale.multiplyScalar(+e.scale || 0.0001); if (m) { o.updateMatrix(); o.matrixWorldNeedsUpdate = true; }
      undo.push(() => { o.position.copy(p); o.rotation.copy(r); o.quaternion._x = q._x; o.quaternion._y = q._y; o.quaternion._z = q._z; o.quaternion._w = q._w; o.scale.copy(s); if (m) { o.matrix.copy(m); o.matrixWorldNeedsUpdate = true; } });
    }
    for (const [id, v] of Object.entries(e)) {
      const [kind, k, axis] = id.split('.');
      if (kind === 'visible') swapIn(o, 'visible', !!v, undo);
      else if (kind === 'shape' && o.geometry) { const g = ownFile(v, o.geometry, 'geo'); if (g) swapIn(o, 'geometry', g, undo); }
      else if (kind === 'm') mats(o).forEach((x) => { if (!(k in x)) return; if (x[k]?.isColor) return tint(x[k], v, undo); if (k === 'opacity' && v < 1 && !x.transparent) { x.transparent = true; if (!again.has(x)) { again.add(x); x.needsUpdate = true; } } swapIn(x, k, v, undo); });
      else if (kind === 'mt') mats(o).forEach((x) => { if (!x[k]?.isTexture) return; const t = ownFile(v, x[k], 'tex'); if (t) swapIn(x, k, t, undo); });
      else if (kind[0] === 'u') mats(o).forEach((x) => { const u = x.uniforms?.[k]; if (!u) return; if (kind === 'ut') { const t = u.value?.isTexture && ownFile(v, u.value, 'tex'); if (t) swapIn(u, 'value', t, undo); } else if (kind === 'uc') { const n = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255); ['x', 'y', 'z'].forEach((a, i) => swapIn(u.value, a, n[i], undo)); } else if (u.value?.isColor) tint(u.value, v, undo); else if (axis) { if (u.value) swapIn(u.value, axis, v, undo); } else swapIn(u, 'value', v, undo); if ('uniformsNeedUpdate' in x) x.uniformsNeedUpdate = true; });
      else if (kind === 'l') { if (o[k]?.isColor) tint(o[k], v, undo); else swapIn(o, k, v, undo); }
      else if (kind === 'c' && o.isCamera) { swapIn(o, k, v, undo); o.updateProjectionMatrix(); undo.push(() => o.updateProjectionMatrix()); }
      else if (kind === 'f' && o.fog) { if (o.fog[k]?.isColor) tint(o.fog[k], v, undo); else swapIn(o.fog, k, v, undo); }
      else if (kind === 'back') { if (o.background?.isColor) tint(o.background, v, undo); else { let C; o.traverse((x) => { C ||= ownClass(mats(x)[0]?.color || x.color, 'getHexString'); }); if (C) swapIn(o, 'background', new C(v), undo); } }
      else if (kind === 'r') swapIn(o, k, v, undo);
    }
  }
  const watch3 = (r) => {
    const own = r.render; if (typeof own !== 'function' || outs.includes(r)) return; outs.push(r);
    r.render = function (s, c, ...x) {
      if (!c?.isCamera) return own.call(this, s, c, ...x);
      if (s?.isScene) { last.set(s, { r: this, c }); if (!cams.includes(c) && cams.length < 60) cams.push(c); }
      const undo = [];
      if (!busy) for (const k of Object.keys(E.three)) { const o = get3(k); if (o && (o === c || o === this || o === s || (o.parent && topOf(o) === s))) try { change(o, E.three[k], undo); } catch { } }
      busy++; try { return own.call(this, s, c, ...x); } finally { busy--; while (undo.length) undo.pop()(); }
    };
  };
  const tools = new EventTarget(); put(window, '__THREE_DEVTOOLS__', tools);
  tools.addEventListener('observe', (e) => { const d = e.detail; if (d?.isScene) { if (scenes.length < 200) scenes.push(d); } else if (d && 'domElement' in d) queueMicrotask(() => watch3(d)); });

  // drawings made with the plain canvas: dots, lines and small pictures
  const flats = [], flatOf = new WeakMap(), P2 = CanvasRenderingContext2D.prototype;
  if (opts.edit || Object.keys(E.draw).length) {
    const NO = {}, set2 = (x) => { const f = flatOf.get(x); return f ? E.draw[f.key] || NO : NO; };
    const open2 = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { const x = open2.call(this, t, ...a); if (t === '2d' && x && !flatOf.has(x)) { flatOf.set(x, { key: `d${flats.length}`, n: 0, at: -1, colors: new Map() }); flats.push(x); } return x; };
    const plainOf = (v) => { const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(v); return m ? [`#${m.slice(1, 4).map((n) => (+n).toString(16).padStart(2, '0')).join('')}`, m[4] ?? '1'] : [v, '1']; };
    const paint = (f, v, e) => { const [hex, a] = plainOf(v); if (!/^#[0-9a-f]{6}$/i.test(hex)) return v; if (f.colors.size < 24) f.colors.set(hex, (f.colors.get(hex) || 0) + 1); const to = e.colors && Object.hasOwn(e.colors, hex) && e.colors[hex]; return to ? (a === '1' ? to : `${to}${Math.round(a * 255).toString(16).padStart(2, '0')}`) : v; };
    for (const k of ['fillStyle', 'strokeStyle']) { const d = Object.getOwnPropertyDescriptor(P2, k); Object.defineProperty(P2, k, { get: d.get, set(v) { d.set.call(this, v); const f = flatOf.get(this); if (f && typeof v === 'string') { const now = d.get.call(this), w = paint(f, now, set2(this)); if (w !== now) d.set.call(this, w); } }, configurable: true, enumerable: true }); }
    const grads = new WeakMap(); for (const k of ['createLinearGradient', 'createRadialGradient', 'createConicGradient']) { const f = P2[k]; if (f) P2[k] = function (...a) { const g = f.apply(this, a); grads.set(g, this); return g; }; }
    const probe = open2.call(document.createElement('canvas'), '2d'), rawFill = (v) => { probe.fillStyle = '#000'; probe.fillStyle = v; return probe.fillStyle; }, stopAt = CanvasGradient.prototype.addColorStop;
    CanvasGradient.prototype.addColorStop = function (o, v) { const x = grads.get(this), f = x && flatOf.get(x); return stopAt.call(this, o, f ? paint(f, rawFill(v), set2(x)) : v); };
    const lw = Object.getOwnPropertyDescriptor(P2, 'lineWidth'); Object.defineProperty(P2, 'lineWidth', { get() { return lw.get.call(this) / (set2(this).size || 1); }, set(v) { lw.set.call(this, v * (set2(this).size || 1)); }, configurable: true, enumerable: true });
    const rnd = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
    const next = (x, f) => { if (f.at !== frameNo) { f.at = frameNo; f.n = 0; } f.n++; f.skip = rnd(f.n) > (set2(x).amount ?? 1); f.moved = false; return f.skip; };
    const more = (x, f, e, draw) => { const n = (e.amount ?? 1) - 1; for (let k = 1; k <= 4 && n > k - 1; k++) if (n >= k || rnd(f.n * 3 + k) < n - k + 1) draw((rnd(f.n + k * 911) - 0.5) * x.canvas.width, (rnd(f.n + k * 577) - 0.5) * x.canvas.height); };
    const { arc, rect, fillRect, moveTo, lineTo, drawImage } = P2;
    P2.moveTo = function (a, b) { const f = flatOf.get(this); if (f && set2(this).amount < 1) { next(this, f); f.moved = true; if (f.skip) return; } moveTo.call(this, a, b); };
    P2.lineTo = function (a, b) { const f = flatOf.get(this); if (f?.skip && set2(this).amount < 1) return; lineTo.call(this, a, b); };
    P2.arc = function (a, b, r, ...z) { const f = flatOf.get(this), e = set2(this); if (e === NO || r > 60) return arc.call(this, a, b, r, ...z); const no = f.moved ? f.skip : next(this, f); f.moved = false; if (no) return; const q = r * (e.size ?? 1); arc.call(this, a, b, q, ...z); more(this, f, e, (dx, dy) => { moveTo.call(this, a + dx + q, b + dy); arc.call(this, a + dx, b + dy, q, ...z); }); };
    for (const [k, fn] of [['rect', rect], ['fillRect', fillRect]]) P2[k] = function (a, b, w, l) { const f = flatOf.get(this), e = set2(this); if (e === NO || Math.abs(w) > 60 || Math.abs(l) > 60) return fn.call(this, a, b, w, l); if (next(this, f)) return; const s = e.size ?? 1, x = a - (w * (s - 1)) / 2, y = b - (l * (s - 1)) / 2; fn.call(this, x, y, w * s, l * s); more(this, f, e, (dx, dy) => fn.call(this, x + dx, y + dy, w * s, l * s)); };
    P2.drawImage = function (im, ...a) { const f = flatOf.get(this), e = set2(this), i = a.length === 8 ? 4 : 0; if (e === NO || a.length < 4 || a[i + 2] > 120 || a[i + 3] > 120) return drawImage.call(this, im, ...a); if (next(this, f)) return; const s = e.size ?? 1; a[i] -= (a[i + 2] * (s - 1)) / 2; a[i + 1] -= (a[i + 3] * (s - 1)) / 2; a[i + 2] *= s; a[i + 3] *= s; drawImage.call(this, im, ...a); more(this, f, e, (dx, dy) => { const c = [...a]; c[i] += dx; c[i + 1] += dy; drawImage.call(this, im, ...c); }); };
  }
  const fade = () => flats.forEach((x) => { const v = E.draw[flatOf.get(x)?.key]?.opacity; if (v !== undefined && x.canvas.style) setP.call(x.canvas.style, 'opacity', String(v), 'important'); });

  // the page's clock, so its motion can be slowed or sped up
  const raf = window.requestAnimationFrame, clock = performance.now.bind(performance), day = Date.now(); let from = clock(), held = from;
  const pace = () => Math.max(0.001, +E.speed || 0), tick = (t = clock()) => held + (t - from) * pace();
  const setSpeed = (v) => { const t = clock(); held = tick(t); from = t; E.speed = v; };
  if (opts.edit || E.speed !== 1) {
    const start = from; performance.now = () => tick(); Date.now = () => Math.round(day + tick() - start);
    window.requestAnimationFrame = (f) => raf.call(window, (t) => f(tick(Math.max(t, from))));
    setInterval(() => { if (document.getAnimations) document.getAnimations().forEach((x) => { if (Math.abs(x.playbackRate - pace()) > 0.001 && x.playbackRate > 0) x.playbackRate = pace(); }); }, 700);
  }
  const beat = () => { frameNo++; onFrame.forEach((f) => { try { f(tick()); } catch { } }); raf.call(window, beat); }, onFrame = []; raf.call(window, beat);

  const own = new CSSStyleSheet();
  const dress = () => {
    while (own.cssRules.length) own.deleteRule(0);
    for (const [s, l] of Object.entries(E.look)) try { rule.call(own, `${s} {}`, own.cssRules.length); const r = own.cssRules[own.cssRules.length - 1]; for (const [k, v] of Object.entries(l)) setP.call(r.style, k, String(v).replace(/url\("(own\/[\w.-]+)"\)/g, (_, f) => `url("${base}${f}")`), 'important'); } catch { }
    if (!document.adoptedStyleSheets.includes(own)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, own];
  };
  dress(); addEventListener('load', () => { dress(); fade(); setTimeout(fade, 1500); });
  if (opts.js) addEventListener('load', () => { try { new Function('webby', opts.js)({ scenes, cameras: cams, renderers: outs, find: (n) => { for (const s of scenes) { const o = s.getObjectByName(n); if (o) return o; } return null; }, onFrame: (f) => onFrame.push(f) }); } catch (e) { console.error(e); tell({ wrong: String(e.message).slice(0, 200) }); } });

  // swaps a colour or font wherever the page's styles use it, hover states and all
  const px = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), known = new Map();
  const canon = (v) => { if (known.has(v)) return known.get(v); let r = ''; if (CSS.supports('color', v) && !/^(currentcolor|inherit|transparent)$/i.test(v)) { px.clearRect(0, 0, 1, 1); px.fillStyle = v; px.fillRect(0, 0, 1, 1); const d = px.getImageData(0, 0, 1, 1).data; if (d[3] > 8) r = `#${[0, 1, 2].map((i) => d[i].toString(16).padStart(2, '0')).join('')}|${+(d[3] / 255).toFixed(2)}`; } known.set(v, r); return r; };
  const COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch|oklab|lab|lch|hwb)a?\((?:[^()]|\([^()]*\))*\)|\b(?:white|black)\b/gi, first = new Map(), shades = new Map();
  const recolor = (v, name) => {
    const bare = /^--/.test(name) && (/^\s*[\d.]+(deg)?,?\s+[\d.]+%,?\s+[\d.]+%\s*$/.test(v) ? 'hsl' : /^\s*\d{1,3}(,\s*|\s+)\d{1,3}(,\s*|\s+)\d{1,3}\s*$/.test(v) ? 'rgb' : '');
    if (bare) { const [c] = canon(`${bare}(${v.trim()})`).split('|'); if (!c) return v; shades.set(c, (shades.get(c) || 0) + 1); const to = Object.hasOwn(E.tints, c) && E.tints[c]; if (!to) return v; const n = [1, 3, 5].map((i) => parseInt(to.slice(i, i + 2), 16)), sep = v.includes(',') ? ', ' : ' '; if (bare === 'rgb') return n.join(sep); const [r, g, b] = n.map((x) => x / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0, h = d ? 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) : 0; return [h.toFixed(1), `${(s * 100).toFixed(1)}%`, `${(l * 100).toFixed(1)}%`].join(sep); }
    return v.replace(COLOR, (m) => { const free = m.replace(/var\([^()]*\)/g, '1'), [c, a] = canon(free).split('|'); if (!c) return m; shades.set(c, (shades.get(c) || 0) + 1); const to = Object.hasOwn(E.tints, c) && E.tints[c]; if (!to) return m; const n = [1, 3, 5].map((i) => parseInt(to.slice(i, i + 2), 16)).join(' '), alpha = /\/\s*(var\([^()]*\))\s*\)$/.exec(m); return `rgb(${n} / ${alpha ? alpha[1] : a})`; });
  };
  const cleanFont = (f) => f.trim().replace(/^["']|["']$/g, '');
  let toned = false; const seenRules = new WeakSet();
  const tone = (all) => {
    const active = Object.keys(E.tints).length || Object.keys(E.fonts).length; if (!active && !toned && !opts.edit) return; if (all) shades.clear(); if (active) toned = true;
    const each = (style, id) => { if (!all && seenRules.has(id)) return; seenRules.add(id); let had = first.get(id); for (const k of [...style]) { const now = had?.[k] ?? style.getPropertyValue(k); if (!now || !(/color|image|shadow|fill|stroke|filter|^--|font-family/.test(k))) continue; const pr = style.getPropertyPriority(k); let v = now; if (k === 'font-family' || /^--.*font/i.test(k)) v = now.split(',').map((f) => (Object.hasOwn(E.fonts, cleanFont(f)) ? `"${E.fonts[cleanFont(f)]}"` : f)).join(','); else if (now.length < 3000 && !/url\(/.test(now)) v = recolor(now, k); if (v !== now || had?.[k] !== undefined) { if (!had) first.set(id, (had = {})); had[k] ??= now; if (style.getPropertyValue(k) !== v) setP.call(style, k, v, pr); } } };
    const deep = (list) => { for (const r of list) { if (r.style && r.type !== 5) each(r.style, r); if (r.cssRules?.length) deep(r.cssRules); if (r.styleSheet) try { deep(r.styleSheet.cssRules); } catch { } } };
    for (const s of [...document.styleSheets, ...document.adoptedStyleSheets]) if (s !== own) try { deep(s.cssRules); } catch { }
    if (all) for (const el of document.querySelectorAll('[style]')) if (el !== document.documentElement.lastElementChild && !el.getAnimations().length) each(el.style, el);
  };
  addEventListener('DOMContentLoaded', () => tone(true)); addEventListener('load', () => tone(true)); setInterval(() => tone(false), 1000);
  const paletteOf = () => { const use = new Map(), fonts = new Map(); let n = 0; for (const el of document.querySelectorAll('body, body *')) { if (++n > 4000) break; const r = el.getBoundingClientRect(); if (!r.width) continue; const c = getComputedStyle(el); for (const k of ['color', 'background-color', 'border-top-color', 'fill']) { if (k === 'border-top-color' && c.borderTopWidth === '0px') continue; if (k === 'fill' && !(el instanceof SVGElement)) continue; const h = canon(c.getPropertyValue(k)).split('|')[0]; if (h) use.set(h, (use.get(h) || 0) + (k === 'background-color' ? 4 : 1)); } if ([...el.childNodes].some((x) => x.nodeType === 3 && x.data.trim())) { const f = cleanFont(c.fontFamily.split(',')[0]); fonts.set(f, (fonts.get(f) || 0) + 1); } } const back = Object.fromEntries(Object.entries(E.tints).map(([a, b]) => [b, a])); return { colors: [...new Set([...Object.keys(E.tints), ...[...use].sort((a, b) => b[1] - a[1]).map(([h]) => back[h] || h).filter((h) => shades.has(h))])].slice(0, 24), fonts: [...new Set([...Object.keys(E.fonts), ...[...fonts].sort((a, b) => b[1] - a[1]).map(([f]) => f).filter((f) => !Object.values(E.fonts).includes(f))])].slice(0, 10), have: [...new Set([...document.fonts].map((f) => cleanFont(f.family)))].slice(0, 60) }; };

  // follows the site's light and dark switch by pressing the page's own button
  let flips = 0;
  addEventListener('message', async (e) => {
    const f = e.source === parent && e.data?.flip; if (!f || typeof f !== 'object') return; const mine = ++flips, sides = [[document.documentElement, f.a, f.b], [document.body, f.a2, f.b2]], ok = (k) => /^(class|data-[\w-]+)$/.test(k), b = f.to === 'b';
    const is = () => sides.every(([el, x, y]) => { const want = (b ? y : x) || {}, not = (b ? x : y) || {}; return Object.keys(want).every((k) => { if (want[k] === not[k]) return true; const has = (el.getAttribute(k) || '').split(/\s+/), only = (p, q) => String(p || '').split(/\s+/).filter((c) => c && !String(q || '').split(/\s+/).includes(c)); return only(want[k], not[k]).every((c) => has.includes(c)) && !only(not[k], want[k]).some((c) => has.includes(c)); }); });
    for (let i = 0; i < 12 && mine === flips; i++) { if (is()) return; try { document.querySelector(String(f.at))?.click(); } catch { } await new Promise((r) => setTimeout(r, 500)); }
    if (mine === flips && !is()) for (const [el, x, y] of sides) for (const [k, v] of Object.entries((b ? y : x) || {})) if (ok(k)) set.call(el, k, String(v));
  });

  // only the moving drawing, for a page that has been taken apart
  if (opts.only) {
    const st2 = new CSSStyleSheet(); rule.call(st2, 'html, body { background: transparent !important; scrollbar-width: none !important; }'); rule.call(st2, 'body * { visibility: hidden !important; }'); rule.call(st2, 'canvas[data-webby-on] { visibility: visible !important; position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; max-width: none !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, st2];
    const mark = () => { const l = [...document.querySelectorAll('canvas')].map((c) => [c, c.clientWidth * c.clientHeight]).sort((a, b) => b[1] - a[1]); if (l[0]?.[1] > 20000 && !l[0][0].hasAttribute('data-webby-on')) { document.querySelectorAll('[data-webby-on]').forEach((c) => c.removeAttribute('data-webby-on')); set.call(l[0][0], 'data-webby-on', ''); } }; setInterval(mark, 500);
    addEventListener('message', (e) => {
      const m = e.source === parent && e.data?.follow; if (!Array.isArray(m) || !m.every((n) => Number.isFinite(n))) return; const [y, px, py] = m;
      const el = document.scrollingElement; el.scrollTop = y * (el.scrollHeight - innerHeight);
      if (px >= 0) for (const [C, t] of [[PointerEvent, 'pointermove'], [MouseEvent, 'mousemove']]) (document.querySelector('[data-webby-on]') || document.body)?.dispatchEvent(new C(t, { clientX: px * innerWidth, clientY: py * innerHeight, bubbles: true, pointerType: 'mouse' }));
    });
  }

  if (opts.edit) {
    const NAMES = { Mesh: 'Shape', SkinnedMesh: 'Character', InstancedMesh: 'Repeated shape', Points: 'Dots', Line: 'Line', LineSegments: 'Lines', Group: 'Group', Object3D: 'Group', Sprite: 'Picture', Scene: 'Scene', PerspectiveCamera: 'Camera', OrthographicCamera: 'Camera', Bone: 'Bone' };
    const title = (o) => `${NAMES[o.type] || String(o.type || 'Object').replace(/([a-z])([A-Z])/g, '$1 $2')}${o.name ? ` ${o.name}` : ''}`.slice(0, 80);
    const drawnTo = () => scenes.filter((s) => last.has(s) && s.children.length);
    const tree = () => {
      const out = []; for (const s of drawnTo()) { const add = (o, d) => { if (out.length > 1200 || o.type === 'Bone') return; out.push({ k: keyOf(o), t: title(o), d, i: o.isLight ? 'sun' : o.isPoints ? 'sparkles' : o.isMesh ? 'box' : 'layers', n: o.geometry?.attributes?.position?.count || 0 }); o.children.forEach((c) => add(c, d + 1)); }; add(s, 0); }
      const used = new Set(drawnTo().map((s) => last.get(s).c)); cams.forEach((c, i) => { if (used.has(c)) out.push({ k: `cam${i}`, t: title(c), d: 0, i: 'video', n: 0 }); }); outs.forEach((r, i) => { if (drawnTo().some((s) => last.get(s).r === r)) out.push({ k: `out${i}`, t: 'Exposure', d: 0, i: 'sun', n: 0 }); });
      flats.forEach((x) => { const c = x.canvas; if (c.isConnected && c.width * c.height > 20000) out.push({ k: flatOf.get(x).key, t: 'Drawing', d: 0, i: 'sparkles', n: 0 }); });
      return out;
    };
    const SKIP = /time|frame|resolution|aspect|matrix|delta|mouse|pointer|scroll|progress|^u?dpr$/i;
    const props = (k) => {
      const out = [], add = (id, t, kind, value, x = {}) => out.push({ id, t: String(t).slice(0, 60), kind, value, ...x });
      if (/^d\d+$/.test(k)) { const x = flats[+k.slice(1)]; if (!x) return out; [...flatOf.get(x).colors].sort((a, b) => b[1] - a[1]).slice(0, 10).forEach(([c], i) => add(`color.${c}`, `Colour ${i + 1}`, 'color', c)); add('size', 'Size', 'range', 1, { min: 0.2, max: 6, step: 0.1 }); add('amount', 'Amount', 'range', 1, { min: 0, max: 5, step: 0.05 }); add('opacity', 'Strength', 'range', 1, { min: 0, max: 1, step: 0.05 }); return out; }
      const o = get3(k); if (!o) return out; if (outs.includes(o)) { add('r.toneMappingExposure', 'Exposure', 'range', o.toneMappingExposure ?? 1, { min: 0, max: 4, step: 0.05 }); return out; }
      if (!o.isCamera && !o.isScene) add('visible', 'Show', 'bool', o.visible);
      if (!o.isScene) { const s = o.geometry && (o.geometry.boundingSphere || (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere)), step = +((s?.radius || 1) / 20).toPrecision(1) || 0.1; for (const a of ['x', 'y', 'z']) add(`pos.${a}`, `Move ${a.toUpperCase()}`, 'num', 0, { step }); for (const a of ['x', 'y', 'z']) add(`rot.${a}`, `Turn ${a.toUpperCase()}`, 'range', 0, { min: -180, max: 180, step: 1 }); if (!o.isCamera && !o.isLight) add('scale', 'Size', 'range', 1, { min: 0.05, max: 5, step: 0.05 }); }
      if (o.isCamera) { if (o.fov) add('c.fov', 'Field of view', 'range', o.fov, { min: 5, max: 140, step: 1 }); add('c.zoom', 'Zoom', 'range', o.zoom, { min: 0.1, max: 5, step: 0.05 }); }
      if (o.isLight) for (const [p, t] of [['color', 'Colour'], ['groundColor', 'Ground colour'], ['intensity', 'Brightness'], ['distance', 'Reach'], ['angle', 'Width'], ['penumbra', 'Softness']]) if (o[p] !== undefined) add(`l.${p}`, t, o[p]?.isColor ? 'color' : 'num', o[p]?.isColor ? `#${o[p].getHexString()}` : o[p], { step: 0.1 });
      if (o.isScene) { add('back', 'Background', 'color', o.background?.isColor ? `#${o.background.getHexString()}` : ''); if (o.fog) { add('f.color', 'Fog colour', 'color', `#${o.fog.color.getHexString()}`); for (const p of ['near', 'far', 'density']) if (o.fog[p] !== undefined) add(`f.${p}`, `Fog ${p}`, 'num', o.fog[p], { step: p === 'density' ? 0.01 : 1 }); } }
      const m = mats(o)[0]; if (m) {
        for (const [p, t, kind, x] of [['color', 'Colour', 'color'], ['emissive', 'Glow colour', 'color'], ['emissiveIntensity', 'Glow', 'range', { max: 10 }], ['opacity', 'Opacity', 'range'], ['size', 'Dot size', 'num'], ['metalness', 'Metal', 'range'], ['roughness', 'Roughness', 'range'], ['transmission', 'Glass', 'range'], ['clearcoat', 'Gloss', 'range'], ['envMapIntensity', 'Reflections', 'range', { max: 5 }], ['wireframe', 'Wireframe', 'bool']]) { const v = m[p]; if (v !== undefined && v !== null) add(`m.${p}`, t, kind, v.isColor ? `#${v.getHexString()}` : v, { min: 0, max: 1, step: 0.05, ...x }); }
        for (const p of ['map', 'emissiveMap', 'matcap', 'normalMap', 'alphaMap']) if (m[p]?.isTexture && !m[p].isRenderTargetTexture) add(`mt.${p}`, { map: 'Picture', emissiveMap: 'Glow picture', matcap: 'Material picture', normalMap: 'Bump picture', alphaMap: 'Cut-out picture' }[p], 'pic', '');
        for (const [n, u] of Object.entries(m.uniforms || {})) { if (out.length > 70) break; const v = u?.value; if (v == null || SKIP.test(n) || n.includes('.')) continue; const t = n.replace(/^u_?(?=[A-Z])/, '').replace(/([a-z])([A-Z])/g, '$1 $2'); if (typeof v === 'number') add(`u.${n}`, t, 'num', v, { step: Math.abs(v) < 2 ? 0.05 : Math.abs(v) < 20 ? 0.5 : 5 }); else if (typeof v === 'boolean') add(`u.${n}`, t, 'bool', v); else if (v.isColor) add(`u.${n}`, t, 'color', `#${v.getHexString()}`); else if (v.isVector3 && /colou?r|tint/i.test(n)) add(`uc.${n}`, t, 'color', hexVec(v)); else if (v.isVector2 || v.isVector3) for (const a of v.isVector3 ? ['x', 'y', 'z'] : ['x', 'y']) add(`u.${n}.${a}`, `${t} ${a.toUpperCase()}`, 'num', v[a], { step: 0.1 }); else if (v.isTexture && !v.isRenderTargetTexture) add(`ut.${n}`, t, 'pic', ''); }
      }
      if (o.isMesh && !o.isSkinnedMesh) add('shape', 'Swap the shape', 'shape', '');
      return out;
    };

    const box = document.createElement('div'); setP.call(box.style, 'all', 'initial'); for (const [k, v] of Object.entries({ position: 'fixed', 'pointer-events': 'none', 'z-index': '2147483647', border: '2px solid #4c8dff', 'border-radius': '4px', display: 'none', 'box-sizing': 'border-box' })) setP.call(box.style, k, v, 'important');
    let on = null; const outline = () => {
      raf.call(window, outline); let r = null; if (!box.isConnected && document.body) document.documentElement.append(box);
      try { if (on instanceof Element && on.isConnected) r = on.getBoundingClientRect(); else if (on?.geometry) { const s = topOf(on), l = last.get(s), g = on.geometry; if (l) { if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, c = l.r.domElement.getBoundingClientRect(), xs = [], ys = []; for (let i = 0; i < 8; i++) { const v = on.position.clone().set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(on.matrixWorld).project(l.c); xs.push(c.left + ((v.x + 1) / 2) * c.width); ys.push(c.top + ((1 - v.y) / 2) * c.height); } const x = Math.max(0, c.left, Math.min(...xs)), y = Math.max(0, c.top, Math.min(...ys)); r = { left: x, top: y, width: Math.min(innerWidth, c.right, Math.max(...xs)) - x, height: Math.min(innerHeight, c.bottom, Math.max(...ys)) - y }; } } } catch { r = null; }
      setP.call(box.style, 'display', r && r.width > 0 ? 'block' : 'none', 'important'); if (r) for (const k of ['left', 'top', 'width', 'height']) setP.call(box.style, k, `${r[k]}px`, 'important');
    }; outline();

    // what is under the pointer in a scene, nearest first
    const under = (x, y) => {
      const hits = [];
      for (const s of drawnTo()) {
        const { r, c } = last.get(s), b = r.domElement.getBoundingClientRect(); if (!b.width || x < b.left || x > b.right || y < b.top || y > b.bottom) continue;
        const nx = ((x - b.left) / b.width) * 2 - 1, ny = 1 - ((y - b.top) / b.height) * 2;
        s.traverse((o) => {
          if (!(o.isMesh || o.isPoints || o.isSprite) || !o.geometry?.attributes?.position) return; for (let p = o; p; p = p.parent) if (!p.visible) return;
          const V = (a, d, e) => o.position.clone().set(a, d, e), inv = o.matrixWorld.clone(); if (inv.invert) inv.invert(); else inv.getInverse(o.matrixWorld);
          const A = V(nx, ny, -1).unproject(c), B = V(nx, ny, 1).unproject(c), far = B.clone().sub(A).length(), p = A.clone().applyMatrix4(inv), d = B.clone().applyMatrix4(inv).sub(p), g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
          const q = g.boundingSphere.center.clone().sub(p), t0 = Math.max(0, Math.min(1, q.dot(d) / d.dot(d))), off = p.clone().add(d.clone().multiplyScalar(t0)).sub(g.boundingSphere.center).length(); if (!o.isInstancedMesh && off > g.boundingSphere.radius) return;
          if (!o.isMesh || o.isInstancedMesh) return void hits.push([t0 * far + 1e6, o]);
          const pos = g.attributes.position, ix = g.index, n = Math.min(ix ? ix.count : pos.count, 900000), at3 = (i) => { const j = ix ? ix.getX(i) : i; return [pos.getX(j), pos.getY(j), pos.getZ(j)]; }; let best = 2;
          for (let i = 0; i + 2 < n; i += 3) { const a = at3(i), e = at3(i + 1), f = at3(i + 2), e1 = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], e2 = [f[0] - a[0], f[1] - a[1], f[2] - a[2]], h = [d.y * e2[2] - d.z * e2[1], d.z * e2[0] - d.x * e2[2], d.x * e2[1] - d.y * e2[0]], det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (!det) continue; const w = [p.x - a[0], p.y - a[1], p.z - a[2]], u = (w[0] * h[0] + w[1] * h[1] + w[2] * h[2]) / det; if (u < 0 || u > 1) continue; const z = [w[1] * e1[2] - w[2] * e1[1], w[2] * e1[0] - w[0] * e1[2], w[0] * e1[1] - w[1] * e1[0]], v = (d.x * z[0] + d.y * z[1] + d.z * z[2]) / det; if (v < 0 || u + v > 1) continue; const t = (e2[0] * z[0] + e2[1] * z[1] + e2[2] * z[2]) / det; if (t > 0 && t < best) best = t; }
          if (best <= 1) hits.push([best * far + (g.attributes.position.count <= 6 && mats(o)[0]?.uniforms ? 5e5 : 0), o]);
        });
      }
      return hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]);
    };
    const linkOf = (el) => { const x = el.closest('a[href]'); if (!x) return ''; try { const u = new URL(x.getAttribute('href'), at); return /^https?:$/.test(u.protocol) ? u.href.slice(0, 600) : ''; } catch { return ''; } };
    const path = (el) => { const p = []; for (let x = el; x && x !== document.documentElement; x = x.parentElement) { if (x.id && !/\d{3,}|:/.test(x.id) && document.querySelectorAll(`#${CSS.escape(x.id)}`).length === 1) { p.unshift(`#${CSS.escape(x.id)}`); break; } const t = x.localName, same = x.parentElement ? [...x.parentElement.children].filter((c) => c.localName === t) : [x]; p.unshift(t === 'body' ? 'body' : `${CSS.escape(t)}:nth-of-type(${same.indexOf(x) + 1})`); } return p.join(' > '); };
    const about = (el) => { const c = getComputedStyle(el), l = {}; for (const k of ['color', 'background-color', 'font-size', 'font-weight', 'letter-spacing', 'line-height', 'text-align', 'opacity', 'border-radius', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-bottom', 'width', 'height', 'gap', 'fill', 'font-family', 'border-top-width', 'border-top-color', 'text-transform']) l[k] = c.getPropertyValue(k); const cl = [...el.classList].slice(0, 6), like = cl.length ? `${el.localName}${cl.map((x) => `.${CSS.escape(x)}`).join('')}` : ''; return { s: path(el), like, many: like ? document.querySelectorAll(like).length : 0, tag: el.localName, text: el.textContent.trim().slice(0, 60), l, pic: /url\(/.test(c.backgroundImage), svg: el instanceof SVGElement, link: linkOf(el) }; };

    let picking = '', was = '', turn = 0, lastTone = JSON.stringify([E.tints, E.fonts]);
    addEventListener('message', (e) => {
      if (e.source !== parent || !e.data) return; const m = e.data;
      if (m.choose !== undefined) { picking = m.choose; document.documentElement.style.cursor = picking ? 'crosshair' : ''; }
      if (m.set) { for (const k of ['three', 'look', 'draw', 'tints', 'fonts']) if (m.set[k]) E[k] = m.set[k]; if (m.set.speed !== undefined) setSpeed(m.set.speed); missed.clear(); dress(); fade(); if (m.set.tints || m.set.fonts) { const s = JSON.stringify([E.tints, E.fonts]); if (s !== lastTone) { lastTone = s; tone(true); } } }
      if (m.ask === 'palette') { tone(true); tell({ palette: paletteOf() }); }
      if (m.ask === 'tree') tell({ tree: tree() });
      if (m.see !== undefined) { on = m.see ? get3(m.see) : null; if (m.see) tell({ props: props(m.see), of: m.see }); }
      if (m.up && on instanceof Element && on.parentElement && on.parentElement !== document.documentElement) { on = on.parentElement; tell({ el: about(on) }); }
    });
    const grab = (e) => {
      if (!picking) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.type !== 'click') return;
      if (picking === '3d') { const l = under(e.clientX, e.clientY), sig = l.map((o) => o.uuid).join(); turn = sig === was ? turn + 1 : 0; was = sig; const o = l[turn % (l.length || 1)]; if (o) { on = o; const k = keyOf(o); tell({ got: k, tree: tree() }); tell({ props: props(k), of: k }); } else { const c = flats.find((x) => { const r = x.canvas.getBoundingClientRect(); return x.canvas.isConnected && r.width * r.height > 20000 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; }); if (c) { const k = flatOf.get(c).key; tell({ got: k, tree: tree() }); tell({ props: props(k), of: k }); } else tell({ got: '' }); } } else { const el = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x !== box && x !== document.documentElement); if (el) { on = el; tell({ el: about(el) }); } }
    };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((k) => addEventListener(k, grab, true));
  }

  const plain = (u) => (u.host + u.pathname).replace(/\/index\.html?$/i, '/').replace(/\/$/, '').toLowerCase();
  addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]'); if (!a) return;
    const raw = a.getAttribute('href'); if (/^(mailto|tel):/i.test(raw)) return;
    let u; try { u = new URL(raw, at); } catch { return; }
    if (Object.hasOwn(E.links, u.href.slice(0, 600))) { e.preventDefault(); e.stopImmediatePropagation(); return void tell({ go: u.href }); }
    if (raw.startsWith('#') || (plain(u) === plain(at) && u.hash)) { if (!raw.startsWith('#')) { e.preventDefault(); document.getElementById(u.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }); } return; }
    e.preventDefault(); if (plain(u) === plain(at)) return;
    e.stopImmediatePropagation();
    tell({ go: u.href });
  }, true);
  addEventListener('submit', (e) => e.preventDefault(), true);
  const clear = (el) => /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(el).backgroundColor);
  addEventListener('load', () => { if (!opts.only && clear(document.documentElement) && clear(document.body)) document.documentElement.style.background = '#fff'; tell({ ready: true }); });
  document.addEventListener('DOMContentLoaded', () => { if (Object.keys(pics).length) document.querySelectorAll('img, source, video').forEach((el) => ['src', 'poster'].forEach((k) => { const v = el.getAttribute(k); if (v && pics[v.replace(/^\.\//, '')]) { el.setAttribute(k, base + v.replace(/^\.\//, '')); el.closest('video')?.load(); } })); });
})();
