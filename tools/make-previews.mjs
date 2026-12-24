// node tools/make-previews.mjs [folder] [template ...]
import { launch, clean, sleep } from './test/driver.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const P = +(process.env.WEBBY_PORT || 9370), T = join(tmpdir(), `webby-previews-${process.pid}`), review = process.argv[2], only = process.argv.slice(3); clean(T); if (review) mkdirSync(review, { recursive: true });
const a = await launch(T, { port: P, exe: process.env.WEBBY_EXE });
const keys = (await a.ev(`(await import('./js/elements.js')).TEMPLATES.map(t=>t.key)`)).filter((k) => k !== 'blank' && (!only.length || only.includes(k)));
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const br = spawn(edge, ['--headless=new', `--remote-debugging-port=${P + 1}`, '--remote-allow-origins=*', `--user-data-dir=${join(T, 'edge')}`, '--no-first-run', '--hide-scrollbars', 'about:blank']);
let tg; for (let i = 0; i < 40 && !tg; i++) { await sleep(250); try { tg = (await (await fetch(`http://127.0.0.1:${P + 1}/json`)).json()).find((t) => t.type === 'page'); } catch { } }
const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); let id = 0; const w = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) w.get(d.id)?.(d.result); };
const send = (method, params = {}) => new Promise((r) => { w.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }), ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.value;
const size = (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const shot = async (file, scale = 1, W = 1440, H = 900) => writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 82, clip: { x: 0, y: await ev('scrollY'), width: W, height: H, scale } })).data, 'base64'));
await send('Page.enable'); await send('Runtime.enable');
for (const k of keys) {
  const url = await a.ev(`const E=await import('./js/elements.js'),X=await import('./js/exporter.js');const t=E.TEMPLATES.find(x=>x.key==='${k}');const p=M.newProject(t.name,t.theme);p.smooth=false;M.newPage(p,'Home',t.sections());t.setup?.(p);const r=await host.call('project.create',{name:p.name,dir:${JSON.stringify(join(T, 'p'))},json:JSON.stringify(p)});st.load(r);const o=await host.call('export.run',{...X.buildSite({preview:!!t.setup}),dir:${JSON.stringify(join(T, 'out'))},name:'${k}',zip:false});return host.call('export.serve',{path:o.path})`);
  await size(1440, 900); await send('Page.navigate', { url: `${url}index.html` }); await sleep(2600); await shot(`src/Webby/ui/img/templates/${k}.jpg`, 0.45);
  if (review) for (const [n, W, H, s] of [['desk', 1440, 900, 0.45], ['phone', 390, 844, 0.45]]) {
    await size(W, H, n === 'phone'); await sleep(300); const total = await ev('document.documentElement.scrollHeight'), wide = await ev('Math.max(...[...document.querySelectorAll("body *")].filter(e=>!e.closest("[data-marquee],[data-scene],[data-w3d],canvas")).map(e=>e.getBoundingClientRect().right))');
    if (wide > W + 2) console.log(`${k} ${n}: something is ${Math.round(wide - W)}px too wide`);
    for (let y = 0, i = 0; y < total && i < 24; y += H, i++) { await ev(`scrollTo({top:${y},behavior:'instant'})`); await sleep(700); const at = await ev('scrollY'); await shot(join(review, `${k}-${n}-${String(i).padStart(2, '0')}.jpg`), s, W, H); if (at + H >= total) break; }
  }
  console.log('ok', k);
}
br.kill(); await a.close(); clean(T); process.exit(0);
