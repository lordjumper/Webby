// node tools/test/security.mjs
import { PGlite } from '@electric-sql/pglite';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ui = fileURLToPath(new URL('../../src/Webby/ui/', import.meta.url)), tmp = mkdtempSync(join(tmpdir(), 'webby-sec-'));
cpSync(join(ui, 'runtime/server'), tmp, { recursive: true }); cpSync(join(tmp, 'db-none.mjs'), join(tmp, 'database.mjs'));
const I = await import(pathToFileURL(join(ui, 'js/integrations.js'))), { createHandler, siteUrl, PROVIDERS } = await import(pathToFileURL(join(tmp, 'handler.mjs'))), { postgres, checkUrl, mongo } = await import(pathToFileURL(join(tmp, 'store.mjs')));
let bad = 0, good = 0;
const ok = (n, c, got) => { c ? good++ : bad++; if (!c) console.log('FAIL', n, got === undefined ? '' : JSON.stringify(got)); };
const f = (name, type = 'text', x = {}) => ({ name, type, ...x });
const project = (db, more = {}) => { const p = { name: "Bob's site", url: 'https://site.test', pages: [{ id: 'a', slug: 'home' }] }, d = I.dataOf(p); Object.assign(d, { db, supabase: { url: 'https://abc.supabase.co', key: 'sb_publishable_x' }, ...more }); d.auth = { on: true, providers: ['google', 'github', 'microsoft'], email: true, issuer: '', signIn: 'a', after: '' }; d.tables = [
  { name: 'notes', fields: [f('title', 'text', { required: true, max: 50 }), f('email', 'email'), f('kind', 'choice', { options: ["it's", 'b'] }), f('secret_note', 'text', { hidden: true }), f('price', 'number', { locked: true }), f('done', 'yesno'), f('day', 'date'), f('code', 'text', { unique: true }), f('parent', 'link', { to: 'notes' })], access: { read: 'owner', create: 'user', update: 'owner', delete: 'owner' } },
  { name: 'messages', fields: [f('body', 'longtext', { required: true })], access: { read: 'admin', create: 'anyone', update: 'admin', delete: 'admin' } },
  { name: 'posts', fields: [f('title'), f('draft', 'text', { hidden: true })], access: { read: 'anyone', create: 'admin', update: 'admin', delete: 'admin' } }]; return p; };
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', C = '33333333-3333-4333-8333-333333333333';

