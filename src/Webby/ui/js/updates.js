import { h, icon } from './util.js';
import { call, hear } from './host.js';
import { dialog, toast, toggle, fill } from './controls.js';

let news = null, version = '', prefs = () => ({}), keep = () => {}, mark;
export function initUpdates(info, get, set) {
  version = info.version; prefs = get; keep = set; mark = h('button', { id: 'version', onclick: updatesDialog }); document.body.append(mark); draw();
  if (get().updates !== false) setTimeout(() => look().catch(() => {}), 2500);
}
function draw() { mark.replaceChildren(version, news ? h('b', {}, 'Update') : ''); mark.title = news ? `Webby ${news.version} is ready` : `Webby ${version}`; mark.setAttribute('aria-label', mark.title); mark.classList.toggle('new', !!news); }
async function look() { news = await call('update.check'); draw(); if (news && prefs().skipped !== news.version) toast(`Webby ${news.version} is ready.`, ['See what’s new', updatesDialog]); return news; }
// the notes come from GitHub, so only bold, code and the words of a link are kept, as plain text
export function noteParts(s) {
  const out = []; let at = 0;
  for (const m of s.matchAll(/\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\([^)\s]*\)/g)) { out.push(s.slice(at, m.index), m[1] ? h('b', {}, m[1]) : m[2] ? h('code', {}, m[2]) : m[3]); at = m.index + m[0].length; }
  return [...out, s.slice(at)].filter((x) => x !== '');
}
export function updatesDialog() {
  document.querySelector('.toast')?.remove();
  const box = h('div', { class: 'updates' }); let busy = '', said = '', getting = false, shut = false;
  const auto = () => { const t = toggle({ value: prefs().updates !== false, label: 'Look for updates when Webby opens', set: (v) => { keep({ updates: v }); t.replaceWith(auto()); } }); return t; };
  const get = () => call('update.page').catch((e) => { said = e.message; paint(); });
  const install = async () => {
    getting = true; said = ''; busy = 'Starting the download…'; paint();
    hear('update', (e) => { if (!getting || shut) return; busy = `Downloading ${Math.round(e.done * 100)}%`; const b = box.querySelector('.busy'), m = box.querySelector('progress'); if (b) b.textContent = busy; if (m) m.value = e.done; });
    try { await call('update.get'); if (shut) return; busy = 'Saving your work, then closing to install…'; getting = false; paint(); await window.webbyFlush?.(); await call('update.install'); } catch (e) { if (shut) return; getting = false; busy = ''; said = e.message; paint(); }
  };
  const check = async () => { busy = 'Looking…'; said = ''; paint(); try { said = (await look()) ? '' : 'You have the newest version.'; } catch { said = 'Couldn’t reach the update page. Try again later.'; } busy = ''; paint(); };
  const paint = () => fill(box, h('p', {}, `You have Webby ${version}.`), news ? [h('h3', {}, `Webby ${news.version} is ready`), news.notes.length ? h('ul', {}, news.notes.map((n) => h('li', {}, noteParts(n)))) : null] : null, said ? h('p', { role: 'status' }, said) : null,
    busy ? h('div', { class: 'upgo' }, h('p', { class: 'busy', role: 'status' }, busy), getting ? [h('progress', { max: 1, value: 0, 'aria-label': 'Download' }), h('button', { class: 'btn small', onclick: () => call('update.stop') }, 'Stop')] : null)
      : news ? h('div', { class: 'upgo' }, news.ready ? h('button', { class: 'btn primary', onclick: install }, icon('download', 15), said ? 'Try again' : 'Install the update') : null, !news.ready || said ? h('button', { class: `btn ${news.ready ? '' : 'primary'}`, onclick: get }, icon('external-link', 14), 'Get it on GitHub') : null) : h('button', { class: 'btn', onclick: check }, icon('refresh-cw', 14), 'Look for updates'),
    news ? h('p', { class: 'hint' }, news.ready ? 'Webby saves your work, closes, updates and opens again. Your projects and settings stay as they are.' : 'Close Webby, then run the setup file you download. Your projects and settings stay as they are.') : null, h('div', { class: 'upauto' }, h('span', {}, 'Look for updates when Webby opens'), auto()), h('p', { class: 'hint' }, 'Webby only asks GitHub what the newest version is. Nothing about you or your projects is sent.'));
  paint(); dialog('Updates', box, [], { width: 420, onclose: () => { shut = true; if (getting) call('update.stop').catch(() => {}); if (news) keep({ skipped: news.version }); } });
}
