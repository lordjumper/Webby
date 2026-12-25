// runs inside the import browser (SafeBrowser.cs), never in the editor
globalThis.webbyCapture = (() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), W = () => innerWidth, V = () => innerHeight;
  const cs = (el, part) => getComputedStyle(el, part), text = (el) => (el.innerText ?? el.textContent ?? '').trim();
  const abs = (v) => { try { return new URL(v, document.baseURI).href; } catch { return ''; } }, web = (v) => /^https?:/i.test(v || '');
  const all = (sel, root = document) => { const out = []; const go = (r) => { out.push(...r.querySelectorAll(sel)); r.querySelectorAll('*').forEach((x) => x.shadowRoot && go(x.shadowRoot)); }; go(root); return out; };
  const COOKIES = '#onetrust-consent-sdk, #CybotCookiebotDialog, #CybotCookiebotDialogBodyUnderlay, #usercentrics-root, #didomi-host, .cc-window, .cky-consent-container, .cky-overlay, #cookie-law-info-bar, .osano-cm-window, #truste-consent-track, #iubenda-cs-banner, .termly-styles-root, #hs-eu-cookie-confirmation, #shopify-pc__banner, #qc-cmp2-container';
  const LOADER = /pre-?load|loader|loading|splash|intro|curtain|page-?transition|transition-|cover/i;
  const gone = new Set(), shown = new Set(), hiddenBefore = new Set(), drift = new Map(), panels = new Map(), added = new Map();
  let shots = [];

  const fills = (el) => { const r = el.getBoundingClientRect(); return r.width >= W() * 0.9 && r.height >= V() * 0.85 && r.top < V() * 0.1 && r.left < W() * 0.1; };
  // a screen-sized layer with next to nothing in it, sitting on top of real content
  function cover() {
    for (const [x, y] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.8]]) {
      const pile = document.elementsFromPoint(W() * x, V() * y);
      for (let el = pile[0]; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        const s = cs(el); if (s.position !== 'fixed' && s.position !== 'absolute') continue;
        if (!fills(el) || +s.opacity < 0.05) continue;
        const name = `${el.id} ${el.getAttribute('class') || ''}`, words = text(el).length, media = el.querySelector('video, iframe, canvas');
        const rest = text(document.body).length - words, top = (+s.zIndex || 0) >= 10;
        if (rest > 200 && words < 120 && (LOADER.test(name) || (top && s.position === 'fixed' && !media && words < 60))) return el;
      }
    }
    return null;
  }
  async function settle() {
    const t0 = performance.now(); let last = t0;
    const mo = new MutationObserver(() => { last = performance.now(); }); mo.observe(document, { subtree: true, childList: true });
    let count = 0;
    while (performance.now() - t0 < 14000) {
      await sleep(200);
      const n = performance.getEntriesByType('resource').length; if (n !== count) { count = n; last = performance.now(); }
      const age = performance.now() - t0;
      if (age > 2500 && document.readyState === 'complete' && performance.now() - last > 900 && !cover()) break;
      if (age > 7000 && document.readyState !== 'loading' && !cover()) break;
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
    for (const el of all('body *')) if (cs(el).position === 'fixed' && LOADER.test(`${el.id} ${el.getAttribute('class') || ''}`) && el.offsetWidth >= W() * 0.9 && el.offsetHeight >= V() * 0.85 && text(el).length < 120 && !el.querySelector('nav, h1, form')) { gone.add(el); el.style.setProperty('display', 'none', 'important'); }
    all('img[loading=lazy], iframe[loading=lazy]').forEach((x) => { x.loading = 'eager'; });

    const rows = all('body *').filter((el) => el.childElementCount > 1 && el.scrollWidth > (el.parentElement?.clientWidth || 0) * 1.1 && cs(el).transform !== 'none').slice(0, 60), was = rows.map(shiftOf), at = performance.now();
    if (rows.length) { await sleep(500); const dt = (performance.now() - at) / 1000; rows.forEach((el, i) => { const v = (shiftOf(el) - was[i]) / dt; if (Math.abs(v) > 8 && Math.abs(v) < 600 && !el.getAnimations().length) drift.set(el, Math.round(v)); }); }

    faint().forEach((el) => hiddenBefore.add(el));
    const styled = new Set(), spy = new MutationObserver((list) => list.forEach((m) => { if (m.target instanceof HTMLElement && !gone.has(m.target)) styled.add(m.target); }));
    all('body *').filter((el) => el instanceof HTMLElement && el.offsetHeight > 8).slice(0, 6000).forEach((el) => { const r = el.getBoundingClientRect(); if (r.top > V() * 0.85) { const p = pose(el); if (!settled(p) && (p.opacity < 0.1 || /transform|translate|opacity|clip-path/.test(el.getAttribute('style') || ''))) start.set(el, p); } });
    spy.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style'] });
    const s = scroller(); let y = 0;
    const step = Math.max(V() * 0.18, Math.min(s.scrollHeight, V() * 60) / 130);
    for (let i = 0; i < 135 && y < s.scrollHeight - V(); i++) { y += step; s.scrollTo({ top: y, behavior: 'instant' }); await sleep(65); hiddenBefore.forEach((el) => { if (+cs(el).opacity > 0.6) shown.add(el); }); sample(styled); }
    spy.disconnect(); readMoves();
    // back up in steps: menus that change colour on the way down need to change back
    for (let i = 14; i >= 0; i--) { s.scrollTo({ top: (y * i * i) / 196, behavior: 'instant' }); await sleep(60); }
    dispatchEvent(new Event('scroll')); await sleep(900);

    await openPanels();
    shots = [...all('canvas'), ...all('video')].filter((el) => {
      const r = el.getBoundingClientRect(); if (r.width < 60 || r.height < 60 || cs(el).visibility === 'hidden' || !el.checkVisibility?.()) return false;
      if (el.localName === 'video') return !web(el.currentSrc || el.src || '') && !web(abs(el.dataset.src || '')) && el.readyState > 1;
      return !twin(el);
    });
    return shots.map((_, i) => i);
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
  async function snapshot(shotUrls) {
    pics = shotUrls; quiet.remove(); cookies();
    document.querySelectorAll('[data-imp-only]').forEach((x) => x.removeAttribute('data-imp-only'));
    scroller().scrollTo({ top: 0, behavior: 'instant' }); await sleep(400);
    const files = new Set(all('use').map((u) => (u.getAttribute('href') || u.getAttribute('xlink:href') || '').split('#')[0]).filter(Boolean).map(abs).filter(web));
    await Promise.all([...files].slice(0, 12).map(async (f) => { try { const r = await Promise.race([fetch(f), sleep(4000)]); if (r?.ok) sprites.set(f, new DOMParser().parseFromString(await r.text(), 'image/svg+xml')); } catch { } }));
    // tabs and toggles are written before or after what they control, so find the pairs first
    all('[role=tab], [aria-expanded], [data-bs-toggle=collapse], [data-toggle=collapse], .w-nav-button, .w-dropdown-toggle, .navbar-toggler').forEach((b) => { const t = target(b); if (t) mark(t); });
    const body = document.body, inner = [...body.childNodes].map((x) => write(x)).join('');
    const top = (el) => { const a = {}; for (const x of el.attributes) if (!DROP.test(x.name)) a[x.name] = x.value; if (a.style) { const c = document.createElement('i'); c.setAttribute('style', a.style); ['overflow', 'overflow-x', 'overflow-y', 'height', 'position', 'top', 'width', 'opacity', 'visibility', 'touch-action', 'padding-right'].forEach((k) => c.style.removeProperty(k)); a.style = c.getAttribute('style') || ''; } return attrs(a); };
    const sheets = sheetsOf(document); for (const [root, id] of roots) sheets.push(...sheetsOf(root).map((s) => ({ ...s, scope: id })));
    const b = cs(body), h = cs(document.documentElement), clear = (c) => /rgba\(0, 0, 0, 0\)|transparent/.test(c), words = text(body);
    const smooth = !!(globalThis.lenis || document.querySelector('html.lenis, [data-lenis], [data-scroll-container], #smooth-wrapper') || /\blenis\b/.test(document.documentElement.className));
    return JSON.stringify({
      url: location.href, title: document.title, data, sheets, smooth, cursor: found.cursor || null,
      back: clear(b.backgroundColor) ? (clear(h.backgroundColor) ? '' : h.backgroundColor) : b.backgroundColor, ink: b.color,
      blocked: words.length < 1500 && /just a moment|verify (that )?you are (a )?human|checking your browser|attention required|access denied|are you a robot|enable javascript and cookies|unusual traffic|pardon our interruption/i.test(`${document.title} ${words}`),
      html: `<!DOCTYPE html><html${top(document.documentElement)}><head><title>${E(document.title)}</title>${[...document.querySelectorAll('meta[name=description i], base[href]')].map((x) => x.outerHTML).join('')}</head><body${top(body)}>${inner}</body></html>`,
    });
  }
  return { settle, prepare, frame, snapshot };
})();