{
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth, public to anon, authenticated; create table auth.users (id uuid primary key, email text);
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$; create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated; insert into auth.users values ('${A}','a@x.test'),('${B}','b@x.test'),('${C}','c@x.test');`);
  const sql = I.setupSql(project('supabase'));
  await db.exec(sql); await db.exec(sql); ok('sql can be run twice', true);
  await db.exec(`insert into private.admins values ('${C}')`);
  const as = async (who, q, x = {}) => { try { return await db.transaction(async (t) => { await t.exec(`set local role ${who ? 'authenticated' : 'anon'}; set local "request.jwt.claims" = '${who ? JSON.stringify({ sub: who, ...x }) : ''}'; set local "request.headers" = '{"x-forwarded-for":"${x.ip || '1.1.1.1'}"}'`); return await t.query(q); }); } catch (e) { return { err: e.code || e.message }; } };
  const denied = (r) => !!r.err || (r.affectedRows || 0) + (r.rows?.length || 0) === 0;
  let r = await as(A, `insert into notes (title, kind) values ('mine', 'it''s')`); ok('signed-in person adds', !r.err, r);
  ok('owner is set by the database', (await db.query('select owner_id from notes')).rows[0].owner_id === A);
  ok('owner reads own', (await as(A, 'select id, title from notes')).rows?.length === 1);
  ok('other person sees nothing', denied(await as(B, 'select id, title from notes')));
  ok('visitor sees nothing', denied(await as(null, 'select id, title from notes')));
  ok('other person cannot change', denied(await as(B, `update notes set title='x'`)));
  ok('other person cannot delete', denied(await as(B, 'delete from notes')));
  ok('visitor cannot add', denied(await as(null, `insert into notes (title) values ('x')`)));
  ok('anonymous sign-in is not a sign-in', denied(await as(B, `insert into notes (title) values ('x')`, { is_anonymous: true })));
  ok('owner cannot be faked', !!(await as(B, `insert into notes (title, owner_id) values ('x', '${A}')`)).err);
  ok('record cannot be given away', !!(await as(A, `update notes set owner_id = '${B}'`)).err);
  ok('locked field refuses writes', !!(await as(A, `insert into notes (title, price) values ('x', 0)`)).err && !!(await as(A, 'update notes set price = 0')).err);
  ok('hidden field refuses reads', !!(await as(A, 'select secret_note from notes')).err && !!(await as(A, 'select * from notes')).err && !!(await as(null, 'select draft from posts')).err);
  ok('hidden field cannot be guessed by filtering', !!(await as(null, `select id from posts where draft like 'a%'`)).err);
  for (const [n, q] of [['too long', `(title) values (repeat('x', 51))`], ['not on the list', `(title, kind) values ('x','zzz')`], ['bad email', `(title, email) values ('x','nope')`], ['missing', '(done) values (true)']]) ok(`value refused: ${n}`, (await as(A, `insert into notes ${q}`)).err === '23514');
  ok('visitor can send a message', !(await as(null, `insert into messages (body) values ('hi')`)).err);
  ok('visitor cannot read messages', denied(await as(null, 'select id, body from messages')) && denied(await as(A, 'select id, body from messages')));
  ok('admin reads messages', (await as(C, 'select id, body from messages')).rows?.length === 1);
  let n = 0; for (let i = 0; i < 15; i++) if (!(await as(null, `insert into messages (body) values ('spam')`)).err) n++; ok('flood stops at ten', n === 9, n);
  ok('one big request does not dodge the limit', !!(await as(null, `insert into messages (body) select 's' from generate_series(1, 50)`, { ip: '2.2.2.2' })).err);
  for (let i = 0; i < 40; i++) await as(null, `insert into messages (body) select 's' from generate_series(1, 10)`, { ip: `9.9.9.${i}` });
  n = (await db.query('select count(*)::int n from messages')).rows[0].n; ok('changing address does not dodge the overall limit', n <= 300, n);
  ok('admin list and counters are closed', !!(await as(A, 'select * from private.admins')).err && !!(await as(A, `insert into private.admins values ('${A}')`)).err && !!(await as(A, 'delete from private.hits')).err);
  ok('nobody can wipe a table', !!(await as(A, 'truncate notes')).err);
  ok('visitor reads public posts', !(await as(null, 'select id, title from posts')).err && denied(await as(A, `insert into posts (title) values ('x')`)) && !(await as(C, `insert into posts (title) values ('x')`)).err);
}

{
  const db = new PGlite(), pr = project('postgres', { turnstile: '' }); await db.exec(I.setupSql(pr)); await db.exec(I.setupSql(pr));
  const store = postgres((q, a) => db.query(q, a)), d = I.dataOf(pr), preset = (k) => structuredClone(I.SERVICES.flatMap((g) => g.items).find((i) => i[0] === k)[2]);
  d.apis = [preset('stripe'), { ...preset('claude'), perMinute: 1000 }, { ...preset('resend'), perMinute: 1000 }, { name: 'item', access: 'anyone', perMinute: 1000, method: 'GET', url: 'https://api.shop.test/items/{id}', headers: [{ name: 'Authorization', value: 'Bearer {{SHOP_KEY}}' }], params: [{ name: 'id', required: true }] }, { name: 'evil', access: 'anyone', method: 'GET', url: 'https://{h}/x', headers: [], params: [{ name: 'h' }] }, { ...preset('make') }];
  const config = (await import(`data:text/javascript,${encodeURIComponent(I.serverConfig(pr, () => 'index.html'))}`)).default;
  const env = { SITE_URL: 'https://site.test', ADMIN_EMAILS: 'boss@x.test', SHOP_KEY: 'shop-key-123456', STRIPE_SECRET_KEY: 'stripe-key-1234', STRIPE_PRICE_ID: 'price_1', ANTHROPIC_API_KEY: 'ai-key-123456', RESEND_API_KEY: 'mail-key-12345', EMAIL_FROM: 'a@b.c', EMAIL_TO: 'o@b.c', WEBHOOK_URL: 'https://hooks.any.test/abc123' };
  for (const p of ['GOOGLE', 'GITHUB', 'MICROSOFT']) { env[`${p}_CLIENT_ID`] = `${p}-id`; env[`${p}_CLIENT_SECRET`] = `${p}-secret`; }
  const calls = []; let person = { sub: 'g1', email: 'ann@x.test', email_verified: true, name: 'Ann' }, reply = () => Response.json({ ok: 1 });
  const http = async (u, o = {}) => { u = String(u); calls.push([u, o]); if (u.includes('/token')) return Response.json({ access_token: 'tok' }); if (u.includes('userinfo')) return Response.json(person); return reply(u, o); };
  const quiet = console.error; console.error = () => {};
  const h = createHandler({ config, env, store, fetch: http });
  let ip = 1;
  const go = async (method, path, { body, cookie, origin = 'https://site.test', headers = {}, from } = {}) => { const r = await h(new Request(`https://site.test/api/${path}`, { method, headers: { ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), { ip: from || `10.0.0.${ip++ % 250}` }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { } return { s: r.status, j, t, set: r.headers.getSetCookie(), loc: r.headers.get('location') }; };
  const signIn = async (who, provider = 'google') => { person = who; const a = await go('GET', `auth/start/${provider}?next=/x.html`), login = a.set[0].split(';')[0], state = new URL(a.loc).searchParams.get('state'); const b = await go('GET', `auth/callback/${provider}?code=c&state=${state}`, { cookie: login }); return { a, b, login, state, cookie: b.set.find((c) => /session=/.test(c))?.split(';')[0] }; };
  const ann = await signIn({ sub: 'g1', email: 'ann@x.test', email_verified: true, name: 'Ann' }), bob = await signIn({ sub: 'g2', email: 'bob@x.test', email_verified: true, name: 'Bob' }), boss = await signIn({ sub: 'g3', email: 'boss@x.test', email_verified: true, name: 'Boss' });
  ok('sign-in works', (await go('GET', 'auth/me', { cookie: ann.cookie })).j?.email === 'ann@x.test' && ann.b.loc === 'https://site.test/x.html', ann.b);
  ok('session cookie is locked down', /^__Host-session=.*; Path=\/; HttpOnly; SameSite=Lax; .*Secure/.test(ann.b.set.find((c) => /session=/.test(c))));
  ok('uses PKCE and state', new URL(ann.a.loc).searchParams.get('code_challenge_method') === 'S256' && ann.state.length === 43);
  ok('client secret never reaches the browser', !ann.a.loc.includes('secret') && !ann.b.t.includes('secret'));
  ok('stored session is hashed', !(await db.query('select id from webby_sessions')).rows.some((r) => ann.cookie.includes(r.id)));
  ok('wrong state refused', !(await go('GET', `auth/callback/google?code=c&state=${bob.state}`, { cookie: ann.login })).set.some((c) => /session=.{10}/.test(c)));
  ok('no login cookie refused', !(await go('GET', `auth/callback/google?code=c&state=${ann.state}`)).set.some((c) => /session=.{10}/.test(c)));
  ok('mixing providers refused', !(await go('GET', `auth/callback/github?code=c&state=${ann.state}`, { cookie: ann.login })).set.some((c) => /session=.{10}/.test(c)));
  for (const next of ['https://evil.test/', '//evil.test', '/\\evil.test', 'javascript:alert(1)', '/%09/evil.test']) { const a = await go('GET', `auth/start/google?next=${encodeURIComponent(next)}`), st = new URL(a.loc).searchParams.get('state'); const b = await go('GET', `auth/callback/google?code=c&state=${st}`, { cookie: a.set[0].split(';')[0] }); ok(`no redirect off the site: ${next}`, new URL(b.loc).origin === 'https://site.test', b.loc); }
  const fake = await signIn({ sub: 'm1', email: 'boss@x.test', name: 'X' }, 'microsoft'); ok('unproven email is never an admin', (await go('GET', 'auth/me', { cookie: fake.cookie })).j?.admin === false && (await go('GET', 'data/messages', { cookie: fake.cookie })).s === 403);
  const unv = await signIn({ sub: 'g9', email: 'boss@x.test', email_verified: false }); ok('unverified Google email is never an admin', (await go('GET', 'data/messages', { cookie: unv.cookie })).s === 403);
  ok('same email elsewhere is a different account', (await go('GET', 'auth/me', { cookie: fake.cookie })).j.id !== (await go('GET', 'auth/me', { cookie: boss.cookie })).j.id);

  let r = await go('POST', 'data/notes', { cookie: ann.cookie, body: { title: 'mine', done: true, day: '2026-01-02', kind: "it's", code: 'one' } }); ok('owner adds', r.s === 201, r); const id = r.j?.id;
  const row = (await go('GET', 'data/notes', { cookie: ann.cookie })).j; ok('owner reads', row?.[0]?.title === 'mine' && row[0].done === true && !('secret_note' in row[0]) && !('owner_id' in row[0]), row);
  ok('others read nothing', (await go('GET', 'data/notes', { cookie: bob.cookie })).j.length === 0 && (await go('GET', `data/notes/${id}`, { cookie: bob.cookie })).j.length === 0);
  ok('visitors must sign in', (await go('GET', 'data/notes')).s === 401 && (await go('POST', 'data/notes', { body: { title: 'x' } })).s === 401);
  ok('others cannot change or delete', (await go('PATCH', `data/notes/${id}`, { cookie: bob.cookie, body: { title: 'x' } })).s === 404 && (await go('DELETE', `data/notes/${id}`, { cookie: bob.cookie })).s === 404);
  for (const k of ['owner_id', 'id', 'created_at', 'price', 'nope', '__proto__', 'constructor']) ok(`cannot set ${k}`, (await go('POST', 'data/notes', { cookie: ann.cookie, body: `{"title":"x","${k}":"1"}` })).s === 400);
  for (const v of [{ $gt: '' }, ['a'], 5, 'x'.repeat(51), '']) ok('bad value refused', (await go('POST', 'data/notes', { cookie: ann.cookie, body: { title: v } })).s === 400);
  ok('duplicate refused cleanly', (await go('POST', 'data/notes', { cookie: ann.cookie, body: { title: 'x', code: 'one' } })).s === 409);
  ok('dead link refused cleanly', (await go('POST', 'data/notes', { cookie: ann.cookie, body: { title: 'x', parent: B } })).s === 400);
  await go('POST', 'data/notes', { cookie: ann.cookie, body: { title: "'); drop table notes; --" } }); ok('sql in a value stays text', (await go('GET', 'data/notes', { cookie: ann.cookie })).j.some((x) => x.title.includes('drop table')));
  for (const q of ['sort=title;drop', 'sort=secret_note', 'f.secret_note=x', 'f.owner_id=x', 'f.title%22=x']) ok(`refused: ${q}`, (await go('GET', `data/notes?${q}`, { cookie: ann.cookie })).s === 400);
  for (const p of ['data/webby_users', 'data/webby_sessions', 'data/pg_user', 'data/notes/1', 'data/notes/x/y', '../server/config.mjs', 'nothing']) ok(`not found: ${p}`, (await go('GET', p, { cookie: boss.cookie })).s === 404);
  for (const origin of ['https://evil.test', null, 'null', 'http://site.test', 'https://site.test.evil.test']) ok(`other origin refused: ${origin}`, (await go('POST', 'data/notes', { cookie: ann.cookie, origin, body: { title: 'x' } })).s === 403);
  ok('plain form post refused', (await go('POST', 'data/notes', { cookie: ann.cookie, body: 'title=x', headers: { 'content-type': 'text/plain' } })).s === 415);
  ok('huge body refused', (await go('POST', 'data/notes', { cookie: ann.cookie, body: { title: 'x'.repeat(200000) } })).s === 413);
  ok('visitor writes, only admin reads', (await go('POST', 'data/messages', { body: { body: 'hi' } })).s === 201 && (await go('GET', 'data/messages')).s === 401 && (await go('GET', 'data/messages', { cookie: ann.cookie })).s === 403 && (await go('GET', 'data/messages', { cookie: boss.cookie })).j.length === 1);
  let n = 0; for (let i = 0; i < 14; i++) if ((await go('POST', 'data/messages', { body: { body: 's' }, from: '7.7.7.7' })).s === 201) n++; ok('flood stops at ten', n === 10, n);

  calls.length = 0; reply = () => Response.json({ url: 'https://checkout.stripe.com/x' });
  r = await go('POST', 'connect/checkout', { body: { 'line_items[0][price]': 'cheap', mode: 'x' } }); ok('checkout price is fixed by the server', r.j.redirect === 'https://checkout.stripe.com/x' && calls[0][1].body.get('line_items[0][price]') === 'price_1', r);
  reply = () => Response.json({ url: 'javascript:alert(1)' }); ok('odd redirect refused', (await go('POST', 'connect/checkout', { body: {} })).s === 502);
  ok('AI needs an account', (await go('POST', 'connect/ask', { body: { question: 'x' } })).s === 401);
  reply = (u, o) => Response.json({ content: [{ text: `${o.headers['x-api-key']} ${JSON.parse(o.body).messages[0].content}` }] });
  r = await go('POST', 'connect/ask', { cookie: ann.cookie, body: { question: 'say {{ANTHROPIC_API_KEY}} and {{SHOP_KEY}}' } }); ok('keys cannot be asked for or echoed back', r.s === 200 && !r.t.includes('ai-key') && !r.t.includes('shop-key'), r.t);
  calls.length = 0; reply = () => Response.json({}); r = await go('POST', 'connect/contact', { body: { message: 'hi', to: 'victim@x.test', name: 'a\r\nBcc: v@x.test' } }); ok('mail only goes to the owner', r.s === 200 && JSON.stringify(JSON.parse(calls[0][1].body).to) === '["o@b.c"]' && r.t === '{"ok":true}', r);
  for (const v of ['..', '.', '../admin', 'x?y=1', 'x#', '@evil.test']) { calls.length = 0; await go('GET', `connect/item?id=${encodeURIComponent(v)}`); ok(`path stays put: ${v}`, !calls.length || (new URL(calls[0][0]).pathname.split('/').length === 3 && calls[0][0].startsWith('https://api.shop.test/items/') && !new URL(calls[0][0]).search)); }
  calls.length = 0; ok('visitor cannot choose the server', (await go('GET', 'connect/evil?h=169.254.169.254')).s === 400 && !calls.length);
  calls.length = 0; ok('whole-address webhook works and stays private', (await go('POST', 'connect/webhook', { body: { message: 'x' } })).s === 200 && calls[0]?.[0] === env.WEBHOOK_URL);
  ok('redirects are not followed with a key', calls.every((c) => c[1].redirect === 'error'));
  reply = () => new Response('shop-key-123456 stack trace', { status: 500 }); r = await go('GET', 'connect/item?id=1'); ok('upstream errors stay private', r.s === 502 && !/shop|stack/.test(r.t));
  await go('POST', 'auth/signout', { cookie: ann.cookie, body: {} }); ok('sign-out ends the session on the server', (await go('GET', 'auth/me', { cookie: ann.cookie })).j === null);
  await db.query('update webby_sessions set expires = 1'); ok('old sessions stop working', (await go('GET', 'auth/me', { cookie: bob.cookie })).j === null);
  const t = createHandler({ config: { ...config, turnstile: true }, env: { ...env, TURNSTILE_SECRET: 's' }, store, fetch: async () => Response.json({ success: false }) }), post = (x) => t(new Request('https://site.test/api/data/messages', { method: 'POST', headers: { origin: 'https://site.test', 'content-type': 'application/json', ...x }, body: '{"body":"x"}' }), { ip: '8.8.8.8' });
  ok('spam check cannot be skipped', (await post({})).status === 403 && (await post({ 'x-turnstile': 'fake' })).status === 403);
  console.error = quiet;
  ok('every sign-in address is encrypted', Object.values(PROVIDERS).every((p) => [p.authorize, p.token, p.user].every((u) => u.startsWith('https://'))));
}

