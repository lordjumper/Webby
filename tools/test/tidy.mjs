// node tools/test/tidy.mjs [temp folder]   Webby clears its own leftovers, and nothing else
import { mkdirSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs'; import { join, resolve } from 'node:path'; import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process'; import { launch, clean, sleep } from './driver.mjs';
const T = resolve(process.argv[2] || join(tmpdir(), 'webby-tidy')), D = join(T, 'data'); clean(T); process.env.WEBBY_PROJECTS_DIR = join(T, 'projects');
let pass = 0, fail = 0; const ok = (n, v, x) => { v ? pass++ : fail++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : ` -> ${JSON.stringify(x)}`); };
const put = (p, size = 10) => { mkdirSync(join(D, p, '..'), { recursive: true }); writeFileSync(join(D, p), Buffer.alloc(size)); };
const size = (d) => (existsSync(d) ? readdirSync(d, { recursive: true, withFileTypes: true }).reduce((n, f) => n + (f.isFile() ? statSync(join(f.parentPath, f.name)).size : 0), 0) : 0);
const junk = ['Preview', 'Phone', 'Publish', 'Import', 'ImportBrowser', 'VideoBrowser', 'Video', 'Packs', 'PluginIn'], mine = ['Library/a/item.json', 'Plugins/b/main.js', 'PluginData/b.json', 'keys/x.bin'];
const cache = join(D, 'WebView2', 'EBWebView', 'Default', 'Cache');
for (const j of junk) put(`${j}/old/file.bin`); for (const m of mine) put(m); put('Update/WebbySetup-1.0.0.exe'); put('WebView2/EBWebView/Default/Cache/Cache_Data/f_old', 60_000_000);
const a = await launch(T, { port: 9511 }); let b;
try {
  ok('leftovers go when it opens', junk.every((j) => !existsSync(join(D, j, 'old'))), junk.filter((j) => existsSync(join(D, j, 'old'))));
  ok('so does an old update', !existsSync(join(D, 'Update', 'WebbySetup-1.0.0.exe')));
  ok('a browser cache that grew too big is emptied', !existsSync(join(cache, 'Cache_Data', 'f_old')) && size(cache) < 50_000_000, size(cache));
  ok('the library, plugins and sign-ins stay', mine.every((m) => existsSync(join(D, m))));
  put('Preview/busy/index.html'); put('Phone/busy/index.html');
  b = await launch(T, { port: 9511, env: { WEBBY_DATA_DIR: D } }).catch(() => null);
  ok('a second Webby leaves the first one’s files alone', existsSync(join(D, 'Preview', 'busy', 'index.html')));
} finally { b?.app.kill(); }
const gone = new Promise((r) => a.app.once('exit', r));
spawn('taskkill', ['/PID', String(a.app.pid)]); // asks it to close, as the X does
const quit = await Promise.race([gone.then(() => true), sleep(8000)]); ok('it closes', quit); if (!quit) a.app.kill();
await sleep(500); ok('and clears up as it closes', junk.every((j) => !existsSync(join(D, j, 'busy'))), readdirSync(D)); ok('still nothing of yours is gone', mine.every((m) => existsSync(join(D, m))));
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
