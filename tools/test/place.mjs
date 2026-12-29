// node tools/test/place.mjs [temp folder]   placing things by hand, and whether the finished page matches the canvas
import { launch, clean, sleep, openBrowser } from './driver.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const T = resolve(process.argv[2] || join(tmpdir(), 'webby-place')), J = JSON.stringify, kill = [];
clean(T); mkdirSync(T, { recursive: true });
let good = 0, bad = 0;
const ok = (name, cond, got) => { cond ? good++ : bad++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || got === undefined ? '' : `  -> ${J(got)?.slice(0, 700)}`}`); }, near = (a, b, d = 2) => Math.abs(a - b) <= d;
process.env.WEBBY_PROJECTS_DIR = join(T, 'projects');
const a = await launch(T, { port: 9611, exe: process.env.WEBBY_EXE });
// where something is on the page itself, whatever the zoom
const at = (name) => a.ev(`let n;M.walk(st.root(),x=>{if(!n&&x.name===${J(name)})n=x});const r=cv.elOf(n.id).getBoundingClientRect(),d=cv.canvas.doc.documentElement;return {x:r.left,y:r.top+cv.canvas.win.scrollY,w:r.width,h:r.height,W:d.clientWidth,mid:r.left+r.width/2-d.clientWidth/2,s:n.styles.desktop}`);
const wide = async (w) => { await a.ev(`cv.setDeskW(${w});return 1`); await sleep(250); }, pick = async (name) => { const n = await a.node(name); await a.ev(`st.select(${J(n.id)});return 1`); await sleep(120); return n; };
const alt = (k) => a.key(k.toLowerCase(), `Key${k}`, k.charCodeAt(0), 1);
const label = () => a.ev(`return document.querySelector('.mk-label')?.textContent`);
try {
  await a.ev(`const p=M.newProject('place'),N=M.N,B=(n,c,x)=>N('box',n,c,x);M.newPage(p,'Home',[
    N('section','Free','position:relative;height:620px',{free:true,children:[B('Mid','position:absolute;left:100px;top:60px;width:300px;height:120px;background:#2340ff'),B('Edge','position:absolute;left:60px;top:260px;width:160px;height:80px;background:#111'),N('text','Note','position:absolute;left:40px;top:480px;font-size:20px',{html:'A short note'})]}),
    N('section','Stack','display:flex;flex-direction:column;gap:24px;padding:60px 6vw',{children:[B('Bar','height:70px;width:500px;background:#ddd'),N('heading','Title','font-size:48px',{html:'Some words'}),B('Chip','width:200px;height:60px;background:#f80')]}),
    N('section','Rowed','display:flex;gap:20px;padding:40px 6vw;height:240px',{children:[B('One','width:120px;height:60px;background:#0a7'),B('Two','width:120px;height:60px;background:#07a')]}),
    N('section','Tall','min-height:72vh;background:#eee')]);
    const r=await host.call('project.create',{name:p.name,dir:${J(join(T, 'projects'))},json:JSON.stringify(p)});document.querySelector('#start').hidden=true;document.querySelector('#app').classList.remove('away');st.load(r);cv.layout();return 1`); await sleep(500);
  await a.ev(`const d=cv.canvas.doc;await Promise.all([...d.fonts].map(f=>f.load().catch(()=>{})));await d.fonts.ready;return 1`); await sleep(200);
  ok('the canvas is as wide as the window', await a.ev('return cv.deskW()===Math.max(1024,innerWidth)&&cv.canvas.win.innerWidth===cv.deskW()'));
  await a.ev('cv.setZoom(1);return 1'); await sleep(150); const z1 = await at('Mid'); await a.ev('cv.setZoom(0);return 1'); await sleep(150); ok('zooming does not change the page', z1.W === (await at('Mid')).W, z1.W);

  // by hand, to the middle
  const z = () => a.ev('return cv.canvas.zoom'); let n = await pick('Mid'), s = await at('Mid'); const down = async (x, y, X, Y) => { const m = (t, x, y, b = 1) => a.send('Input.dispatchMouseEvent', { type: t, x, y, button: 'left', buttons: b, clickCount: 1 }); await m('mouseMoved', x, y, 0); await m('mousePressed', x, y); for (let i = 1; i <= 8; i++) { await m('mouseMoved', x + (X - x) * i / 8, y + (Y - y) * i / 8); await sleep(16); } await sleep(80); return () => m('mouseReleased', X, Y, 0).then(() => sleep(150)); };
  let up = await down(n.x, n.y, n.x - s.mid * await z() + 3, n.y + 4); ok('it says when something is centred', /Centred$/.test(await label()), await label()); await a.shot('centred.png'); await up(); s = await at('Mid'); ok('and it snaps there', near(s.mid, 0, 1), s);
  ok('it is kept by its middle', /50%/.test(s.s.left) && !s.s.right, s.s); for (const w of [1280, 1920, 2560]) { await wide(w); const q = await at('Mid'); ok(`still centred at ${w}`, near(q.mid, 0, 1) && q.W === w, q); } await wide(0);
  n = await pick('Edge'); s = await at('Edge'); up = await down(n.x, n.y, n.x + (s.W - s.w - 90 - s.x) * await z(), n.y); ok('near the right it measures from the right', /from the right/.test(await label()), await label()); await up(); s = await at('Edge'); const gap = s.W - s.x - s.w; await wide(2560); let q = await at('Edge'); ok('and stays by the right edge', near(q.W - q.x - q.w, gap) && near(gap, 90, 4), [gap, q]); await wide(0);
  await a.key('ArrowLeft', 'ArrowLeft', 37, 8); q = await at('Edge'); ok('arrow keys move it the right way', near(q.x, s.x - 10, 1) && /px/.test(q.s.right), [s.x, q]);
  n = await pick('Note'); s = await at('Note'); up = await down(n.x, n.y, n.x + (s.W - s.w - 10 - s.x) * await z(), n.y); await up(); q = await at('Note'); ok('words are not squeezed at the edge', near(q.h, s.h, 1) && near(q.w, s.w, 2), [s, q]);
  await a.key('d', 'KeyD', 68, 2); await sleep(200); const dup = await a.ev(`const l=st.root().children[0].children.filter(x=>x.name==='Note').map(x=>cv.elOf(x.id).getBoundingClientRect().left);return l`); ok('a copy lands beside the first', dup.length === 2 && near(dup[1] - dup[0], 20, 1), dup); await a.key('z', 'KeyZ', 90, 2); await sleep(200);
  await pick('Edge'); await a.ev(`[...document.querySelectorAll('#right .row')].find(x=>x.textContent.startsWith('Stays with')).querySelectorAll('button')[0].click();return 1`); await sleep(150); q = await at('Edge'); s = q; await wide(2560); q = await at('Edge'); ok('it can be told which side to stay with', near(q.x, s.x, 1) && /px/.test(q.s.left), [s.x, q]); await wide(0);
  await pick('Mid'); await alt('D'); q = await at('Mid'); ok('Alt D puts it on the right', near(q.x + q.w, q.W, 1), q); await alt('V'); q = await at('Mid'); ok('Alt V puts it half way down', near(q.y + q.h / 2, 310, 1), q); await alt('H'); q = await at('Mid'); ok('Alt H centres it', near(q.mid, 0, 1), q);

  // something hanging out of a small box is on the page, as far as anyone can see
  await a.ev(`st.commit(()=>{const p=st.root(),g=M.N('box','Small','position:relative;width:400px;height:200px',{children:[M.N('box','Out','position:absolute;left:700px;top:20px;width:240px;height:90px;background:#c0f')]});M.adopt(state.project,g);p.children.splice(1,0,g)});return 1`); await sleep(200);
  for (const [k, side] of [['H', (q) => q.mid], ['D', (q) => q.x + q.w - q.W]]) { await pick('Out'); await alt(k); for (const w of [0, 1280, 2560]) { await wide(w); q = await at('Out'); ok(`outside its box, Alt ${k} goes by the page at ${w || 'window'}`, near(side(q), 0, 1), q); } await wide(0); }
  await pick('Out'); await alt('H'); await a.ev(`st.commit(()=>{let g;M.walk(st.root(),x=>{if(x.name==='Small')g=x});st.root().children.splice(st.root().children.indexOf(g),1)});return 1`); await sleep(150);

  // stretching
  n = await pick('Bar'); s = await at('Bar'); let h = await a.at('.solo .hd-e'); up = await down(...h, h[0] + (s.W * 0.88 - s.w - 6) * await z(), h[1]); ok('stretching to the edge says full width', /Full width/.test(await label()), await label()); await up(); q = await at('Bar'); ok('and stays full width', q.s.width === '100%', q.s); await wide(2560); q = await at('Bar'); ok('on a wide screen too', near(q.w, 2560 * 0.88, 2), q); await wide(0);
  h = await a.at('.solo .hd-e'); await a.drag(...h, h[0] - 300 * await z(), h[1]); q = await at('Bar'); ok('it can be made narrower again', near(q.w, q.W * 0.88 - 300, 4) && q.s['max-width'] === '100%', q);

  // in the flow
  n = await pick('Chip'); s = await at('Chip'); await a.drag(n.x, n.y, n.x + (s.W * 0.8 - s.x) * await z(), n.y + 3); q = await at('Chip'); ok('dragging sideways lines it up on the right', near(q.x + q.w, q.W * 0.94, 2), q); n = await a.node('Chip'); await a.drag(n.x, n.y, n.x - (q.x + q.w / 2 - q.W / 2) * await z(), n.y + 3); q = await at('Chip'); ok('or in the middle', near(q.mid, 0, 1), q);
  ok('and it keeps its place in the order', await a.ev(`return st.root().children[1].children.map(x=>x.name).join()`) === 'Bar,Title,Chip'); n = await a.node('Chip'); const t = await a.node('Title'); await a.drag(n.x, n.y, t.x, t.y - 20 * await z()); ok('dragging up still changes the order', await a.ev(`return st.root().children[1].children.map(x=>x.name).join()`) === 'Bar,Chip,Title', await a.ev(`return st.root().children[1].children.map(x=>x.name)`));
  await pick('Title'); await alt('H'); q = await at('Title'); ok('words line up too', near(q.mid, 0, 1) && q.s['text-align'] === 'center', q); await pick('Two'); await alt('D'); q = await at('Two'); ok('in a row it goes to the far end', near(q.x + q.w, q.W * 0.94, 2), q); await alt('V'); q = await at('Two'); const ro = await at('Rowed'); ok('and half way down', near(q.y + q.h / 2, ro.y + ro.h / 2, 1), [q, ro]);
  await a.ev(`cv.canvas.win.scrollTo(0,0);return 1`); await a.shot('canvas.png');

  // the finished page is the page on the canvas
  const names = ['Mid', 'Edge', 'Note', 'Bar', 'Title', 'Chip', 'One', 'Two', 'Tall'], url = await a.ev(`const X=await import('./js/exporter.js');const o=await host.call('export.run',{...X.buildSite({preview:true}),dir:${J(T)},name:'site',zip:false});return host.call('export.serve',{path:o.path})`), b = await openBrowser(T, 9612, kill);
  const cls = await a.ev(`const o={};M.walk(st.root(),x=>{o[x.name]=x.cls});return o`);
  for (const w of [1280, 1424, 1920, 2560]) {
    await wide(w); const vh = await a.ev(`return parseFloat(cv.canvas.doc.documentElement.style.getPropertyValue('--w-vh'))*100`); await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: Math.round(vh), deviceScaleFactor: 1, mobile: false }); await b.go(`${url}index.html`); await sleep(400); const off = [];
    for (const k of names) { const c = await at(k), r = await b.ev(`(()=>{const r=document.querySelector('.${cls[k]}').getBoundingClientRect();return {x:r.left,y:r.top+scrollY,w:r.width,h:r.height,W:document.documentElement.clientWidth}})()`), slack = (w - r.W) + 2; if (!['x', 'y', 'w', 'h'].every((p) => near(c[p], r[p], slack))) off.push([k, c, r]); }
    ok(`a real ${w} window looks the same as the canvas`, !off.length, off);
  }
  await wide(2560); await a.key('p', 'KeyP', 80, 2); await sleep(1500); const f = await a.ev(`const f=document.querySelector('#preview iframe'),r=f.getBoundingClientRect(),p=document.querySelector('#preview').getBoundingClientRect();return [f.offsetWidth,r.width,p.width,r.height,p.height,r.left]`); ok('the preview shows the same width, fitted to the window', f[0] === 2560 && near(f[1], f[2], 1) && near(f[3], f[4], 1) && near(f[5], 0, 1), f); await a.shot('preview.png');
  await click('2560'); await a.shot('widths.png'); await click('Laptop (1440)'); await sleep(200); ok('its width can be changed there', await a.ev(`return document.querySelector('#preview iframe').offsetWidth`) === 1440); await a.key('Escape', 'Escape', 27); ok('and is remembered', (await a.ev(`return (await host.call('app.info')).prefs.wide`)) === 1440);
  await a.ev(`st.setBp('mobile');return 1`); await sleep(200); await pick('Mid'); await alt('D'); q = await a.ev(`const n=st.primary(),r=cv.elOf(n.id).getBoundingClientRect();return [r.right,n.styles.mobile,n.styles.desktop.left]`); ok('phones can differ from desktop', near(q[0], 390, 1) && q[1].left === 'auto' && /50%/.test(q[2]), q);
  // the canvas ends where the page does
  await a.ev(`st.setBp('desktop');const p=M.newPage(state.project,'Short',[M.N('section','Only','height:200px;background:#eee')]);p.root.styles.desktop['min-height']='100vh';st.goPage(p.id);return 1`); await wide(2560);
  const size = () => a.ev(`const f=cv.canvas.frame||document.querySelector('.frame'),r=f.getBoundingClientRect(),s=document.querySelector('#stage').getBoundingClientRect(),v=parseFloat(cv.canvas.doc.documentElement.style.getPropertyValue('--w-vh'))*100;return {h:f.offsetHeight,v,gap:s.bottom-r.bottom,top:r.top-s.top,body:cv.canvas.doc.body.offsetHeight,room:s.height/cv.canvas.zoom}`); let z2 = await size();
  ok('a short page ends where its window does', near(z2.h, z2.v, 1) && near(z2.body, z2.h, 1) && z2.gap > 50 && z2.top <= 25, z2); await a.shot('short.png');
  await a.ev(`const n=st.root().children[0];st.commit(()=>{n.styles.desktop.height=${Math.round(z2.v + 60)}+'px'});return 1`); await sleep(200); let z3 = await size(); ok('and grows with what is on it', near(z3.h, z2.v + 60, 2), z3);
  await a.ev(`const n=st.root().children[0];st.commit(()=>{n.styles.desktop.height='6000px'});return 1`); await sleep(200); z3 = await size(); ok('a long page still fills the canvas and scrolls', z3.gap < 30 && await a.ev('return cv.canvas.doc.documentElement.scrollHeight') >= 6000, z3);
  await a.ev(`st.doUndo();st.doUndo();return 1`); await sleep(250); ok('and it shrinks back', near((await size()).h, z2.v, 1), await size());
  const low = await a.ev(`const s=document.querySelector('#stage').getBoundingClientRect();return [s.left+s.width/2,s.bottom-12]`); ok('dropping below a short page adds to its end', await a.ev(`const d=cv.dropPoint({clientX:${low[0]},clientY:${low[1]}});return !!d?.target`)); await a.ev(`st.select([st.root().children[0].id]);return 1`); await a.click(...low); await sleep(100); ok('clicking there chooses the page', await a.ev('return state.sel.length') === 0);
  ok('nothing went wrong in the editor', !a.errors.length && !b.errors.filter((x) => !/favicon/.test(x)).length, [a.errors, b.errors]);
} catch (e) { bad++; console.log('FAIL', e.stack); await a.shot('error.png'); }
async function click(text) { const p = await a.byText(text); if (!p) throw new Error(`No button ${text}`); await a.click(...p); await sleep(150); }
console.log(`${good} passed, ${bad} failed`); kill.forEach((k) => k.kill()); await a.close(); process.exit(bad ? 1 : 0);
