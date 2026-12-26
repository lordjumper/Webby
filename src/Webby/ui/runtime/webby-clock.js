// only used while Webby records a video: time stands still until step() moves it
(() => {
  const raf = requestAnimationFrame.bind(window), later = setTimeout.bind(window), stopLater = clearTimeout.bind(window), RealDate = Date, began = RealDate.now(), real = performance.now.bind(performance);
  let now = 0, id = 1;
  const frames = new Map(), timers = new Map(), known = new WeakMap(), clips = new Map();
  const guard = (fn, ...a) => { try { fn(...a); } catch (e) { later(() => { throw e; }); } };
  performance.now = () => now;
  window.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(began + now); } static now() { return Math.round(began + now); } };
  window.requestAnimationFrame = (fn) => { frames.set(id, fn); return id++; };
  window.cancelAnimationFrame = (k) => { frames.delete(k); };
  const timer = (every) => (fn, ms = 0, ...a) => { const wait = Math.max(every ? 4 : 0, +ms || 0); timers.set(id, { at: now + wait, every: every ? wait : 0, fn: typeof fn === 'function' ? fn : () => (0, eval)(String(fn)), a }); return id++; };
  window.setTimeout = timer(false); window.setInterval = timer(true);
  window.clearTimeout = window.clearInterval = (k) => { timers.delete(k); };

  // animations made by CSS and by script are held still and moved by hand
  const A = Animation.prototype, play = A.play, pause = A.pause, cancel = A.cancel, finish = A.finish, reverse = A.reverse, state = Object.getOwnPropertyDescriptor(A, 'playState');
  const own = (a) => a.timeline instanceof DocumentTimeline;
  const hold = (a) => { let k = known.get(a); if (!k) { k = { on: state.get.call(a) === 'running' }; known.set(a, k); if (k.on) { pause.call(a); a.currentTime = 0; } } else if (!k.on && state.get.call(a) === 'running') { const t = a.currentTime; pause.call(a); a.currentTime = t ?? 0; k.on = true; } return k; };
  A.play = function () { if (!own(this)) return play.call(this); play.call(this); const t = this.currentTime; pause.call(this); this.currentTime = t ?? 0; known.set(this, { on: true }); };
  A.reverse = function () { if (!own(this)) return reverse.call(this); reverse.call(this); const t = this.currentTime; pause.call(this); this.currentTime = t; known.set(this, { on: true }); };
  A.pause = function () { pause.call(this); if (own(this)) known.set(this, { on: false }); };
  A.cancel = function () { known.set(this, { on: false }); cancel.call(this); };
  Object.defineProperty(A, 'playState', { ...state, get() { return known.get(this)?.on ? 'running' : state.get.call(this); } });
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...a) { const x = animate.apply(this, a); if (own(x)) { pause.call(x); x.currentTime = 0; known.set(x, { on: true }); } return x; };
  const move = (ms) => document.getAnimations().forEach((a) => {
    if (!own(a)) return;
    const k = hold(a); if (!k.on) return;
    const rate = a.playbackRate, to = (a.currentTime ?? 0) + ms * rate, end = a.effect?.getComputedTiming().endTime ?? 0;
    if (rate > 0 ? to >= end : to <= 0) { k.on = false; try { finish.call(a); } catch { a.currentTime = rate > 0 ? end : 0; } } else a.currentTime = to;
  });

  const M = HTMLMediaElement.prototype, playClip = M.play, pauseClip = M.pause, stopped = Object.getOwnPropertyDescriptor(M, 'paused');
  M.play = function () { clips.set(this, true); return Promise.resolve(); };
  M.pause = function () { clips.set(this, false); pauseClip.call(this); };
  Object.defineProperty(M, 'paused', { ...stopped, get() { return clips.has(this) ? !clips.get(this) : stopped.get.call(this); } });
  const moveClips = (ms) => Promise.all([...document.querySelectorAll('video')].map((v) => {
    if (!clips.has(v)) { clips.set(v, v.autoplay || !stopped.get.call(v)); pauseClip.call(v); v.currentTime = 0; }
    if (!clips.get(v) || !v.duration || !ms) return null;
    let t = v.currentTime + (ms / 1000) * v.playbackRate; if (t >= v.duration) { if (v.loop) t %= v.duration; else { clips.set(v, false); t = v.duration; } }
    return new Promise((r) => { const done = () => { stopLater(w); v.removeEventListener('seeked', done); r(); }, w = later(done, 700); v.addEventListener('seeked', done); v.currentTime = t; });
  }));

  const drawn = () => new Promise((r) => raf(() => raf(r)));
  // copied pages run in sealed frames with this same clock
  const others = (ms) => Promise.all([...document.querySelectorAll('iframe')].map((f) => new Promise((r) => {
    const key = Math.random(), hear = (e) => { if (e.source === f.contentWindow && e.data?.webbyMoved === key) end(); }, end = () => { stopLater(w); removeEventListener('message', hear); r(); }, w = later(end, 400);
    addEventListener('message', hear); f.contentWindow?.postMessage({ webbyMove: key, ms }, '*');
  })));
  async function go(ms) {
    const to = now + ms;
    for (let n = 0; n < 5000; n++) {
      let next = null; for (const [k, t] of timers) if (t.at <= to && (!next || t.at < next[1].at)) next = [k, t];
      if (!next) break;
      const [k, t] = next; now = Math.max(now, t.at); if (t.every) t.at += t.every; else timers.delete(k);
      guard(t.fn, ...t.a); await null;
    }
    now = to; move(ms);
    const due = [...frames.values()]; frames.clear(); due.forEach((fn) => guard(fn, now));
    await Promise.all([moveClips(ms), others(ms)]);
  }
  addEventListener('message', async (e) => { if (e.source === parent && parent !== window && e.data?.webbyMove) { e.stopImmediatePropagation(); await go(+e.data.ms || 0); parent.postMessage({ webbyMoved: e.data.webbyMove }, '*'); } }, true);

  window.webbyClock = {
    async step(ms, y) { if (y !== null && y !== undefined) scrollTo({ top: y, behavior: 'instant' }); await go(ms); await drawn(); return true; },
    // pictures, fonts and models load in real time while the page's own clock waits
    async ready() {
      document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; });
      await Promise.race([document.fonts.ready, new Promise((r) => later(r, 8000))]);
      let last = -1, calm = real(); const start = real();
      while (real() - start < 20000 && real() - calm < 700) {
        await go(0); await drawn(); await new Promise((r) => later(r, 60));
        const n = performance.getEntriesByType('resource').length, busy = [...document.images].some((i) => !i.complete);
        if (n !== last || busy) { last = n; calm = real(); }
      }
      return true;
    },
  };
})();
