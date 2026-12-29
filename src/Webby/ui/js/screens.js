import { h, icon, esc, slug, clone } from './util.js';
import * as st from './store.js';
import { call, hear } from './host.js';
import { dialog, confirmBox, toast, iconBtn, row, text, select, toggle } from './controls.js';
import { picture } from './board.js';
import { finishSite } from './exporter.js';
import { withKeys } from './ask-secrets.js';
import { envNeeds, dataOf } from './integrations.js';
import { langsOf, langName, phrases, said, outdated, translate, onlyOnce, isRtl } from './output.js';
const { state } = st;

const day = (t) => { const d = new Date(t), n = new Date(), k = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return k <= 0 ? 'Today' : k === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}) }); };
const time = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export async function historyDialog() {
  await st.saveNow();
  let list = await call('history.list'), picked = null, project = null, pageIndex = 0;
  const frame = h('iframe', { class: 'vh-frame', sandbox: 'allow-same-origin', tabIndex: -1, title: 'Picture of this version' }), side = h('div', { class: 'vh-list' }), about = h('div', { class: 'vh-about' });
  const show = () => {
    const p = project?.pages[pageIndex];
    frame.srcdoc = p ? picture(p, project, 'desktop') : ''; frame.hidden = !p;
    about.replaceChildren(...(project ? [h('strong', {}, picked.name || `${day(picked.at)}, ${time(picked.at)}`), project.pages.length > 1 ? select({ value: String(pageIndex), options: project.pages.map((x, i) => [String(i), x.name]), set: (v) => { pageIndex = +v; show(); } }) : h('span', {}, project.pages[0].name)] : [h('span', { class: 'dimtext' }, 'Pick a version to see it.')]));
  };
  const pick = async (v) => { picked = v; pageIndex = 0; draw(); project = await call('history.read', { id: v.id }); if (picked !== v) return; const i = project.pages.findIndex((p) => p.id === state.pageId); pageIndex = Math.max(0, i); show(); };
  const naming = (v) => { const i = h('input', { class: 'in', value: v.name || '', placeholder: 'Name this copy', onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); }, onblur: async () => { await call('history.rename', { id: v.id, name: i.value }); list = await call('history.list'); draw(); } }); return i; };
  const drop = async (gone) => {
    await call('history.delete', { ids: gone.map((v) => v.id) }); list = await call('history.list');
    if (gone.some((v) => v.id === picked?.id)) { picked = project = null; show(); }
    draw(); toast(gone.length === 1 ? 'Moved that copy to the Recycle Bin.' : `Moved ${gone.length} copies to the Recycle Bin.`);
  };
  const clear = h('button', { class: 'btn small', hidden: true, onclick: () => drop(list.filter((v) => !v.name)).catch((e) => toast(e.message)) });
  let renaming = null;
  const draw = () => {
    let last = '';
    side.replaceChildren(...(list.length ? list.flatMap((v) => { const d = day(v.at), head = d === last ? [] : [h('h3', {}, d)]; last = d; return [...head, h('div', { class: `vh ${picked?.id === v.id ? 'on' : ''}` }, renaming === v.id ? naming(v) : h('button', { class: 'grow', onclick: () => pick(v).catch((e) => toast(e.message)) }, h('strong', {}, v.name || time(v.at)), v.name ? h('small', {}, time(v.at)) : null), iconBtn('pencil', 'Rename this copy', () => { renaming = v.id; draw(); renaming = null; side.querySelector('input')?.focus(); }, { size: 13 }), iconBtn('trash-2', 'Delete this copy', () => drop([v]).catch((e) => toast(e.message)), { size: 13 }))]; }) : [h('p', { class: 'hint pad' }, 'Nothing yet. Save a copy before you try something big, and you can always come back to it.')]));
    const loose = list.filter((v) => !v.name); clear.hidden = loose.length < 2; clear.textContent = `Delete the ${loose.length} without a name`;
  };
  const keep = h('button', { class: 'btn small', onclick: async () => { await st.saveNow(); const id = await call('history.keep', { json: JSON.stringify(state.project, null, 1) }); list = await call('history.list'); renaming = id; draw(); renaming = null; side.querySelector('input')?.focus(); } }, icon('plus', 14), 'Save a copy');
  draw(); show();
  // the picture of the page is always as wide as the space for it
  const shot = h('div', { class: 'vh-shot' }, frame); new ResizeObserver(([e]) => { const k = e.contentRect.width / 1440; if (k) Object.assign(frame.style, { transform: `scale(${k})`, marginBottom: `${-4200 * (1 - k)}px` }); }).observe(shot);
  dialog('Versions', h('div', { class: 'vh-grid' }, h('div', { class: 'vh-side' }, keep, side, clear), h('div', { class: 'vh-main' }, about, shot)), [['Close', () => {}], ['Go back to this version', async () => {
    if (!project) { toast('Pick a version first.'); return false; }
    await restore(project);
  }, 'primary']], { width: 960 });
}
async function restore(project) {
  st.replace(clone(project));
  const have = new Set(state.assets.map((a) => a.path)), gone = new Set([...JSON.stringify(project).matchAll(/assets\/[\w./ -]+?\.\w{2,5}(?=["')\\])/g)].map((m) => m[0]).filter((a) => !have.has(a)));
  toast(gone.size ? `Went back. ${gone.size} file${gone.size > 1 ? 's' : ''} it used ${gone.size > 1 ? 'have' : 'has'} since been deleted; look in the Recycle Bin.` : 'Went back to that version.', ['Undo', st.doUndo]);
}

const decode = (v) => { const t = document.createElement('textarea'); t.innerHTML = String(v || '').replace(/<br\s*\/?>/gi, '\n').replace(/</g, '&lt;'); return t.value; };

export function translateDialog(code = state.lang || langsOf(state.project)[0]?.code) {
  const pr = state.project; if (!code) return;
  let missing = false, pageId = st.page().id;
  const list = h('div', { class: 'tr-list' }), tools = h('div', { class: 'tr-tools' });
  const open = (x) => x.key === 'html' && [x.from, said(x, code)].some((s) => /<(?!br\b)/i.test(s || '')), view = (x, s) => (x.key !== 'html' ? s || '' : open(x) ? (s || '').replace(/<br\s*\/?>/gi, '\n') : decode(s));
  const draw = () => {
    const p = pr.pages.find((x) => x.id === pageId), rows = phrases(p.root), left = rows.filter((x) => !said(x, code)).length;
    tools.replaceChildren(select({ value: code, options: langsOf(pr).map((l) => [l.code, l.name]), set: (v) => { code = v; draw(); } }), select({ value: pageId, options: pr.pages.filter((x) => !onlyOnce(pr, x)).map((x) => [x.id, x.name]), set: (v) => { pageId = v; draw(); } }), h('label', { class: 'tr-only' }, toggle({ value: missing, label: 'Only what is missing', set: (v) => { missing = v; draw(); } }), 'Only what is missing'), h('span', { class: 'dimtext' }, left ? `${left} of ${rows.length} left` : 'All done'));
    const box = (value, set, ph) => { const t = h('textarea', { class: 'in', rows: Math.min(5, Math.max(1, Math.ceil(Math.max(ph.length, value.length) / 42))), value, dir: isRtl(code) ? 'rtl' : 'auto', lang: code, spellcheck: false, placeholder: 'Not translated yet', onchange: () => { set(t.value.trim()); draw(); } }); return t; };
    const extra = p.tr?.[code] || {};
    list.replaceChildren(
      ...[['title', 'Page title', p.title || p.name], ['desc', 'Description for search', p.desc]].filter(([k, , from]) => from && !(missing && extra[k])).map(([k, label, from]) => h('div', { class: 'tr-row' }, h('div', {}, h('small', {}, label), h('p', {}, from)), box(extra[k] || '', (v) => st.commit(() => { const o = ((p.tr ||= {})[code] ||= {}); if (v) o[k] = v; else delete o[k]; }), from))),
      ...rows.filter((x) => !missing || !said(x, code)).map((x) => h('div', { class: 'tr-row' }, h('div', {}, h('small', {}, x.node.name, x.key === 'html' || x.key === 'name' ? '' : `, ${{ alt: 'picture description', placeholder: 'hint', title: 'tooltip', 'aria-label': 'spoken name' }[x.key]}`), h('p', {}, view(x, x.from)), outdated(x, code) ? h('small', { class: 'tr-old' }, icon('triangle-alert', 12), 'The original has changed since') : null), box(view(x, said(x, code)), (v) => st.commit(() => translate(x, code, x.key !== 'html' ? v : open(x) ? v.replace(/\n/g, '<br>') : esc(v).replace(/&quot;/g, '"').replace(/\n/g, '<br>'))), x.from))));
  };
  draw();
  dialog('Translate', [tools, h('p', { class: 'hint' }, 'Anything left empty shows in the main language.'), list], [['Done', () => { pr.pages.forEach((p) => { if (p.tr) for (const k of Object.keys(p.tr)) if (!Object.keys(p.tr[k]).length) delete p.tr[k]; }); }, 'primary']], { width: 820 });
}

// what's worth fixing before the site goes out; the slower checks join in when they're done
export function warnBox(quick, more, leave, all) {
  const box = h('div', { class: 'warns' }), draw = (l, busy) => { box.hidden = !busy && !l.length; box.replaceChildren(...[l.length ? h('strong', {}, `${l.length} thing${l.length > 1 ? 's' : ''} to look at first`) : null, ...l.slice(0, 4).map(([t, go]) => h('button', { onclick: () => { leave(); go(); } }, t)), l.length > 4 ? h('button', { class: 'warnall', onclick: () => { leave(); all(); } }, `See all ${l.length}`) : null, busy ? h('small', { class: 'chk-busy' }, h('i'), 'Checking every page…') : null].filter(Boolean)); };
  draw(quick, true); more().then((l) => draw([...quick, ...l.map((x) => [x.text, x.go])], false), () => draw(quick, false)); return box;
}
const HOSTS = { vercel: 'Vercel', netlify: 'Netlify' };
export async function publishDialog({ checks, more, all, prefs, keepPrefs }) {
  let info = await call('publish.info'), host = info[prefs.host]?.connected ? prefs.host : Object.keys(HOSTS).find((k) => info[k].connected) || prefs.host || 'vercel', busy = false, close = () => {};
  const body = h('div', { class: 'pub' }), pr = state.project, d = dataOf(pr), needs = Object.keys(envNeeds(pr));
  let name = slug(pr.name).slice(0, 50) || 'my-site';
  const fail = (e) => toast(e.message || String(e)), warn = warnBox(checks(), more, () => close(), all);
  const draw = () => {
    const me = info[host], site = me.site;
    body.replaceChildren(
      h('div', { class: 'seg wide' }, Object.entries(HOSTS).map(([k, l]) => h('button', { class: host === k ? 'on' : '', disabled: busy, onclick: () => { host = k; draw(); } }, l))),
      ...(!me.connected ? [h('p', {}, `Connect your own ${HOSTS[host]} account and Webby will put the site there. The access token is encrypted by Windows, and stays out of your project and your site.`), h('button', { class: 'btn primary', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { info = await call('key.connect', { service: host }); } catch (x) { fail(x); } b.disabled = false; draw(); } }, icon('key-round', 15), `Connect to ${HOSTS[host]}`)] : [
        row('Account', h('span', { class: 'grow clip' }, me.account || 'Connected'), h('button', { class: 'btn small', onclick: async () => { info = await call('key.forget', { service: host }); draw(); } }, 'Disconnect')),
        site ? row('Site', h('span', { class: 'grow clip', title: site.url || site.name }, (site.url || site.name).replace('https://', '')), h('button', { class: 'btn small', onclick: async () => { info = await call('publish.unlink', { host }); draw(); } }, 'Use another'))
          : row('Site name', text({ value: name, mono: true, live: true, set: (v) => { name = v; } })),
        h('p', { class: 'hint' }, site ? 'This replaces what is online now.' : `Your site will be at ${host === 'vercel' ? 'a vercel.app' : 'a netlify.app'} address. You can add your own on ${HOSTS[host]}.`),
        warn,
        h('div', { class: 'pub-go' }, icon('globe', 16), h('span', {}, 'Publishing makes the site public. Anyone with the address can open it.')),
      ]));
  };
  const bar = h('div', { class: 'pub-bar', hidden: true }, h('span', {}), h('i', {}));
  const step = (label, part = 0) => { bar.hidden = false; bar.firstChild.textContent = label; bar.lastChild.style.setProperty('--part', part); };
  hear('publish', (m) => step(m.step, m.part));
  draw();
  close = dialog('Publish', [body, bar], [['Cancel', () => {}], ['Publish', async (shut) => {
    if (!info[host].connected) { toast(`Connect to ${HOSTS[host]} first.`); return false; }
    if (busy) return false;
    busy = true; step('Getting the site ready');
    try {
      const site = await withKeys(() => finishSite({ shrink: pr.shrink !== false, online: true, tell: (n, of) => step('Shrinking pictures', n / of) }));
      let r = await call('publish.run', { ...site, host, name, needs });
      if (r.exists) { if (!(await confirmBox('Replace that site?', `You already have a site called “${name}” on ${HOSTS[host]}. Publishing replaces what is on it.`, 'Replace it', true))) return false; r = await call('publish.run', { ...site, host, name, needs, replace: true }); }
      keepPrefs({ host }); shut(); published(r, host, d);
    } catch (e) { fail(e); info = await call('publish.info'); draw(); } finally { busy = false; bar.hidden = true; }
    return false;
  }, 'primary']], { width: 480 });
}
function published(r, host, d) {
  const need = r.missing || [], all = envNeeds(state.project), db = d.db && d.db !== 'mongo';
  dialog(need.length ? 'Online, with one thing left' : 'Your site is online', [
    h('p', { class: 'mono pathbox' }, r.url),
    need.length ? [h('p', {}, `The site needs these settings on ${HOSTS[host]} before everything works. Add them there, then publish again. Webby never asks for the values.`), h('ul', { class: 'keylist' }, need.map((k) => h('li', {}, h('code', {}, k), h('small', {}, all[k] || '')))), h('button', { class: 'btn small', onclick: () => call('shell.url', { url: r.settings }) }, icon('external-link', 14), `Open settings on ${HOSTS[host]}`)] : null,
    db ? h('p', { class: 'hint' }, 'If you changed your tables, run database.sql from an export on your database too.') : null,
  ], [['Open the site', async () => { await call('shell.url', { url: r.url }); return false; }], ['Done', () => {}, 'primary']], { width: 500 });
}
