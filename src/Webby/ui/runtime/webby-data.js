/*! webby-data.js: webby.data(table), webby.auth, webby.consent */
(function () {
  'use strict';
  const cfg = window.WEBBY_DATA || {};
  const sb = cfg.supabase && window.supabase ? window.supabase.createClient(cfg.supabase.url, cfg.supabase.key, { auth: { flowType: 'pkce' } }) : null;
  const table = (name) => { const t = (cfg.tables || {})[name]; if (!t) throw new Error(`There is no table called ${name}.`); return t; };
  // same-origin redirects only
  const safeNext = (v) => { try { const u = new URL(asked || v || cfg.afterSignIn || 'index.html', document.baseURI); return u.origin === location.origin ? u.href : new URL('index.html', document.baseURI).href; } catch { return new URL('index.html', document.baseURI).href; } };
  const asked = new URLSearchParams(location.search).get('next');
  const SB = { microsoft: 'azure', linkedin: 'linkedin_oidc', slack: 'slack_oidc' };
  const LATER = 'This works once the site is online or running with npm run dev.';
  let mePromise = null;

  async function ask(path, method = 'GET', body, captcha) {
    if (cfg.preview) throw new Error(LATER);
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (captcha) headers['X-Turnstile'] = captcha;
    if (sb) { const { data } = await sb.auth.getSession(); if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`; }
    const r = await fetch(`/api/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
    const out = await r.json().catch(() => null);
    if (!r.ok) throw new Error((out && out.error) || 'Something went wrong. Please try again.');
    return out;
  }
  const check = ({ data, error }) => { if (error) { console.error(error); throw new Error(error.code === '23505' ? 'That already exists.' : error.code === 'PT429' ? 'Too many requests. Please wait a little and try again.' : error.code === '42501' ? 'You are not allowed to do that.' : error.code && /^2[23]/.test(error.code) ? 'Please check what you entered.' : error.message && !error.code ? error.message : 'Something went wrong. Please try again.'); } return data; };

  // Supabase leaves out rows people may not touch, without calling it an error
  const touched = (r) => { if (!check(r).length) throw new Error('That could not be found, or you are not allowed to change it.'); };

  const auth = {
    user: () => (mePromise ||= (async () => {
      if (!sb) return cfg.auth ? ask('auth/me') : null;
      const { data } = await sb.auth.getUser(); // verified by the server
      if (!data.user) return null;
      const admin = cfg.blog ? (await sb.rpc('webby_is_admin')).data === true : undefined; // UI only, the database enforces access
      return { id: data.user.id, email: data.user.email, name: (data.user.user_metadata || {}).full_name || data.user.email, admin };
    })().catch(() => null)),
    // f hears who is signed in now, and again when that changes
    async watch(f) {
      let was = await auth.user(); f(was); if (!sb) return;
      // asking Supabase anything from inside its own callback hangs, so step out of it first
      sb.auth.onAuthStateChange((e) => { if (['SIGNED_IN', 'SIGNED_OUT', 'USER_UPDATED'].includes(e)) setTimeout(async () => { if (e !== 'SIGNED_IN' || !was) mePromise = null; const now = await auth.user(); if ((now && now.id) !== (was && was.id)) { was = now; f(now); } }); });
    },
    async signInWith(provider, next) {
      if (cfg.preview && !sb) throw new Error(LATER);
      if (sb) return check(await sb.auth.signInWithOAuth({ provider: SB[provider] || provider, options: { redirectTo: safeNext(next) } }));
      const u = new URL(safeNext(next)); location.href = `/api/auth/start/${encodeURIComponent(provider)}?next=${encodeURIComponent(u.pathname + u.search)}`;
    },
    async signIn(email, password, captchaToken) { const d = check(await sb.auth.signInWithPassword({ email, password, options: { captchaToken } })); mePromise = null; return d; },
    async signUp(email, password, captchaToken, next) { const d = check(await sb.auth.signUp({ email, password, options: { captchaToken, emailRedirectTo: safeNext(next) } })); mePromise = null; return d; },
    async magicLink(email, captchaToken, next) { return check(await sb.auth.signInWithOtp({ email, options: { captchaToken, emailRedirectTo: safeNext(next) } })); },
    async forgot(email, captchaToken, page) { return check(await sb.auth.resetPasswordForEmail(email, { captchaToken, redirectTo: safeNext(page) })); },
    async newPassword(password) { return check(await sb.auth.updateUser({ password })); },
    async signOut() { if (sb) await sb.auth.signOut(); else await ask('auth/signout', 'POST', {}); location.reload(); },
  };
  const data = (name) => {
    const t = table(name);
    return {
      async list({ limit = 20, offset = 0, sort = '-created_at', mine, where = {} } = {}) {
        const fields = t.fields.filter((f) => !(t.big || []).includes(f));
        if (!sb) { const q = new URLSearchParams({ limit, offset, sort, ...(mine ? { mine: 1 } : {}), ...(t.big ? { fields: fields.join(',') } : {}) }); Object.entries(where).forEach(([k, v]) => q.set(`f.${k}`, v)); return ask(`data/${name}?${q}`); }
        const me = await auth.user();
        let q = sb.from(name).select(['id', 'created_at', ...(me ? ['owner_id'] : []), ...fields].join(',')).order(sort.replace('-', ''), { ascending: !sort.startsWith('-') }).range(offset, offset + limit - 1);
        if (mine) { if (!me) return []; q = q.eq('owner_id', me.id); }
        Object.entries(where).forEach(([k, v]) => { q = name === 'blog_posts' && k === 'tags' ? q.like(k, `%|${v}|%`) : q.eq(k, v); });
        return check(await q).map(({ owner_id, ...r }) => ({ ...r, mine: !!me && owner_id === me.id }));
      },
      async get(id) { const [r] = sb ? check(await sb.from(name).select(['id', 'created_at', ...t.fields].join(',')).eq('id', id)) : await ask(`data/${name}/${encodeURIComponent(id)}`); if (!r) throw new Error('That could not be found.'); return r; },
      async add(row, captcha, back) { if (!sb) return ask(`data/${name}`, 'POST', row, captcha); if (back) return check(await sb.from(name).insert(row).select('id').single()); check(await sb.from(name).insert(row)); return null; },
      async change(id, row) { if (sb) touched(await sb.from(name).update(row).eq('id', id).select('id')); else await ask(`data/${name}/${encodeURIComponent(id)}`, 'PATCH', row); },
      async remove(id) { if (sb) touched(await sb.from(name).delete().eq('id', id).select('id')); else await ask(`data/${name}/${encodeURIComponent(id)}`, 'DELETE'); },
    };
  };
  async function connect(name, args = {}, captcha) {
    const c = (cfg.connect || {})[name];
    if (!c) throw new Error(`There is no connection called ${name}.`);
    const out = c === 'GET' ? await ask(`connect/${name}?${new URLSearchParams(args)}`) : await ask(`connect/${name}`, 'POST', args, captcha);
    if (out && out.redirect && /^https:\/\//.test(out.redirect)) location.href = out.redirect;
    return out;
  }
  window.webby = { auth, data, connect, supabase: sb };

  const opts = (el, n) => { try { return JSON.parse(el.getAttribute(`data-${n}`)) || {}; } catch { return {}; } };
  const at = (o, path) => String(path || '').split('.').filter(Boolean).reduce((v, k) => (v === null || v === undefined || !Object.hasOwn(Object(v), k) ? undefined : v[k]), o);
  const webUrl = (v) => { try { const u = new URL(String(v), location.href); return ['https:', 'http:', 'mailto:', 'tel:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
  const tagLinks = (v) => String(v || '').split('|').filter(Boolean).map((t) => { const a = document.createElement('a'); a.className = 'w-tag'; a.textContent = t; a.href = `${cfg.blog.home}?tag=${encodeURIComponent(t)}`; return a; });
  const postId = () => document.body.dataset.postId || '';
  function fill(el, row) {
    [...(el.matches('[data-post-link]') ? [el] : []), ...el.querySelectorAll('[data-post-link]')].forEach((n) => { n.href = cfg.preview ? (cfg.blog || {}).post || '#' : `/blog/${encodeURIComponent(row.slug || '')}`; });
    const all = [...(el.matches('[data-show-field]') ? [el] : []), ...el.querySelectorAll('[data-show-field]')];
    all.forEach((n) => {
      const { field } = opts(n, 'show-field'); let v = at(row, field); if (v === undefined || v === null) v = '';
      if (field === 'tags' && cfg.blog && /^\|/.test(v)) { n.replaceChildren(...tagLinks(v)); return; }
      if (n.tagName === 'IMG') { const u = v && webUrl(v); if (u && /^https?:/.test(u)) n.src = u; else n.hidden = true; return; }
      if (n.tagName === 'A' && /^(https?:|mailto:)/i.test(v)) { n.href = webUrl(v); n.rel = 'noopener noreferrer'; if (n.textContent.trim()) return; }
      n.textContent = /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(`${v}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: 'long', timeZone: 'UTC' }) : /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v).toLocaleDateString() : typeof v === 'object' ? JSON.stringify(v) : v === true ? 'Yes' : v === false ? 'No' : String(v);
    });
    el.querySelectorAll('[data-delete]').forEach((b) => { if (!row.mine) { b.hidden = true; return; } b.addEventListener('click', async (e) => { e.preventDefault(); if (b.dataset.sure) { try { await data(b.closest('[data-list]')._table).remove(row.id); el.remove(); } catch (err) { b.textContent = err.message; } } else { b.dataset.sure = 1; b.textContent = 'Click again to delete'; } }); });
  }
  async function list(el) {
    const o = opts(el, 'list'), tpl = (el._tpl ||= el.firstElementChild); if (!tpl) return; el._table = o.table;
    const tag = o.table === 'blog_posts' && o.tagged !== false ? (new URLSearchParams(location.search).get('tag') || '').toLowerCase().slice(0, 30) : '', samples = (cfg.samples || {})[o.table];
    if (o.post && !postId() && !cfg.preview) { el.replaceChildren(); return; }
    if (cfg.preview && !o.connect && (!sb || o.post)) { el.replaceChildren(...(samples ? samples.filter((s) => !tag || s.tags.includes(`|${tag}|`)) : [1, 2, 3]).slice(0, o.limit || 20).map((s) => { const c = tpl.cloneNode(true); if (samples) fill(c, s); return c; })); tagNote(el, tag); return; }
    el.replaceChildren(); tagNote(el, tag); el.setAttribute('aria-busy', 'true');
    try {
      let rows = o.connect ? at({ v: await connect(o.connect, o.args || {}) }, `v${o.path ? `.${o.path}` : ''}`) : await data(o.table).list({ limit: o.limit || 20, sort: o.sort || '-created_at', mine: o.mine, where: { ...(o.post ? { post: postId() } : {}), ...(tag ? { tags: tag } : {}) } });
      rows = Array.isArray(rows) ? rows.slice(0, o.limit || 20) : rows ? [rows] : [];
      const put = (l) => l.forEach((r) => { const c = tpl.cloneNode(true); fill(c, r); el.append(c); });
      put(rows);
      if (o.more && rows.length === (o.limit || 20)) {
        let from = rows.length; const b = document.createElement('button'); b.type = 'button'; b.className = 'w-more'; b.textContent = 'Show more';
        b.addEventListener('click', async () => { b.disabled = true; try { const next = await data(o.table).list({ limit: o.limit || 20, offset: from, sort: o.sort || '-created_at', mine: o.mine, where: { ...(o.post ? { post: postId() } : {}), ...(tag ? { tags: tag } : {}) } }); from += next.length; put(next); if (next.length === (o.limit || 20)) el.append(b); else b.remove(); } catch (e) { note(el, e.message); } b.disabled = false; });
        el.append(b);
      }
      if (!rows.length) note(el, o.empty || 'Nothing here yet.');
    } catch (e) { note(el, e.message); }
    el.removeAttribute('aria-busy');
  }
  function tagNote(el, tag) {
    if (el._tag) el._tag.remove(); if (!tag) return;
    const p = document.createElement('p'), a = document.createElement('a'); p.className = 'w-tagged'; p.append(`Posts tagged “${tag}”. `); a.href = cfg.blog.home; a.textContent = 'Show all'; p.append(a); el.before(p); el._tag = p;
  }
  const note = (el, text, good) => { let p = el.querySelector(':scope > .w-note'); if (!p) { p = document.createElement('p'); p.className = 'w-note'; p.setAttribute('role', 'status'); el.append(p); } p.classList.toggle('is-good', !!good); p.textContent = text; };

  let captchaLoad;
  async function captcha(form) {
    if (!cfg.turnstile || form._cap) return;
    captchaLoad ||= new Promise((r, j) => { const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.onload = r; s.onerror = j; document.head.append(s); });
    const box = document.createElement('div'); form.insertBefore(box, form.querySelector('[type=submit]')); form._cap = box;
    await captchaLoad; form._capId = window.turnstile.render(box, { sitekey: cfg.turnstile, callback: (t) => { form._capToken = t; }, 'expired-callback': () => { form._capToken = ''; } });
  }
  function values(form) {
    const o = {};
    [...form.elements].forEach((f) => { if (!f.name || f.type === 'submit' || (f.type === 'radio' && !f.checked)) return; if (f.type === 'file') return; o[f.name] = f.type === 'checkbox' ? f.checked : f.type === 'number' || f.type === 'range' ? (f.value === '' ? null : Number(f.value)) : f.value.trim() === '' ? null : f.value; });
    return o;
  }
  function form(el, run) {
    captcha(el).catch(() => note(el, 'The spam check could not load.'));
    el.addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = el.querySelector('[type=submit]'); if (b) b.disabled = true;
      try { const msg = await run(values(el), el._capToken); if (msg) { note(el, msg, true); el.reset(); } } catch (err) { note(el, err.message); }
      if (b) b.disabled = false; if (window.turnstile && el._capId !== undefined) { window.turnstile.reset(el._capId); el._capToken = ''; }
    });
  }
  const signs = {
    signin: async (v, c, o) => { await auth.signIn(v.email, v.password, c); location.href = safeNext(o.next); },
    signup: async (v, c, o) => { const d = await auth.signUp(v.email, v.password, c, o.next); if (d.session) location.href = safeNext(o.next); return 'Check your email to finish signing up.'; },
    magic: async (v, c, o) => { await auth.magicLink(v.email, c, o.next); return 'Check your email for a sign-in link.'; },
    forgot: async (v, c, o) => { await auth.forgot(v.email, c, o.next); return 'If that address has an account, a reset link is on its way.'; },
    newpassword: async (v, c, o) => { await auth.newPassword(v.password); location.href = safeNext(o.next); },
  };
  async function init() {
    const why = new URLSearchParams(location.search).get('signin');
    document.querySelectorAll('[data-signin-with]').forEach((b) => { const o = opts(b, 'signin-with'); b.addEventListener('click', (e) => { e.preventDefault(); auth.signInWith(o.provider, o.next).catch((err) => note(b.parentElement, err.message)); }); if (why) note(b.parentElement, why === 'cancelled' ? 'Sign-in was cancelled.' : 'That didn’t work. Please try again.'); });
    document.querySelectorAll('[data-auth-form]').forEach((f) => { const o = opts(f, 'auth-form'); form(f, (v, c) => signs[o.kind](v, c, o)); });
    document.querySelectorAll('[data-save]').forEach((f) => { const o = opts(f, 'save'); form(f, async (v, c) => { if (o.connect) { const r = await connect(o.connect, v, c); if (r && r.redirect) return ''; const box = f.parentElement.querySelector('[data-answer]'); if (box) { box.textContent = typeof r === 'string' ? r : JSON.stringify(r, null, 2); return ''; } } else await data(o.table).add(o.post ? { ...v, post: postId() } : v, c); document.querySelectorAll('[data-list]').forEach((l) => { if (!o.connect && opts(l, 'list').table === o.table) list(l); }); return o.thanks || 'Thank you. It’s been sent.'; }); });
    document.querySelectorAll('[data-connect]').forEach((b) => { const o = opts(b, 'connect'); b.addEventListener('click', async (e) => { e.preventDefault(); b.setAttribute('aria-busy', 'true'); try { await connect(o.name, o.args || {}); } catch (err) { note(b.parentElement, err.message); } b.removeAttribute('aria-busy'); }); });
    document.querySelectorAll('[data-list]').forEach(list);
    document.querySelectorAll('[data-signout]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); auth.signOut(); }));
    if (cfg.blog && cfg.blog.comments === 'user' && !cfg.preview && document.querySelector('[data-save]')) { const who = await auth.user(); if (!who) document.querySelectorAll('[data-save]').forEach((f) => { if (!opts(f, 'save').post) return; const p = document.createElement('p'), a = document.createElement('a'); a.href = `${cfg.signIn || 'index.html'}?next=${encodeURIComponent(location.pathname)}`; a.textContent = 'Sign in to leave a comment'; p.append(a); f.replaceWith(p); }); }
    const people = document.querySelectorAll('[data-for], [data-me]'), guard = document.body.hasAttribute('data-guard');
    if (!people.length && !guard) return;
    const me = await auth.user();
    if (guard && !me && !cfg.preview) { location.replace(`${cfg.signIn || 'index.html'}?next=${encodeURIComponent(location.pathname)}`); return; }
    document.body.removeAttribute('data-guard');
    people.forEach((el) => { if (el.hasAttribute('data-me')) { el.textContent = me ? me.name || me.email : ''; return; } const show = opts(el, 'for').who === 'in' ? !!me : !me; el.classList.toggle('is-allowed', show); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}());
