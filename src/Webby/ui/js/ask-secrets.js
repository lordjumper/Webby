// When a value only looks like a key, whoever made the site decides whether it's meant for everyone
import { h } from './util.js';
import { dialog } from './controls.js';
import { masked } from './secrets.js';
import * as st from './store.js';

const ask = (list) => new Promise((done) => {
  let open = false;
  dialog('Is this a secret key?', [
    h('p', {}, 'Your site has what looks like a key in it. Everything on a site can be read by anyone who visits, so a secret key there can be used by strangers.'),
    h('div', { class: 'tree' }, list.map((x) => h('div', { class: 'tf' }, `${masked(x.value)}  in ${x.where}`))),
    h('p', { class: 'hint' }, 'If it’s secret, stop here, take it out and add it under Data > Services. A few keys are made to be public, such as a Google Maps key that only works on your own address.'),
  ], [['It’s meant to be public', () => { open = true; }], ['Stop', () => {}, 'primary']], { onclose: () => done(open) });
});
// runs something that finishes the site, asking about each unsure key on the way
export async function withKeys(run) {
  for (;;) try { return await run(); } catch (e) { if (!e.likely || !await ask(e.likely)) throw e; st.commit(() => { const p = st.state.project; p.publicKeys = [...new Set([...(p.publicKeys || []), ...e.likely.map((x) => x.value)])]; }); }
}
