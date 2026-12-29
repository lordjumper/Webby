import { spawn } from 'node:child_process';
import { setPriority, constants } from 'node:os';
const gently = (p) => { try { setPriority(p.pid, constants.priority.PRIORITY_BELOW_NORMAL); } catch { } return p; };
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function launch(tmp, { port = 9333, open, exe, env } = {}) {
  mkdirSync(tmp, { recursive: true });
  const app = gently(spawn(resolve(exe || process.env.WEBBY_EXE || 'src/Webby/bin/Debug/net10.0-windows/win-x64/Webby.exe'), open ? [open] : [], { env: { ...process.env, WEBBY_DATA_DIR: join(tmp, 'data'), WEBBY_TEST: '1', ...env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --remote-allow-origins=* --mute-audio --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling` } }));
  let target;
  for (let i = 0; i < 450 && !target; i++) { await sleep(100); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.url.includes('app.webby.example/index.html')); } catch { } }
  if (!target) { app.kill(); throw new Error('App did not start'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const wait = new Map(), errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value || a.description).join(' ')); else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(`${d.params.entry.text} ${d.params.entry.url || ''}`); };
  const send = (method, params = {}) => new Promise((r, j) => { const i = ++id; const t = setTimeout(() => j(new Error(`${method} timed out`)), 15000); wait.set(i, (d) => { clearTimeout(t); d.error ? j(new Error(d.error.message)) : r(d.result); }); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{const st=await import('./js/store.js'),M=await import('./js/model.js'),cv=await import('./js/canvas.js'),host=await import('./js/host.js'),state=st.state;${/;|^\s*(return|const|let)\b/.test(expression) ? expression : `return (${expression})`}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  let ready = false; for (let i = 0; i < 300 && !ready; i++) { const r = await send('Runtime.evaluate', { expression: `document.readyState==='complete'&&location.host==='app.webby.example'&&!!document.querySelector('#rail button')`, returnByValue: true }).catch(() => null); ready = !!r?.result.value; if (!ready) await sleep(150); }
  if (!ready) { app.kill(); throw new Error('Webby did not finish opening'); }
  const mouse = (type, x, y, x2 = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...x2 });
  const api = {
    send, ev, errors, sleep,
    shot: async (file) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(tmp, file), Buffer.from(r.data, 'base64')); },
    click: async (x, y, o = {}) => { await mouse('mouseMoved', x, y, { button: 'none', buttons: 0 }); await mouse('mousePressed', x, y, o); await mouse('mouseReleased', x, y, o); await sleep(80); },
    dbl: async (x, y) => { await api.click(x, y); await mouse('mousePressed', x, y, { clickCount: 2 }); await mouse('mouseReleased', x, y, { clickCount: 2 }); await sleep(120); },
    drag: async (x, y, X, Y, mods = 0) => { await mouse('mouseMoved', x, y, { button: 'none', buttons: 0 }); await mouse('mousePressed', x, y); for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', x + ((X - x) * i) / 8, y + ((Y - y) * i) / 8, { modifiers: mods }); await sleep(16); } await mouse('mouseReleased', X, Y, { modifiers: mods }); await sleep(120); },
    key: async (key, code, vk, modifiers = 0, text) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, modifiers, text }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers }); await sleep(80); },
    type: (text) => send('Input.insertText', { text }),
    at: (sel) => ev(`const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent!==null||getComputedStyle(x).position==='fixed');if(!e)return null;const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`),
    byText: (t, scope = 'button') => ev(`const e=[...document.querySelectorAll(${JSON.stringify(scope)})].find(x=>x.offsetWidth&&x.textContent.trim()===${JSON.stringify(t)});if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`),
    node: (name) => ev(`let n;M.walk(st.root(),x=>{if(!n&&x.name===${JSON.stringify(name)})n=x});if(!n)return null;const r=cv.elOf(n.id).getBoundingClientRect(),o=document.querySelector('.overlay').getBoundingClientRect(),z=cv.canvas.zoom;return {id:n.id,x:o.left+(r.left+r.width/2)*z,y:o.top+(r.top+r.height/2)*z,l:o.left+r.left*z,t:o.top+r.top*z,w:r.width*z,h:r.height*z}`),
    close: async () => { ws.close(); app.kill(); await sleep(500); },
    app,
  };
  await sleep(1200);
  return api;
}
export const clean = (tmp) => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
export async function openBrowser(T, port, kill) {
  const J = JSON.stringify;
  const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  const p = gently(spawn(edge, ['--headless=new', `--remote-debugging-port=${port}`, '--remote-allow-origins=*', `--user-data-dir=${join(T, `edge${port}`)}`, '--window-size=1280,900', '--no-first-run', '--disable-extensions', '--disable-component-extensions-with-background-pages', '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', 'about:blank'])); kill.push(p);
  let t; for (let i = 0; i < 300 && !t; i++) { await sleep(150); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch { } }
  if (!t) throw new Error('The browser did not start');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const wait = new Map(), errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d.result); wait.delete(d.id); } else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(`${d.params.entry.text} ${d.params.entry.url || ''}`); else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(J({ id, method, params })); });
  await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true }); await send('Log.enable'); await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  const until = async (e) => { let v; for (let i = 0; i < 40; i++) { v = (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.value; if (v) return v; await sleep(200); } return v; };
  return { send, errors, until, go: async (u) => { await send('Page.navigate', { url: u }); await sleep(1300); await until(`location.href !== 'about:blank' && document.readyState === 'complete' && !!document.body`); }, ev: async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.value, shot: async (f) => writeFileSync(join(T, f), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')) };
}
