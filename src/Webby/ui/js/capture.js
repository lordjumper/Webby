// runs inside the import browser (SafeBrowser.cs), never in the editor
globalThis.webbyCapture = (() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), W = () => innerWidth, V = () => innerHeight;
  const cs = (el, part) => getComputedStyle(el, part), text = (el) => (el.innerText ?? el.textContent ?? '').trim();
  const abs = (v) => { try { return new URL(v, document.baseURI).href; } catch { return ''; } }, web = (v) => /^https?:/i.test(v || '');
  const all = (sel, root = document) => { const out = []; const go = (r) => { out.push(...r.querySelectorAll(sel)); r.querySelectorAll('*').forEach((x) => x.shadowRoot && go(x.shadowRoot)); }; go(root); return out; };
  const COOKIES = '#onetrust-consent-sdk, #CybotCookiebotDialog, #CybotCookiebotDialogBodyUnderlay, #usercentrics-root, #didomi-host, .cc-window, .cky-consent-container, .cky-overlay, #cookie-law-info-bar, .osano-cm-window, #truste-consent-track, #iubenda-cs-banner, .termly-styles-root, #hs-eu-cookie-confirmation, #shopify-pc__banner, #qc-cmp2-container';
  const LOADER = /pre-?load|loader|loading|splash|intro|curtain|page-?transition|transition-|cover/i;
  const gone = new Set(), shown = new Set(), hiddenBefore = new Set(), drift = new Map(), panels = new Map(), added = new Map();
  let shots = [], layer = null;

  const fills = (el) => { const r = el.getBoundingClientRect(); return r.width >= W() * 0.9 && r.height >= V() * 0.85 && r.top < V() * 0.1 && r.left < W() * 0.1; };
  // everyday styling classes such as transition-opacity and bg-cover don't make something a loading screen
  const named = (el) => LOADER.test(`${el.id} ${el.getAttribute('class') || ''}`.replace(/\S*(\btransition-(all|colors|opacity|shadow|transform|none|\[)|(object|bg)-cover)\S*/g, ' '));
  const drawn = (el) => el.localName === 'canvas' && (cs(el).pointerEvents === 'none' || (+cs(el).zIndex || 0) < 10);
  // a screen-sized layer with next to nothing in it, sitting on top of real content
  function cover() {
    for (const [x, y] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.8]]) {
      const pile = document.elementsFromPoint(W() * x, V() * y);
      for (let el = pile[0]; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        const s = cs(el); if (s.position !== 'fixed' && s.position !== 'absolute') continue;
        if (!fills(el) || +s.opacity < 0.05) continue;
        if (drawn(el)) continue;
        const words = text(el).length, media = el.querySelector('video, iframe, canvas');
        const rest = text(document.body).length - words, top = (+s.zIndex || 0) >= 10;
        if (rest > 200 && words < 120 && (named(el) || (top && s.position === 'fixed' && !media && words < 60))) return el;
      }
    }
    return null;
  }
  async function settle() {
    const t0 = performance.now(); let last = t0;
    const mo = new MutationObserver(() => { last = performance.now(); }); mo.observe(document, { subtree: true, childList: true });
    let count = 0;
    const busy = () => { const t = text(document.body); return cover() || (t.length < 400 && /\b\d{1,3}\s?%|\bloading\b/i.test(t)); };
    while (performance.now() - t0 < (busy() ? 32000 : 14000)) {
      await sleep(200);
      const n = performance.getEntriesByType('resource').length; if (n !== count) { count = n; last = performance.now(); }
      const age = performance.now() - t0;
      if (age > 2500 && document.readyState === 'complete' && performance.now() - last > 900 && !busy()) break;
      if (age > 7000 && document.readyState !== 'loading' && !busy()) break;
    }
    mo.disconnect();
    try { await Promise.race([document.fonts.ready, sleep(2000)]); } catch { }
    return true;
  }

  const inFlow = (el) => { for (let x = el, i = 0; x && x !== document.body && i < 3; x = x.parentElement, i++) if (/absolute|fixed/.test(cs(x).position)) return false; return true; };
  const matters = (el) => text(el) || el.matches('img, video, picture, svg') || el.querySelector('img, video, svg');
  const faint = () => all('body *').filter((el) => el instanceof HTMLElement && +cs(el).opacity < 0.1 && matters(el) && inFlow(el));
  const scroller = () => { const d = document.scrollingElement; if (d.scrollHeight > V() * 1.3) return d; return all('body *').filter((el) => el.scrollHeight > el.clientHeight * 1.3 && el.clientHeight > V() * 0.7 && el.clientWidth > W() * 0.7 && /auto|scroll/.test(cs(el).overflowY)).sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || d; };
  const shiftOf = (el) => { const t = cs(el).transform; return t && t !== 'none' ? new DOMMatrix(t).e : 0; };

  const drop = (el) => { gone.add(el); el.style.setProperty('display', 'none', 'important'); };
  function cookies() {
    all(COOKIES).forEach(drop);
    for (const el of all('body *')) if (!gone.has(el) && (el.children.length < 60 && /fixed|sticky/.test(cs(el).position)) && /cookie|consent/i.test(`${el.id} ${el.className} ${(el.textContent || '').slice(0, 600)}`) && (el.textContent || '').length < 4000 && !el.querySelector('main, h1, nav')) drop(el);
  }
  // what the page's own scripts move while it scrolls
  const start = new Map(), track = new Map(), moves = new Map(), enters = new Map();
  const pose = (el) => { const s = cs(el), t = s.transform, m = t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix(); return { x: m.e, y: m.f, scale: Math.hypot(m.a, m.b), rotate: (Math.atan2(m.b, m.a) * 180) / Math.PI, opacity: +s.opacity, clip: s.clipPath, flat: m.is2D && Math.abs(m.a * m.c + m.b * m.d) < 0.02 }; };
  const settled = (p) => Math.abs(p.x) < 2 && Math.abs(p.y) < 2 && Math.abs(p.scale - 1) < 0.02 && Math.abs(p.rotate) < 1 && p.opacity > 0.9;
  function sample(set) {
    for (const el of set) {
      if (!el.isConnected || el.offsetHeight < 8 || track.size > 600) continue;
      const p = pose(el), r = el.getBoundingClientRect(), at = (V() - (r.top - p.y)) / (V() + el.offsetHeight);
      if (at < -0.05 || at > 1.05) continue;
      if (!track.has(el)) track.set(el, []); track.get(el).push({ at, ...p });
    }
  }
  function linked(list, k) {
    const v = list.map((s) => s[k]), range = Math.max(...v) - Math.min(...v); if (range < { x: 24, y: 24, rotate: 4, scale: 0.05, opacity: 0.3 }[k]) return null;
    const n = v.length, ma = list.reduce((a, s) => a + s.at, 0) / n, mv = v.reduce((a, b) => a + b, 0) / n; let sxy = 0, sxx = 0, syy = 0;
    list.forEach((s, i) => { sxy += (s.at - ma) * (v[i] - mv); sxx += (s.at - ma) ** 2; syy += (v[i] - mv) ** 2; });
    if (!sxx || new Set(v.map((x) => x.toFixed(2))).size < 4 || Math.abs(sxy / Math.sqrt(sxx * syy)) < 0.93) return null;
    const slope = sxy / sxx, at = (p) => +(mv + slope * (p - ma)).toFixed(k === 'scale' || k === 'opacity' ? 2 : 0), far = k === 'x' ? 1200 : k === 'y' ? 600 : 360;
    const out = [at(0), at(1)]; return Math.max(...out.map(Math.abs)) > far ? null : k === 'opacity' ? out.map((x) => Math.min(1, Math.max(0, x))) : out;
  }
  function kindOf(p) { return p.clip !== 'none' && p.opacity > 0.5 ? 'wipe-up' : Math.abs(p.x) > 8 && Math.abs(p.x) > Math.abs(p.y) ? (p.x > 0 ? 'fade-left' : 'fade-right') : p.y > 4 ? 'fade-up' : p.y < -4 ? 'fade-down' : p.scale < 0.97 ? 'zoom-in' : p.scale > 1.03 ? 'zoom-out' : 'fade'; }
  function readMoves() {
    for (const [el, list] of track) {
      if (list.length < 4 || drift.has(el) || !list.every((p) => p.flat)) continue;
      const o = {}; for (const k of ['y', 'x', 'rotate', 'scale', 'opacity']) { const r = linked(list, k); if (r) o[k] = r; }
      if (Object.keys(o).length && el.getBoundingClientRect().width < W() * 3) moves.set(el, o);
    }
    for (const [el, p] of start) if (el.isConnected && !moves.has(el) && !settled(p) && settled(pose(el))) enters.set(el, kindOf(p));
  }

  async function prepare() {
    cookies();
    for (let i = 0; i < 4; i++) { const c = cover(); if (!c) break; gone.add(c); c.style.setProperty('display', 'none', 'important'); }
    for (const el of all('body *')) if (cs(el).position === 'fixed' && !drawn(el) && named(el) && el.offsetWidth >= W() * 0.9 && el.offsetHeight >= V() * 0.85 && text(el).length < 120 && !el.querySelector('nav, h1, form')) { gone.add(el); el.style.setProperty('display', 'none', 'important'); }
    all('img[loading=lazy], iframe[loading=lazy]').forEach((x) => { x.loading = 'eager'; });

    const rows = all('body *').filter((el) => el.childElementCount > 1 && el.scrollWidth > (el.parentElement?.clientWidth || 0) * 1.1 && cs(el).transform !== 'none').slice(0, 60), was = rows.map(shiftOf), at = performance.now();
    if (rows.length) { await sleep(500); const dt = (performance.now() - at) / 1000; rows.forEach((el, i) => { const v = (shiftOf(el) - was[i]) / dt; if (Math.abs(v) > 8 && Math.abs(v) < 600 && !el.getAnimations().length) drift.set(el, Math.round(v)); }); }

    faint().forEach((el) => hiddenBefore.add(el));
    const styled = new Set(), spy = new MutationObserver((list) => list.forEach((m) => { if (m.target instanceof HTMLElement && !gone.has(m.target)) styled.add(m.target); }));
    all('body *').filter((el) => el instanceof HTMLElement && el.offsetHeight > 8).slice(0, 6000).forEach((el) => { const r = el.getBoundingClientRect(); if (r.top > V() * 0.85) { const p = pose(el); if (!settled(p) && (p.opacity < 0.1 || /transform|translate|opacity|clip-path/.test(el.getAttribute('style') || ''))) start.set(el, p); } });
    spy.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style'] });
    const s = scroller(); let y = 0;
    const step = Math.max(V() * 0.18, Math.min(s.scrollHeight, V() * 60) / 130);
    for (let i = 0; i < 135 && y < s.scrollHeight - V(); i++) { y += step; s.scrollTo({ top: y, behavior: 'instant' }); await sleep(65); hiddenBefore.forEach((el) => { if (+cs(el).opacity > 0.6) shown.add(el); }); sample(styled); if (i % 5 === 0) look(); }
    spy.disconnect(); readMoves();
    // back up in steps: menus that change colour on the way down need to change back
    for (let i = 14; i >= 0; i--) { s.scrollTo({ top: (y * i * i) / 196, behavior: 'instant' }); await sleep(60); }
    dispatchEvent(new Event('scroll')); await sleep(900);

    await openPanels(); layer = layerOf();
    shots = [...all('canvas'), ...all('video')].filter((el) => {
      const r = el.getBoundingClientRect(); if (r.width < 60 || r.height < 60 || cs(el).visibility === 'hidden' || !el.checkVisibility?.()) return false;
      if (el.localName === 'video') return !web(el.currentSrc || el.src || '') && !web(abs(el.dataset.src || '')) && el.readyState > 1;
      return !twin(el);
    });
    return shots.map((_, i) => i);
  }
  // the biggest drawing the page keeps repainting
  function layerOf() {
    const c = all('canvas').map((x) => [x, x.getBoundingClientRect()]).filter(([x, r]) => x.width * x.height > 40000 && r.width > W() * 0.4 && r.height > V() * 0.3 && !gone.has(x) && cs(x).display !== 'none' && !twin(x)).sort((a, b) => b[1].width * b[1].height - a[1].width * a[1].height)[0]; if (!c) return null;
    const [x, r] = c; let fixed = false, z = 0; for (let p = x; p && p !== document.body; p = p.parentElement) { const s = cs(p); if (s.position === 'fixed') fixed = true; if (s.zIndex !== 'auto') z = +s.zIndex; }
    let flat = false; try { flat = !!x.getContext('2d'); } catch { }
    return { el: x, back: fixed && r.width > W() * 0.9 && r.height > V() * 0.8, z, h: Math.round(r.height), flat };
  }
  // sites that paint a video or picture onto a canvas usually keep the original underneath
  function twin(canvas) {
    const c = canvas.getBoundingClientRect();
    return all('video, img').find((m) => { const r = m.getBoundingClientRect(); return web(m.currentSrc || m.src || abs(m.dataset.src || '')) && r.width > 40 && Math.abs(r.left - c.left) < 12 && Math.abs(r.top - c.top) < 12 && Math.abs(r.width - c.width) < 24 && Math.abs(r.height - c.height) < 24; });
  }

  // accordions often create their text only when opened
  async function openPanels() {
    const from = location.href;
    for (const b of all('button[aria-expanded="false"][aria-controls], [role=button][aria-expanded="false"][aria-controls]').filter((x) => !x.closest('form, nav, header, [role=menubar]') && !x.getAttribute('aria-haspopup')).slice(0, 24)) {
      const id = b.getAttribute('aria-controls'), had = document.getElementById(id);
      if (had && had.textContent.trim()) continue;
      try {
        b.click(); await sleep(350); if (location.href !== from) return;
        const p = document.getElementById(id);
        if (p && p.textContent.trim()) { let box = b; for (let i = 0; i < 4 && box && !box.contains(p); i++) box = box.parentElement; if (box?.contains(p)) { const into = p.parentElement; panels.set(b, id); added.set(into, [...(added.get(into) || []), [id, null, p]]); added.get(into).at(-1)[1] = write(p, { panel: true }); } }
        b.click(); await sleep(120);
      } catch { }
    }
  }

  // on some sites the page stays put and scrolling only swaps what it shows, so one look from the top misses most of it
  const seenText = new Map(); let looks = 0, scenes = [], byWheel = false, turned = 0;
  const pinned = (el) => { for (let x = el; x && x !== document.body; x = x.parentElement) { const p = cs(x).position; if (p === 'fixed' || (p === 'sticky' && x.parentElement?.offsetHeight > V() * 1.8)) return true; } return false; };
  const glimpse = () => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), out = new Map();
    for (let n; (n = w.nextNode());) { const t = n.data.trim(), p = n.parentElement; if (t.length < 3 || !p || SKIP.has(p.localName) || out.has(t)) continue; const r = p.getBoundingClientRect(); if (r.width > 1 && r.bottom > 0 && r.top < V() && r.right > 0 && r.left < W() && p.checkVisibility({ opacityProperty: true, visibilityProperty: true })) out.set(t, p); }
    return out;
  };
  const look = () => { looks++; for (const [t, p] of glimpse()) { const s = seenText.get(t) || { n: 0, pin: pinned(p) }; s.n++; seenText.set(t, s); } };
  const wheel = async (by) => { const step = Math.abs(by) > 1200 ? 240 : 120; for (let left = Math.abs(by); left > 0; left -= step) { (document.elementFromPoint(W() / 2, V() / 2) || document.body).dispatchEvent(new WheelEvent('wheel', { deltaY: Math.sign(by) * Math.min(step, left), bubbles: true, cancelable: true, composed: true, clientX: W() / 2, clientY: V() / 2 })); await sleep(35); } turned += by; };
  const goTo = async (y) => { if (byWheel) return wheel(y - turned); const s = scroller(), from = s.scrollTop; for (let k = 1; k <= 6; k++) { s.scrollTo({ top: from + ((y - from) * k) / 6, behavior: 'instant' }); await sleep(60); } };
  async function staged() {
    const s = scroller();
    if (s.scrollHeight > V() * 1.3) {
      if (s.scrollHeight < V() * 2) return false;
      const some = [...seenText].filter(([, v]) => v.n < looks * 0.7), size = (l) => l.reduce((n, [t]) => n + t.length, 0), fixed = some.filter(([, v]) => v.pin);
      return fixed.length > 2 && size(fixed) > 80 && size(fixed) > size(some) * 0.6;
    }
    if (!all('canvas').some(fills) && ![document.body, document.documentElement].some((x) => /hidden|clip/.test(cs(x).overflowY))) return false;
    const before = glimpse(); byWheel = true;
    for (let i = 0; i < 8; i++) { await wheel(480); await sleep(550); const now = [...glimpse().keys()].filter((t) => !before.has(t)); if (now.length > 1 && now.join('').length > 24) return true; }
    await wheel(-turned); byWheel = false; await sleep(600); return false;
  }
  const tint = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); return m ? (m[1].split(/[,/]/).length > 3 ? +m[1].split(/[,/]/)[3] : 1) : /transparent/.test(c) ? 0 : 1; };
  // rolling text keeps two to four copies of every letter
  const unroll = (el, t) => {
    for (const raw of [el.textContent.replace(/[\n\t]/g, ''), t.replace(/\s/g, '')]) for (const k of [4, 3, 2]) { if (raw.length < k * 3 || raw.length % k) continue; let out = ''; for (let i = 0; i < raw.length; i += k) { const g = raw.slice(i, i + k); if ([...g].some((c) => c !== g[0])) { out = ''; break; } out += g[0]; } if (out.trim().length > 2) return out.replace(/\s+/g, ' ').trim(); }
    return t;
  };
  function bits() {
    const out = [], seen = new Set();
    const go = (el, faded, linked) => {
      if (!(el instanceof Element) || SKIP.has(el.localName) || gone.has(el) || el.localName === 'canvas') return;
      const s = cs(el), on = faded * +s.opacity; if (s.display === 'none' || on < 0.35) return;
      const r = el.getBoundingClientRect(), mid = [r.left + r.width / 2, r.top + r.height / 2], inside = r.width > 1 && r.height > 1 && mid[0] > 0 && mid[0] < W() && mid[1] > 0 && mid[1] < V(), seenNow = inside && s.visibility !== 'hidden', t = el.localName;
      const scale = el.offsetHeight ? r.height / el.offsetHeight : 1, link = t === 'a' && el.href ? el.href : t === 'button' || el.getAttribute('role') === 'button' ? '#' : linked;
      const add = (kind, x = {}) => { const key = `${kind}|${x.text || x.src || ''}|${Math.round(r.left / 12)}|${Math.round(r.top / 12)}`; if (!seen.has(key)) { seen.add(key); out.push({ kind, el, key, link, on, scale, r: { x: r.left, y: r.top, w: r.width, h: r.height }, tag: t, css: { ...['color', 'fontFamily', 'fontWeight', 'fontStyle', 'textAlign', 'textTransform', 'textShadow', 'backgroundColor', 'borderRadius'].reduce((o, k) => ({ ...o, [k]: s[k] }), {}), size: parseFloat(s.fontSize) * scale, line: parseFloat(s.lineHeight) / parseFloat(s.fontSize) || 1.3, gap: (parseFloat(s.letterSpacing) || 0) * scale, border: parseFloat(s.borderTopWidth) && tint(s.borderTopColor) > 0.05 ? `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}` : '' }, ...x }); } };
      if (t === 'svg') { if (seenNow && r.width > 6) add('svg', { html: drawing(el) }); return; }
      if (t === 'img') { const src = source(el); if (seenNow && src) add('img', { src, alt: el.alt }); return; }
      if (t === 'input' || t === 'textarea') { if (seenNow && !/hidden|submit|checkbox|radio/.test(el.type)) add('input', { hint: el.placeholder, type: el.type }); return; }
      if (seenNow && (tint(s.backgroundColor) > 0.05 || (parseFloat(s.borderTopWidth) && tint(s.borderTopColor) > 0.05)) && r.width < W() * 0.9 && el.textContent.trim()) add('box');
      const lone = (el.childElementCount > 1 && el.textContent.length < 240 && !el.querySelector('img, input, video, canvas')) ? unroll(el, el.textContent) : '', rolled = lone && lone !== el.textContent ? lone : null;
      const flat = rolled ?? splitText(el), plain = flat ?? ([...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && [...el.querySelectorAll('*')].every((x) => x.localName === 'br' || (cs(x).display === 'inline' && x.localName !== 'a')) ? (el.innerText || '').trim() : null);
      if (plain !== null) { if (seenNow && plain) add('text', { text: plain }); return; }
      for (const n of el.childNodes) if (n.nodeType === 1) go(n, on, link); else if (n.nodeType === 3 && n.data.trim() && seenNow) { const g = document.createRange(); g.selectNodeContents(n); const q = g.getBoundingClientRect(); if (q.width > 1) out.push({ ...(add('text', { text: n.data.trim() }), out.at(-1)), r: { x: q.left, y: q.top, w: q.width, h: q.height } }), out.splice(-2, 1); }
      if (el.shadowRoot) [...el.shadowRoot.children].forEach((x) => go(x, on, link));
    };
    [...document.body.children].forEach((x) => go(x, 1, ''));
    return out;
  }
  // text lying under someone else's card
  const hiddenText = (list) => list.filter((b, i) => b.kind === 'text' && list.slice(i + 1).some((c) => c.kind === 'box' && !c.el.contains(b.el) && b.r.x + b.r.w / 2 > c.r.x && b.r.x + b.r.w / 2 < c.r.x + c.r.w && b.r.y + b.r.h / 2 > c.r.y && b.r.y + b.r.h / 2 < c.r.y + c.r.h)).length;
  // words placed one by one on the same line become one piece of text
  const joined = (list) => list.reduce((out, b) => {
    const p = out.at(-1), size = b.css.size;
    if (p && p.kind === 'text' && b.kind === 'text' && p.link === b.link && p.css.color === b.css.color && Math.abs(p.css.size - size) < 1 && Math.abs(p.r.y - b.r.y) < size * 0.25 && b.r.x - p.r.x - p.r.w > -size * 0.2 && b.r.x - p.r.x - p.r.w < size * 0.6 && !/\n/.test(p.text + b.text)) { p.text = `${p.text} ${b.text}`; p.r.w = b.r.x + b.r.w - p.r.x; p.key += b.key; } else out.push(b);
    return out;
  }, []);
  // cards caught on top of each other are laid out in rows, all at one size
  function spread(q) {
    const list = q.bits, cards = list.filter((b) => b.kind === 'box' && !list.some((o) => o !== b && o.kind === 'box' && o.el.contains(b.el)) && list.some((t) => t.kind === 'text' && b.el.contains(t.el)) && b.r.w > 60 && b.r.h > 60);
    if (cards.length < 3 || hiddenText(list) < 2) return;
    const big = cards.reduce((a, b) => (b.scale > a.scale ? b : a)).scale, cell = (b) => ({ w: (b.r.w * big) / b.scale, h: (b.r.h * big) / b.scale });
    const w = Math.max(...cards.map((b) => cell(b).w)), h = Math.max(...cards.map((b) => cell(b).h)), gap = 28, across = Math.max(1, Math.min(cards.length === 4 ? 2 : 3, Math.floor((W() * 0.9 + gap) / (w + gap)))), rows = Math.ceil(cards.length / across);
    const high = rows * (h + gap) - gap + 200; q.tall = Math.max(1, high / V());
    cards.forEach((card, i) => {
      const { x, y } = card.r, k = big / card.scale, row = Math.floor(i / across), here = Math.min(across, cards.length - row * across), X = (W() - here * (w + gap) + gap) / 2 + (i % across) * (w + gap), Y = 100 + row * (h + gap);
      list.filter((b) => card.el.contains(b.el)).forEach((b) => { b.r = { x: X + (b.r.x - x) * k, y: Y + (b.r.y - y) * k, w: b.r.w * k, h: b.r.h * k }; b.css.size *= k; b.css.gap *= k; b.on = 1; });
    });
  }
  async function plan() {
    if (!(await staged())) return 0;
    if (byWheel) { await wheel(-turned * 1.2); turned = 0; await sleep(1200); }
    const s = scroller(), end = byWheel ? 32 * 420 : s.scrollHeight - V(), n = byWheel ? 32 : Math.min(32, Math.max(12, Math.round(end / V()) * 3)), stops = [];
    for (let i = 0; i <= n; i++) { const y = (end * i) / n; if (byWheel) await wheel(y - turned); else s.scrollTo({ top: y, behavior: 'instant' }); await sleep(420); const now = bits(); stops.push({ y, under: hiddenText(now), words: new Set(now.filter((b) => b.kind === 'text').map((b) => b.text)) }); }
    const alike = (a, b) => { const both = [...a].filter((x) => b.has(x)).length, any = new Set([...a, ...b]).size; return any ? both / any : 1; };
    if (byWheel) { await wheel(-turned * 1.2); turned = 0; await sleep(1200); }
    const groups = []; for (const p of stops) { const g = groups.at(-1); if (g && alike(g.at(-1).words, p.words) >= 0.5) g.push(p); else groups.push([p]); }
    const best = groups.map((g) => { const most = Math.max(...g.map((p) => p.words.size)), top = g.filter((p) => p.words.size === most), least = Math.min(...top.map((p) => p.under)), full = top.filter((p) => p.under === least); return full[Math.floor(full.length / 2)]; });
    best[0] = stops[0];
    const within = (p, q) => !!q && [...p.words].every((w) => q.words.has(w));
    scenes = best.filter((p, i) => i === 0 || (p.words.size && !within(p, best[i - 1]) && !within(p, best[i + 1]))).slice(0, 14).map((p, n) => ({ y: p.y, n }));
    return scenes.length;
  }
  async function scene(i) {
    const it = scenes[i]; quiet.remove(); await goTo(it.y);
    await sleep(1700); it.bits = bits(); spread(it); it.bits = joined(it.bits).map(({ el, ...b }) => b);
    all('canvas').forEach((c) => c.setAttribute('data-imp-only', ''));
    quiet.textContent = '*, *::before, *::after { visibility: hidden !important; } [data-imp-only] { visibility: visible !important; }';
    document.head.append(quiet); await sleep(200);
    setTimeout(() => { quiet.remove(); all('[data-imp-only]').forEach((c) => c.removeAttribute('data-imp-only')); }, 1500);
    return { x: 0, y: 0, w: W(), h: V() };
  }
  function writeScenes() {
    const css = [], n2 = (v) => Math.round(v * 100) / 100, same = (b) => `${b.kind}|${b.text || b.src || b.html?.length || ''}|${Math.round(b.r.y / 40)}`;
    // a menu that stays put belongs in the first scene that shows it
    const count = new Map(); scenes.forEach((q) => new Set(q.bits.map(same)).forEach((k) => count.set(k, (count.get(k) || 0) + 1)));
    const met = new Set(), stays = (b) => count.get(same(b)) > Math.max(2, scenes.length * 0.5);
    scenes.forEach((q) => { const kept = q.bits.filter((b) => !(stays(b) && met.has(same(b)))); q.bits.forEach((b) => met.add(same(b))); q.bits = kept; });
    const first = scenes[0]; scenes = scenes.filter((q) => q === first || q.bits.some((b) => b.kind === 'text' && !stays(b)));
    const html = scenes.map((q, i) => {
      const inner = q.bits.map((b, j) => {
        const c = `imp-s${i}-${j}`, { r } = b, k = b.css, room = b.kind === 'text' ? 6 : 0, side = k.textAlign === 'center' ? room / 2 : /right|end/.test(k.textAlign) ? room : 0;
        const st = { position: 'absolute', left: `${n2(((r.x - side) / W()) * 100)}%`, top: `${n2((r.y / V() / (q.tall || 1)) * 100)}%`, width: `${n2(r.w + room)}px`, margin: '0', opacity: b.on < 0.95 ? n2(b.on) : '' };
        if (b.kind !== 'text') st.height = `${n2(r.h)}px`;
        if (b.kind === 'text' || b.kind === 'input') Object.assign(st, { color: k.color, 'font-family': k.fontFamily, 'font-size': `${n2(k.size)}px`, 'font-weight': k.fontWeight, 'font-style': k.fontStyle, 'line-height': n2(k.line), 'letter-spacing': k.gap ? `${n2(k.gap)}px` : '', 'text-align': k.textAlign, 'text-transform': k.textTransform, 'text-shadow': k.textShadow === 'none' ? '' : k.textShadow, 'text-decoration': 'none', 'white-space': b.kind === 'text' && r.h < k.size * k.line * 1.5 ? 'nowrap' : '' });
        if (b.kind === 'box' || b.kind === 'input') Object.assign(st, { 'background-color': k.backgroundColor, border: k.border, 'border-radius': k.borderRadius });
        css.push(`.${c}{${Object.entries(st).filter(([, v]) => v !== '').map(([p, v]) => `${p}:${v}`).join(';')}}`);
        css.push(`@media (max-width:767px){.${c}{${b.kind === 'box' ? 'display:none' : `position:relative;left:0;top:0;${b.kind === 'text' ? `width:auto;white-space:normal;font-size:${n2(Math.min(40, Math.max(15, k.size)))}px` : b.kind === 'input' ? 'width:100%' : 'max-width:100%'}`}}}`);
        if (b.kind === 'svg') return `<div class="${c}">${b.html}</div>`;
        if (b.kind === 'img') return `<img class="${c}" src="${E(b.src)}" alt="${E(b.alt || '')}">`;
        if (b.kind === 'input') return `<input class="${c}" type="${E(b.type)}" placeholder="${E(b.hint || '')}">`;
        if (b.kind === 'box') return `<div class="${c}"></div>`;
        const to = i > 0 ? -1 : b.link === '#' || (b.link && b.link.replace(/#.*/, '') === location.href.replace(/#.*/, '')) ? scenes.findIndex((o, z) => z > i && o.bits.some((x) => x.kind === 'text' && x.text.toLowerCase() === b.text.toLowerCase())) : -1, href = to > 0 ? `#imp-scene-${to}` : web(b.link) || /^(mailto|tel):/.test(b.link) ? b.link : '';
        const tag = href ? 'a' : /^h[1-6]$/.test(b.tag) ? b.tag : 'p';
        return `<${tag} class="${c}"${href ? ` href="${E(href)}"` : ''}${i ? ' data-imp-reveal="fade"' : ''}>${E(b.text).replace(/\n+/g, '<br>')}</${tag}>`;
      }).join('');
      css.push(`.imp-scene-${i}{position:relative;min-height:${q.tall ? `${Math.round(q.tall * V())}px` : '100vh'};overflow:hidden;${pics[`s${q.n}`] ? `background:url("${pics[`s${q.n}`]}") center/cover no-repeat` : ''}}@media (max-width:767px){.imp-scene-${i}{display:flex;flex-direction:column;justify-content:center;gap:16px;padding:72px 24px}}`);
      const title = (q.bits.find((b) => /^h[1-6]$/.test(b.tag) && b.text) || q.bits.find((b) => b.text?.length > 3 && !stays(b)))?.text.replace(/\s+/g, ' ');
      return `<section aria-label="${E((i ? title : '') || (i ? `Scene ${i + 1}` : 'Opening')).slice(0, 40)}" class="imp-scene-${i}" id="imp-scene-${i}">${inner}</section>`;
    }).join('');
    return { html, css: css.join('\n') };
  }

  const quiet = document.createElement('style');
  async function frame(n) {
    const el = shots[n]; if (!el?.isConnected) return null;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    document.querySelectorAll('[data-imp-only]').forEach((x) => x.removeAttribute('data-imp-only'));
    el.setAttribute('data-imp-only', '');
    quiet.textContent = 'html, body { background: transparent !important; } *, *::before, *::after { visibility: hidden !important; } [data-imp-only] { visibility: visible !important; }';
    document.head.append(quiet); await sleep(250);
    const r = el.getBoundingClientRect(), x = Math.max(0, r.left), y = Math.max(0, r.top), w = Math.min(W(), r.right) - x, h = Math.min(V(), r.bottom) - y;
    setTimeout(() => { quiet.remove(); el.removeAttribute('data-imp-only'); }, 1500);
    return w > 20 && h > 20 ? { x, y, w, h } : null;
  }

  // ---------- writing the page out ----------
  const VOID = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'source', 'track', 'wbr']);
  const SKIP = new Set(['script', 'noscript', 'template', 'style', 'link', 'meta', 'title', 'base', 'object', 'embed', 'applet', 'source', 'track', 'portal']);
  const DROP = /^(on|integrity$|nonce$|srcset$|sizes$|imagesrcset$|data-imp|srcdoc$|autofocus$|ping$)/i;
  const E = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const SLIDERS = '.swiper-initialized, .swiper-container-initialized, .swiper, .slick-slider, .splide, .glide, .flickity-enabled, .owl-carousel, .embla, [data-embla-carousel], .keen-slider';
  const TRACKS = '.swiper-wrapper, .slick-track, .splide__list, .glide__slides, .flickity-slider, .owl-stage, .embla__container';
  const CLONES = '.swiper-slide-duplicate, .slick-cloned, .splide__slide--clone, .glide__slide--clone, .owl-item.cloned';
  const DEAD = '.swiper-button-prev, .swiper-button-next, .swiper-pagination, .swiper-scrollbar, .swiper-notification, .slick-arrow, .slick-dots, .splide__arrows, .splide__pagination, .glide__arrows, .glide__bullets, .flickity-button, .flickity-page-dots, .owl-nav, .owl-dots';
  const CURSOR = /(^|[\s_-])(custom-?)?cursor([\s_-]|$)/i;
  const data = {}; let datas = 0, pics = {}, roots = new Map(), sprites = new Map(), found = {};

  const keep = (v) => { const k = `d${++datas}`; data[k] = v; return `https://capture.invalid/${k}`; };
  const source = (img) => {
    const lazy = ['data-src', 'data-lazy-src', 'data-original', 'data-lazy', 'data-image'].map((k) => img.getAttribute(k)).find(Boolean), now = img.currentSrc || img.src || '', tiny = !now || (/^data:/.test(now) && (img.naturalWidth <= 20 || now.length < 400)) || img.naturalWidth === 1;
    if (tiny && lazy) return abs(lazy);
    if (/^data:image\//.test(now)) return keep(now);
    if (/^blob:/.test(now)) { try { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); return keep(c.toDataURL('image/webp', 0.9)); } catch { return ''; } }
    return now;
  };
  // text cut into letters for an animation goes back to being text
  function splitText(el) {
    if (el.childElementCount < 4 || el.childElementCount > 400 || el.querySelector('img, svg, a, button, br, video, input')) return null;
    const leaves = [...el.querySelectorAll('*')].filter((x) => !x.childElementCount && x.textContent), whole = el.textContent;
    if (leaves.length < 4 || whole.length > 1500) return null;
    const letters = leaves.filter((x) => x.textContent.trim().length <= 1).length / leaves.length > 0.8;
    const wordy = !letters && leaves.every((x) => x.textContent.trim().length && !/\s/.test(x.textContent.trim())) && leaves.every((x) => /inline-block/.test(cs(x).display) || /(^|[\s_-])(word|char|letter)/i.test(x.className));
    if (!letters && !wordy) return null;
    if (el.getAttribute('aria-label')?.trim()) return el.getAttribute('aria-label').trim();
    let out = '', right = null, top = null;
    for (const x of leaves) { const r = x.getBoundingClientRect(), size = parseFloat(cs(x).fontSize) || 16; if (out && !/\s$/.test(out) && (wordy || (top !== null && Math.abs(r.top - top) > size * 0.6) || (right !== null && r.left - right > size * 0.14))) out += ' '; out += x.textContent; right = r.right; top = r.top; }
    return out.replace(/\s+/g, ' ').trim();
  }
  // words that take turns in one spot: only the one showing should stay visible
  const covered = (el) => {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height || !el.parentElement) return false;
    const list = [...el.parentElement.children].filter((x) => { const b = (x.offsetHeight === 0 && x.firstElementChild ? x.firstElementChild : x).getBoundingClientRect(), w = Math.min(r.right, b.right) - Math.max(r.left, b.left), h = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top); return w > 0 && h > 0 && w * h > 0.4 * Math.min(r.width * r.height, b.width * b.height) && x.textContent.trim(); });
    if (list.length < 2) return false;
    return (list.find((x) => +cs(x).opacity > 0.5 && cs(x).visibility !== 'hidden') || list[0]) !== el;
  };
  // short phrases stacked in one spot swap over; keep the one that shows most
  const swaps = (el, s) => {
    if (s.position !== 'absolute' || !el.parentElement) return null;
    const short = (x) => { const n = x.textContent.trim().length; return n > 0 && n < 90 && !x.querySelector('img, video, svg, a, button, input') && !x.matches('a, button'); };
    if (!short(el)) return null;
    const p = el.parentElement, alone = p.childElementCount === 1 && p.offsetHeight < 2 && p.parentElement;
    const r = el.getBoundingClientRect(), list = (alone ? [...p.parentElement.children].filter((x) => x.childElementCount === 1).map((x) => x.firstElementChild) : [...p.children]).filter((x) => { const b = x.getBoundingClientRect(); return x.localName === el.localName && cs(x).position === 'absolute' && short(x) && Math.abs(b.left - r.left) < 6 && Math.abs(b.top - r.top) < 6; });
    if (list.length < 2) return null;
    const shows = (x) => { const all = [...x.querySelectorAll('*')].filter((y) => !y.childElementCount), on = +cs(x).opacity; return all.length ? (on * all.filter((y) => { const a = y.getBoundingClientRect(), b = y.parentElement.getBoundingClientRect(); return +cs(y).opacity > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > a.height * 0.5; }).length) / all.length : on; };
    return list.reduce((best, x) => (shows(x) > shows(best) ? x : best));
  };
  function hidden(el, s) {
    if (el.localName === 'svg' || !(el instanceof HTMLElement) || covered(el)) return false;
    if (+s.opacity < 0.1 || (s.visibility === 'hidden' && cs(el.parentElement).visibility !== 'hidden')) return matters(el) && inFlow(el) && !el.closest('nav, [role=menu], [aria-hidden=true][class*=menu i], [class*=dropdown i]');
    const p = el.parentElement;
    if (s.transform !== 'none' && p && /hidden|clip/.test(cs(p).overflowY) && el.textContent.trim() && !/absolute|fixed/.test(s.position)) { const a = el.getBoundingClientRect(), b = p.getBoundingClientRect(); return b.height > 4 && b.height < 260 && (a.top >= b.bottom - 2 || a.bottom <= b.top + 2); }
    return s.clipPath !== 'none' && /clip-path/.test(el.getAttribute('style') || '') && el.textContent.trim() && inFlow(el);
  }
  const target = (b) => {
    const id = b.getAttribute('aria-controls'), sel = b.getAttribute('data-bs-target') || b.getAttribute('data-target') || (b.matches('[data-bs-toggle][href^="#"], [data-toggle][href^="#"]') ? b.getAttribute('href') : '');
    let t = id && document.getElementById(id.split(' ')[0]); if (!t && /^[#.][\w-]+$/.test(sel || '')) t = document.querySelector(sel);
    if (!t && b.matches('.w-nav-button')) t = b.closest('.w-nav')?.querySelector('.w-nav-menu');
    if (!t && b.matches('.w-dropdown-toggle')) t = b.parentElement.querySelector('.w-dropdown-list');
    if (!t && b.hasAttribute('aria-expanded') && !b.closest('nav')) { const h = b.parentElement, n = b.nextElementSibling || (/^H[1-6]$/.test(h?.tagName || '') ? h.nextElementSibling : null); if (n && n.textContent.trim() && !n.matches('button, a')) t = n; }
    return t && !t.contains(b) && t !== document.body ? t : null;
  };

  function write(node, how = {}) {
    if (node.nodeType === 3) return E(node.data);
    if (node.nodeType !== 1) return '';
    const el = node, t = el.localName;
    if (SKIP.has(t) || gone.has(el) || el === quiet) return '';
    if (t === 'svg') return drawing(el);
    if (t === 'slot') { const got = el.assignedNodes({ flatten: true }); return (got.length ? got : [...el.childNodes]).map((x) => write(x, how)).join(''); }
    // pinned sections sit in a tall spacer that only makes sense with their script
    if (el.matches('.pin-spacer') && el.childElementCount === 1) { const c = el.firstElementChild; ['position', 'transform', 'translate', 'top', 'left', 'right', 'bottom', 'inset', 'width', 'max-width', 'height', 'max-height', 'margin', 'padding'].forEach((k) => c.style.removeProperty(k)); return write(c, how); }
    if (el.matches(CLONES) || (how.slider && el.matches(DEAD))) return '';
    const s = cs(el), a = {};
    if (s.position === 'fixed' && s.pointerEvents === 'none' && CURSOR.test(`${el.id} ${el.getAttribute('class') || ''}`)) { const r = el.getBoundingClientRect(); found.cursor ||= { size: Math.round(Math.max(r.width, 10)), color: s.backgroundColor }; return ''; }
    for (const x of el.attributes) if (!DROP.test(x.name)) a[x.name] = x.value;
    if (how.scope) a['data-imp-s'] = how.scope;
    const st = el.style, plainStyle = (...drop) => { const c = document.createElement('i'); c.setAttribute('style', el.getAttribute('style') || ''); drop.forEach((k) => c.style.removeProperty(k)); a.style = c.getAttribute('style') || ''; };
    if (how.panel) a['data-imp-shut'] = '';
    // percent heights hang off html and body, which don't come along
    if (el.parentElement === document.body && s.position !== 'fixed' && Math.abs(el.offsetHeight - V()) < 3) a.style = `${a.style || ''};${el.scrollHeight > V() + 4 ? 'min-height' : 'height'}:100vh`;
    if (how.panel) plainStyle('height', 'max-height', 'overflow', 'display', 'opacity', 'visibility', '--radix-accordion-content-height');

    if (t === 'canvas') {
      if (layer?.el === el && scenes.length < 3) return `<img${attrs({ ...a, width: undefined, height: undefined, src: 'https://capture.invalid/layer', alt: '' })}>`;
      const pic = pics[shots.indexOf(el)]; if (!pic) return '';
      const r = el.getBoundingClientRect(); delete a.width; delete a.height;
      return `<img${attrs({ ...a, src: pic, alt: el.getAttribute('aria-label') || '', style: `${a.style || ''};object-fit:cover;${s.position === 'static' || !/%/.test(st.width) ? `width:${r.width >= W() * 0.98 ? '100%' : `${Math.round(r.width)}px`};height:${r.height >= V() * 0.98 && r.height <= V() * 1.02 ? '100vh' : `${Math.round(r.height)}px`}` : ''}` })}>`;
    }
    if (t === 'img') { a.src = source(el); if (!a.src) return ''; a.alt = el.alt; }
    if (t === 'video') {
      const src = el.currentSrc || el.src || abs(el.dataset.src || el.querySelector('source')?.dataset.src || el.querySelector('source')?.src || ''), pic = pics[shots.indexOf(el)];
      if (!web(src) || /\.m3u8|\.mpd/i.test(src)) { if (!pic) { if (!el.poster) return ''; } return `<img${attrs({ ...a, src: pic || el.poster, alt: '', poster: undefined })}>`; }
      a.src = src; const poster = el.poster || abs(el.dataset.poster || ''); if (web(poster)) a.poster = poster;
      if (!el.paused || el.autoplay || (el.muted && !el.controls)) Object.assign(a, { autoplay: '', muted: '', loop: '', playsinline: '' });
      if (+s.opacity < 0.1) a['data-imp-show'] = '';
      return `<video${attrs(a)}></video>`;
    }
    if (t === 'iframe') { const v = el.src || abs(el.dataset.src || ''); if (!web(v)) return ''; a.src = v; return `<iframe${attrs(a)}></iframe>`; }
    const swap = swaps(el, s); if (swap && swap !== el) return '';
    if (hidden(el, s)) a['data-imp-show'] = '';
    { const up = el.parentElement ? cs(el.parentElement).fontSize : s.fontSize; if (s.fontSize !== up || /^h[1-6]$/.test(t)) a['data-imp-font'] = [s.fontSize, up, s.lineHeight].map(parseFloat).concat(s.fontWeight).join(' '); }
    const above = (map) => { for (let x = el.parentElement; x; x = x.parentElement) if (map.has(x)) return true; return false; };
    if (moves.has(el)) { a['data-imp-scroll'] = JSON.stringify(moves.get(el)); plainStyle('transform', 'translate', 'scale', 'rotate', ...(moves.get(el).opacity ? ['opacity'] : [])); }
    else if ((enters.has(el) && !above(enters)) || (shown.has(el) && !above(shown) && !above(enters))) a['data-imp-reveal'] = enters.get(el) || 'fade';
    if (t === 'input' && !/^(submit|button|reset)$/.test(el.type)) delete a.value;

    if (el.matches('button, [role=button], [role=tab], a, summary, .w-nav-button, .w-dropdown-toggle, .navbar-toggler') && t !== 'summary') {
      if (el.getAttribute('role') === 'tab') { const mine = target(el), list = [...(el.closest('[role=tablist]')?.querySelectorAll('[role=tab]') || [])]; if (mine) { mark(mine); a['data-imp-tab'] = [mine, ...list.map(target).filter((x) => x && x !== mine)].map(mark).join(' '); } }
      else if (el.hasAttribute('aria-expanded') || el.matches('[data-bs-toggle=collapse], [data-toggle=collapse], .w-nav-button, .w-dropdown-toggle, .navbar-toggler')) { const p = target(el); if (p) { a['data-imp-opens'] = mark(p); } else if (panels.has(el)) a['data-imp-opens'] = panels.get(el); }
    }
    if (marks.has(el)) { a['data-imp-id'] = marks.get(el); if (s.display === 'none' || el.offsetHeight < 4 || s.visibility === 'hidden') { a['data-imp-shut'] = ''; plainStyle('height', 'max-height', 'overflow', 'display', 'opacity', 'visibility'); } }
    if (how.id) a['data-imp-id'] = how.id;

    if (swap) { const bits = [...el.querySelectorAll('*')].filter((x) => !x.childElementCount && x.textContent.trim()); if (bits.length && [...el.querySelectorAll('*')].some((x) => cs(x).transform !== 'none' || cs(x).translate !== 'none' || cs(x).animationName !== 'none')) return `<${t}${attrs(a)}>${E(bits.map((x) => x.textContent.trim()).join(' '))}</${t}>`; }
    let kids = null, next = { ...how, panel: false, id: undefined };
    const flat = splitText(el);
    if (flat !== null) { delete a['aria-label']; if (!a['data-imp-reveal'] && !a['data-imp-scroll'] && [...el.querySelectorAll('*')].some((x) => enters.has(x) || start.has(x))) a['data-imp-text'] = flat.split(' ').length > 1 ? 'words' : 'chars'; return `<${t}${attrs(a)}>${E(flat)}</${t}>`; }
    if (el.matches(SLIDERS)) next = { ...next, slider: el };
    if (how.slider && (el.matches(TRACKS) || (el.parentElement === how.slider && el.childElementCount > 1 && s.display === 'flex' && !how.slider.querySelector(TRACKS)))) {
      const box = how.slider, slides = [...el.children].filter((x) => !x.matches(CLONES)), wide = box.clientWidth || W();
      a['data-imp-slider'] = JSON.stringify({ arrows: true, dots: !!box.querySelector('[class*=pagination], [class*=dots], [class*=bullets]'), autoplay: box.matches('[class*=autoplay]') || box.swiper?.autoplay?.running ? 4000 : 0 });
      plainStyle('transform', 'width', 'height', 'left', 'transition', 'translate');
      next = { ...how, slider: null };
      kids = slides.map((x) => { const w = x.offsetWidth; return write(x, { ...next, width: w >= wide * 0.95 ? '100%' : `${w}px` }); }).join('');
    }
    if (how.width) { plainStyle('width', 'margin-right', 'left', 'position', 'transform'); a.style = `${a.style};width:${how.width};flex:0 0 ${how.width}`; delete next.width; a['data-imp-show'] = ''; }
    if (drift.has(el)) {
      a['data-imp-marquee'] = JSON.stringify({ speed: Math.min(400, Math.abs(drift.get(el))), reverse: drift.get(el) > 0 }); plainStyle('transform', 'translate');
      const seen = new Set(); kids = [...el.children].filter((x) => { const k = x.textContent + [...x.querySelectorAll('img')].map((i) => i.src) + (x.src || ''); return !seen.has(k) && seen.add(k); }).map((x) => write(x, next)).join('');
    }
    if (kids === null) {
      let from = el;
      if (el.shadowRoot) { from = el.shadowRoot; if (!roots.has(from)) roots.set(from, `s${roots.size + 1}`); a['data-imp-h'] = roots.get(from); next.scope = roots.get(from); }
      else if (how.scope && el.getRootNode() === document) { delete next.scope; delete a['data-imp-s']; }
      kids = [...from.childNodes].map((x) => write(x, next)).join('') + (added.get(el) || []).filter(([id]) => !document.getElementById(id)?.textContent.trim()).map(([id, html]) => html.replace(/^<([\w-]+)/, `<$1 data-imp-id="${E(id)}"`)).join('');
    }
    return VOID.has(t) ? `<${t}${attrs(a)}>` : `<${t}${attrs(a)}>${kids}</${t}>`;
  }
  const attrs = (a) => Object.entries(a).filter(([k, v]) => v !== undefined && /^[\w:@.-]+$/.test(k)).map(([k, v]) => ` ${k}="${E(v)}"`).join('');
  const marks = new Map(), mark = (el) => { if (!marks.has(el)) marks.set(el, `m${marks.size + 1}`); return marks.get(el); };
  function drawing(svg) {
    const c = svg.cloneNode(true), from = [svg, ...svg.querySelectorAll('*')], to = [c, ...c.querySelectorAll('*')];
    const r = svg.getBoundingClientRect(); if (r.width && r.height && !svg.getAttribute('width') && !svg.getAttribute('style')?.includes('width')) c.setAttribute('data-imp-size', `${Math.round(r.width)} ${Math.round(r.height)}`);
    from.forEach((x, i) => {
      const k = to[i]; [...k.attributes].forEach((v) => { if (/^on/i.test(v.name)) k.removeAttribute(v.name); });
      const s = cs(x); if (x !== svg || s.fill !== 'rgb(0, 0, 0)') for (const p of ['fill', 'stroke', 'stroke-width', 'opacity', 'stroke-dasharray', 'stroke-dashoffset']) { const v = s.getPropertyValue(p), d = { fill: 'rgb(0, 0, 0)', stroke: 'none', 'stroke-width': '1px', opacity: '1', 'stroke-dasharray': 'none', 'stroke-dashoffset': '0px' }[p]; if (v && (v !== d || (x !== svg && p !== 'opacity' && cs(x.parentElement).getPropertyValue(p) !== v)) && !/url\(/.test(v) && (p !== 'opacity' || +v > 0.1) && x.localName !== 'defs' && !x.closest('filter') && !(/dash/.test(p) && /dash/.test(x.getAttribute('style') || ''))) k.setAttribute(p, v === s.color && x.closest('[fill=currentColor], [stroke=currentColor]') ? 'currentColor' : v); }
    });
    c.querySelectorAll('use').forEach((u) => { const v = u.getAttribute('href') || u.getAttribute('xlink:href') || '', [file, id] = v.split('#'), doc = file ? sprites.get(abs(file)) : document, hit = id && doc?.getElementById(id); if (!hit) return; if (!c.getAttribute('viewBox') && hit.getAttribute('viewBox')) c.setAttribute('viewBox', hit.getAttribute('viewBox')); const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); (hit.localName === 'symbol' ? [...hit.childNodes] : [hit]).forEach((x) => g.append(document.importNode(x, true))); u.replaceWith(g); });
    c.querySelectorAll('script, foreignObject, style').forEach((x) => x.remove());
    return c.outerHTML;
  }

  const rules = (sheet) => { try { return [...sheet.cssRules].map((r) => r.cssText).join('\n'); } catch { return null; } };
  function sheetsOf(root) {
    const out = [];
    const nodes = [...root.querySelectorAll('style, link[rel~=stylesheet i]')].filter((x) => x.getRootNode() === root);
    for (const x of nodes) {
      if (x.disabled || x.sheet?.disabled) continue;
      if (x.localName === 'link') { if (web(x.href)) out.push({ href: x.href, media: x.media || '' }); else if (x.sheet) out.push({ css: rules(x.sheet) || '', base: document.baseURI, media: x.media || '' }); continue; }
      const raw = x.textContent || '', live = x.sheet ? x.sheet.cssRules.length : 0;
      // CSS-in-JS adds rules without writing them into the tag
      out.push({ css: raw.trim().length > 20 || !live ? raw : rules(x.sheet) || '', base: document.baseURI, media: x.media || '' });
    }
    for (const s of root.adoptedStyleSheets || []) out.push({ css: rules(s) || '', base: document.baseURI, media: '' });
    return out;
  }
  // a site's own light and dark button: pressed to see what the other version looks like
  const SWITCH = /theme|dark|light(?!box|ning|weight)|colou?r-?(mode|scheme)|appearance|night|\bsun\b|\bmoon\b/i, seenAs = (el) => ['class', 'style', ...[...el.attributes].map((a) => a.name).filter((k) => /^data-(?!lk|imp)/.test(k))].map((k) => [k, el.getAttribute(k) ?? '']);
  const backAt = () => { for (const el of document.elementsFromPoint(W() / 2, V() / 2).concat(document.body, document.documentElement)) { const m = /[\d.]+/g, c = cs(el).backgroundColor.match(m); if (c && +(c[3] ?? 1) > 0.5 && /^rgb/.test(cs(el).backgroundColor)) return (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255; } return 1; };
  const paints = (list) => list.map((el) => { const s = cs(el); return s.color + s.backgroundColor + s.borderTopColor; }), fire = (el) => { for (const [C, t] of [[PointerEvent, 'pointerdown'], [MouseEvent, 'mousedown'], [PointerEvent, 'pointerup'], [MouseEvent, 'mouseup']]) el.dispatchEvent(new C(t, { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse' })); if (el.click) el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); };
  const spot = (el) => { const p = []; for (let x = el; x && x !== document.documentElement; x = x.parentElement) p.unshift(x === document.body ? 'body' : `${CSS.escape(x.localName)}:nth-of-type(${[...x.parentElement.children].filter((c) => c.localName === x.localName).indexOf(x) + 1})`); return p.join(' > '); };
  async function findSwitch() {
    const about = (el) => [el, ...el.querySelectorAll('svg, use, img, i')].flatMap((x) => [x.id, ...(x.getAttribute('class') || '').split(/\s+/).filter((k) => !/[:[]|^(text|bg|font|border|from|to|via|fill|stroke|shadow)-/.test(k)), ...['aria-label', 'title', 'name', 'href', 'src'].map((k) => x.getAttribute(k)?.slice(-60)), ...Object.keys(x.dataset || {})]).filter(Boolean).join(' ');
    const root = document.documentElement; let hint = /\b(dark|light)\b/i.test(root.className + document.body.className) || /theme|mode|scheme/i.test([...root.attributes, ...document.body.attributes].map((a) => a.name).join(' ')); try { hint ||= Object.keys(localStorage).some((k) => /theme|color-?mode|scheme|dark/i.test(k)); } catch { }
    const near = all('button, [role=button], [role=switch], input[type=checkbox], a, summary').filter((el) => !gone.has(el) && !(el.localName === 'a' && !/^(#|javascript:|$)/.test(el.getAttribute('href') || '')) && (el.type !== 'submit' || !el.form) && (el.offsetWidth || el.localName === 'input'));
    // many sites use a clickable box in place of a real button
    const boxes = all('div, span, li, label, svg').filter((el) => cs(el).cursor === 'pointer' && cs(el.parentElement).cursor !== 'pointer' && !el.closest('a, button, summary') && !el.querySelector('a, button, input') && !gone.has(el) && (el.localName === 'svg' || el.querySelector('svg, img, i') || SWITCH.test(text(el))) && text(el).length < 24), seenBox = boxes.filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.width < 200 && r.height < 90; }); near.push(...seenBox);
    const named = near.filter((el) => SWITCH.test(about(el)) || (text(el).length < 24 && /^(toggle )?(dark|light|theme)\b/i.test(text(el)))), plain = hint ? near.filter((el) => !named.includes(el) && !text(el) && el.querySelector('svg, img, i') && el.getBoundingClientRect().top < 160 && !/menu|search|cart|close|nav/i.test(about(el))) : [];
    const some = all('body, body *').filter((el) => el.offsetWidth).slice(0, 500), before = paints(some), at = location.href, off = (p) => p.filter((v, i) => v !== before[i]).length / p.length;
    for (const el of [...named, ...plain].slice(0, 6)) {
      const dark = backAt() < 0.4, press = async (want) => {
        const open = new Set(all('[role=menuitem], [role=menuitemradio], [role=option], [role=menu] button')); fire(el); await sleep(900); if ((off(paints(some)) > 0.15) === want) return true;
        const it = all('[role=menuitem], [role=menuitemradio], [role=option], [role=menu] button').find((x) => !open.has(x) && (dark === want ? /^light/i : /^dark/i).test(text(x))); if (it) { fire(it); await sleep(900); } return (off(paints(some)) > 0.15) === want;
      };
      if (await press(true)) { if (location.href !== at) return null; const look = backAt(); let back = false; for (let i = 0; i < 3 && !back; i++) back = await press(false); const icon = (x) => (x.localName === 'svg' ? x : x.querySelector('svg'))?.outerHTML.replace(/ style="[^"]*"/g, ''), mine = icon(el); return back ? { el, press, dark, light: look, twins: mine ? [...all('button, [role=button], [role=switch]'), ...boxes].filter((x) => x !== el && !x.contains(el) && icon(x) === mine) : [] } : null; }
      if (location.href !== at) return null;
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }
    return null;
  }
  async function otherSide(sw, tags) {
    const [root, body] = [document.documentElement, document.body], was = [seenAs(root), seenAs(body)], base = cs(body).backgroundColor; if (!await sw.press(true)) return null;
    const now = [seenAs(root), seenAs(body)], els = {}, svg = {}, lost = [], COLOURS = /(color|background|fill|stroke|border|shadow|filter|--[\w-]+)[^;]*/g, only = (v) => (v.match(COLOURS) || []).join();
    for (const t of tags) { if (!t.el.isConnected) { if (t.svg && t.inside) lost.push(t.n); continue; } const d = {}; for (const [k, v] of seenAs(t.el)) { const old = t.was.find((x) => x[0] === k)?.[1] ?? ''; if (v !== old && (k !== 'style' || only(v) !== only(old))) d[k] = v; } if (Object.keys(d).length) els[t.n] = d; if (t.svg) { const v = drawing(t.el); if (v !== t.svg) svg[t.n] = v; } }
    const known = new Set(tags.map((t) => t.el)), clear = (c) => /rgba\(0, 0, 0, 0\)|transparent/.test(c), bg = cs(body).backgroundColor, own = (l) => Object.fromEntries(l.filter(([k]) => k !== 'style'));
    return { base: sw.dark ? 'dark' : 'light', at: spot(sw.el), root: Object.fromEntries(now[0]), body: Object.fromEntries(now[1]), a: own(was[0]), b: own(now[0]), a2: own(was[1]), b2: own(now[1]), els, svg, lost, icons: [...(sw.el.localName === 'svg' ? sw.el.parentElement : sw.el).querySelectorAll('svg')].filter((x) => !known.has(x)).map(drawing).slice(0, 2), sheets: sheetsOf(document), back: clear(bg) ? (clear(cs(root).backgroundColor) ? '' : cs(root).backgroundColor) : bg, from: base };
  }
  async function snapshot(shotUrls) {
    pics = shotUrls; quiet.remove(); cookies();
    document.querySelectorAll('[data-imp-only]').forEach((x) => x.removeAttribute('data-imp-only'));
    scroller().scrollTo({ top: 0, behavior: 'instant' }); await sleep(400);
    const files = new Set(all('use').map((u) => (u.getAttribute('href') || u.getAttribute('xlink:href') || '').split('#')[0]).filter(Boolean).map(abs).filter(web));
    await Promise.all([...files].slice(0, 12).map(async (f) => { try { const r = await Promise.race([fetch(f), sleep(4000)]); if (r?.ok) sprites.set(f, new DOMParser().parseFromString(await r.text(), 'image/svg+xml')); } catch { } }));
    // tabs and toggles are written before or after what they control, so find the pairs first
    all('[role=tab], [aria-expanded], [data-bs-toggle=collapse], [data-toggle=collapse], .w-nav-button, .w-dropdown-toggle, .navbar-toggler').forEach((b) => { const t = target(b); if (t) mark(t); });
    let sw = null; const tags = []; if (scenes.length < 3) try { sw = await findSwitch(); } catch { } scroller().scrollTo({ top: 0, behavior: 'instant' });
    if (sw) { all('body *').slice(0, 6000).forEach((el, n) => { el.setAttribute('data-lk', n); tags.push({ el, n, was: seenAs(el), svg: el.localName === 'svg' ? drawing(el) : '', inside: [sw.el, ...sw.twins].some((x) => x.contains(el)) }); }); (sw.el.localName === 'input' ? sw.el.closest('label') || sw.el.parentElement : sw.el).setAttribute('data-lk-switch', ''); sw.twins.forEach((x) => x.setAttribute('data-lk-switch', '')); }
    const body = document.body, staging = scenes.length > 2 && scenes.every((q) => q.bits) ? writeScenes() : null, inner = staging ? staging.html : [...body.childNodes].map((x) => write(x)).join('');
    const top = (el) => { const a = {}; for (const x of el.attributes) if (!DROP.test(x.name)) a[x.name] = x.value; if (a.style) { const c = document.createElement('i'); c.setAttribute('style', a.style); ['overflow', 'overflow-x', 'overflow-y', 'height', 'position', 'top', 'width', 'opacity', 'visibility', 'touch-action', 'padding-right'].forEach((k) => c.style.removeProperty(k)); a.style = c.getAttribute('style') || ''; } return attrs(a); };
    const sheets = sheetsOf(document); for (const [root, id] of roots) sheets.push(...sheetsOf(root).map((s) => ({ ...s, scope: id })));
    if (staging) sheets.push({ css: staging.css, base: document.baseURI, media: '' });
    const b = cs(body), h = cs(document.documentElement), clear = (c) => /rgba\(0, 0, 0, 0\)|transparent/.test(c), words = text(body);
    const smooth = !!(globalThis.lenis || document.querySelector('html.lenis, [data-lenis], [data-scroll-container], #smooth-wrapper') || /\blenis\b/.test(document.documentElement.className));
    const page = {
      alive: scenes.length > 2 || (!!layer && !(layer.flat && layer.back)), layer: layer && scenes.length < 3 ? { back: layer.back, z: layer.z, h: layer.h } : null,
      url: location.href, title: document.title, data, sheets, smooth, cursor: found.cursor || null,
      back: clear(b.backgroundColor) ? (clear(h.backgroundColor) ? '' : h.backgroundColor) : b.backgroundColor, ink: b.color,
      blocked: words.length < 1500 && /just a moment|verify (that )?you are (a )?human|checking your browser|attention required|access denied|are you a robot|enable javascript and cookies|unusual traffic|pardon our interruption/i.test(`${document.title} ${words}`),
      html: `<!DOCTYPE html><html${top(document.documentElement)}><head><title>${E(document.title)}</title>${[...document.querySelectorAll('meta[name=description i], base[href]')].map((x) => x.outerHTML).join('')}</head><body${top(body)}>${inner}</body></html>`,
    };
    if (sw) try { page.look = await otherSide(sw, tags); } catch { }
    return JSON.stringify(page);
  }
  return { settle, prepare, frame, plan, scene, snapshot };
})();
