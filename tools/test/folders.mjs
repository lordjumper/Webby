// node tools/test/folders.mjs [temp folder]   one Webby folder in Documents, and moving the older separate ones into it
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs'; import { join, resolve } from 'node:path'; import { tmpdir } from 'node:os'; import { spawn } from 'node:child_process';
import { launch, clean, sleep } from './driver.mjs';
const T = resolve(process.argv[2] || join(tmpdir(), 'webby-folders')), J = JSON.stringify; clean(T); mkdirSync(T, { recursive: true }); delete process.env.WEBBY_PROJECTS_DIR;
let pass = 0, fail = 0; const ok = (n, v, x) => { v ? pass++ : fail++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : ` -> ${J(x)}`); };
const site = (name) => J({ version: 1, name, lang: 'en', url: '', theme: { colors: [], fonts: { head: 'Inter', body: 'Inter' } }, fonts: [], pages: [{ id: 'p1aaaaa', name: 'Home', slug: 'home', title: '', desc: '', head: '', css: '', js: '', root: { id: 'r1aaaaa', type: 'page', name: 'Home', cls: 'page-home', attrs: {}, fx: {}, styles: { desktop: {} }, children: [] } }], css: '', js: '', head: '', blocks: [], external: [], libs: {} });
const project = (root, name, body = site(name)) => { const d = join(root, name); mkdirSync(d, { recursive: true }); writeFileSync(join(d, `${name}.webby`), body); return d; };
const settings = (t) => JSON.parse(readFileSync(join(t, 'data', 'settings.json'), 'utf8')), prime = (t, s) => { mkdirSync(join(t, 'data'), { recursive: true }); writeFileSync(join(t, 'data', 'settings.json'), J(s)); };
const asked = (a) => a.ev(`document.querySelector('.dialog')?.textContent.includes('one folder') || false`);
const press = async (a, t) => { const p = await a.byText(t, '.dialog button'); await a.click(...p); };

