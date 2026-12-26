/*! webby.js */
(function () {
  'use strict';

  const EDITOR = !!window.WEBBY_EDITOR;
  const REDUCED = !EDITOR && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FINE_POINTER = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const features = {};
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const opts = (el, name) => {
    try { return JSON.parse(el.getAttribute('data-' + name) || '{}') || {}; } catch { return {}; }
  };

  function onView(el, fn, { once = true, amount = 0.15 } = {}) {
    const io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (e.isIntersecting) { fn(true); if (once) io.disconnect(); }
      else if (!once) fn(false);
    }, { threshold: [0, amount], rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }

  function whileVisible(el, fn) {
    let raf = 0, visible = false, last = 0, time = 0;
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
      fn(time, dt);
      if (visible) raf = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !visible) { visible = true; last = performance.now(); raf = requestAnimationFrame(loop); }
      else if (!e.isIntersecting) { visible = false; cancelAnimationFrame(raf); }
    });
    io.observe(el);
    return () => { visible = false; cancelAnimationFrame(raf); io.disconnect(); };
  }

  const scrollers = new Set();
  let scrollQueued = false;
  function tickScroll() {
    scrollQueued = false;
    let again = false;
    scrollers.forEach((fn) => { if (fn()) again = true; });
    if (again) queueScroll();
  }
  function queueScroll() {
    if (!scrollQueued) { scrollQueued = true; requestAnimationFrame(tickScroll); }
  }
  function onScroll(fn) {
    if (!scrollers.size) {
      addEventListener('scroll', queueScroll, { passive: true });
      addEventListener('resize', queueScroll);
    }
    scrollers.add(fn);
    queueScroll();
    return () => scrollers.delete(fn);
  }

  function viewProgress(el) {
    let top = 0, n = el;
    while (n) { top += n.offsetTop; n = n.offsetParent; } // offsetTop ignores transforms
    const h = el.offsetHeight;
    if (el.closest('[data-scene]') || getComputedStyle(el).position === 'fixed') top = el.getBoundingClientRect().top + scrollY;
    return clamp((scrollY + innerHeight - top) / (innerHeight + h));
  }
  function sceneProgress(scene) {
    const r = scene.getBoundingClientRect();
    return clamp(-r.top / Math.max(1, r.height - innerHeight));
  }
  const progressOf = (el) => {
    const scene = el.closest('[data-scene]');
    return scene ? sceneProgress(scene) : viewProgress(el);
  };

  const reveals = {
    'fade': { opacity: [0, 1] },
    'fade-up': { opacity: [0, 1], translate: ['0 48px', '0 0'] },
    'fade-down': { opacity: [0, 1], translate: ['0 -48px', '0 0'] },
    'fade-left': { opacity: [0, 1], translate: ['64px 0', '0 0'] },
    'fade-right': { opacity: [0, 1], translate: ['-64px 0', '0 0'] },
    'zoom-in': { opacity: [0, 1], scale: ['0.85', '1'] },
    'zoom-out': { opacity: [0, 1], scale: ['1.15', '1'] },
    'blur': { opacity: [0, 1], filter: ['blur(18px)', 'blur(0px)'] },
    'flip': { opacity: [0, 1], transform: ['perspective(900px) rotateX(55deg)', 'perspective(900px) rotateX(0deg)'] },
    'swing': { opacity: [0, 1], transform: ['perspective(900px) rotateY(-50deg)', 'perspective(900px) rotateY(0deg)'] },
    'wipe-up': { clipPath: ['inset(100% 0 0 0)', 'inset(0 0 0 0)'] },
    'wipe-right': { clipPath: ['inset(0 100% 0 0)', 'inset(0 0 0 0)'] },
    'iris': { clipPath: ['circle(0% at 50% 50%)', 'circle(75% at 50% 50%)'] },
  };
  function playReveal(el) {
    const o = opts(el, 'reveal');
    const frames = reveals[o.type] || reveals['fade-up'];
    const targets = o.stagger ? [...el.children] : [el];
    return targets.map((t, i) => t.animate(frames, {
      duration: o.duration || 800, delay: (o.delay || 0) + i * (o.stagger || 0),
      easing: o.ease || 'cubic-bezier(.16,1,.3,1)', fill: 'backwards',
    }));
  }
  features.reveal = (el) => {
    const o = opts(el, 'reveal');
    if (REDUCED) { el.classList.add('is-revealed'); return; }
    return onView(el, (inView) => {
      el.classList.toggle('is-revealed', inView);
      if (inView) playReveal(el);
    }, { once: !o.repeat });
  };

  features['view-anim'] = (el) => onView(el, (v) => el.classList.toggle('is-in', v), { once: el.getAttribute('data-view-anim') !== 'repeat' });
  features['scroll-anim'] = (el) => {
    const names = el.getAttribute('data-scroll-anim').split(' ');
    let anims = null;
    return onScroll(() => {
      if (!anims) {
        anims = el.getAnimations({ subtree: true }).filter((a) => names.includes(a.animationName));
        if (!anims.length) anims = null;
      }
      // when it's shared out one after another, the last one finishes at the end
      const all = Math.max(0, ...(anims || []).map((a) => a.effect.getComputedTiming().endTime));
      (anims || []).forEach((a) => {
        a.pause();
        a.currentTime = Math.min(progressOf(el) * all, a.effect.getComputedTiming().endTime) * 0.9999;
      });
    });
  };
  features['click-anim'] = (el) => {
    const f = () => playClick(el);
    el.addEventListener('click', f);
    return () => el.removeEventListener('click', f);
  };
  function playClick(el) {
    el.classList.remove('is-playing');
    void el.offsetWidth;
    el.classList.add('is-playing');
  }

  features.scroll = (el) => {
    if (REDUCED) return;
    const o = opts(el, 'scroll');
    const smooth = o.smooth === undefined ? 0.12 : o.smooth;
    let cur = null;
    const at = (range, p) => lerp(range[0], range[1], p);
    return onScroll(() => {
      const target = progressOf(el);
      cur = cur === null || !smooth ? target : lerp(cur, target, smooth);
      const t = [];
      if (o.x) t.push(`translateX(${at(o.x, cur).toFixed(2)}px)`);
      if (o.y) t.push(`translateY(${at(o.y, cur).toFixed(2)}px)`);
      if (o.rotate) t.push(`rotate(${at(o.rotate, cur).toFixed(2)}deg)`);
      if (o.scale) t.push(`scale(${at(o.scale, cur).toFixed(4)})`);
      if (o.skew) t.push(`skewY(${at(o.skew, cur).toFixed(2)}deg)`);
      if (t.length) el.style.transform = t.join(' ');
      if (o.opacity) el.style.opacity = clamp(at(o.opacity, cur));
      if (o.blur) el.style.filter = `blur(${Math.max(0, at(o.blur, cur)).toFixed(2)}px)`;
      return Math.abs(target - cur) > 0.0004;
    });
  };

  features.scene = (el) => {
    const o = opts(el, 'scene');
    if (o.type === 'horizontal') {
      const pin = el.firstElementChild;
      const track = pin && pin.firstElementChild;
      if (!track) return;
      let dist = -1;
      const off = onScroll(() => {
        const d = Math.max(0, track.scrollWidth - pin.clientWidth);
        if (d !== dist) { dist = d; el.style.height = `${d + innerHeight}px`; }
        track.style.transform = `translate3d(${(-sceneProgress(el) * d).toFixed(1)}px,0,0)`;
      });
      return () => { off(); el.style.height = ''; track.style.transform = ''; };
    }
    if (o.type === 'stack') {
      const cards = [...el.children];
      return onScroll(() => cards.forEach((c, i) => {
        const next = cards[i + 1];
        if (!next) return;
        const r = c.getBoundingClientRect(), n = next.getBoundingClientRect();
        const cover = clamp((r.bottom - n.top) / Math.max(1, r.height));
        c.style.scale = (1 - cover * 0.07).toFixed(4);
        c.style.filter = cover > 0.001 ? `brightness(${(1 - cover * 0.25).toFixed(3)})` : '';
      }));
    }
  };

  features.progress = (el) => onScroll(() => {
    const max = document.documentElement.scrollHeight - innerHeight;
    el.style.scale = `${max > 0 ? clamp(scrollY / max) : 0} 1`;
  });

  function split(el, by) {
    if (el._split) el.innerHTML = el._split;
    el._split = el.innerHTML;
    el.setAttribute('aria-label', el.textContent.trim());
    const units = [];
    const wrap = (text) => {
      const s = document.createElement('span');
      s.style.cssText = 'display:inline-block;will-change:transform';
      s.setAttribute('aria-hidden', 'true');
      s.textContent = text;
      units.push(s);
      return s;
    };
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 1) return walk(n);
        if (n.nodeType !== 3 || !n.textContent.trim()) return;
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((word) => {
          if (!word) return;
          if (/^\s+$/.test(word)) return frag.append(' ');
          if (by === 'chars') {
            const w = document.createElement('span');
            w.style.cssText = 'display:inline-block;white-space:nowrap';
            w.setAttribute('aria-hidden', 'true');
            [...word].forEach((c) => w.append(wrap(c)));
            frag.append(w);
          } else frag.append(wrap(word));
        });
        n.replaceWith(frag);
      });
    };
    walk(el);
    return units;
  }
  function unsplit(el) {
    if (el._split === undefined) return;
    el.innerHTML = el._split;
    delete el._split;
    el.removeAttribute('aria-label');
  }

  const textEffects = {
    rise: { translateY: ['110%', '0%'], opacity: [0, 1], ease: 'outExpo' },
    drop: { translateY: ['-110%', '0%'], opacity: [0, 1], ease: 'outBounce' },
    spring: { scale: [0, 1], opacity: [0, 1], ease: 'outElastic(1,.6)' },
    blur: { filter: ['blur(14px)', 'blur(0px)'], opacity: [0, 1], ease: 'outQuad' },
    flip: { rotateX: [-95, 0], opacity: [0, 1], ease: 'outExpo' },
    slide: { translateX: ['60px', '0px'], opacity: [0, 1], ease: 'outExpo' },
    twist: { rotate: [35, 0], translateY: ['80%', '0%'], opacity: [0, 1], ease: 'outBack(1.7)' },
    fade: { opacity: [0.08, 1], ease: 'linear' },
    wave: { translateY: ['0%', '-28%', '0%'], ease: 'inOutSine', always: true },
  };
  const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&/<>*+=';

  function playText(el) {
    const o = opts(el, 'text');
    if (el._textAnim) { el._textAnim(); el._textAnim = null; }
    if (o.effect === 'type' || o.effect === 'scramble') {
      if (el._split) unsplit(el);
      const text = el.textContent, html = el.innerHTML;
      const step = o.stagger || 45;
      el.setAttribute('aria-label', text.trim());
      let i = 0;
      const t = setInterval(() => {
        i += 1;
        if (o.effect === 'type') el.textContent = text.slice(0, i) + (i < text.length ? '▍' : '');
        else el.textContent = [...text].map((c, k) => (k < i / 2 || /\s/.test(c) ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join('');
        if (i >= text.length * (o.effect === 'type' ? 1 : 2)) stop();
      }, step);
      const stop = () => { clearInterval(t); el.innerHTML = html; el.removeAttribute('aria-label'); el._textAnim = null; };
      el._textAnim = stop;
      return;
    }
    const fx = textEffects[o.effect] || textEffects.rise;
    const units = split(el, o.by || 'words');
    if (o.scrub) {
      const paint = () => {
        const p = clamp((el.closest('[data-scene]') ? progressOf(el) : (viewProgress(el) - 0.15) / 0.45)) * (units.length + 4);
        units.forEach((u, i) => { u.style.opacity = lerp(0.12, 1, clamp((p - i) / 4)); });
      };
      const off = onScroll(paint);
      el._textAnim = () => { off(); unsplit(el); };
      return;
    }
    const { always, ...props } = fx;
    const a = anime.animate(units, {
      ...props, duration: o.duration || 900, delay: anime.stagger(o.stagger || 45, { start: o.delay || 0, from: o.from || 'first' }),
      loop: always || !!o.loop, loopDelay: always ? 300 : 900,
      onComplete: () => { if (EDITOR) unsplit(el); },
    });
    el._textAnim = () => { a.pause(); unsplit(el); };
  }
  features.text = (el) => {
    const o = opts(el, 'text');
    const show = () => el.classList.add('is-revealed');
    if (REDUCED) return show();
    if (o.scrub) { show(); playText(el); return () => el._textAnim && el._textAnim(); }
    if (o.trigger === 'hover') {
      show();
      el.addEventListener('pointerenter', () => playText(el));
      return;
    }
    return onView(el, (v) => { if (v) { show(); playText(el); } }, { once: !o.repeat });
  };

  features.counter = (el) => {
    const o = opts(el, 'counter');
    const final = el.textContent;
    const m = final.match(/-?[\d,]*\.?\d+/);
    if (!m || REDUCED) return;
    const end = parseFloat(m[0].replace(/,/g, ''));
    const decimals = (m[0].split('.')[1] || '').length;
    const fmt = (v) => final.replace(m[0], v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: m[0].includes(',') }));
    el.textContent = fmt(o.from || 0);
    return onView(el, () => {
      const state = { v: o.from || 0 };
      anime.animate(state, { v: end, duration: o.duration || 1800, ease: 'outExpo', onUpdate: () => { el.textContent = fmt(state.v); }, onComplete: () => { el.textContent = final; } });
    });
  };

  features.draw = (el) => {
    const o = opts(el, 'draw');
    const shapes = el.querySelectorAll('path,line,circle,rect,polyline,polygon,ellipse');
    if (!shapes.length || REDUCED) return;
    let a;
    const play = () => {
      a = anime.animate(anime.svg.createDrawable(shapes), {
        draw: o.loop ? ['0 0', '0 1', '1 1'] : ['0 0', '0 1'], duration: o.duration || 2000, delay: anime.stagger(o.stagger ?? 120), ease: 'inOutQuad', loop: !!o.loop,
      });
      if (o.scrub) a.pause();
    };
    if (o.scrub) { play(); return onScroll(() => a.seek(a.duration * clamp((progressOf(el) - 0.15) / 0.6))); }
    const off = onView(el, play);
    return () => { off(); if (a) a.revert(); };
  };
  features.morph = (el) => {
    const o = opts(el, 'morph');
    const path = el.querySelector('path');
    if (!path || !(o.shapes || []).length || REDUCED) return;
    const NS = 'http://www.w3.org/2000/svg';
    const all = [path.getAttribute('d'), ...o.shapes];
    const targets = all.map((d) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.style.display = 'none'; path.parentNode.append(p); return p; });
    let i = 0, stopped = false, a;
    const next = () => {
      if (stopped) return;
      i = (i + 1) % targets.length;
      a = anime.animate(path, { d: anime.svg.morphTo(targets[i], 0.4), duration: o.duration || 1800, delay: o.hold ?? 300, ease: o.ease || 'inOutQuart', onComplete: next });
    };
    next();
    return () => { stopped = true; if (a) a.pause(); targets.forEach((t) => t.remove()); path.setAttribute('d', all[0]); };
  };

  function pointer(el, move, leave) {
    if (!FINE_POINTER || REDUCED) return;
    el.addEventListener('pointermove', move);
    if (leave) el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); if (leave) el.removeEventListener('pointerleave', leave); };
  }
  features.tilt = (el) => {
    const { max = 12, glare } = opts(el, 'tilt');
    let shine;
    if (glare) { shine = document.createElement('i'); shine.className = 'w-glare'; el.append(shine); }
    return pointer(el, (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.style.transition = 'transform .12s ease-out';
      el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 2 * max}deg) rotateY(${(x - 0.5) * 2 * max}deg)`;
      if (shine) shine.style.background = `radial-gradient(circle at ${x * 100}% ${y * 100}%, rgb(255 255 255 / .35), transparent 55%)`;
    }, () => {
      el.style.transition = 'transform .7s cubic-bezier(.16,1,.3,1)'; el.style.transform = '';
      if (shine) shine.style.background = 'none';
    });
  };
  features.magnetic = (el) => {
    const { strength = 0.35 } = opts(el, 'magnetic');
    return pointer(el, (e) => {
      const r = el.getBoundingClientRect();
      el.style.transition = 'transform .15s ease-out';
      el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * strength}px,${(e.clientY - r.top - r.height / 2) * strength}px)`;
    }, () => { el.style.transition = 'transform .6s cubic-bezier(.2,1.6,.4,1)'; el.style.transform = ''; });
  };
  features.pointer = (el) => {
    const { depth = 20 } = opts(el, 'pointer');
    if (!FINE_POINTER || REDUCED) return;
    let tx = 0, ty = 0, x = 0, y = 0;
    const move = (e) => { tx = (e.clientX / innerWidth - 0.5) * -2 * depth; ty = (e.clientY / innerHeight - 0.5) * -2 * depth; };
    addEventListener('pointermove', move);
    const off = whileVisible(el, () => { x = lerp(x, tx, 0.08); y = lerp(y, ty, 0.08); el.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`; });
    return () => { removeEventListener('pointermove', move); off(); };
  };
  features.spotlight = (el) => {
    const { color = 'rgb(255 255 255 / .14)', size = 420 } = opts(el, 'spotlight');
    const s = document.createElement('i');
    s.className = 'w-spot';
    el.append(s);
    return pointer(el, (e) => {
      const r = el.getBoundingClientRect();
      s.style.opacity = 1;
      s.style.background = `radial-gradient(${size}px circle at ${e.clientX - r.left}px ${e.clientY - r.top}px, ${color}, transparent 70%)`;
    }, () => { s.style.opacity = 0; });
  };
  // Glass bends what's behind it. A picture holds which way each point bends, and the browser moves the page behind by it.
  // Only Chromium browsers can do that to a backdrop; others get the plain blur from the stylesheet.
  const BENDS = !!navigator.userAgentData || /Chrome\//.test(navigator.userAgent);
  let glassBox = null, glassCount = 0;
  // distance from every point inside the shape to its edge
  function edgeDistance(inside, w, h) {
    const FAR = 1e9, d = new Float32Array(w * h), n = Math.max(w, h) + 2, f = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1);
    for (let i = 0; i < d.length; i++) d[i] = inside[i] ? FAR : 0;
    const line = (at, step, len) => {
      f[0] = 0; f[len + 1] = 0; for (let i = 0; i < len; i++) f[i + 1] = d[at + i * step];
      let k = 0; v[0] = 0; z[0] = -FAR; z[1] = FAR;
      for (let q = 1; q < len + 2; q++) {
        let s; do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1);
        k++; v[k] = q; z[k] = s; z[k + 1] = FAR;
      }
      k = 0; for (let q = 1; q <= len; q++) { while (z[k + 1] < q) k++; d[at + (q - 1) * step] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
    };
    for (let x = 0; x < w; x++) line(x, w, h);
    for (let y = 0; y < h; y++) line(y * w, 1, w);
    for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
    return d;
  }
  function glassPictures(cs, W, H, o) {
    const s = Math.min(1, (o.type === 'blocks' ? 900 : 420) / Math.max(W, H)), w = Math.max(2, Math.round(W * s)), h = Math.max(2, Math.round(H * s));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
    const unit = (v, full) => (/%/.test(v) ? parseFloat(v) / 100 * full : parseFloat(v) || 0), poly = /^polygon\((?:evenodd,|nonzero,)?(.*)\)$/.exec(cs.clipPath || '');
    g.scale(w / W, h / H); g.beginPath();
    if (poly) poly[1].split(',').forEach((p) => { const [x, y] = p.trim().split(/\s+/); g.lineTo(unit(x, W), unit(y, H)); });
    else {
      const r = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((k) => { const [x, y] = cs[`border${k}Radius`].split(' '); return { x: unit(x, W), y: unit(y || x, H) }; });
      g.roundRect(0, 0, W, H, r);
    }
    g.fill(); const px = g.getImageData(0, 0, w, h).data, inside = new Uint8Array(w * h); for (let i = 0; i < inside.length; i++) inside[i] = px[i * 4 + 3] > 127 ? 1 : 0;
    const d = edgeDistance(inside, w, h), band = Math.max(2, Math.min(o.edge * s, Math.min(w, h) / 2)), height = new Float32Array(w * h), dome = (t) => Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
    for (let i = 0; i < d.length; i++) height[i] = dome(clamp(d[i] / band));
    // drops sit on the glass at random, always in the same places
    const drops = []; let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, size = Math.max(4, o.size);
    if (o.type === 'drops') for (let i = 0, n = Math.min(260, (W * H) / (size * size) * 0.9); i < n; i++) { const r = size * (0.12 + rand() * rand() * 0.55), x = rand() * W, y = rand() * H; if (!drops.some((q) => Math.hypot(q.x - x, q.y - y) < q.r + r)) drops.push({ x, y, r }); }
    const map = g.createImageData(w, h), shine = g.createImageData(w, h), at = (x, y) => height[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)], P = Math.PI * 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, X = (x + 0.5) / s, Y = (y + 0.5) / s, t = clamp(d[i] / band);
      let nx = 0, ny = 0; for (let k = 1; k < 3; k++) { nx += (at(x + k, y) - at(x - k, y)) / k; ny += (at(x, y + k) - at(x, y - k)) / k; }
      const len = Math.hypot(nx, ny) || 1, ux = nx / len, uy = ny / len, rim = t < 1 && inside[i] ? 1 - dome(t) : 0; let vx = 0, vy = 0, light = rim, lx = ux, ly = uy;
      if (o.type === 'liquid') { vx = ux * rim; vy = uy * rim; }
      else if (o.type === 'bubble') { const m = Math.max(W, H) / 2; vx = ((W / 2 - X) / m) * 0.75 + ux * rim * 0.25; vy = ((H / 2 - Y) / m) * 0.75 + uy * rim * 0.25; }
      else if (o.type === 'ribbed') { const u = ((X / size) % 1) * 2 - 1; vx = -u; light = Math.max(rim * 0.7, Math.abs(u) ** 6 * 0.45); if (light > rim * 0.7) { lx = -u; ly = -0.4; } }
      else if (o.type === 'wavy') { vx = Math.sin((Y / size) * P + Math.sin((X / size) * P * 0.6) * 1.4); vy = Math.cos((X / size) * P * 0.8 + Math.sin((Y / size) * P * 0.7) * 1.2); light = Math.max(rim, clamp(vx * vy) ** 3 * 0.5); if (light > rim) { lx = 0.7; ly = 0.7; } }
      else if (o.type === 'blocks') { vx = (Math.floor(X / size) + 0.5 - X / size) * 2; vy = (Math.floor(Y / size) + 0.5 - Y / size) * 2; }
      else if (o.type === 'drops') { light = rim * 0.6; for (const q of drops) { const a = (X - q.x) / q.r, b = (Y - q.y) / q.r, m = a * a + b * b; if (m < 1) { vx = -a; vy = -b; light = m ** 2.5; lx = -a; ly = -b; break; } } }
      map.data[i * 4] = 127.5 + vx * 127; map.data[i * 4 + 1] = 127.5 + vy * 127; map.data[i * 4 + 2] = 0; map.data[i * 4 + 3] = 255;
      // lit from the top left, with a weaker glow opposite
      const face = lx * 0.6 + ly * 0.8; shine.data[i * 4] = shine.data[i * 4 + 1] = shine.data[i * 4 + 2] = 255; shine.data[i * 4 + 3] = inside[i] ? 255 * o.shine * clamp(light ** 1.7 * (0.15 + 0.85 * Math.abs(face) ** 2 * (face > 0 ? 1 : 0.6)) + (d[i] / s < 1.8 ? 0.2 + 0.55 * Math.abs(ux * 0.6 + uy * 0.8) : 0)) : 0;
    }
    const out = (img) => { g.putImageData(img, 0, 0); return c.toDataURL(); };
    return { map: out(map), shine: o.shine ? out(shine) : '' };
  }
  const GLASS = { frosted: { blur: 14, bend: 0, edge: 14, size: 40 }, liquid: { blur: 2, bend: 46, edge: 34, size: 40 }, bubble: { blur: 0, bend: 60, edge: 40, size: 40 }, ribbed: { blur: 2, bend: 26, edge: 10, size: 26 }, wavy: { blur: 1, bend: 14, edge: 16, size: 90 }, drops: { blur: 5, bend: 40, edge: 12, size: 46 }, blocks: { blur: 3, bend: 0, edge: 10, size: 22 } };
  features.glass = (el) => {
    const raw = opts(el, 'glass'), type = Object.hasOwn(GLASS, raw.type) ? raw.type : 'liquid', num = (k, def, lo, hi) => clamp(Number.isFinite(+raw[k]) && raw[k] !== undefined ? +raw[k] : def, lo, hi), D = GLASS[type];
    const o = { type, blur: num('blur', D.blur, 0, 60), bend: num('bend', D.bend, 0, 300), edge: num('edge', D.edge, 2, 200), size: num('size', D.size, 6, 400), shine: num('shine', 0.7, 0, 1), fringe: num('fringe', type === 'liquid' ? 0.15 : 0, 0, 1), rich: num('rich', 1.3, 0, 3) };
    const id = `w-glass-${++glassCount}`; let filter = null, timer = 0, was = '';
    const draw = () => {
      const W = el.offsetWidth, H = el.offsetHeight; if (!W || !H) return;
      if (was === `${W}x${H}`) return; was = `${W}x${H}`;
      el.style.backgroundImage = el.style.backgroundSize = el.style.backgroundPosition = el.style.backgroundRepeat = el.style.backgroundOrigin = '';
      const cs = getComputedStyle(el), pic = glassPictures(cs, W, H, o), soft = `blur(${o.blur}px) saturate(${o.rich})`;
      if (BENDS && type !== 'frosted') {
        if (!glassBox || !glassBox.isConnected) { glassBox = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); glassBox.setAttribute('aria-hidden', 'true'); glassBox.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none'; document.body.append(glassBox); }
        const push = (type === 'blocks' ? o.size / 2 : o.bend) * 2, moved = (scale, out, only) => `<feDisplacementMap in="soft" in2="map" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="${out}"/>${only ? `<feColorMatrix in="${out}" values="${[0, 1, 2].map((k) => [0, 1, 2, 3, 4].map((j) => (j === k && k === only - 1 ? 1 : 0)).join(' ')).join(' ')} 0 0 0 1 0" result="${out}"/>` : ''}`;
        filter?.remove(); filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
        for (const [k, v] of Object.entries({ id, x: 0, y: 0, width: W, height: H, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) filter.setAttribute(k, v);
        filter.innerHTML = `<feImage href="${pic.map}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" result="map"/><feGaussianBlur in="SourceGraphic" stdDeviation="${o.blur}" result="soft"/>${o.fringe ? `${moved(push * (1 + o.fringe * 0.4), 'r', 1)}${moved(push, 'g', 2)}${moved(push * (1 - o.fringe * 0.4), 'b', 3)}<feBlend in="r" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="b" mode="screen"/>` : moved(push, 'all')}`;
        glassBox.append(filter); el.style.backdropFilter = `url(#${id}) saturate(${o.rich})`;
      } else { el.style.setProperty('-webkit-backdrop-filter', soft); el.style.backdropFilter = soft; }
      if (pic.shine && cs.backgroundClip !== 'text') {
        const more = (v) => (cs.backgroundImage === 'none' ? '' : `, ${v}`);
        Object.assign(el.style, { backgroundImage: `url("${pic.shine}")${more(cs.backgroundImage)}`, backgroundSize: `100% 100%${more(cs.backgroundSize)}`, backgroundPosition: `0 0${more(cs.backgroundPosition)}`, backgroundRepeat: `no-repeat${more(cs.backgroundRepeat)}`, backgroundOrigin: `border-box${more(cs.backgroundOrigin)}` });
      }
    };
    const watch = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(draw, was ? 120 : 0); }); watch.observe(el); draw();
    return () => { watch.disconnect(); clearTimeout(timer); filter?.remove(); for (const k of ['background-image', 'background-size', 'background-position', 'background-repeat', 'background-origin', 'backdrop-filter', '-webkit-backdrop-filter']) el.style.removeProperty(k); };
  };
  let follower = null;
  // one shape follows the pointer; the page sets how it looks and elements can change it while hovered
  function cursor() {
    if (follower) { follower.uses++; return follower; }
    const page = document.querySelector('[data-cursor]'), o = page ? opts(page, 'cursor') : null, type = o ? o.type || 'ring' : 'none';
    const size = (o && +o.size) || { ring: 34, both: 38, dot: 14, blob: 56, image: 40 }[type] || 14, speed = clamp((o && +o.speed) || 0.2, 0.03, 1);
    const wrap = document.createElement('div'), shape = document.createElement('i'), label = document.createElement('span');
    wrap.className = `w-cursor w-cursor-${type}${o && o.blend !== false && type !== 'image' ? ' is-blend' : ''}`;
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.setProperty('--cursor', (o && o.color) || 'currentColor');
    if (type === 'image' && o.src) shape.style.backgroundImage = `url("${o.src}")`;
    wrap.append(shape, label); document.body.append(wrap);
    const extra = [];
    const add = (cls, k, opacity) => { const g = document.createElement('div'); g.className = `w-cursor ${cls}${o.blend === false ? '' : ' is-blend'}`; g.style.setProperty('--cursor', o.color || 'currentColor'); g.style.opacity = 0; g.append(document.createElement('i')); document.body.append(g); extra.push({ g, k, opacity, x: 0, y: 0 }); };
    if (type === 'both') add('w-cursor-point', 1, 1);
    for (let i = 0; i < Math.min(12, (o && +o.trail) || 0); i++) add('w-cursor-tail', Math.max(0.05, 0.3 - i * 0.02), 0.5 * (1 - i / 14));
    if (o && o.hide) document.documentElement.classList.add('w-nocursor');

    const at = { x: 0, y: 0, w: size, h: size, r: size / 2 }, to = { ...at };
    let px = 0, py = 0, seen = false, over = null, link = null, raf = 0;
    const aim = () => {
      const own = over && opts(over, 'cursor-over'), how = own ? '' : link && o ? o.over || 'grow' : '';
      const image = own && own.src, words = own && own.label;
      Object.assign(to, { x: px, y: py, w: size, h: size });
      wrap.classList.toggle('is-fill', how === 'fill' || !!words);
      wrap.classList.toggle('has-label', !!words); wrap.classList.toggle('has-image', !!image);
      if (label.textContent !== (words || '')) label.textContent = words || '';
      wrap.style.setProperty('--cursor', (own && own.color) || (o && o.color) || 'currentColor');
      if (type !== 'image' || image) shape.style.backgroundImage = image ? `url("${image}")` : ''; else if (o.src) shape.style.backgroundImage = `url("${o.src}")`;
      if (own) to.w = to.h = +own.size || (words ? 88 : image ? 96 : size * 2);
      else if (how === 'grow' || how === 'fill') to.w = to.h = size * 1.9;
      else if (how === 'shrink') to.w = to.h = size * 0.5;
      to.r = to.h / 2;
      if (how === 'stick') { const r = link.getBoundingClientRect(); Object.assign(to, { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width + 12, h: r.height + 12, r: (parseFloat(getComputedStyle(link).borderTopLeftRadius) || 4) + 6 }); }
      wrap.style.opacity = seen && (o || own) ? 1 : 0;
    };
    const loop = () => {
      raf = requestAnimationFrame(loop); aim();
      const k = REDUCED ? 1 : speed;
      at.x = lerp(at.x, to.x, k); at.y = lerp(at.y, to.y, k);
      for (const p of ['w', 'h', 'r']) at[p] = lerp(at[p], to[p], REDUCED ? 1 : 0.18);
      wrap.style.transform = `translate(${at.x}px,${at.y}px)`;
      shape.style.width = `${at.w}px`; shape.style.height = `${at.h}px`; shape.style.borderRadius = `${at.r}px`;
      let hx = px, hy = py;
      extra.forEach((e) => { e.x = lerp(e.x, hx, e.k); e.y = lerp(e.y, hy, e.k); if (e.k < 1) { hx = e.x; hy = e.y; } e.g.style.transform = `translate(${e.x}px,${e.y}px)`; e.g.style.opacity = seen && !over ? e.opacity : 0; });
    };
    const move = (e) => {
      if (e.pointerType === 'touch') return;
      px = e.clientX; py = e.clientY;
      if (!seen) { at.x = px; at.y = py; extra.forEach((x) => { x.x = px; x.y = py; }); }
      seen = true;
      const t = e.target.closest ? e.target : null;
      over = t && t.closest('[data-cursor-over]'); link = t && t.closest('a,button,summary,[role=button],[data-actions],[data-tilt]');
    };
    const leave = () => { seen = false; };
    addEventListener('pointermove', move); document.documentElement.addEventListener('pointerleave', leave);
    loop();
    follower = { uses: 1, off() { if (--this.uses) return; cancelAnimationFrame(raf); removeEventListener('pointermove', move); document.documentElement.removeEventListener('pointerleave', leave); wrap.remove(); extra.forEach((e) => e.g.remove()); document.documentElement.classList.remove('w-nocursor'); follower = null; } };
    return follower;
  }
  features.cursor = features['cursor-over'] = () => {
    if (!FINE_POINTER || (REDUCED && !document.querySelector('[data-cursor-over]'))) return;
    const c = cursor();
    return () => c.off();
  };
  features.trail = (el) => {
    const { spacing = 90 } = opts(el, 'trail');
    const imgs = [...el.querySelectorAll('img')];
    if (!imgs.length) return;
    let lx = 0, ly = 0, i = 0;
    return pointer(el, (e) => {
      if (Math.hypot(e.clientX - lx, e.clientY - ly) < spacing) return;
      lx = e.clientX; ly = e.clientY;
      const r = el.getBoundingClientRect(), img = imgs[i++ % imgs.length];
      img.style.left = `${lx - r.left}px`; img.style.top = `${ly - r.top}px`; img.style.zIndex = i;
      img.animate([{ opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, offset: 0.2 }, { opacity: 1, scale: 1, offset: 0.6 }, { opacity: 0, scale: 0.8 }], { duration: 1100, easing: 'ease-out' });
    });
  };

  const NOISE = `
    float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}`;
  const shaders = {
    mesh: `vec3 c=vec3(0.);float w=0.;for(int i=0;i<4;i++){float k=float(i);
      vec2 q=vec2(.5*ar,.5)+vec2(sin(t*.31+k*2.1)*.45*ar,cos(t*.27+k*1.7)*.42);if(i==0)q=mix(q,m,.35);
      float d=exp(-dot(p-q,p-q)*5.5*u_scale);c+=col(i)*d;w+=d;}o=c/max(w,.0001);`,
    aurora: `vec2 q=p*u_scale;float n=fbm(vec2(q.x*1.6-t*.12,t*.1)+m*.15);
      float a=smoothstep(.55,0.,abs(uv.y-.32-n*.62)),b=smoothstep(.42,0.,abs(uv.y-.15-fbm(vec2(q.x*2.3+t*.1,t*.07+4.))*.8));
      o=mix(col(0),col(1),a*.85);o=mix(o,col(2),b*.7*(.5+.5*noise(vec2(q.x*9.,t*.6))));o=mix(o,col(3),a*b*.8);`,
    liquid: `vec2 q=p*1.7*u_scale;vec2 r=vec2(fbm(q+t*.12),fbm(q+vec2(5.2,1.3)-t*.1));vec2 s=vec2(fbm(q+3.*r+vec2(1.7,9.2)+m*.6),fbm(q+3.*r+vec2(8.3,2.8)));
      float f=fbm(q+3.*s);o=mix(col(0),col(1),clamp(f*f*3.2,0.,1.));o=mix(o,col(2),clamp(length(s)*.75,0.,1.));o=mix(o,col(3),clamp(s.x*s.x*f*1.6,0.,1.));`,
    waves: `o=col(0);for(int i=0;i<9;i++){float k=float(i);float y=.5+sin(uv.x*3.*u_scale+t*.5+k*.42)*.14*sin(t*.2+k*.3)+(k-4.)*.045+(m.y-.5)*.12*sin(uv.x*3.14);
      float d=abs(uv.y-y);vec3 cc=mix(mix(col(1),col(2),k/8.),col(3),uv.x*.6);o+=cc*(.0016/(d+.0012))*.42;}`,
    grid: `vec2 q=p-m;float d=length(q);vec2 g=p*22.*u_scale+q/(d+.25)*.7*sin(t*1.2-d*9.);vec2 f=fract(g)-.5;
      float dotv=smoothstep(.16+.2*exp(-d*3.5),.0,length(f)-.05);float glow=exp(-d*2.6);o=mix(col(0),mix(col(1),col(2),glow),dotv*(.25+glow));o+=col(3)*glow*.12;`,
    stars: `o=col(0);for(int i=0;i<4;i++){float k=float(i);float z=fract(k*.25+t*.04);vec2 q=(p-vec2(.5*ar,.5)-(m-.5)*.1*z)*mix(16.,1.5,z)*u_scale+k*17.3;
      vec2 id=floor(q),f=fract(q)-.5;float h=hash(id);vec2 off=(vec2(h,fract(h*34.7))-.5)*.4;float d=length(f-off);float s=.012/(d+.004)*step(.72,h)*smoothstep(.29,.02,d);
      o+=mix(col(1),col(2),fract(h*91.))*s*smoothstep(0.,.3,z)*smoothstep(1.,.7,z);}`,
    halftone: `vec2 g=p*46.*u_scale;vec2 id=floor(g)/(46.*u_scale),f=fract(g)-.5;float n=fbm(id*2.6+vec2(t*.15,-t*.1)+m*.4);
      float r=smoothstep(.28,.75,n)*.62;float k=smoothstep(r,r-.09,length(f));o=mix(col(0),mix(col(1),col(2),uv.y+n*.4),k);`,
    ripple: `float d=length(p-m);float w=sin(d*34.*u_scale-t*3.)*exp(-d*2.4);float n=fbm(p*2.+w*.25+t*.05);
      o=mix(col(0),col(1),n+w*.35);o=mix(o,col(2),smoothstep(.2,.9,w));o+=col(3)*pow(max(w,0.),6.)*.6;`,
  };
  const toRgb = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 1;
    const x = c.getContext('2d', { willReadFrequently: true });
    return (css) => { x.clearRect(0, 0, 1, 1); x.fillStyle = '#000'; x.fillStyle = css; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255); };
  })();
  const resolveColor = (el, c) => { const m = /^var\((--[\w-]+)\)$/.exec(c || ''); return m ? getComputedStyle(el).getPropertyValue(m[1]).trim() : c; };

  function fillCanvas(el, cls) {
    const c = document.createElement('canvas');
    c.className = cls; c.setAttribute('aria-hidden', 'true');
    el.prepend(c);
    return c;
  }
  features.shader = (el) => {
    const o = opts(el, 'shader');
    const c = fillCanvas(el, 'w-fill');
    const gl = c.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: EDITOR });
    if (!gl) { c.remove(); return; }
    const frag = `precision highp float;uniform vec2 u_res,u_mouse;uniform float u_time,u_scale,u_grain;uniform vec3 u_c0,u_c1,u_c2,u_c3;${NOISE}
      vec3 col(int i){return i==0?u_c0:i==1?u_c1:i==2?u_c2:u_c3;}
      void main(){vec2 uv=gl_FragCoord.xy/u_res;float ar=u_res.x/u_res.y;vec2 p=vec2(uv.x*ar,uv.y),m=vec2(u_mouse.x*ar,u_mouse.y);float t=u_time;vec3 o=vec3(0.);
      ${shaders[o.type] || shaders.mesh}
      o+=(hash(gl_FragCoord.xy+fract(t))-.5)*u_grain;gl_FragColor=vec4(o,1.);}`;
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error('Shader:', gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const u = (n) => gl.getUniformLocation(prog, n);
    const colors = o.colors || ['#0b1020', '#2f6bff', '#ff5c8a', '#ffd166'];
    colors.forEach((k, i) => gl.uniform3fv(u('u_c' + i), toRgb(resolveColor(el, k))));
    gl.uniform1f(u('u_scale'), o.scale || 1); gl.uniform1f(u('u_grain'), o.grain ?? 0.04);
    const uT = u('u_time'), uR = u('u_res'), uM = u('u_mouse');
    let mx = 0.5, my = 0.5, tmx = 0.5, tmy = 0.5;
    const move = (e) => { const r = el.getBoundingClientRect(); tmx = (e.clientX - r.left) / r.width; tmy = 1 - (e.clientY - r.top) / r.height; };
    if (o.mouse !== false) addEventListener('pointermove', move);
    const draw = (t) => {
      const dpr = Math.min(devicePixelRatio, 1.5), w = Math.max(1, Math.round(el.clientWidth * dpr)), h = Math.max(1, Math.round(el.clientHeight * dpr));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; gl.viewport(0, 0, w, h); }
      mx = lerp(mx, tmx, 0.06); my = lerp(my, tmy, 0.06);
      gl.uniform1f(uT, 10 + t * (o.speed ?? 1)); gl.uniform2f(uR, w, h); gl.uniform2f(uM, mx, my);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    let off = () => {};
    if (REDUCED) draw(0); else off = whileVisible(el, draw);
    return () => { off(); removeEventListener('pointermove', move); const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); c.remove(); };
  };

  features.particles = (el) => {
    const o = { type: 'network', count: 80, size: 2, speed: 1, color: '#ffffff', ...opts(el, 'particles') };
    const c = fillCanvas(el, 'w-fill'), x = c.getContext('2d');
    const color = resolveColor(el, o.color);
    const [cr, cg, cb] = toRgb(color).map((v) => Math.round(v * 255));
    let W = 0, H = 0, mouse = null, ps = [];
    const rnd = (a, b) => a + Math.random() * (b - a);
    const spawn = (p = {}, fresh) => {
      const up = o.type === 'rise', down = o.type === 'snow' || o.type === 'confetti';
      Object.assign(p, { x: rnd(0, W), y: fresh ? (up ? H + 10 : down ? -10 : rnd(0, H)) : rnd(0, H), s: rnd(0.5, 1.3) * o.size, a: rnd(0.35, 1), r: rnd(0, 6.3), hue: rnd(0, 360) | 0 });
      p.vx = down ? rnd(-14, 14) : up ? rnd(-8, 8) : rnd(-22, 22);
      p.vy = down ? rnd(24, 70) : up ? -rnd(18, 55) : rnd(-22, 22);
      return p;
    };
    const move = (e) => { const r = el.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: e.clientY - r.top }; if (mouse.x < 0 || mouse.y < 0 || mouse.x > W || mouse.y > H) mouse = null; };
    addEventListener('pointermove', move);
    const draw = (t, dt) => {
      const w = el.clientWidth, h = el.clientHeight, dpr = Math.min(devicePixelRatio, 2);
      if (w !== W || h !== H) { W = w; H = h; c.width = w * dpr; c.height = h * dpr; ps = Array.from({ length: Math.min(600, o.count) }, () => spawn()); }
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
      for (const p of ps) {
        if (mouse) { const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy); if (d < 110 && d > 0) { p.x += (dx / d) * (110 - d) * dt * 2.4; p.y += (dy / d) * (110 - d) * dt * 2.4; } }
        p.x += (p.vx + (o.type === 'snow' ? Math.sin(t + p.r) * 16 : 0)) * dt * o.speed; p.y += p.vy * dt * o.speed;
        if (o.type === 'network' || o.type === 'fireflies') { if (p.x < 0 || p.x > W) { p.vx *= -1; p.x = clamp(p.x, 0, W); } if (p.y < 0 || p.y > H) { p.vy *= -1; p.y = clamp(p.y, 0, H); } }
        else if (p.y > H + 12 || p.y < -12 || p.x < -20 || p.x > W + 20) spawn(p, true);
        const alpha = o.type === 'fireflies' ? p.a * (0.5 + 0.5 * Math.sin(t * 2 + p.r * 3)) : p.a;
        x.fillStyle = o.type === 'confetti' ? `hsl(${p.hue} 90% 60%)` : `rgb(${cr} ${cg} ${cb} / ${alpha})`;
        if (o.type === 'confetti') { x.save(); x.translate(p.x, p.y); x.rotate(p.r + t * 2); x.fillRect(-p.s * 2, -p.s, p.s * 4, p.s * 2); x.restore(); }
        else { if (o.type === 'fireflies') { x.shadowBlur = 14; x.shadowColor = color; } x.beginPath(); x.arc(p.x, p.y, p.s, 0, 6.29); x.fill(); x.shadowBlur = 0; }
      }
      if (o.type === 'network') {
        x.lineWidth = 0.7;
        for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
          const d = Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y);
          if (d < 120) { x.strokeStyle = `rgb(${cr} ${cg} ${cb} / ${(1 - d / 120) * 0.45})`; x.beginPath(); x.moveTo(ps[i].x, ps[i].y); x.lineTo(ps[j].x, ps[j].y); x.stroke(); }
        }
      }
    };
    let off = () => {};
    if (REDUCED) draw(0, 0); else off = whileVisible(el, draw);
    return () => { off(); removeEventListener('pointermove', move); c.remove(); };
  };

  features.frames = (el) => {
    const o = { fps: 12, mode: 'loop', ...opts(el, 'frames') };
    const imgs = [...el.querySelectorAll(':scope > img')];
    if (imgs.length < 2) return;
    let cur = 0;
    const show = (i) => { imgs[cur].classList.remove('is-on'); cur = clamp(i, 0, imgs.length - 1); imgs[cur].classList.add('is-on'); };
    const n = imgs.length;
    if (o.mode === 'scroll') return onScroll(() => show(Math.floor(progressOf(el) * (n - 0.001))));
    if (REDUCED) return;
    let start = 0, playing = o.mode !== 'hover';
    if (o.mode === 'hover') { el.addEventListener('pointerenter', () => { playing = true; start = -1; }); el.addEventListener('pointerleave', () => { playing = false; show(0); }); }
    return whileVisible(el, (t) => {
      if (!playing) return;
      if (start === -1) start = t;
      const f = Math.floor((t - start) * o.fps);
      if (o.mode === 'once') show(f);
      else if (o.mode === 'pingpong') { const k = f % (2 * n - 2); show(k < n ? k : 2 * n - 2 - k); }
      else show(f % n);
    });
  };
  // some Lottie files carry code (After Effects expressions). Where a page's rules don't let it run, as in the editor, the rest still plays
  let evals;
  const mayRun = () => { if (evals === undefined) { try { evals = !window.WEBBY_EDITOR && !!new Function('return 1')(); } catch { evals = false; } } return evals; };
  const noCode = (v) => { if (v && typeof v === 'object') { if (typeof v.x === 'string' && 'k' in v && !mayRun()) delete v.x; Object.values(v).forEach(noCode); } return v; };
  features.lottie = (el) => {
    const o = { loop: true, mode: 'auto', ...opts(el, 'lottie') };
    if (!o.src || !window.lottie) return;
    const a = lottie.loadAnimation({ container: el, renderer: 'svg', loop: o.loop && o.mode === 'auto', autoplay: o.mode === 'auto' && !REDUCED, path: o.src });
    const r = a.renderer, start = r.configAnimation; r.configAnimation = (d) => start.call(r, noCode(d));
    a.setSpeed(o.speed || 1);
    if (o.mode === 'hover') { el.addEventListener('pointerenter', () => a.goToAndPlay(0)); }
    const off = o.mode === 'scroll' ? onScroll(() => a.totalFrames && a.goToAndStop(progressOf(el) * (a.totalFrames - 1), true)) : null;
    return () => { if (off) off(); a.destroy(); };
  };
  features.marquee = (el) => {
    const o = { speed: 60, ...opts(el, 'marquee') };
    const track = el.firstElementChild;
    if (!track || REDUCED) return;
    const base = track.scrollWidth;
    if (!base) return;
    const copies = Math.ceil(el.clientWidth / base) + 1;
    const orig = [...track.children];
    for (let i = 0; i < copies; i++) orig.forEach((n) => { const k = n.cloneNode(true); k.setAttribute('aria-hidden', 'true'); k.removeAttribute('id'); k.dataset.clone = ''; track.append(k); });
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const dist = base + gap;
    const a = track.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-dist}px)` }], { duration: (dist / o.speed) * 1000, iterations: Infinity, direction: o.reverse ? 'reverse' : 'normal' });
    if (o.pause) { el.addEventListener('pointerenter', () => a.pause()); el.addEventListener('pointerleave', () => a.play()); }
    return () => { a.cancel(); track.querySelectorAll('[data-clone]').forEach((n) => n.remove()); };
  };
  features.compare = (el) => {
    const set = (x) => { const r = el.getBoundingClientRect(); el.style.setProperty('--split', `${clamp((x - r.left) / r.width) * 100}%`); };
    let down = false;
    el.addEventListener('pointerdown', (e) => { down = true; el.setPointerCapture(e.pointerId); set(e.clientX); });
    el.addEventListener('pointermove', (e) => { if (down) set(e.clientX); });
    el.addEventListener('pointerup', () => { down = false; });
  };

  features.slider = (el) => {
    const o = { arrows: true, dots: true, autoplay: 0, ...opts(el, 'slider') };
    const track = el.firstElementChild;
    if (!track) return;
    const slides = [...track.children];
    const step = () => (slides[1] ? slides[1].offsetLeft - slides[0].offsetLeft : track.clientWidth) || 1;
    const index = () => Math.round(track.scrollLeft / step());
    const last = () => Math.round((track.scrollWidth - track.clientWidth) / step());
    const go = (i) => { const n = last(); track.scrollTo({ left: (i > n ? 0 : i < 0 ? n : i) * step(), behavior: REDUCED ? 'auto' : 'smooth' }); };
    const btn = (cls, label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; };
    if (o.arrows) el.append(btn('w-arrow w-prev', 'Previous slide', () => go(index() - 1)), btn('w-arrow w-next', 'Next slide', () => go(index() + 1)));
    if (o.dots) {
      const dots = document.createElement('div'); dots.className = 'w-dots';
      slides.slice(0, last() + 1).forEach((_, i) => dots.append(btn('', `Go to slide ${i + 1}`, () => go(i))));
      el.append(dots);
      const mark = () => [...dots.children].forEach((d, i) => d.classList.toggle('is-on', i === index()));
      track.addEventListener('scroll', () => requestAnimationFrame(mark), { passive: true }); mark();
    }
    if (o.autoplay && !REDUCED) {
      let hold = false;
      el.addEventListener('pointerenter', () => { hold = true; }); el.addEventListener('pointerleave', () => { hold = false; });
      setInterval(() => { if (!hold && !document.hidden) go(index() + 1); }, o.autoplay);
    }
  };
  features.tabs = (el) => {
    const panels = [...el.children];
    const bar = document.createElement('div'); bar.className = 'w-tabs'; bar.setAttribute('role', 'tablist');
    const pick = (i) => { panels.forEach((p, k) => { p.hidden = k !== i; }); [...bar.children].forEach((b, k) => { b.classList.toggle('is-on', k === i); b.setAttribute('aria-selected', k === i); b.tabIndex = k === i ? 0 : -1; }); };
    panels.forEach((p, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.textContent = p.getAttribute('data-tab') || `Tab ${i + 1}`;
      b.addEventListener('click', () => pick(i));
      b.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = (i + d + panels.length) % panels.length; pick(n); bar.children[n].focus(); } });
      p.setAttribute('role', 'tabpanel'); bar.append(b);
    });
    el.prepend(bar); pick(0);
  };

  // one of a group is the active one: a menu item, a page number, a choice
  const pickOne = (t, name) => {
    const group = t.closest('nav,[role=group],[role=tablist],ul,ol') || t.parentElement; if (!group) return;
    group.querySelectorAll('[data-pick]').forEach((x) => { if (x.dataset.pick !== name) return; x.classList.toggle(name, x === t); if (x.matches('a')) x === t ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'); else x.setAttribute('aria-pressed', String(x === t)); });
  };
  features.actions = (el) => {
    const list = opts(el, 'actions');
    if (!Array.isArray(list)) return;
    const mine = list.find((a) => a.do === 'pick' && !a.target);
    if (mine) {
      const name = mine.value || 'is-active'; el.dataset.pick = name; if (el.classList.contains(name)) el.setAttribute(el.matches('a') ? 'aria-current' : 'aria-pressed', el.matches('a') ? 'page' : 'true');
      // on a real site, the link to the page you're on starts out active
      if (el.matches('a[href]') && !/^#/.test(el.getAttribute('href')) && new URL(el.href, location.href).pathname.replace(/index\.html$/, '') === location.pathname.replace(/index\.html$/, '') && !new URL(el.href, location.href).hash) requestAnimationFrame(() => pickOne(el, name));
    }
    if (!el.matches('a,button,input')) {
      el.tabIndex = 0; el.setAttribute('role', 'button');
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === el) el.click(); });
    }
    el.addEventListener('click', (e) => {
      list.forEach((a) => {
        const t = a.target ? document.querySelector(a.target) : el;
        if (!t) return;
        if (el.tagName === 'A' && !(a.do === 'pick' && !/^(#.*)?$/.test(el.getAttribute('href') || ''))) e.preventDefault();
        const hidden = getComputedStyle(t).display === 'none';
        const show = () => { t.classList.remove('is-hidden'); t.classList.add('is-shown'); t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: REDUCED ? 0 : 250 }); };
        const hide = () => { t.animate([{ opacity: 1 }, { opacity: 0 }], { duration: REDUCED ? 0 : 200 }).onfinish = () => { t.classList.remove('is-shown'); t.classList.add('is-hidden'); }; };
        if (a.do === 'show') show();
        else if (a.do === 'hide') hide();
        else if (a.do === 'toggle') (hidden ? show : hide)();
        else if (a.do === 'play') playClick(t);
        else if (a.do === 'scroll') t.scrollIntoView({ behavior: 'smooth' });
        else if (a.do === 'class') { const on = t.classList.toggle(a.value || 'is-active'); if (t === el && el.matches('button')) el.setAttribute('aria-pressed', String(on)); }
        else if (a.do === 'pick') pickOne(t, a.value || 'is-active');
      });
    });
  };

  const root = document.documentElement;
  const recolour = new Set();
  function lookChanged() { recolour.forEach((again) => again()); dispatchEvent(new CustomEvent('webby:look')); }
  // a copied page asks for its links here, and only known places open
  features.live = (el) => {
    const o = opts(el, 'live'), key = (u) => (u.host + u.pathname).replace(/\/index\.html?$/i, '/').replace(/\/$/, '').toLowerCase();
    let loads = 0;
    const load = () => { if (++loads > 1) { el.removeAttribute('srcdoc'); el.src = 'about:blank'; loads = -1e9; } };
    const hear = (e) => {
      if (e.source !== el.contentWindow || e.origin !== (EDITOR ? location.origin : 'null') || !e.data?.webbyLive) return;
      if (e.data.ready) flip();
      if (e.data.ready) el.style.backgroundImage = 'none';
      if (EDITOR || typeof e.data.go !== 'string') return;
      let u; try { u = new URL(e.data.go); } catch { return; }
      if (!/^https?:$/.test(u.protocol) || !navigator.userActivation?.isActive) return;
      const own = o.links && Object.hasOwn(o.links, u.href.slice(0, 600)) && o.links[u.href.slice(0, 600)];
      if (own) { if (/^https?:/i.test(own)) open(own, '_blank', 'noopener,noreferrer'); else if (!/^[a-z][a-z\d+.-]*:/i.test(own)) location.href = own; return; }
      const page = Object.hasOwn(o.pages, key(u)) && o.pages[key(u)];
      if (page) location.href = page; else if (o.out.includes(u.host)) open(u.href, '_blank', 'noopener,noreferrer');
    };
    const light = matchMedia('(prefers-color-scheme: dark)'), flip = () => { if (!o.flip) return; const now = document.documentElement.dataset.look || (o.auto ? (light.matches ? 'dark' : 'light') : o.flip.base); el.contentWindow?.postMessage({ flip: { ...o.flip, to: now === o.flip.base ? 'a' : 'b' } }, '*'); };
    const turned = new MutationObserver(flip); if (o.flip) { turned.observe(document.documentElement, { attributes: true, attributeFilter: ['data-look'] }); light.addEventListener('change', flip); }
    let px = -1, py = -1, due = 0;
    const send = () => { due = 0; const d = document.scrollingElement; el.contentWindow?.postMessage({ follow: [d.scrollTop / Math.max(1, d.scrollHeight - innerHeight), px, py] }, '*'); };
    const follow = (e) => { if (e.type === 'pointermove') { const r = el.getBoundingClientRect(); px = (e.clientX - r.left) / (r.width || 1); py = (e.clientY - r.top) / (r.height || 1); } due ||= requestAnimationFrame(send); };
    if (o.follow) { addEventListener('scroll', follow, { passive: true }); addEventListener('pointermove', follow, { passive: true }); }
    el.addEventListener('load', load); addEventListener('message', hear);
    return () => { turned.disconnect(); light.removeEventListener('change', flip); removeEventListener('scroll', follow); removeEventListener('pointermove', follow); el.removeEventListener('load', load); removeEventListener('message', hear); };
  };
  features['look-toggle'] = (el) => {
    const o = opts(el, 'look-toggle'), other = o.base === 'dark' ? 'light' : 'dark', system = matchMedia(`(prefers-color-scheme: ${other})`);
    const now = () => root.dataset.look || (o.auto !== false && system.matches ? other : o.base || 'light');
    const show = () => { root.dataset.look = now(); };
    const click = (e) => {
      e.preventDefault();
      root.dataset.look = now() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('look', root.dataset.look); } catch { }
      lookChanged();
    };
    if (EDITOR) return () => {};
    let saved = null; try { saved = localStorage.getItem('look'); } catch { }
    const follow = () => { if (saved || o.auto === false) return; let s = null; try { s = localStorage.getItem('look'); } catch { } if (!s) { delete root.dataset.look; show(); lookChanged(); } };
    const key = (e) => { if (!el.matches('button, a, summary') && ['Enter', ' '].includes(e.key)) click(e); };
    show(); el.addEventListener('click', click); el.addEventListener('keydown', key); system.addEventListener('change', follow);
    return () => { el.removeEventListener('click', click); el.removeEventListener('keydown', key); system.removeEventListener('change', follow); };
  };

  function mount(name, el) {
    try { return features[name](el) || (() => {}); }
    catch (err) { console.error(`webby.js: "${name}" failed on`, el, err); return () => {}; }
  }
  function init(root = document) {
    Object.keys(features).forEach((name) => root.querySelectorAll(`[data-${name}]`).forEach((el) => {
      let off = mount(name, el);
      if (['shader', 'particles'].includes(name) && /var\(/.test(el.getAttribute(`data-${name}`))) recolour.add(() => { off(); off = mount(name, el); });
    }));
    if (window.Lenis && document.documentElement.hasAttribute('data-smooth') && !REDUCED) {
      const lenis = new Lenis({ lerp: 0.1, anchors: true });
      const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
      requestAnimationFrame(raf);
      window.Webby.lenis = lenis;
    }
  }

  window.Webby = { init, mount, features, reveals, playReveal, playText, playClick, progressOf, refresh: queueScroll };
  if (!EDITOR) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init());
    else init();
  }
})();
