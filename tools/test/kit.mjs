// node tools/test/kit.mjs [temp folder]   cursors and My components
import { launch, clean, sleep, openBrowser } from './driver.mjs';
import { mkdirSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const T = resolve(process.argv[2] || join(tmpdir(), 'webby-kit')), J = JSON.stringify, kill = [];
clean(T); mkdirSync(T, { recursive: true });
let good = 0, bad = 0;
const ok = (name, cond, got) => { cond ? good++ : bad++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || got === undefined ? '' : `  -> ${J(got)?.slice(0, 700)}`}`); };
process.env.WEBBY_PROJECTS_DIR = join(T, 'projects');
const a = await launch(T, { port: 9391, exe: process.env.WEBBY_EXE });
const create = (name) => a.ev(`const p=M.newProject('${name}');M.newPage(p,'Home',[M.N('section','Top','padding:80px;min-height:500px',{children:[M.N('heading','Title','font-size:40px',{html:'Hello'}),M.N('button','Go','padding:20px 40px',{tag:'button',html:'Press'})]})]);M.newPage(p,'Two',[]);const r=await host.call('project.create',{name:p.name,dir:${J(join(T, 'projects'))},json:JSON.stringify(p)});document.querySelector('#start').hidden=true;document.querySelector('#app').classList.remove('away');st.load(r);cv.layout();return r.path`);
const click = async (t, scope) => { let at; for (let i = 0; i < 20 && !at; i++) { at = await a.byText(t, scope); if (!at) await sleep(120); } if (!at) throw new Error(`No button ${t}`); await a.click(...at); await sleep(120); };
const preview = (name) => a.ev(`const X=await import('./js/exporter.js');const o=await host.call('export.run',{...X.buildSite({preview:true}),dir:${J(T)},name:${J(name)},zip:false});return host.call('export.serve',{path:o.path})`);
try {
  const dir = await create('one'); const svg = join(T, 'dot.svg'); writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="14" fill="red"/></svg>');
  const pic = await a.ev(`const r=await host.call('assets.importPaths',{paths:[${J(svg)}]});state.assets=r.assets;return r.added[0]`);

  await a.ev(`st.select([]);return 1`); await click('Motion', '#right button, .tabs button, button');
  await a.ev(`st.setFx('cursor',{type:'both',color:'#ff0000',size:30,blend:false,hide:true,trail:3,over:'stick'});return 1`); await sleep(250);
  const rows = await a.ev(`return document.querySelector('#right, .right, #inspector')?.innerText||document.body.innerText`);
  ok('the page has every cursor setting', ['Shape', 'Size', 'Follow speed', 'Trail', 'Over links', 'Hide pointer', 'Mouse pointer'].every((k) => rows.toLowerCase().includes(k.toLowerCase())), rows.slice(-700)); await a.shot('cursor-panel.png');
  await click('Use on every page'); ok('one click puts it on every page', await a.ev('state.project.pages.every(p=>p.root.fx.cursor?.type==="both")'));
  await a.ev(`let t;M.walk(st.root(),n=>{if(n.name==='Title')t=n});st.select(t.id);st.setFx('cursor-over',{label:'Look',color:'#00ff00'});st.setStyle('cursor','url("${pic}") 4 4, auto');return 1`); await sleep(250); await a.shot('over-panel.png');
  ok('nothing went wrong in the panels', !a.errors.length, a.errors);
  const b = await openBrowser(T, 9392, kill); await b.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false }); await b.go(`${await preview('cur')}index.html`);
  const move = async (sel) => { const p = await b.ev(`(()=>{const r=document.querySelector(${J(sel)}).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`); await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0] - 5, y: p[1] }); await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] }); await sleep(900); return p; };
  const shape = () => b.ev(`(()=>{const w=document.querySelector('.w-cursor-both'),i=w.querySelector('i').getBoundingClientRect();return {x:i.left+i.width/2,y:i.top+i.height/2,w:i.width,h:i.height,o:getComputedStyle(w).opacity,label:w.textContent,color:w.style.getPropertyValue('--cursor'),blend:getComputedStyle(w).mixBlendMode}})()`);
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 600 }); await sleep(1200); let s = await shape();
  ok('it follows the mouse at its set size', Math.abs(s.x - 900) < 2 && Math.abs(s.y - 600) < 2 && Math.abs(s.w - 30) < 1 && s.o === '1', s); ok('it has its dot and trail', await b.ev(`document.querySelectorAll('.w-cursor-tail').length===3&&document.querySelectorAll('.w-cursor-point').length===1`));
  ok('the normal pointer is hidden, except by a picture of its own', await b.ev(`getComputedStyle(document.body).cursor==='none'`));
  const at = await move('button'); s = await shape(); const box = await b.ev(`(()=>{const r=document.querySelector('button').getBoundingClientRect();return [r.width,r.height]})()`); ok('it wraps around buttons', Math.abs(s.w - box[0] - 12) < 3 && Math.abs(s.h - box[1] - 12) < 3 && Math.abs(s.x - at[0]) < 3, { s, box });
  await move('h1,h2,[data-cursor-over]'); s = await shape(); ok('an element can show words and its own colour', s.label === 'Look' && s.color === '#00ff00' && s.w > 80, s); await b.shot('cursor.png');
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 600 }); await sleep(900); s = await shape(); ok('and it goes back afterwards', s.label === '' && s.color === '#ff0000' && Math.abs(s.w - 30) < 1, s);
  ok('the pointer picture is exported', readdirSync(join(T, 'cur'), { recursive: true }).some((f) => /dot\.svg$/.test(f)));
  await a.ev(`state.project.pages.forEach(p=>{delete p.root.fx.cursor});return 1`); await b.go(`${await preview('cur2')}index.html`); const words = () => b.ev(`(()=>{const w=document.querySelector('.w-cursor-none');return new Promise(r=>{let f=0;const c=()=>{f++;requestAnimationFrame(c)};requestAnimationFrame(c);setTimeout(()=>r([w?.textContent,w&&getComputedStyle(w).opacity,document.visibilityState,f]),300)})})()`); let w; for (let i = 0; i < 6 && w?.slice(0, 2).join() !== 'Look,1'; i++) { await move('[data-cursor-over]'); w = await words(); }
  ok('words work without a page cursor', w.slice(0, 2).join() === 'Look,1', w); await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 600 }); await sleep(600);
  ok('and stay hidden elsewhere', await b.until(`getComputedStyle(document.querySelector('.w-cursor-none')).opacity==='0'`));
  await a.ev(`state.project.pages[0].root.fx.cursor={type:'ring',color:'#ffffff'};return 1`); await b.go(`${await preview('cur3')}index.html`); await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 600 }); await sleep(900);
  ok('cursors from older projects look as before', await b.ev(`(()=>{const w=document.querySelector('.w-cursor-ring'),r=w.querySelector('i').getBoundingClientRect();return Math.abs(r.width-34)<1&&getComputedStyle(w).mixBlendMode==='difference'&&getComputedStyle(document.body).cursor!=='none'})()`)); ok('the pages have no errors', !b.errors.filter((e) => !/favicon/.test(e)).length, b.errors);

  await a.ev(`st.commit(()=>{state.project.fonts.push({family:'Mine',file:'assets/fonts/none.woff2'});state.project.pages[0].css='.glow:hover .lit { color: rgb(1, 2, 3); } .other { color: red; }';const s=st.root().children[0];s.classes=['glow'];s.children[0].classes=['lit'];s.children.push(M.N('image','Pic','',{attrs:{src:${J(pic)},alt:''}}));s.children[1].actions=[{do:'toggle',target:s.children[0].id}];s.children.push(M.N('text','Away','',{tag:'a',html:'x',attrs:{href:'page:'+state.project.pages[1].id}}))});st.select(st.root().children[0].id);return 1`);
  await a.ev(`cv.layout();return 1`); await sleep(200); const p = await a.ev(`const r=cv.elOf(st.primary().id).getBoundingClientRect(),o=document.querySelector('.overlay').getBoundingClientRect(),z=cv.canvas.zoom;return [o.left+(r.left+20)*z,o.top+(r.top+15)*z]`);
  for (const type of ['mousePressed', 'mouseReleased']) await a.send('Input.dispatchMouseEvent', { type, x: p[0], y: p[1], button: 'right', clickCount: 1 }); await sleep(200);
  await click('Save to my library', '.menu button'); await a.ev(`document.querySelector('.dialog input').value='Hero <b>';return 1`); await click('Save', '.dialog footer button'); await sleep(400);
  const home = join(T, 'data', 'Library'); ok('a component is saved with its picture', readdirSync(home).length === 1 && existsSync(join(home, readdirSync(home)[0], pic)), readdirSync(home));

  await create('two'); await a.ev(`const w=${J(join(T, 'other', 'dot.svg'))};return 1`); mkdirSync(join(T, 'other')); writeFileSync(join(T, 'other', 'dot.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await a.ev(`const r=await host.call('assets.importPaths',{paths:[${J(join(T, 'other', 'dot.svg'))}]});state.assets=r.assets;return 1`); await sleep(300);
  ok('saved components stay out of Insert', await a.ev(`![...document.querySelectorAll('.blk button')].some(x=>x.textContent==='Hero <b>')`)); await click('Library', '#rail button');
  const tile = await a.ev(`const e=[...document.querySelectorAll('.blk button')].find(x=>x.textContent==='Hero <b>');if(!e)return null;const r=e.getBoundingClientRect();return [r.left+20,r.top+10]`); ok('it is listed in another project', !!tile);
  const mid = await a.ev(`const r=cv.elOf(st.root().children[0].id).getBoundingClientRect(),o=document.querySelector('.overlay').getBoundingClientRect(),z=cv.canvas.zoom;return [o.left+(r.left+r.width/2)*z,o.top+(r.bottom-6)*z]`);
  await a.drag(...tile, ...mid); await sleep(500); await a.shot('library.png');
  const got = await a.ev(`let s;M.walk(st.root(),n=>{if(n.name==='Top'&&n.classes?.length)s=n});return s&&{img:s.children.find(x=>x.type==='image').attrs.src,act:s.children[1].actions[0].target===s.children[0].id,href:s.children.at(-1).attrs.href,cls:s.classes[0],css:state.project.css,exists:state.assets.map(x=>x.path)}`);
  ok('dragging it onto the page adds it', !!got); ok('its picture comes too, without replacing yours', got && got.img !== pic && got.exists.includes(got.img) && got.exists.includes(pic), got); ok('its clicks still point at its own parts', got?.act); ok('links to the old project are dropped', got?.href === '#');
  ok('its hover style comes along, and nothing else', got && got.css.includes(`.${got.cls}:hover`) && !/other/.test(got.css), got?.css);
  await a.key('z', 'KeyZ', 90, 2); await sleep(200); ok('undo takes it out again', await a.ev(`let c=0;M.walk(st.root(),n=>{if(n.name==='Top')c++});return c===1`));
  const no = async (c) => { try { await a.ev(c); return false; } catch { return true; } };
  ok('made-up component ids are refused', await no(`await host.call('library.remove',{id:'..\\\\..'})`) && await no(`await host.call('library.use',{id:'../x'})`));
  await a.ev(`await host.call('library.save',{name:'x',item:{node:{}},files:['../../data/settings.json','assets/../../../data/settings.json','C:/Windows/win.ini']});return 1`); ok('files outside the project are never copied in', !readdirSync(home, { recursive: true }).some((f) => /settings\.json|win\.ini/.test(f)));
  // every linked component at once
  await create('three'); await a.ev(`const C=await import('./js/components.js');st.commit(()=>{state.project.pages.forEach((p,k)=>{for(const x of ['A','B']){const n=M.N('box',x+k,'padding:20px',{children:[M.N('text','T','',{html:x})]});M.adopt(state.project,n);p.root.children.push(n);C.link(state.project,n,x+k)}})});return 1`); await sleep(200);
  ok('linked ones are filed by page', await a.ev(`[...document.querySelectorAll('.lib-f')].map(x=>x.innerText.replace(/\\s+/g,' ').trim()).join('|')==='Home 2|Two 2'`), await a.ev(`document.querySelector('#left').innerText`));
  await click('Save all to my library'); await sleep(200); await a.shot('save-all.png'); await click('Save', '.dialog footer button'); await sleep(500);
  const lib = () => a.ev(`(await host.call('library.list')).filter(x=>/^[AB][01]$/.test(x.name)).map(x=>x.name+':'+x.group).sort().join()`); ok('one button saves them all, in folders', await lib() === 'A0:Home,A1:Two,B0:Home,B1:Two', await lib());
  await click('Save all to my library'); ok('ones already saved are left alone', /0 of 4 chosen/.test(await a.ev(`document.querySelector('.dialog').innerText`))); await click('All', '.dialog button'); await click('Save', '.dialog footer button'); await sleep(900); ok('or replaced, never doubled', await lib() === 'A0:Home,A1:Two,B0:Home,B1:Two', await lib());
  await a.ev(`const l=(await host.call('library.list')).filter(x=>x.group==='Two');await host.call('library.move',{ids:l.map(x=>x.id),group:'Mine'});return 1`); ok('a folder can be renamed', /A1:Mine/.test(await lib())); await a.ev(`const l=(await host.call('library.list')).filter(x=>x.group==='Mine');await host.call('library.removeMany',{ids:l.map(x=>x.id)});return 1`); ok('and deleted', await lib() === 'A0:Home,B0:Home', await lib());
  const over = await a.ev(`const e=[...document.querySelectorAll('.blk')].find(x=>/^A0/.test(x.innerText));e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.left+40,r.top+10]`); await a.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: over[0], y: over[1] }); await sleep(900); ok('resting on one shows a picture of it', await a.ev(`document.querySelector('.peek iframe')?.contentDocument.body.innerText.trim()==='A'&&(r=>r.top>=0&&r.bottom<=document.querySelector('.peek iframe').contentWindow.innerHeight)(document.querySelector('.peek iframe').contentDocument.body.firstElementChild.getBoundingClientRect())`)); await a.shot('peek.png');
  ok('no errors in the editor', !a.errors.length, a.errors);
} catch (e) { bad++; console.log('FAIL', e.message.slice(0, 600)); try { await a.shot('error.png'); } catch { } }
console.log(`${good} passed, ${bad} failed`); kill.forEach((k) => k.kill()); await a.close(); process.exit(bad ? 1 : 0);
