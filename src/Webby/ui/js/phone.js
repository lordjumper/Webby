import { h, icon, fmtSize } from './util.js';
import { state } from './store.js';
import * as st from './store.js';
import { call, hear } from './host.js';
import { dialog, toast, seg, row, fill } from './controls.js';
import { buildSite, openKeys } from './exporter.js';
import { checkKeys } from './secrets.js';
import { withKeys } from './ask-secrets.js';
import { qrPicture } from './qr.js';

let on = null, secure = true, repaint = null, timer = 0, sending = false, again = false, onchange = () => {};
export const phoneOn = () => !!on;
export const phoneChanged = (fn) => { onchange = fn; };
const changed = (s) => { on = s; repaint?.(); onchange(); };
hear('phone', (e) => { if (!on) return; if (e.ended) { stop(); return toast('The phone link stopped. Open it again for a new one.'); } const asks = e.guests.some((g) => !g.in); changed({ ...on, ...e }); if (asks && !repaint) toast('A phone wants to see the preview.', ['Look', phoneDialog]); });
export function stop() { clearTimeout(timer); const was = on; changed(null); if (was) call('phone.stop').catch(() => {}); }
async function send() {
  if (!on || state.path !== on.path) return; if (sending) { again = true; return; }
  sending = true; try { await call('phone.show', { site: buildSite({ preview: true }), path: on.path }); } catch { } sending = false; if (again) { again = false; send(); }
}
st.on('save', () => { if (on && st.saveState === 'saved' && state.path === on.path) { clearTimeout(timer); timer = setTimeout(send, 700); } });

export async function phoneDialog() {
  if (repaint) return; const box = h('div', { class: 'phonebox' }), info = await call('phone.info'); let ready = info.helper.ready, busy = '', wrong = '';
  const start = async () => {
    wrong = ''; busy = secure ? 'Asking Cloudflare for a link…' : 'Starting…'; draw(); const path = state.path;
    try { const site = await withKeys(async () => { const b = buildSite({ preview: true }); checkKeys(b.files, openKeys(state.project)); return b; }), s = await call('phone.start', { secure, site }); busy = ''; changed({ ...s, path, name: state.project.name, secure }); } catch (e) { busy = ''; wrong = e.message; draw(); }
  };
  const get = async () => { wrong = ''; busy = 'Downloading… 0%'; draw(); hear('phoneHelper', (e) => { busy = `Downloading… ${Math.round(e.done * 100)}%`; const p = box.querySelector('.busy'); if (p) p.textContent = busy; }); try { await call('phone.helper'); ready = true; busy = ''; await start(); } catch (e) { busy = ''; wrong = e.message; draw(); } };
  const draw = () => {
    if (on) {
      const guests = on.guests || [];
      return fill(box, h('div', { class: 'phonecode' }, qrPicture(on.url), h('div', {}, h('strong', {}, 'Scan this with your phone’s camera'), h('p', {}, on.secure ? 'The link is encrypted. Pages pass through Cloudflare on the way.' : 'Not encrypted. Use this at home, with the phone on the same Wi-Fi.'), h('p', {}, `Your phone updates as you edit ${on.name}.`), h('button', { class: 'btn', onclick: () => navigator.clipboard.writeText(on.url).then(() => toast('Link copied.')) }, icon('copy', 14), 'Copy link'))),
        guests.length ? h('div', { class: 'guests' }, guests.map((g) => h('div', { class: 'guest' }, icon('smartphone', 16), h('span', { class: 'grow' }, g.name, h('small', {}, g.in ? 'Watching the preview' : `Shows ${g.code}. Let in only if yours says the same.`)), g.in ? h('button', { class: 'btn', onclick: () => call('phone.refuse', { id: g.id }) }, 'Remove') : [h('button', { class: 'btn', onclick: () => call('phone.refuse', { id: g.id }) }, 'No'), h('button', { class: 'btn primary', onclick: () => call('phone.allow', { id: g.id }) }, 'Let in')]))) : h('p', { class: 'hint' }, 'Each phone has to be let in here first.'),
        h('div', { class: 'phoneend' }, h('span', { class: 'hint grow' }, 'You can close this window. The link works until you stop it or close Webby.'), h('button', { class: 'btn danger', onclick: () => { stop(); } }, 'Stop sharing')));
    }
    const pick = seg({ value: secure ? 'link' : 'wifi', off: false, options: [['link', null, 'Secure link'], ['wifi', null, 'Home Wi-Fi']], set: (v) => { secure = v !== 'wifi'; wrong = ''; draw(); } });
    fill(box, row('Connect with', pick), h('p', { class: 'hint' }, secure ? 'Encrypted, and works from anywhere, even on mobile data. It uses a free, temporary Cloudflare address, so your pages pass through Cloudflare. No account needed.' : 'Not encrypted, so anyone on the same network could look in. Use it at home only. Windows may ask you to allow Webby.'),
      secure && !ready ? h('p', { class: 'hint' }, `This needs a small free helper made by Cloudflare: ${info.helper.name}, ${fmtSize(info.helper.size)}, from github.com/cloudflare. Webby checks that it’s the real one. You only download it once.`) : null,
      wrong ? h('p', { class: 'warnline', role: 'alert' }, wrong) : null,
      busy ? h('p', { class: 'busy', role: 'status' }, busy) : h('button', { class: 'btn primary', onclick: secure && !ready ? get : start }, secure && !ready ? 'Download it and start' : 'Start'));
  };
  repaint = draw; draw(); dialog('See it on your phone', box, [], { width: 480, onclose: () => { repaint = null; } });
}