// somebody new
const fresh = async () => {
  const t = join(T, 'new'), docs = join(t, 'docs'); mkdirSync(docs, { recursive: true }); const a = await launch(t, { port: 9501, env: { WEBBY_DOCS_DIR: docs } });
  try {
    const i = await a.ev(`return host.call('app.info')`); ok('new projects go in Webby\\Projects', i.projectsDir === join(docs, 'Webby', 'Projects') && i.exportsDir === join(docs, 'Webby', 'Exports'), i); ok('and nobody new is asked anything', !(await asked(a)) && !i.oldFolders);
    await a.ev(`await host.call('project.create',{name:'First',json:${J(site('First'))}});await host.call('plugin.new',{name:'Mine'});return 1`);
    ok('a project and a plugin land in the one folder', existsSync(join(docs, 'Webby', 'Projects', 'First', 'First.webby')) && existsSync(join(docs, 'Webby', 'Plugins', 'mine', 'main.js')) && J(readdirSync(docs)) === '["Webby"]', readdirSync(docs));
  } finally { await a.close(); }
};
// somebody with the older folders who says no
const keep = async () => {
  const t = join(T, 'keep'), docs = join(t, 'docs'), old = join(docs, 'Webby Projects'); project(old, 'Shop'); let a = await launch(t, { port: 9502, env: { WEBBY_DOCS_DIR: docs } });
  try {
    ok('somebody with the older folders is asked', await asked(a)); ok('nothing moves before they answer', existsSync(join(old, 'Shop', 'Shop.webby')) && !existsSync(join(docs, 'Webby')));
    await press(a, 'Leave them'); await sleep(300); const i = await a.ev(`return host.call('app.info')`); ok('leaving them keeps the older folder working', i.projectsDir === old && i.recent.some((r) => r.name === 'Shop') && !i.oldFolders, i);
  } finally { await a.close(); }
  a = await launch(t, { port: 9502, env: { WEBBY_DOCS_DIR: docs } }); try { ok('and they aren’t asked again', !(await asked(a))); } finally { await a.close(); }
};
// and one who says yes, with a name that's taken and a project another program has open
const move = async () => {
  const t = join(T, 'move'), docs = join(t, 'docs'), old = join(docs, 'Webby Projects'), now = join(docs, 'Webby', 'Projects'), out = join(docs, 'Webby Exports');
  const shop = project(old, 'Shop'); writeFileSync(join(shop, 'photo.bin'), Buffer.from([1, 2, 3, 0, 255])); project(old, 'Taken', site('Older one')); project(now, 'Taken', site('Newer one')); const busy = project(old, 'Busy'); project(old, 'Shop 2'); mkdirSync(join(out, 'Shop'), { recursive: true }); writeFileSync(join(out, 'Shop', 'index.html'), 'hi'); writeFileSync(join(old, 'notes.txt'), 'mine');
  mkdirSync(join(docs, 'Webby', 'src'), { recursive: true }); writeFileSync(join(docs, 'Webby', 'src', 'code.txt'), 'not Webby’s');
  prime(t, { theme: 'dark', recent: [{ path: shop, name: 'Shop', at: 5 }, { path: join(old, 'Shop 2'), name: 'Shop 2', at: 4 }, { path: busy, name: 'Busy', at: 3 }], hidden: [join(old, 'Shop 2')], prefs: { dir: out, guided: true, tabs: [shop] }, sites: { [shop.toLowerCase()]: { vercel: { id: 'abc' } } }, other: 'C:\\Webby Projects of mine' });
  const hold = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${join(busy, 'Busy.webby')}','Open','Read','None'); 'held'; Start-Sleep 60`]); await new Promise((r) => hold.stdout.once('data', r));
  const a = await launch(t, { port: 9503, env: { WEBBY_DOCS_DIR: docs } });
  try {
    await a.shot('ask.png'); await press(a, 'Move them'); await sleep(2500); await a.shot('moved.png'); hold.kill();
    ok('projects move whole', existsSync(join(now, 'Shop', 'Shop.webby')) && readFileSync(join(now, 'Shop', 'photo.bin')).equals(Buffer.from([1, 2, 3, 0, 255])) && !existsSync(shop)); ok('so do exported sites and loose files', readFileSync(join(docs, 'Webby', 'Exports', 'Shop', 'index.html'), 'utf8') === 'hi' && readFileSync(join(now, 'notes.txt'), 'utf8') === 'mine' && !existsSync(out));
    ok('a name that’s taken is never written over', readFileSync(join(now, 'Taken', 'Taken.webby'), 'utf8').includes('Newer one') && readFileSync(join(old, 'Taken', 'Taken.webby'), 'utf8').includes('Older one'));
    ok('one that’s in use stays where it is, whole', existsSync(join(busy, 'Busy.webby')) && !existsSync(join(now, 'Busy'))); ok('anything else in the Webby folder is left alone', readFileSync(join(docs, 'Webby', 'src', 'code.txt'), 'utf8') === 'not Webby’s');
    const s = settings(t); ok('recent projects point to the new place', s.recent[0].path === join(now, 'Shop') && s.recent.find((r) => r.name === 'Busy').path === busy, s.recent); ok('two alike names aren’t mixed up', s.recent[1].path === join(now, 'Shop 2') && s.hidden[0] === join(now, 'Shop 2'), s);
    ok('so do open tabs, exports and the sites you publish to', s.prefs.dir === join(docs, 'Webby', 'Exports') && s.prefs.tabs[0] === join(now, 'Shop') && s.sites[join(now, 'Shop').toLowerCase()]?.vercel.id === 'abc' && Object.keys(s.sites).length === 1, s); ok('other settings aren’t touched', s.other === 'C:\\Webby Projects of mine' && s.theme === 'dark');
    ok('it says what stayed', await a.ev(`/Busy/.test(document.querySelector('.toast')?.textContent||'')&&/Taken/.test(document.querySelector('.toast').textContent)`), await a.ev(`document.querySelector('.toast')?.textContent`)); ok('and doesn’t ask again', !(await asked(a)));
    const i = await a.ev(`return host.call('app.info')`); ok('what stayed is still on the start screen', ['Shop', 'Busy', 'Older one', 'Newer one'].every((n) => i.recent.some((r) => r.name === n)), i.recent);
    const r = await a.ev(`const r=await host.call('project.open',{path:${J(join(now, 'Shop'))}});return r.path`); ok('a moved project opens', r === join(now, 'Shop'), r); const no = await a.ev(`return host.call('folders.move').then(()=>'moved',e=>e.message)`); ok('nothing can move while a project is open', /Restart/.test(no), no); ok('no errors', !a.errors.length, a.errors);
  } finally { hold.kill(); await a.close(); }
};
for (const r of await Promise.allSettled([fresh().then(keep), move()])) if (r.reason) ok('stopped early', false, r.reason.stack);
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
