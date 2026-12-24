import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Has } from './store.mjs';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/, PICTURE = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/;
const DAY = 86400000, ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash = (v) => createHash('sha256').update(v).digest('base64url');
const random = () => randomBytes(32).toString('base64url');
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
class Stop extends Error { constructor(status, message) { super(message); this.status = status; } }

export const PROVIDERS = {
  google: { authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', user: 'https://openidconnect.googleapis.com/v1/userinfo', scope: 'openid email profile' },
  // Microsoft doesn't verify work account emails
  microsoft: { authorize: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', user: 'https://graph.microsoft.com/oidc/userinfo', scope: 'openid email profile', map: (u) => ({ id: u.sub, email: u.email, name: u.name, verified: false }) },
  github: { authorize: 'https://github.com/login/oauth/authorize', token: 'https://github.com/login/oauth/access_token', user: 'https://api.github.com/user', emails: 'https://api.github.com/user/emails', scope: 'read:user user:email', map: (u, mail) => { const m = (Array.isArray(mail) ? mail : []).find((x) => x.primary); return { id: u.id, email: m?.email, verified: m?.verified, name: u.name || u.login }; } },
  gitlab: { authorize: 'https://gitlab.com/oauth/authorize', token: 'https://gitlab.com/oauth/token', user: 'https://gitlab.com/oauth/userinfo', scope: 'openid email profile' },
  discord: { authorize: 'https://discord.com/oauth2/authorize', token: 'https://discord.com/api/oauth2/token', user: 'https://discord.com/api/users/@me', scope: 'identify email', map: (u) => ({ id: u.id, email: u.email, verified: u.verified, name: u.global_name || u.username }) },
  linkedin: { authorize: 'https://www.linkedin.com/oauth/v2/authorization', token: 'https://www.linkedin.com/oauth/v2/accessToken', user: 'https://api.linkedin.com/v2/userinfo', scope: 'openid email profile', pkce: false },
  slack: { authorize: 'https://slack.com/openid/connect/authorize', token: 'https://slack.com/api/openid.connect.token', user: 'https://slack.com/api/openid.connect.userInfo', scope: 'openid email profile', pkce: false },
  spotify: { authorize: 'https://accounts.spotify.com/authorize', token: 'https://accounts.spotify.com/api/token', user: 'https://api.spotify.com/v1/me', scope: 'user-read-email', map: (u) => ({ id: u.id, email: u.email, verified: false, name: u.display_name }) },
};

export function siteUrl(env) {
  let u;
  try { u = new URL(env.SITE_URL); } catch { throw new Error('Set SITE_URL to the full address of this site, for example https://example.com'); }
  const local = ['localhost', '127.0.0.1'].includes(u.hostname);
  if (u.protocol !== 'https:' && !local) throw new Error('SITE_URL must start with https://');
  return { origin: u.origin, secure: u.protocol === 'https:' };
}

export function createHandler({ config, env, store = null, fetch: http = fetch }) {
  const { origin, secure } = siteUrl(env);
  const SESSION = `${secure ? '__Host-' : ''}session`, LOGIN = `${secure ? '__Host-' : ''}login`;
  const cookie = (name, value, age) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
  const need = (name) => { if (!env[name]) { console.error(`Missing environment variable ${name}`); throw new Stop(503, 'This feature is not set up yet.'); } return env[name]; };
  const admins = new Set((env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const tables = new Map((config.tables || []).map((t) => [t.name, t])), apis = new Map((config.apis || []).map((a) => [a.name, a]));
  const memory = new Map();
  let discovered = null;

  const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
  const cookies = (req) => Object.fromEntries((req.headers.get('cookie') || '').split(/;\s*/).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));

  async function limit(what, who, max, minutes) {
    const slot = Math.floor(Date.now() / (minutes * 60000)), id = hash(`${what}|${who}|${slot}`), expires = (slot + 1) * minutes * 60000;
    let n;
    if (store) n = await store.count(id, expires);
    else { if (memory.size > 20000) memory.clear(); n = (memory.get(id) || 0) + 1; memory.set(id, n); }
    if (n > max) throw new Stop(429, 'Too many requests. Please wait a little and try again.');
  }

  async function user(req) {
    if (config.db === 'supabase') {
      const token = /^Bearer ([\w.-]{20,4096})$/.exec(req.headers.get('authorization') || '')?.[1];
      if (!token) return null;
      const r = await http(`${config.supabase.url}/auth/v1/user`, { headers: { apikey: config.supabase.key, Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (!r.ok) return null;
      const u = await r.json();
      return u.is_anonymous ? null : { id: u.id, email: u.email, admin: !!u.email_confirmed_at && admins.has((u.email || '').toLowerCase()) };
    }
    const token = cookies(req)[SESSION];
    if (!store || !token || token.length !== 43) return null;
    const s = await store.get('webby_sessions', { id: hash(token) });
    if (!s || Number(s.expires) < Date.now()) return null;
    const u = await store.get('webby_users', { id: s.user_id });
    return u ? { id: u.id, email: u.email, name: u.name, admin: !!Number(u.verified) && admins.has((u.email || '').toLowerCase()) } : null;
  }
  const allowed = (rule, u) => rule === 'anyone' || (!!u && (u.admin || rule === 'user' || rule === 'owner'));
  const gate = (rule, u) => { if (!allowed(rule, u)) throw new Stop(u ? 403 : 401, u ? 'You are not allowed to do that.' : 'Please sign in first.'); };

  async function body(req, cap = 100000) {
    if (!/^application\/json\b/i.test(req.headers.get('content-type') || '')) throw new Stop(415, 'Send JSON.');
    if (Number(req.headers.get('content-length') || 0) > cap) throw new Stop(413, 'That is too large.');
    const text = await req.text();
    if (text.length > cap) throw new Stop(413, 'That is too large.');
    let v; try { v = JSON.parse(text); } catch { throw new Stop(400, 'That is not valid JSON.'); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Stop(400, 'Send a JSON object.');
    return v;
  }
  async function human(req, ip) {
    if (!config.turnstile) return;
    const response = req.headers.get('x-turnstile') || '';
    if (!response || response.length > 2048) throw new Stop(403, 'Please complete the check first.');
    const r = await http('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: need('TURNSTILE_SECRET'), response, remoteip: ip }), redirect: 'error', signal: AbortSignal.timeout(8000) });
    const v = await r.json().catch(() => ({}));
    if (!v.success || (v.hostname && v.hostname !== new URL(origin).hostname)) throw new Stop(403, 'The check did not pass. Please try again.');
  }

  async function provider(name) {
    if (!(config.auth?.providers || []).includes(name)) throw new Stop(404, 'Not found.');
    if (name !== 'oidc') return PROVIDERS[name];
    if (!discovered) {
      const issuer = config.auth.oidc.issuer.replace(/\/+$/, '');
      const r = await http(`${issuer}/.well-known/openid-configuration`, { redirect: 'error', signal: AbortSignal.timeout(8000) }), d = await r.json();
      const ends = [d.authorization_endpoint, d.token_endpoint, d.userinfo_endpoint];
      if (String(d.issuer).replace(/\/+$/, '') !== issuer || !ends.every((e) => /^https:\/\//.test(e))) throw new Error('The sign-in provider returned an unexpected configuration.');
      discovered = { authorize: ends[0], token: ends[1], user: ends[2], scope: 'openid email profile' };
    }
    return discovered;
  }
  const localPath = (v) => { try { const u = new URL(v || '/', origin); return u.origin === origin && !u.pathname.startsWith('/api') ? u.pathname + u.search : '/'; } catch { return '/'; } };
  const go = (to, set = []) => { const h = new Headers({ Location: to, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); set.forEach((c) => h.append('Set-Cookie', c)); return new Response(null, { status: 302, headers: h }); };

  async function start(name, url) {
    const p = await provider(name), state = random(), verifier = random(), up = name.toUpperCase();
    const q = new URL(p.authorize);
    Object.entries({ client_id: need(`${up}_CLIENT_ID`), redirect_uri: `${origin}/api/auth/callback/${name}`, response_type: 'code', scope: p.scope, state, ...(p.pkce === false ? {} : { code_challenge: hash(verifier), code_challenge_method: 'S256' }) }).forEach(([k, v]) => q.searchParams.set(k, v));
    const box = Buffer.from(JSON.stringify([name, state, verifier, localPath(url.searchParams.get('next'))])).toString('base64url');
    return go(q.href, [cookie(LOGIN, box, 600)]);
  }
  async function callback(name, url, req) {
    const clear = cookie(LOGIN, '', 0), back = (why) => go(`${origin}${config.signIn || '/'}?signin=${why}`, [clear]);
    let saved; try { saved = JSON.parse(Buffer.from(cookies(req)[LOGIN] || '', 'base64url').toString()); } catch { return back('expired'); }
    const [who, state, verifier, next] = saved, code = url.searchParams.get('code');
    // state = CSRF, verifier = PKCE
    if (who !== name || !same(state, url.searchParams.get('state')) || !code) return back(url.searchParams.get('error') ? 'cancelled' : 'expired');
    const p = await provider(name), up = name.toUpperCase();
    const t = await http(p.token, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, redirect: 'error', signal: AbortSignal.timeout(10000), body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: `${origin}/api/auth/callback/${name}`, client_id: need(`${up}_CLIENT_ID`), client_secret: need(`${up}_CLIENT_SECRET`), ...(p.pkce === false ? {} : { code_verifier: verifier }) }) });
    const tok = await t.json().catch(() => ({}));
    if (!t.ok || !tok.access_token) { console.error(`${name} sign-in: token request failed (${t.status})`); return back('failed'); }
    const read = async (u) => { const r = await http(u, { headers: { Authorization: `Bearer ${tok.access_token}`, Accept: 'application/json', 'User-Agent': 'site-sign-in' }, redirect: 'error', signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`${name} profile request failed (${r.status})`); return r.json(); };
    const raw = await read(p.user), mail = p.emails ? await read(p.emails) : null;
    const me = p.map ? p.map(raw, mail) : { id: raw.sub, email: raw.email, verified: raw.email_verified === true || raw.email_verified === 'true', name: raw.name };
    if (me.id === undefined || me.id === null || me.id === '') return back('failed');
    // match on provider + user id, never email
    const key = hash(`${name}|${me.id}`), old = await store.get('webby_users', { login_key: key });
    const row = { email: String(me.email || '').slice(0, 254), name: String(me.name || '').slice(0, 200), verified: me.verified ? 1 : 0 };
    const id = old ? old.id : randomUUID();
    if (old) await store.update('webby_users', { id }, row); else await store.insert('webby_users', { id, login_key: key, provider: name, ...row, created_at: Date.now() });
    const token = random();
    await store.insert('webby_sessions', { id: hash(token), user_id: id, expires: Date.now() + 7 * DAY });
    return go(origin + localPath(next), [clear, cookie(SESSION, token, 7 * 86400)]);
  }

  function clean(f, v) {
    const no = (m) => { throw new Stop(400, `${f.name}: ${m}`); };
    if (v === null || v === '' || v === undefined) { if (f.required) no('this is required.'); return null; }
    if (f.type === 'yesno') { if (typeof v !== 'boolean') no('must be true or false.'); return v; }
    if (f.type === 'number' || f.type === 'integer') { const n = typeof v === 'string' && v.trim() ? Number(v) : v; if (typeof n !== 'number' || !Number.isFinite(n) || (f.type === 'integer' && !Number.isSafeInteger(n))) no('must be a number.'); return n; }
    if (typeof v !== 'string') no('must be text.');
    if (v.length > (f.max || (f.type === 'longtext' ? 20000 : 500))) no('is too long.');
    if (f.type === 'tags' && !/^(\|[\p{L}\p{N} -]{1,30}){1,10}\|$/u.test(v)) no('must be a list of tags.');
    if (f.slug && !SLUG.test(v)) no('use small letters, numbers and dashes.');
    if (f.picture && !PICTURE.test(v)) no('must be a picture.');
    if (f.type === 'email' && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v)) no('must be an email address.');
    if (f.type === 'url' && !/^https?:\/\/[^\s]+$/i.test(v)) no('must be a web address.');
    if (f.type === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)))) no('must be a date.');
    if (f.type === 'choice' && !(f.options || []).includes(v)) no('is not one of the choices.');
    if (f.type === 'link' && !ID.test(v)) no('must be a record id.');
    return v;
  }
  const publicOnly = (t, u) => (t.publicWhen && !u?.admin ? { [t.publicWhen]: true } : {});
  async function parentSeen(t, id, u) {
    const p = tables.get(t.fields.find((f) => f.name === t.within).to);
    if (typeof id !== 'string' || !ID.test(id) || !await store.get(p.name, { id, ...publicOnly(p, u) })) throw new Stop(404, 'Not found.');
  }
  const show = (t, row, u, only) => {
    const o = { id: row.id, created_at: new Date(Number(row.created_at)).toISOString(), mine: !!u && row.owner_id === u.id };
    for (const f of t.fields) if ((!f.hidden || u?.admin) && (!only || only.includes(f.name))) o[f.name] = row[f.name] === undefined || row[f.name] === null ? null : f.type === 'yesno' ? !!Number(row[f.name]) : f.type === 'number' || f.type === 'integer' ? Number(row[f.name]) : row[f.name];
    return o;
  };
  async function data(req, url, parts, ip) {
    const t = tables.get(parts[0]), id = parts[1];
    if (!t || !store || parts.length > 2 || (id && !ID.test(id))) throw new Stop(404, 'Not found.');
    const u = await user(req), op = { GET: 'read', POST: 'create', PATCH: 'update', DELETE: 'delete' }[req.method];
    if (!op || (op === 'create') === !!id && op !== 'read') throw new Stop(405, 'Not allowed.');
    const rule = t.access[op] || 'admin';
    gate(rule, u);
    const mineOnly = rule === 'owner' && !u.admin ? { owner_id: u.id } : {}; // enforced in the query
    if (op === 'read') {
      const visible = new Map(t.fields.filter((f) => !f.hidden || u?.admin).map((f) => [f.name, f])), where = { ...mineOnly, ...(id ? { id } : {}) }, q = url.searchParams;
      for (const [k, v] of q) { if (!k.startsWith('f.')) continue; const f = visible.get(k.slice(2)); if (!f) throw new Stop(400, 'You can’t filter by that.'); if (f.type === 'tags' && v.includes('|')) throw new Stop(400, 'Ask for one tag at a time.'); where[f.name] = f.type === 'tags' ? new Has(clean(f, `|${v}|`).slice(1, -1)) : clean(f, f.type === 'yesno' ? v === 'true' : v); }
      Object.assign(where, publicOnly(t, u)); // last, so filters can't override it
      if (t.within && !u?.admin) await parentSeen(t, where[t.within], u);
      if (q.get('mine')) { if (!u) throw new Stop(401, 'Please sign in first.'); where.owner_id = u.id; }
      const s = q.get('sort') || '-created_at', by = s.replace(/^-/, '');
      if (by !== 'created_at' && !visible.has(by)) throw new Stop(400, 'You can’t sort by that.');
      const n = (v, d, max) => Math.min(max, Math.max(0, Number.parseInt(v, 10) || d));
      return json((await store.find(t.name, where, { by, desc: s.startsWith('-'), limit: n(q.get('limit'), 20, 100) || 20, offset: n(q.get('offset'), 0, 100000) })).map((r) => show(t, r, u, q.get('fields')?.split(','))));
    }
    await limit('write', u ? u.id : ip, u ? 120 : 10, 10);
    if (op === 'delete') { try { if (!await store.remove(t.name, { id, ...mineOnly })) throw new Stop(404, 'Not found.'); } catch (e) { if (['23503', '23001', 'ER_ROW_IS_REFERENCED_2'].includes(e.code)) throw new Stop(409, 'Something else still uses this.'); throw e; } for (const c of tables.values()) if (c.within && c.fields.find((f) => f.name === c.within).to === t.name) await store.clear(c.name, { [c.within]: id }); return json({ ok: true }); }
    if (!u) await human(req, ip);
    const room = u?.admin ? 100000 + t.fields.reduce((n, f) => n + (f.type === 'longtext' ? (f.max || 20000) * 2 : 0), 0) : 100000;
    const sent = await body(req, room), row = {}, open = new Map(t.fields.filter((f) => !f.locked || u?.admin).map((f) => [f.name, f]));
    for (const k of Object.keys(sent)) if (!open.has(k)) throw new Stop(400, `You can’t set “${k.slice(0, 40)}”.`);
    for (const f of t.fields) { if (Object.hasOwn(sent, f.name)) row[f.name] = clean(f, sent[f.name]); else if (op === 'create' && f.required && !f.locked) throw new Stop(400, `${f.name}: this is required.`); }
    if (t.within && (op === 'create' || Object.hasOwn(row, t.within))) await parentSeen(t, row[t.within], u);
    try {
      if (op === 'create') { const full = { id: randomUUID(), owner_id: u ? u.id : null, created_at: Date.now(), ...row }; await store.insert(t.name, full); return json({ id: full.id }, 201); }
      if (!Object.keys(row).length) throw new Stop(400, 'Nothing to change.');
      if (!await store.update(t.name, { id, ...mineOnly }, row)) throw new Stop(404, 'Not found.');
      return json({ ok: true });
    } catch (e) { if (['23505', 'ER_DUP_ENTRY', 11000].includes(e.code)) throw new Stop(409, 'That already exists.'); if (['23503', 'ER_NO_REFERENCED_ROW_2'].includes(e.code)) throw new Stop(400, 'That linked record doesn’t exist.'); throw e; }
  }

  const POST = ['id', 'created_at', 'title', 'slug', 'summary', 'cover', 'tags', 'author', 'published_on'];
  async function posts(where, limit, full) {
    if (config.db === 'supabase') {
      const q = new URLSearchParams({ select: [...POST, ...(full ? ['body'] : [])].join(','), published: 'is.true', order: 'published_on.desc.nullslast,created_at.desc', limit });
      Object.entries(where).forEach(([k, v]) => q.set(k, `eq.${v}`));
      const r = await http(`${config.supabase.url}/rest/v1/blog_posts?${q}`, { headers: { apikey: config.supabase.key }, redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`Reading posts failed (${r.status})`);
      return r.json();
    }
    return (await store.find('blog_posts', { ...where, published: true }, { by: 'published_on', desc: true, limit })).map((p) => ({ ...p, created_at: new Date(Number(p.created_at)).toISOString() }));
  }
  async function picture(id) {
    let data;
    if (config.db === 'supabase') { const r = await http(`${config.supabase.url}/rest/v1/rpc/webby_image?image=${id}`, { headers: { apikey: config.supabase.key }, redirect: 'error', signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`Reading a picture failed (${r.status})`); data = await r.json(); } else data = (await store.get('blog_images', { id }))?.data;
    const m = PICTURE.exec(data || ''); if (!m) throw new Stop(404, 'Not found.');
    return new Response(Buffer.from(m[2], 'base64'), { headers: { 'Content-Type': `image/${m[1]}`, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" } });
  }
  const postDay = (p) => String(p.published_on || p.created_at).slice(0, 10), postUrl = (p) => `${origin}/blog/${p.slug}`;
  const xml = (text, type) => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')}\n`, { headers: { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'public, max-age=0, s-maxage=60', 'X-Content-Type-Options': 'nosniff' } });
  async function blog(req, parts) {
    const b = config.blog, W = globalThis.webbyText, [what, id] = parts;
    if (!b || !['GET', 'HEAD'].includes(req.method)) throw new Stop(404, 'Not found.');
    const e = W.esc;
    if (what === 'image' && parts.length === 2 && ID.test(id)) return picture(id);
    if (what === 'feed.xml' && parts.length === 1) return xml(`<rss version="2.0"><channel><title>${e(b.name)}</title><link>${e(origin + b.home)}</link><description>${e(b.name)}</description>\n${(await posts({}, 30, true)).map((p) => `<item><title>${e(p.title)}</title><link>${postUrl(p)}</link><guid>${postUrl(p)}</guid><pubDate>${new Date(`${postDay(p)}T00:00:00Z`).toUTCString()}</pubDate><description>${e(p.summary || W.plain(p.body))}</description></item>`).join('\n')}\n</channel></rss>`, 'application/rss+xml');
    if (what === 'sitemap.xml' && parts.length === 1) return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${(await posts({}, 5000)).map((p) => `<url><loc>${postUrl(p)}</loc></url>`).join('\n')}\n</urlset>`, 'application/xml');
    const p = parts.length === 1 && what.length <= 100 && SLUG.test(what) ? (await posts({ slug: what }, 1, true))[0] : null;
    const cover = p ? W.image(p.cover) : '', about = p ? p.summary || W.plain(p.body) : '', full = `${p?.title || 'Post not found'} | ${b.name}`;
    const og = (k, v) => (v ? `<meta property="${k}" content="${e(v)}">` : '');
    const fill = p ? {
      head: [`<title>${e(full)}</title>`, about && `<meta name="description" content="${e(about)}">`, `<link rel="canonical" href="${postUrl(p)}">`, og('og:type', 'article'), og('og:title', p.title), og('og:description', about), og('og:url', postUrl(p)), og('og:site_name', b.name), og('og:image', cover.startsWith('/') ? origin + cover : cover), og('article:published_time', postDay(p)), `<meta name="twitter:card" content="${cover ? 'summary_large_image' : 'summary'}">`].filter(Boolean).join('\n  '),
      title: e(p.title), summary: e(p.summary), author: e(p.author), date: e(new Date(`${postDay(p)}T00:00:00Z`).toLocaleDateString(b.lang, { dateStyle: 'long', timeZone: 'UTC' })),
      tags: W.tags(p.tags).map((t) => `<a class="w-tag" href="${e(b.home)}?tag=${encodeURIComponent(t)}">${e(t)}</a>`).join(' '), body: W.render(p.body), cover: e(cover), hascover: cover ? 'yes' : 'no', id: e(p.id), url: `/blog/${p.slug}`,
    } : { head: `<title>${e(full)}</title>\n  <meta name="robots" content="noindex">`, title: 'This post isn’t here', body: `<p>It may have been moved or taken down. <a href="${e(b.home)}">See all posts</a></p>`, hascover: 'no' };
    // single pass, posts may contain markers
    const html = b.page.replace(/<!--post:(\w+)-->|%%post-(\w+)%%/g, (_, x, y) => fill[x || y] ?? '');
    return new Response(html, { status: p ? 200 : 404, headers: { ...b.headers, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': p ? 'public, max-age=0, s-maxage=60' : 'no-store' } });
  }

  async function api(req, url, name, ip) {
    const a = apis.get(name);
    if (!a) throw new Stop(404, 'Not found.');
    const post = a.method !== 'GET';
    if ((req.method === 'POST') !== post) throw new Stop(405, 'Not allowed.');
    const u = a.access === 'anyone' ? null : await user(req);
    gate(a.access || 'admin', u);
    await limit(`api:${name}`, u ? u.id : ip, a.perMinute || 20, 1);
    if (post && !u) await human(req, ip);
    const given = post ? await body(req) : Object.fromEntries(url.searchParams), args = {};
    for (const p of a.params || []) { const v = given[p.name]; if (v === undefined || v === null || v === '') { if (p.required) throw new Stop(400, `${p.name}: this is required.`); args[p.name] = ''; continue; } if (!['string', 'number', 'boolean'].includes(typeof v) || String(v).length > (p.max || 500)) throw new Stop(400, `${p.name}: that isn’t valid.`); args[p.name] = String(v); }
    const used = [];
    const secret = (s) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => { if (k === 'SITE_URL') return origin; const v = need(k); used.push(v); return v; });
    // single pass, input may contain {{KEY}}
    const fill = (s, enc) => s.replace(/\{\{\w+\}\}|\{(\w+)\}/g, (m, k) => (k === undefined ? secret(m) : Object.hasOwn(args, k) ? enc(args[k]) : m));
    const deep = (v) => (typeof v === 'string' ? fill(v, (x) => x) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v);
    const target = new URL(fill(a.url, (x) => { if (/^\.+$/.test(x)) throw new Stop(400, 'That isn’t valid.'); return encodeURIComponent(x); }));
    if (target.protocol !== 'https:' || (!/^\{\{\w+\}\}$/.test(a.url) && target.host !== new URL(a.url.replace(/\{+\w+\}+/g, 'x')).host)) throw new Stop(400, 'That isn’t valid.');
    const headers = { Accept: 'application/json' };
    for (const h of a.headers || []) { const v = secret(h.value); headers[h.name] = h.basic ? `Basic ${Buffer.from(v).toString('base64')}` : v; }
    let payload;
    if (post) { const b = deep(a.body || {}); if (a.form) { payload = new URLSearchParams(b); } else { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(b); } }
    let r; try { r = await http(target, { method: a.method, headers, body: payload, redirect: 'error', signal: AbortSignal.timeout(a.timeout || 25000) }); } catch (e) { console.error(`Connection "${name}" failed: ${e.name}`); throw new Stop(502, 'That service didn’t answer. Please try again.'); }
    // don't expose upstream errors to visitors
    if (!r.ok) { console.error(`Connection "${name}" returned ${r.status}`); await r.body?.cancel(); throw new Stop(502, 'That service returned an error.'); }
    let text = '', size = 0; const dec = new TextDecoder();
    if (r.body) for await (const c of r.body) { size += c.length; if (size > 2000000) throw new Stop(502, 'That answer is too large.'); text += dec.decode(c, { stream: true }); }
    if (a.quiet) return json({ ok: true });
    for (const s of used) if (s.length > 5) text = text.split(s).join('[hidden]');
    let out; try { out = JSON.parse(text); } catch { out = { text }; }
    for (const k of (a.pick || '').split('.').filter(Boolean)) out = out?.[k];
    if (a.redirect) { if (!/^https:\/\//.test(out || '')) throw new Stop(502, 'That service returned an error.'); return json({ redirect: out }); }
    return json(out ?? null);
  }

  return async function handle(req, { path, ip = 'unknown' } = {}) {
    try {
      const url = new URL(req.url), parts = (path ?? url.pathname).replace(/^\/?(api\/)?/, '').split('/').filter(Boolean), unsafe = !['GET', 'HEAD'].includes(req.method);
      if (unsafe && req.headers.get('origin') !== origin) throw new Stop(403, 'Requests must come from this site.');
      const [area, a, b] = parts;
      if (area === 'auth' && config.db !== 'supabase' && config.auth && store) {
        if (a === 'me' && req.method === 'GET') { const u = await user(req); return json(u ? { id: u.id, email: u.email, name: u.name, admin: u.admin } : null); }
        if (a === 'signout' && req.method === 'POST') { const t = cookies(req)[SESSION]; if (t) await store.remove('webby_sessions', { id: hash(t) }); return json({ ok: true }, 200, { 'Set-Cookie': cookie(SESSION, '', 0) }); }
        if ((a === 'start' || a === 'callback') && req.method === 'GET' && b && parts.length === 3) { await limit('signin', ip, 30, 10); return a === 'start' ? await start(b, url) : await callback(b, url, req); }
      }
      if (area === 'blog') return await blog(req, parts.slice(1));
      if (area === 'data' && config.db !== 'supabase') return await data(req, url, parts.slice(1), ip);
      if (area === 'connect' && parts.length === 2) return await api(req, url, a, ip);
      throw new Stop(404, 'Not found.');
    } catch (e) {
      if (e instanceof Stop) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  };
}
