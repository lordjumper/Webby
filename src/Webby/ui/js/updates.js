import { h, icon } from './util.js';
import { call } from './host.js';
import { dialog, toast, toggle, fill } from './controls.js';

let news = null, version = '', prefs = () => ({}), keep = () => {}, mark;
export function initUpdates(info, get, set) {
  version = info.version; prefs = get; keep = set; mark = h('button', { id: 'version', onclick: updatesDialog }); document.body.append(mark); draw();
  if (get().updates !== false) setTimeout(() => look().catch(() => {}), 2500);
}
function draw() { mark.replaceChildren(version, news ? h('b', {}, 'Update') : ''); mark.title = news ? `Webby ${news.version} is ready` : `Webby ${version}`; mark.setAttribute('aria-label', mark.title); mark.classList.toggle('new', !!news); }
async function look() { news = await call('update.check'); draw(); if (news && prefs().skipped !== news.version) toast(`Webby ${news.version} is ready.`, ['See what’s new', updatesDialog]); return news; }
export function updatesDialog() {
  document.querySelector('.toast')?.remove();
  const box = h('div', { class: 'updates' }); let busy = '', said = '';
  const auto = () => { const t = toggle({ value: prefs().updates !== false, label: 'Look for updates when Webby opens', set: (v) => { keep({ updates: v }); t.replaceWith(auto()); } }); return t; };
  const get = () => call('update.page').catch((e) => { said = e.message; paint(); });
  const check = async () => { busy = 'Looking…'; said = ''; paint(); try { said = (await look()) ? '' : 'You have the newest version.'; } catch { said = 'Couldn’t reach the update page. Try again later.'; } busy = ''; paint(); };
  const paint = () => fill(box, h('p', {}, `You have Webby ${version}.`), news ? [h('h3', {}, `Webby ${news.version} is ready`), news.notes.length ? h('ul', {}, news.notes.map((n) => h('li', {}, n))) : null] : null, said ? h('p', { role: 'status' }, said) : null,
    busy ? h('p', { class: 'busy', role: 'status' }, busy) : news ? h('button', { class: 'btn primary', onclick: get }, icon('download', 15), 'Get it on GitHub') : h('button', { class: 'btn', onclick: check }, icon('refresh-cw', 14), 'Look for updates'),
    news ? h('p', { class: 'hint' }, 'Close Webby, then run the setup file you download. Your projects and settings stay as they are.') : null, h('div', { class: 'upauto' }, h('span', {}, 'Look for updates when Webby opens'), auto()), h('p', { class: 'hint' }, 'Webby only asks GitHub what the newest version is. Nothing about you or your projects is sent.'));
  paint(); dialog('Updates', box, [], { width: 420, onclose: () => { if (news) keep({ skipped: news.version }); } });
}