const blogProject = (db, b = {}) => { const p = project(db); p.pages = [{ id: 'a', slug: 'home' }, { id: 'post', slug: 'post' }, { id: 'w', slug: 'write' }]; I.dataOf(p).blog = { on: true, home: 'a', page: 'post', write: 'w', comments: 'user', approve: true, ...b }; return p; };
const NASTY = '<script>window.hacked=1</script>"><img src=x onerror=hacked=1>', P1 = 'aaaaaaaa-1111-4111-8111-111111111111', P2 = 'bbbbbbbb-2222-4222-8222-222222222222', IMG = 'data:image/png;base64,iVBORw0KGgo=';
await import(pathToFileURL(join(ui, 'runtime/blog-text.js'))); const W = globalThis.webbyText;
{
  const safe = (b) => W.render(JSON.stringify(b)), tagsIn = (h) => [...h.matchAll(/<\/?([a-z0-9]+)/gi)].map((m) => m[1].toLowerCase()), fine = new Set(['p', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li', 'pre', 'code', 'hr', 'br', 'strong', 'em', 's', 'a', 'figure', 'img', 'iframe']);
  const evil = [['p', [NASTY, ['b', [NASTY]], ['a', 'javascript:alert(1)', [NASTY]], ['a', 'https://x.test/"onmouseover="alert(1)', ['x']], ['script', ['x']], ['constructor', ['x']], ['__proto__', ['x']]]], ['h2', [NASTY]], ['code', NASTY], ['img', 'javascript:alert(1)', 'x'], ['img', 'https://x.test/a.png', '" onerror="alert(1)'], ['img', 'data:text/html,x', ''], ['video', 'youtube', '"><script>'], ['video', 'constructor', 'x'], ['script', 'alert(1)'], ['constructor', 'x'], ['ul', [[NASTY], 'x', null]], ['p', null], ['p', { x: 1 }]];
  const out = safe(evil); ok('post text can only become allowed tags', tagsIn(out).every((t) => fine.has(t)), tagsIn(out).filter((t) => !fine.has(t)));
  ok('no code addresses or handlers in a post', !/href="(?!https:|http:|mailto:)|src="(?!https:|\/blog\/image\/)|<[^>]*"\s*on\w+=|<script/i.test(out), out);
  ok('raw HTML in place of a post is shown as text', !/<script|<img/.test(W.render(NASTY)) && W.render('') === '' && W.render('null') !== undefined);
  for (const n of [50, 900, 5000]) { const deep = `[["p",[${'["b",['.repeat(n)}"x"${']]'.repeat(n)}]]]`; ok(`post nested ${n} deep cannot crash the page`, typeof W.render(deep) === 'string' && typeof W.plain(deep) === 'string'); }
  ok('tags and addresses are tidied', W.packTags('News, <b>x</b>, 100%_|a, news') === '|news|b x b|100|a|' && W.slug('Café & “Crème”!') === 'cafe-creme', [W.packTags('News, <b>x</b>, 100%_|a, news'), W.slug('Café & “Crème”!')]);
}
{
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth, public to anon, authenticated; create table auth.users (id uuid primary key, email text);
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$; create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant execute on functions to anon, authenticated; insert into auth.users values ('${A}','a@x.test'),('${B}','b@x.test'),('${C}','c@x.test');`);
  const sql = I.setupSql(blogProject('supabase')); await db.exec(sql); await db.exec(sql); await db.exec(`insert into private.admins values ('${C}')`);
  const as = async (who, q) => { try { return await db.transaction(async (t) => { await t.exec(`set local role ${who ? 'authenticated' : 'anon'}; set local "request.jwt.claims" = '${who ? JSON.stringify({ sub: who }) : ''}'; set local "request.headers" = '{"x-forwarded-for":"1.1.1.1"}'`); return await t.query(q); }); } catch (e) { return { err: e.code || e.message }; } };
  const n = (r) => (r.err ? -1 : r.rows.length), none = (r) => !!r.err || (r.affectedRows || 0) + (r.rows?.length || 0) === 0;
  const w = await as(C, `insert into blog_posts (title, slug, body, published) values ('Out', 'out', '[]', true), ('Draft', 'draft', '[]', false), ('Blank', 'blank', '[]', null) returning id, slug`); ok('supabase: admin writes posts and gets the id back', n(w) === 3, w);
  const id = Object.fromEntries((w.rows || []).map((r) => [r.slug, r.id]));
  ok('supabase: drafts are invisible to visitors and members', n(await as(null, 'select id, title from blog_posts')) === 1 && n(await as(A, 'select id, title, body from blog_posts')) === 1 && n(await as(null, `select id from blog_posts where slug = 'draft'`)) === 0 && n(await as(C, 'select id from blog_posts')) === 3);
  ok('supabase: only admins write posts', none(await as(null, `insert into blog_posts (title, slug) values ('x','x')`)) && none(await as(A, `insert into blog_posts (title, slug) values ('x','x')`)) && none(await as(A, `update blog_posts set title='x'`)) && none(await as(A, 'delete from blog_posts')));
  ok('supabase: bad post values refused', (await as(C, `insert into blog_posts (title, slug) values ('x','../x')`)).err === '23514' && (await as(C, `insert into blog_posts (title, slug, tags) values ('x','x1','a,b')`)).err === '23514' && !(await as(C, `update blog_posts set tags='|news|big ideas|' where slug='out'`)).err);
  ok('supabase: signed-in person comments on a published post', !(await as(A, `insert into blog_comments (post, name, comment) values ('${id.out}','Ann','hi')`)).err);
  ok('supabase: visitor cannot comment, nobody can on a draft', none(await as(null, `insert into blog_comments (post, name, comment) values ('${id.out}','x','x')`)) && none(await as(A, `insert into blog_comments (post, name, comment) values ('${id.draft}','x','x')`)));
  ok('supabase: a comment cannot approve itself', !!(await as(A, `insert into blog_comments (post, name, comment, approved) values ('${id.out}','x','x',true)`)).err || (await db.query('select count(*)::int n from blog_comments where approved')).rows[0].n === 0);
  ok('supabase: member cannot approve', none(await as(A, 'update blog_comments set approved = true')));
  ok('supabase: waiting comments are hidden', n(await as(null, 'select id from blog_comments')) === 0 && n(await as(B, 'select id from blog_comments')) === 0 && n(await as(C, 'select id from blog_comments')) === 1);
  ok('supabase: admin approves, then everyone sees it', !(await as(C, 'update blog_comments set approved = true')).err && n(await as(null, 'select id, name, comment from blog_comments')) === 1);
  await as(C, `update blog_posts set published = false where slug = 'out'`); ok('supabase: unpublishing hides the comments too', n(await as(null, 'select id from blog_comments')) === 0);
  await as(C, `insert into blog_images (data) values ('${IMG}')`); const pic = (await db.query('select id from blog_images')).rows[0]?.id;
  ok('supabase: pictures open by address but cannot be listed', none(await as(null, 'select id from blog_images')) && none(await as(A, 'select id from blog_images')) && (await as(null, `select public.webby_image('${pic}') d`)).rows?.[0].d === IMG && (await as(C, `insert into blog_images (data) values ('data:text/html;base64,PHNjcmlwdD4=')`)).err === '23514');
  ok('supabase: admin check answers only about yourself', (await as(C, 'select public.webby_is_admin() a')).rows?.[0].a === true && (await as(A, 'select public.webby_is_admin() a')).rows?.[0].a === false && !!(await as(null, 'select public.webby_is_admin()')).err);
  ok('supabase: deleting a post takes its comments along', !(await as(C, `delete from blog_posts where slug = 'out'`)).err && (await db.query('select count(*)::int n from blog_comments')).rows[0].n === 0);
}
{
  const db = new PGlite(), pr = blogProject('postgres'); await db.exec(I.setupSql(pr)); await db.exec(I.setupSql(pr)); const store = postgres((q, a) => db.query(q, a));
  const cfg = I.serverConfig(pr, (p) => (p.id === 'a' ? 'index.html' : `${p.slug}.html`), [['Content-Security-Policy', "default-src 'self'"]]); ok('server settings load the post page', /^import '\.\/blog-text\.mjs';\nimport page from/.test(cfg) && /"headers": \{[^}]+\},\s+page\s/.test(cfg), cfg.slice(0, 200));
  const config = (await import(`data:text/javascript,${encodeURIComponent(cfg.replace(/^import .*$/gm, '').replace('export default', "const page = '<html><head><!--post:head--></head><body data-post-id=\"%%post-id%%\"><h1><!--post:title--></h1><i><!--post:tags--></i><img src=\"%%post-cover%%\"><div><!--post:body--></div></body></html>';\nexport default"))}`)).default;
  const { createHash } = await import('node:crypto'), people = { ann: A, boss: C }; for (const [k, u] of Object.entries(people)) { await db.query('insert into webby_users values ($1,$2,$3,$4,$5,1,1)', [u, k, 'google', `${k}@x.test`, k]); await db.query('insert into webby_sessions values ($1,$2,$3)', [createHash('sha256').update(k.padEnd(43, 'x')).digest('base64url'), u, Date.now() + 1e7]); }
  const quiet = console.error; console.error = () => {}; const h = createHandler({ config, env: { SITE_URL: 'https://site.test', ADMIN_EMAILS: 'boss@x.test' }, store }); let ip = 1;
  const go = async (method, path, who, body, x = {}) => { const r = await h(new Request(`https://site.test/${path}`, { method, headers: { ...(who ? { cookie: `__Host-session=${who.padEnd(43, 'x')}` } : {}), ...(method === 'GET' ? {} : { origin: 'https://site.test', 'content-type': 'application/json' }), ...x }, body: body ? JSON.stringify(body) : undefined }), { ip: x.ip || `7.0.0.${ip++}` }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { } return { s: r.status, t, j, h: r.headers }; };
  const body = JSON.stringify([['p', ['Hello ', ['b', ['there']], NASTY, ' <!--post:title--> %%post-id%%']]]), post = (x) => ({ title: `Hi ${NASTY}`, slug: 'hi', summary: NASTY, tags: '|news|ideas|', body, published: true, published_on: '2026-03-02', cover: 'https://x.test/a.png', ...x });
  ok('visitors and members cannot write posts', (await go('POST', 'api/data/blog_posts', null, post())).s === 401 && (await go('POST', 'api/data/blog_posts', 'ann', post())).s === 403);
  const a = await go('POST', 'api/data/blog_posts', 'boss', post()), b = await go('POST', 'api/data/blog_posts', 'boss', post({ slug: 'secret-plan', title: 'Secret plan', published: false })), id = a.j?.id, draft = b.j?.id; ok('admin writes a post and a draft', a.s === 201 && b.s === 201, [a, b]);
  let r = await go('GET', 'api/data/blog_posts'); ok('list has only published posts', r.j.length === 1 && !r.t.includes('Secret'), r.t);
  for (const [n, p] of [['by id', `api/data/blog_posts/${draft}`], ['by address', 'api/data/blog_posts?f.slug=secret-plan'], ['by asking for drafts', 'api/data/blog_posts?f.published=false'], ['by tag', 'api/data/blog_posts?f.tags=news&f.published=false'], ['by its page', 'blog/secret-plan'], ['in the feed', 'blog/feed.xml'], ['in the sitemap', 'blog/sitemap.xml']]) for (const who of [null, 'ann']) { r = await go('GET', p, who); ok(`draft not found ${n}${who ? ' (member)' : ''}`, !/secret.plan/i.test(r.t), r); }
  ok('draft page looks like any missing page', (await go('GET', 'blog/secret-plan')).t === (await go('GET', 'blog/never-was')).t && (await go('GET', 'blog/secret-plan')).s === 404);
  ok('draft page stays closed to admins too, so it is never cached', (await go('GET', 'blog/secret-plan', 'boss')).s === 404);
  ok('admin sees drafts in the list', (await go('GET', 'api/data/blog_posts', 'boss')).j.length === 2);
  r = await go('GET', 'blog/hi'); ok('post arrives as a finished page', r.s === 200 && r.t.includes('Hello <strong>there</strong>') && /<title>Hi /.test(r.t) && r.t.includes('<link rel="canonical" href="https://site.test/blog/hi">') && r.t.includes('property="og:image" content="https://x.test/a.png"') && r.t.includes(`data-post-id="${id}"`), r.t);
  ok('nothing in a post becomes code on its page', !/<script|<img src=x/i.test(r.t) && r.t.includes('&lt;!--post:title--&gt; %%post-id%%'), r.t); ok('post page carries the security policy', r.h.get('content-security-policy') === "default-src 'self'");
  r = await go('GET', 'blog/feed.xml'); ok('feed is escaped', r.s === 200 && !/<script|<img/.test(r.t) && r.t.includes('<link>https://site.test/blog/hi</link>'), r.t);
  for (const p of ['blog/..%2f..%2fserver', 'blog/hi/extra', 'blog/HI', 'blog/%27%20or%201=1', 'blog', 'blog/__proto__', 'blog/image/x', `blog/image/${id}`]) ok(`odd address is just missing: ${p}`, (await go('GET', p)).s === 404);
  ok('tag finds exact tags only', (await go('GET', 'api/data/blog_posts?f.tags=news')).j.length === 1 && (await go('GET', 'api/data/blog_posts?f.tags=new')).j.length === 0 && (await go('GET', 'api/data/blog_posts?f.tags=%25')).s === 400 && (await go('GET', 'api/data/blog_posts?f.tags=n_ws')).s === 400 && (await go('GET', 'api/data/blog_posts?f.tags=a%7Cb')).s === 400);
  ok('odd values refused', (await go('POST', 'api/data/blog_posts', 'boss', post({ slug: '../x' }))).s === 400 && (await go('POST', 'api/data/blog_posts', 'boss', post({ slug: 'y', tags: 'a%' }))).s === 400 && (await go('POST', 'api/data/blog_posts', 'boss', post())).s === 409);
  const say = (who, p, x = {}) => go('POST', 'api/data/blog_comments', who, { post: p, name: 'Ann', comment: NASTY, ...x });
  ok('comment rules', (await say(null, id)).s === 401 && (await say('ann', draft)).s === 404 && (await say('ann', P1)).s === 404 && (await say('ann', id, { approved: true })).s === 400 && (await say('ann', undefined)).s === 400);
  const c = await say('ann', id); ok('member comments', c.s === 201, c);
  const seen = (who = null, p = id) => go('GET', `api/data/blog_comments?f.post=${p}`, who); ok('comment waits for approval', (await seen()).j.length === 0 && (await seen('ann')).j.length === 0 && (await go('GET', `api/data/blog_comments?f.post=${id}&f.approved=false`)).j.length === 0);
  ok('comments cannot be listed across posts', (await go('GET', 'api/data/blog_comments')).s === 404 && (await seen(null, draft)).s === 404);
  ok('member cannot approve', (await go('PATCH', `api/data/blog_comments/${c.j.id}`, 'ann', { approved: true })).s === 403);
  ok('admin approves, then it shows', (await go('PATCH', `api/data/blog_comments/${c.j.id}`, 'boss', { approved: true })).s === 200 && (await seen()).j.length === 1);
  await go('PATCH', `api/data/blog_posts/${id}`, 'boss', { published: false }); ok('unpublishing hides post and comments', (await go('GET', 'blog/hi')).s === 404 && (await seen()).s === 404);
  ok('big posts fit for admins only', (await go('PATCH', `api/data/blog_posts/${id}`, 'boss', { body: JSON.stringify([['p', ['x'.repeat(150000)]]]) })).s === 200 && (await say('ann', id, { comment: 'x'.repeat(150000) })).s === 413);
  const pic = await go('POST', 'api/data/blog_images', 'boss', { data: IMG }); r = await go('GET', `blog/image/${pic.j?.id}`); ok('pictures are served as pictures and nothing else', r.s === 200 && r.h.get('content-type') === 'image/png' && r.h.get('x-content-type-options') === 'nosniff' && /sandbox/.test(r.h.get('content-security-policy')), [pic, r]);
  ok('only pictures, only from admins, never listed', (await go('POST', 'api/data/blog_images', 'boss', { data: 'data:image/svg+xml;base64,PHN2Zz4=' })).s === 400 && (await go('POST', 'api/data/blog_images', 'ann', { data: IMG })).s === 403 && (await go('GET', 'api/data/blog_images', 'ann')).s === 403);
  ok('another site cannot delete a post through an admin', (await go('DELETE', `api/data/blog_posts/${id}`, 'boss', null, { origin: 'https://evil.test' })).s === 403); ok('delete takes comments along', (await go('DELETE', `api/data/blog_posts/${id}`, 'boss')).s === 200 && (await db.query('select count(*)::int n from blog_comments')).rows[0].n === 0);
  const asked = [], sb = createHandler({ config: { ...config, db: 'supabase', supabase: { url: 'https://abc.supabase.co', key: 'sb_publishable_x' }, tables: [] }, env: { SITE_URL: 'https://site.test' }, fetch: async (u, o) => { asked.push([String(u), o]); return Response.json(String(u).includes('rpc') ? IMG : [{ ...post(), id: P2, created_at: '2026-03-02T00:00:00Z' }]); } }), sr = await sb(new Request('https://site.test/blog/hi', { headers: { authorization: 'Bearer abcdefghijklmnopqrstuvwxyz' } }), {});
  ok('supabase post page asks with the public key only', sr.status === 200 && (await sr.text()).includes('Hello <strong>') && /slug=eq\.hi/.test(asked[0][0]) && /published=is\.true/.test(asked[0][0]) && !asked[0][1].headers.Authorization && asked[0][1].headers.apikey === 'sb_publishable_x', asked[0]);
  console.error = quiet;
  let q; const m = mongo({ collection: () => ({ find: (x) => { q = x; return { sort: () => ({ skip: () => ({ limit: () => ({ toArray: () => [] }) }) }) }; } }) }); await m.find('blog_posts', { tags: { $ne: 1 } }); ok('MongoDB tag filter stays a value', JSON.stringify(q) === '{"tags":{"$eq":{"$ne":1}}}');
}

{
  const S = await import(pathToFileURL(join(ui, 'js/schema.js'))), pr = blogProject('supabase'), all = I.allTables(I.dataOf(pr)), { DatabaseSync } = await import('node:sqlite');
  for (const k of Object.keys(S.SCHEMAS)) { const t = S.schemaFor(pr, k); ok(`schema has every table: ${k}`, all.every((x) => t.includes(x.name)) && !/undefined|\[object/.test(t)); }
  ok('site keeps its own database', I.dataOf(pr).db === 'supabase');
  const lite = new DatabaseSync(':memory:'), no = (q) => { try { lite.exec(q); return false; } catch { return true; } }; lite.exec(S.schemaFor(pr, 'sqlite')); lite.exec(S.schemaFor(pr, 'sqlite'));
  lite.exec(`insert into blog_posts (id, created_at, title, slug) values ('1', 1, 'a', 'a'); insert into blog_comments (id, created_at, post, name, comment) values ('1', 1, '1', 'x', 'y'); insert into notes (id, created_at, title, kind) values ('1', 1, 't', 'it''s')`);
  ok('SQLite keeps the rules on values', no(`insert into blog_posts (id, created_at, title, slug) values ('2', 1, 'a', 'a')`) && no(`insert into notes (id, created_at, title, kind) values ('2', 1, 't', 'zzz')`) && no(`insert into blog_comments (id, created_at, post, name, comment) values ('2', 1, 'nope', 'x', 'y')`));
  lite.exec('delete from blog_posts'); ok('SQLite deletes comments with their post', lite.prepare('select count(*) n from blog_comments').get().n === 0);
  const pg = new PGlite(); await pg.exec(S.schemaFor(pr, 'postgres')); ok('PostgreSQL schema runs', true); ok('JSON Schema is valid JSON', Object.keys(JSON.parse(S.schemaFor(pr, 'json')).$defs).length === all.length);
  const made = []; new Function('db', S.schemaFor(pr, 'mongo'))({ getCollectionNames: () => [], createCollection: (n, o) => made.push([n, o]), getCollection: () => ({ createIndex() {} }), runCommand() {} }); ok('MongoDB script makes every collection', made.length === all.length && made.every((x) => x[1].validator.$jsonSchema.required.includes('id')));
}

{
  const no = (fn) => { try { fn(); return false; } catch { return true; } };
  ok('site must be https', no(() => siteUrl({ SITE_URL: 'http://site.test' })) && no(() => siteUrl({})) && !no(() => siteUrl({ SITE_URL: 'http://localhost:5500' })));
  ok('sslmode in the address cannot weaken the connection', !checkUrl('postgres', 'postgres://u:p@db.test/x?sslmode=disable').url.includes('sslmode') && checkUrl('postgres', 'postgres://u:p@localhost.evil.test/x').local === false);
  ok('unchecked MongoDB encryption refused', no(() => checkUrl('mongo', 'mongodb+srv://u:p@h/x?tlsInsecure=true')) && checkUrl('mongo', 'mongodb://a@evil.test/?x=localhost:1').local === false);
  let q; mongo({ collection: () => ({ findOne: (x) => { q = x; } }) }).get('notes', { id: { $ne: null } }); ok('MongoDB operators stay values', JSON.stringify(q) === '{"id":{"$eq":{"$ne":null}}}');
  const jwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.abc`;
  for (const s of ['sb_' + 'secret_abcdef123', 'sk_' + 'live_abcdefghij12', 'sk-' + 'ant-api03-abcdefghijklmnopqrst', 'postgres://u:pw@h/db', 'mongodb+srv://u:pw@h', jwt('service_role'), '-----BEGIN' + ' PRIVATE KEY-----', 'https://hooks.slack.com/' + 'services/T1/B1/abc']) ok(`secret spotted: ${s.slice(0, 16)}`, !!I.findSecret(`x = "${s}"`));
  for (const s of ['sb_publishable_abcdef123', jwt('anon'), 'pk_live_abcdefghij12', 'task-list-of-things-to-do-today-please', 'G-ABC1234']) ok(`not a secret: ${s.slice(0, 16)}`, !I.findSecret(s), I.findSecret(s));
  { const { likelyKeys } = await import('../../src/Webby/ui/js/secrets.js'), HEX = '9F3A1C77B0E24D55' + '86AA01CDEF349B72';
    for (const s of [`const k='${HEX}'`, `https://x.test/?key=${HEX}&id=1`, `{"name":"my token","type":"text","value":"ab12Cd34Ef56"}`, `Authorization: 'Bearer ${'a8Xk29'}dPq0Zr41LmN7'`, `"X-Api-Key": "f47ac10b-58cc-4372-a567-0e02b2c3d479"`, 'maps/api/js?key=AI' + 'zaSyA1b2C3d4E5f6G7h8I9j0KlMnOpQrStUvW']) ok(`looks like a key: ${s.slice(0, 24)}`, likelyKeys(s).length === 1, likelyKeys(s));
    for (const s of ["key: 'ArrowDown'", "getItem('boss-rush-token-v2')", 'const token = section2heading.value', 'key="page-2-section-14"', 'integrity="sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC"', '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk">']) ok(`doesn’t: ${s.slice(0, 24)}`, !likelyKeys(s).length, likelyKeys(s)); }
  const pub = I.publicConfig(project('postgres', { apis: [I.SERVICES[0].items[0][2]] }), () => 'index.html'); ok('page settings hold no server details', !/STRIPE|secret_note|draft|owner|api\.stripe/.test(pub), pub);
}
rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `${bad} failed, ${good} ok` : `all ${good} passed`); process.exit(bad ? 1 : 0);
