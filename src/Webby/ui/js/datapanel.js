import { h, icon, clone } from './util.js';
import * as st from './store.js';
import { text, select, toggle, row, iconBtn, dialog, confirmBox, toast, menu } from './controls.js';
import { addBlog } from './elements.js';
import { SCHEMAS, schemaFor } from './schema.js';
import { call } from './host.js';
import { likelyKeys } from './secrets.js';
import { allTables, DBS, DB_NOTES, SIGNINS, FIELD_TYPES, RULES, SERVICES, WIDGETS, dataOf, usesServer, findSecret, envNeeds, setupSql, problems } from './integrations.js';
const { state } = st;
const D = () => dataOf(state.project);
const put = (fn) => st.commit(() => fn(D()));
export function safe(v) { const s = findSecret(v); if (s) toast(`That looks like ${s}. Don't put it here: secret keys go in your web host's settings.`); return !s; }
const copy = async (t, done) => { await navigator.clipboard.writeText(t); toast(done); };
const label = (t) => h('span', { class: 'lb' }, t);
const pages = () => state.project.pages.map((p) => [p.id, p.name]);

export function dataPanel(head) {
  const d = D(), warn = problems(state.project), needs = envNeeds(state.project), hosted = d.db && d.db !== 'supabase';
  const line = (name, sub, open, remove) => h('div', { class: 'pg' }, h('button', { class: 'grow', onclick: open }, h('span', {}, name), h('small', {}, sub)), remove ? iconBtn('x', `Remove ${name}`, remove, { size: 13 }) : null);
  const add = (t, fn) => h('button', { class: 'btn small', onclick: fn }, icon('plus', 14), t);
  return [head('Data'), h('div', { class: 'scroll padded datap' },
    warn.length ? h('div', { class: 'warns' }, warn.map((w) => h('small', {}, w))) : null,
    h('h3', {}, 'Database'),
    select({ value: d.db, ph: 'None', options: Object.entries(DBS), set: (v) => put((x) => { x.db = v; }) }),
    d.db ? h('p', { class: 'hint' }, DB_NOTES[d.db]) : h('p', { class: 'hint' }, 'Connect one to save forms, show lists and let people sign in.'),
    d.db === 'supabase' ? [
      label('Project address'), text({ value: d.supabase.url, ph: 'https://abcd.supabase.co', mono: true, set: (v) => { v = v.trim().replace(/\/+$/, ''); if (v && !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(v)) return toast('Use the full address, starting with https://'); put((x) => { x.supabase.url = v; }); } }),
      label('Publishable key'), text({ value: d.supabase.key, ph: 'sb_publishable_…', mono: true, set: (v) => { v = v.trim(); if (!safe(v)) return st.emit('doc'); if (v && !/^(sb_publishable_[\w-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+)$/.test(v)) return toast('Use the publishable key (or the older anon key) from Supabase > Settings > API Keys.'); put((x) => { x.supabase.key = v; }); } })] : null,
    d.db ? [h('h3', {}, 'Tables'), d.tables.map((t) => line(t.name, `${t.fields.length} field${t.fields.length === 1 ? '' : 's'}`, () => tableDialog(t), async () => { if (await confirmBox('Remove table', `Remove “${t.name}” from this site? The data in your database stays where it is.`, 'Remove table', true)) put((x) => { x.tables = x.tables.filter((y) => y.name !== t.name); }); })), add('Add table', () => tableDialog(null)),
      allTables(d).length && setupSql(state.project) ? h('button', { class: 'btn small', onclick: () => copy(setupSql(state.project), d.db === 'supabase' ? 'Copied. Paste it into Supabase > SQL Editor and run it.' : 'Copied. Run it on your database.') }, icon('copy', 14), 'Copy setup SQL') : null,
      allTables(d).length ? h('button', { class: 'btn small', onclick: schemaDialog }, icon('database', 14), 'Use in another database') : null] : null,
    h('h3', {}, 'Blog'), ...blogPart(d),
    d.db ? [h('h3', {}, 'Accounts'), row('People can sign in', toggle({ value: d.auth.on, label: 'People can sign in', set: (v) => put((x) => { x.auth.on = v; }) })),
      d.auth.on ? [
        !hosted ? row('Email', toggle({ value: d.auth.email, label: 'Email', set: (v) => put((x) => { x.auth.email = v; }) })) : null,
        Object.entries(SIGNINS).filter(([, s]) => (hosted ? s[2] : s[2] !== 2)).map(([k, s]) => row(s[0], toggle({ value: d.auth.providers.includes(k), label: s[0], set: (v) => put((x) => { x.auth.providers = v ? [...x.auth.providers, k] : x.auth.providers.filter((p) => p !== k); }) }))),
        hosted && d.auth.providers.includes('oidc') ? [label('Issuer address'), text({ value: d.auth.issuer, ph: 'https://you.auth0.com', mono: true, set: (v) => { if (v && !/^https:\/\/[^\s?#]+$/.test(v)) return toast('Use the full address, starting with https://'); put((x) => { x.auth.issuer = v.trim(); }); } })] : null,
        row('Sign-in page', select({ value: d.auth.signIn, ph: 'Choose', options: pages(), set: (v) => put((x) => { x.auth.signIn = v; }) })), row('Then go to', select({ value: d.auth.after, ph: 'Home', options: pages(), set: (v) => put((x) => { x.auth.after = v; }) })),
      ] : null] : null,
    h('h3', {}, 'Services'), h('p', { class: 'hint' }, 'Payments, email, AI and other APIs. The site’s server makes the call, so visitors never see your keys.'),
    d.apis.map((a, i) => line(a.name, RULES[a.access] || '', () => apiDialog(a, i), () => put((x) => { x.apis.splice(i, 1); }))), add('Add service', addService),
    h('h3', {}, 'Analytics and chat'),
    Object.entries(d.widgets).map(([k, id]) => WIDGETS[k] ? [label(WIDGETS[k][0]), h('div', { class: 'cols' }, text({ value: id, ph: WIDGETS[k][3], mono: true, set: (v) => { v = v.trim(); if (v && !WIDGETS[k][2].test(v)) return toast(`That isn't a ${WIDGETS[k][0]} id. It looks like ${WIDGETS[k][3]}.`); put((x) => { x.widgets[k] = v; }); } }), iconBtn('x', `Remove ${WIDGETS[k][0]}`, () => put((x) => { delete x.widgets[k]; }), { size: 13 }))] : null),
    Object.keys(d.widgets).length ? row('Ask visitors first', toggle({ value: d.consent, label: 'Ask visitors first', set: (v) => put((x) => { x.consent = v; }) })) : null,
    h('button', { class: 'btn small', onclick: (e) => menu(e.currentTarget, Object.entries(WIDGETS).filter(([k]) => !(k in d.widgets)).map(([k, w]) => [w[0], () => put((x) => { x.widgets[k] = ''; })])) }, icon('plus', 14), 'Add a tool'),
    d.db || d.apis.length ? [h('h3', {}, 'Spam check'), label('Cloudflare Turnstile site key'), text({ value: d.turnstile, ph: '0x4AAA…', mono: true, set: (v) => { if (v && !/^[\w.-]{10,60}$/.test(v.trim())) return toast('Paste the site key, not the secret key.'); put((x) => { x.turnstile = v.trim(); }); } }), h('p', { class: 'hint' }, 'Free from Cloudflare. Stops bots filling in your forms.')] : null,
    usesServer(d) ? [h('h3', {}, 'Keys to add online'), h('p', { class: 'hint' }, 'Enter these in Vercel or Netlify, never here. The export explains each step.'), h('ul', { class: 'keylist' }, Object.entries(needs).map(([k, v]) => h('li', { title: v }, h('code', {}, k), h('small', {}, v))))] : null)];
}

function blogPart(d) {
  const b = d.blog, set = (k) => (v) => put((x) => { x.blog[k] = v; });
  if (!b?.on) return [h('p', { class: 'hint' }, 'A post list, a page for every post, and a private screen to write in.'), h('button', { class: 'btn small', onclick: () => { let p; if (b && state.project.pages.some((x) => x.id === b.page) && state.project.pages.some((x) => x.id === b.write)) return put((x) => { x.blog.on = true; }); st.commit(() => { p = addBlog(state.project); }); st.goPage(p.id); return toast('Blog added: four new pages. Choose a database if you haven’t yet.'); } }, icon('plus', 14), b ? 'Turn the blog on' : 'Add a blog')];
  return [
    row('Post list', select({ value: b.home, options: pages(), set: set('home') })), row('One post', select({ value: b.page, options: pages(), set: set('page') })), row('Writing', select({ value: b.write, options: pages(), set: set('write') })),
    row('Comments', select({ value: b.comments, ph: 'Off', options: [['user', 'Members'], ['anyone', 'Everyone']], set: set('comments') })),
    b.comments ? row('Check them first', toggle({ value: b.approve !== false, label: 'Check them first', set: set('approve') })) : null,
    h('button', { class: 'btn small', onclick: async () => { if (await confirmBox('Turn off the blog', 'The pages stay in your project and the posts stay in your database, but the exported site won’t show posts.', 'Turn off')) put((x) => { x.blog.on = false; }); } }, 'Turn off the blog')];
}
function schemaDialog() {
  let kind = Object.keys(SCHEMAS).find((k) => k !== D().db); const note = h('p', { class: 'hint' }), view = h('textarea', { class: 'in mono schema', readonly: true, rows: 16, 'aria-label': 'Schema', spellcheck: 'false' });
  const draw = () => { view.value = schemaFor(state.project, kind); view.scrollTop = 0; note.textContent = `${SCHEMAS[kind][2]}${kind === 'supabase' ? '' : ' It makes the tables, but who may see and change them is up to the server that uses them.'}`; };
  const pick = h('div', {}); const choose = () => { pick.replaceChildren(row('Database', select({ value: kind, options: Object.entries(SCHEMAS).map(([k, s]) => [k, s[0]]), set: (v) => { kind = v; choose(); draw(); } }))); };
  choose(); draw();
  dialog('Use these tables in another database', [pick, note, view], [['Close', () => {}], ['Copy', () => { copy(view.value, 'Copied.'); return false; }], ['Save file', async () => { try { await call('schema.save', { name: SCHEMAS[kind][1], text: view.value }); toast(`Saved in your project folder: schema\\${SCHEMAS[kind][1]}`); } catch (e) { toast(e.message); } return false; }, 'primary']], { width: 640 });
}

const NAME = /^[a-z][a-z0-9_]{0,40}$/, TAKEN = new Set(['id', 'owner_id', 'created_at']);
const tidy = (v) => v.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'n$1').slice(0, 40);
export const newTable = (name) => ({ name, fields: [{ name: 'title', type: 'text', required: true }], access: { read: 'owner', create: 'user', update: 'owner', delete: 'owner' } });
function tableDialog(old) {
  const t = clone(old || newTable('')), body = h('div', { class: 'tbl' });
  const draw = () => body.replaceChildren(
    row('Name', text({ value: t.name, ph: 'messages', mono: true, live: true, set: (v) => { t.name = tidy(v); } })),
    h('h3', {}, 'Fields'),
    ...t.fields.map((f, i) => h('div', { class: 'fld' }, h('div', { class: 'cols' }, text({ value: f.name, mono: true, set: (v) => { f.name = tidy(v); draw(); } }), select({ value: f.type, options: Object.entries(FIELD_TYPES), set: (v) => { f.type = v; if (v === 'link') f.to = D().tables[0]?.name || t.name; draw(); } }), iconBtn('x', `Remove ${f.name}`, () => { t.fields.splice(i, 1); draw(); }, { size: 13 })),
      f.type === 'choice' ? text({ value: (f.options || []).join(', '), ph: 'Choices, separated by commas', set: (v) => { f.options = v.split(',').map((x) => x.trim()).filter(Boolean); } }) : null,
      f.type === 'link' ? select({ value: f.to, options: [...new Set([...D().tables.map((x) => x.name), t.name].filter(Boolean))], set: (v) => { f.to = v; } }) : null,
      h('div', { class: 'chks' }, [['required', 'Required', 'Can’t be left empty'], ['unique', 'No repeats', 'Two records can’t share a value'], ['hidden', 'Private', 'Never sent to the page, except to admins on your own server'], ['locked', 'Admins set it', 'Visitors can’t write to it, for things like prices and status']].map(([k, l, tip]) => h('label', { title: tip }, h('input', { type: 'checkbox', checked: !!f[k], onchange: (e) => { f[k] = e.target.checked; } }), l))))),
    h('button', { class: 'btn small', onclick: () => { let n = 1; while (t.fields.some((f) => f.name === `field_${n}`)) n++; t.fields.push({ name: `field_${n}`, type: 'text' }); draw(); } }, icon('plus', 14), 'Add field'),
    h('h3', {}, 'Who can'),
    ...[['read', 'See records', ['admin', 'owner', 'user', 'anyone']], ['create', 'Add records', ['admin', 'user', 'anyone']], ['update', 'Change records', ['admin', 'owner', 'user']], ['delete', 'Delete records', ['admin', 'owner', 'user']]].map(([k, l, o]) => row(l, select({ value: t.access[k], options: o.map((x) => [x, RULES[x]]), set: (v) => { t.access[k] = v; } }))),
    h('p', { class: 'hint' }, 'The database or server enforces these, not the page, so they can’t be bypassed from a browser.'));
  draw();
  dialog(old ? `Table: ${old.name}` : 'Add a table', body, [['Cancel', () => {}], ['Save table', () => {
    const names = t.fields.map((f) => f.name);
    const wrong = !NAME.test(t.name) || /^(webby|blog)_/.test(t.name) ? 'Give the table a name in letters and numbers. Names starting with blog_ or webby_ are taken.' : D().tables.some((x) => x !== old && x.name === t.name && x.name !== old?.name) ? 'There is already a table with that name.' : !names.length ? 'Add at least one field.' : names.some((n) => !NAME.test(n)) ? 'Every field needs a name.' : names.some((n) => TAKEN.has(n)) ? 'id, owner_id and created_at are added for you. Pick other names.' : new Set(names).size < names.length ? 'Two fields have the same name.' : t.fields.some((f) => f.type === 'choice' && !f.options?.length) ? 'List the options for your choice field.' : '';
    if (wrong) { toast(wrong); return false; }
    put((x) => { const i = old ? x.tables.findIndex((y) => y.name === old.name) : -1; if (i < 0) x.tables.push(t); else x.tables[i] = t; });
  }, 'primary']], { width: 560 });
}
function addService() {
  const list = h('div', { class: 'svc' });
  const fill = (q = '') => list.replaceChildren(...SERVICES.map((g) => [g.group, g.items.filter((i) => `${i[1]} ${g.group}`.toLowerCase().includes(q.toLowerCase()))]).filter((g) => g[1].length || !q).flatMap(([g, items]) => items.length ? [h('h3', {}, g), h('div', { class: 'svcs' }, items.map(([, name, api]) => h('button', { class: 'btn', onclick: () => { close(); apiDialog({ ...clone(api), name: freeName(api.name) }, -1); } }, name)))] : []));
  fill();
  const close = dialog('Add a service', [h('input', { class: 'in', placeholder: 'Search services', oninput: (e) => fill(e.target.value) }), list, h('p', { class: 'hint' }, 'Not listed? “Any other API” works with any service that has a web API.')], [], { width: 520 });
}
const freeName = (n) => { let s = n; for (let i = 2; D().apis.some((a) => a.name === s); i++) s = `${n}${i}`; return s; };
function apiDialog(old, index) {
  const a = clone(old); let bodyText = JSON.stringify(a.body || {}, null, 2);
  const lines = (v) => v.split('\n').map((l) => l.trim()).filter(Boolean), keys = Object.entries(a.env || {}), more = h('details', {}, h('summary', {}, 'How it calls the service'));
  more.append(h('div', { class: 'tbl' },
    row('Method', select({ value: a.method, options: ['GET', 'POST', 'PUT', 'PATCH'], set: (v) => { a.method = v; } })), label('Address'), text({ value: a.url, mono: true, set: (v) => { a.url = v.trim(); } }),
    label('Headers, one per line'), text({ area: 3, mono: true, value: (a.headers || []).map((x) => `${x.name}: ${x.value}`).join('\n'), set: (v) => { const was = a.headers || []; a.headers = lines(v).map((l) => { const i = l.indexOf(':'), name = l.slice(0, i).trim(); return { name, value: l.slice(i + 1).trim(), ...(was.find((w) => w.name === name)?.basic ? { basic: true } : {}) }; }); } }),
    label('What visitors may send, one per line. Add * if required'), text({ area: 3, mono: true, value: (a.params || []).map((p) => `${p.name}${p.required ? '*' : ''} ${p.max || 500}`).join('\n'), set: (v) => { a.params = lines(v).map((l) => { const m = /^(\w+)(\*?)\s*(\d*)$/.exec(l); return m ? { name: m[1], ...(m[2] ? { required: true } : {}), max: Number(m[3]) || 500 } : { name: '' }; }); } }),
    label('What gets sent (JSON)'), text({ area: 7, mono: true, value: bodyText, set: (v) => { bodyText = v; } }),
    row('Use this part', text({ value: a.pick || '', ph: 'data.items', mono: true, set: (v) => { a.pick = v.trim(); } })),
    h('p', { class: 'hint' }, 'Write {name} for something a visitor sent and {{NAME}} for a secret from your host’s settings.')));
  dialog(old.name, [row('Name', text({ value: a.name, mono: true, live: true, set: (v) => { a.name = v.toLowerCase().replace(/[^a-z0-9_-]/g, ''); } })), row('Who can use it', select({ value: a.access, options: ['anyone', 'user', 'admin'].map((x) => [x, RULES[x]]), set: (v) => { a.access = v; } })), row('Uses a minute', text({ value: String(a.perMinute || 20), set: (v) => { a.perMinute = Math.max(1, Math.min(1000, parseInt(v, 10) || 20)); } })),
    keys.length ? [h('h3', {}, 'Keys to add online'), h('ul', { class: 'keylist' }, keys.map(([k, v]) => h('li', {}, h('code', {}, k), h('small', {}, v))))] : null, more], [['Cancel', () => {}], ['Save service', () => {
    let wrong = '';
    try { a.body = JSON.parse(bodyText || '{}'); } catch { wrong = 'What gets sent isn’t valid JSON.'; }
    if (!/^[a-z][\w-]{0,40}$/.test(a.name)) wrong = 'Give it a short name in letters and numbers.';
    else if (D().apis.some((x, i) => i !== index && x.name === a.name)) wrong = 'There is already a service with that name.';
    else if (!/^(https:\/\/[^\s{}/]+(\/\S*)?|\{\{\w+\}\})$/.test(a.url)) wrong = 'The address must start with https:// and name its server directly.';
    else if ((a.params || []).some((p) => !p.name)) wrong = 'Write what visitors may send as one name per line.';
    else if ((a.headers || []).some((x) => !/^[\w-]+$/.test(x.name))) wrong = 'Write headers as Name: value.';
    else if ((a.headers || []).some((x) => /auth|key|token|secret/i.test(x.name) && !/\{\{\w+\}\}/.test(x.value))) wrong = 'Don’t type the key itself. Write {{A_NAME}} and add the real key in your host’s settings.';
    const leak = findSecret(JSON.stringify(a)) || (likelyKeys(JSON.stringify(a)).length ? 'what looks like a key' : ''); if (leak) wrong = `That includes ${leak}. Write {{A_NAME}} instead and add the real key in your host’s settings.`;
    if (wrong) { toast(wrong); return false; }
    put((x) => { if (index < 0) x.apis.push(a); else x.apis[index] = a; });
  }, 'primary']], { width: 560 });
}
