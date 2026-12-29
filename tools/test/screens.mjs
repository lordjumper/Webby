// node tools/test/screens.mjs [temp folder]   screens: showing one part of a page at a time while editing
import { launch, clean, sleep, openBrowser } from './driver.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const T = resolve(process.argv[2] || join(tmpdir(), 'webby-screens')), J = JSON.stringify, kill = []; clean(T); mkdirSync(T, { recursive: true }); process.env.WEBBY_PROJECTS_DIR = join(T, 'projects'); let good = 0, bad = 0;
const ok = (name, cond, got) => { cond ? good++ : bad++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || got === undefined ? '' : `  -> ${J(got)?.slice(0, 600)}`}`); };
const a = await launch(T, { port: 9531 });
const click = async (t, scope) => { let p; for (let i = 0; i < 25 && !p; i++) { p = await a.byText(t, scope); if (!p) await sleep(80); } if (!p) throw new Error(`No ${t}`); await a.click(...p); await sleep(120); };
const titled = async (t) => { const p = await a.at(`[title^=${J(t)}]`); if (!p) throw new Error(`Nothing titled ${t}`); await a.click(...p); await sleep(120); };
const pick = (...names) => a.ev(`const ids=[];M.walk(st.root(),n=>{if(${J(names)}.includes(n.name))ids.push(n.id)});st.select(ids);return ids.length`);
const seen = () => a.ev(`const r=[];M.walk(st.root(),n=>{const e=cv.elOf(n.id);if(n!==st.root()&&e?.getClientRects().length)r.push(n.name)});return r.join()`);
const tabs = () => a.ev(`[...document.querySelectorAll('#screens [data-screen]')].map(b=>(b.classList.contains('on')?'*':'')+b.textContent).join()`), on = (n) => a.ev(`let r;M.walk(st.root(),x=>{if(x.name===${J(n)})r=(x.screens||[]).map(i=>st.page().screens?.find(s=>s.id===i)?.name)});return r?.join()`);
const name = async (v, yes) => { await a.ev(`const i=document.querySelector('.dialog .in');i.value=${J(v)};return 1`); await click(yes, '.dialog footer button'); };
const site = () => a.ev(`const X=await import('./js/exporter.js');return JSON.stringify(X.buildSite().files.filter(f=>f.text).map(f=>[f.path,f.text]))`);
try {
  await a.ev(`const p=M.newProject('screens'),T=(n)=>M.N('text',n,'height:40px',{html:n}),B=(n,c)=>M.N('box',n,'padding:10px',{children:c});M.newPage(p,'Home',[M.N('section','Top','padding:10px',{children:[T('Logo')]}),B('Login',[T('Form'),B('Trouble',[T('Oops')])]),B('Game',[T('Score')])]);M.newPage(p,'Two',[B('Other',[T('Word')])]);
    p.pages[0].root.children[1].children[1].away=true;const r=await host.call('project.create',{name:p.name,json:JSON.stringify(p)});document.querySelector('#start').hidden=true;document.querySelector('#app').classList.remove('away');st.load(r);cv.layout();return 1`); await sleep(400);
  const before = await site();
  ok('no bar until there are screens', await a.ev(`document.querySelector('#screens').offsetHeight`) === 0);

  // making them
  await pick('Login'); await titled('Screens:'); ok('it offers the name of what is selected', await a.ev(`document.querySelector('.dialog .in').value`) === 'Login'); await name('Sign in', 'Add screen');
  ok('a new screen opens with it on', await tabs() === 'Home,*Sign in' && await on('Login') === 'Sign in', [await tabs(), await on('Login')]);
  await pick('Game'); await titled('Add a screen'); await name('Play', 'Add screen'); ok('only that screen shows, and what is on none', await seen() === 'Top,Logo,Game,Score', await seen());
  await pick('Trouble'); ok('choosing something elsewhere goes there', await tabs() === 'Home,*Sign in,Play', await tabs()); await titled('Add a screen'); await name('Problems', 'Add screen');
  ok('a part of a screen can have its own', await seen() === 'Top,Logo,Login,Form,Trouble,Oops', await seen()); await click('Sign in', '#screens button'); ok('and is out of the way on the other', await seen() === 'Top,Logo,Login,Form', await seen()); await a.shot('screens.png');
  await click('Home', '#screens button'); ok('the page’s own name shows it all', await seen() === 'Top,Logo,Login,Form,Trouble,Oops,Game,Score', await seen());

  // the finished site
  ok('the finished site is exactly the same', await site() === before);

  // Layers and selecting
  await click('Play', '#screens button'); await a.ev(`st.select([]);return 1`); await titled('Layers').catch(() => click('Layers', '#rail button')); await sleep(150);
  ok('Layers fades the rest', await a.ev(`[...document.querySelectorAll('.ly.elsewhere .nm')].map(e=>e.textContent).join()`) === 'Login,Form,Trouble,Oops' || await a.ev(`[...document.querySelectorAll('.ly.elsewhere .nm')].map(e=>e.textContent).join()`) === 'Login', await a.ev(`[...document.querySelectorAll('.ly.elsewhere .nm')].map(e=>e.textContent).join()`));
  await a.ev(`st.selectAll();return 1`); ok('Select all keeps to the screen', await a.ev(`state.sel.map(i=>st.byId(i).name).join()`) === 'Top,Game', await a.ev(`state.sel.map(i=>st.byId(i).name).join()`)); ok('and stays on it', /\*Play/.test(await tabs()));

  // adding
  await a.ev(`st.select([]);st.insert(M.N('box','Fresh','height:20px',{}),st.root());return 1`); await sleep(80); ok('something new belongs to the screen it is added on', await on('Fresh') === 'Play', await on('Fresh'));
  await a.ev(`let g;M.walk(st.root(),n=>{if(n.name==='Game')g=n});st.insert(M.N('text','Lives','height:20px',{html:'3'}),g);return 1`); await sleep(80); ok('inside a box that has one, it goes by the box', await on('Lives') === '', await on('Lives'));
  await pick('Login'); await a.ev(`st.copy();st.select([]);return 1`); await click('Play', '#screens button'); await a.ev(`st.paste();return 1`); await sleep(100); ok('pasting stays on this screen', /\*Play/.test(await tabs()) && await a.ev(`st.primary().screens.length`) === 1 && await a.ev(`cv.elOf(st.primary().id).getClientRects().length`) === 1, await tabs()); await a.ev(`st.doUndo();return 1`);
  await pick('Fresh', 'Game'); await a.ev(`st.group();return 1`); await sleep(80); ok('a group takes over the screen', await on('Group') === 'Play' && await on('Game') === '', [await on('Group'), await on('Game')]); await a.ev(`st.ungroup();return 1`); await sleep(80); ok('and hands it back', await on('Game') === 'Play' && await on('Fresh') === 'Play');

  // changing them
  await pick('Top'); await a.ev(`const P=await import('./js/page-screens.js');P.screenMenu(document.querySelector('#screens'));return 1`); await click('Sign in', '.pop button'); ok('moving something away goes with it', /\*Sign in/.test(await tabs()) && await on('Top') === 'Sign in', await tabs());
  await a.ev(`const P=await import('./js/page-screens.js');P.screenMenu(document.querySelector('#screens'));return 1`); await click('Every screen', '.pop button'); ok('it can go back on every screen', await on('Top') === '', await on('Top'));
  await titled('Options for Sign in'); await click('Rename', '.pop button'); await name('Log in', 'Rename'); ok('renaming', /\*Log in/.test(await tabs()), await tabs()); await titled('Options for Log in'); await click('Move right', '.pop button'); ok('reordering', await tabs() === 'Home,Play,*Log in,Problems', await tabs());
  await titled('Options for Log in'); await click('Delete', '.pop button'); await click('Delete screen', '.dialog footer button'); await sleep(100); ok('deleting one keeps what was on it', await tabs() === '*Home,Play,Problems' && await on('Login') === '' && /Login,Form/.test(await seen()), [await tabs(), await seen()]);
  await a.ev(`st.doUndo();return 1`); await sleep(100); ok('undo brings it back', await tabs() === '*Home,Play,Log in,Problems' && await on('Login') === 'Log in', await tabs());

  // pages and saving
  await click('Play', '#screens button'); await a.ev(`st.goPage(state.project.pages[1].id);return 1`); await sleep(120); ok('each page has its own', await a.ev(`document.querySelector('#screens').offsetHeight`) === 0 && await seen() === 'Other,Word', await seen());
  await a.ev(`await st.saveNow();const r=await host.call('project.open',{path:state.path});st.load(r);return 1`); await sleep(200); ok('they are saved with the project, and it opens on the first', await tabs() === 'Home,*Play,Log in,Problems', await tabs());
  await a.ev(`st.emit('logic',true);return 1`); await sleep(200); ok('the bar leaves with the canvas', await a.ev(`document.querySelector('#screens').offsetHeight`) === 0); await a.ev(`st.emit('logic',false);return 1`);
  await a.key('k', 'KeyK', 75, 2); await sleep(150); await a.type('show screen play'); await sleep(150); await a.key('Enter', 'Enter', 13); await sleep(150); ok('Ctrl K can go to one', /\*Play/.test(await tabs()), await tabs());
  // telling them apart from pages
  await a.ev(`st.goPage(state.project.pages[0].id);return 1`); await click('Pages', '#rail button'); await sleep(150);
  const parts = () => a.ev(`[...document.querySelectorAll('.pg-parts button')].map(b=>(b.classList.contains('on')?'*':'')+b.textContent).join()`), bar = () => a.ev(`document.querySelector('.scr-page')?.textContent`);
  ok('Pages lists the screens under their page', await parts() === '*Play,Log in,Problems' && await a.ev(`document.querySelector('.pg-parts').previousElementSibling.textContent.startsWith('Home')`), await parts()); ok('the bar says which page they are part of', await bar() === 'Home', await bar());
  await click('Two', '.pg button span'); ok('a page without any has none', await a.ev(`document.querySelectorAll('.pg-parts').length`) === 1 && await a.ev(`document.querySelector('#screens').offsetHeight`) === 0);
  await click('Problems', '.pg-parts button'); ok('picking one opens its page on that screen', await a.ev(`st.page().name`) === 'Home' && await parts() === 'Play,Log in,*Problems' && /\*Problems/.test(await tabs()), await parts()); await a.shot('pages.png');
  await click('Home', '.pg button span'); ok('picking the page shows all of it', await tabs() === '*Home,Play,Log in,Problems', await tabs()); ok('the bar has only its tabs in it', await a.ev(`document.querySelector('#screens').innerText.replace(/\\s+/g,' ').trim()`) === 'Home Play Log in Problems', await a.ev(`document.querySelector('#screens').innerText`));
  await a.ev(`st.commit(()=>{for(let i=0;i<14;i++)st.page().screens.push({id:'x'+i,name:'Another part '+i})});return 1`); await click('Another part 13', '.pg-parts button'); ok('a picked tab is scrolled into view', await a.ev(`const l=document.querySelector('.scr-list').getBoundingClientRect(),t=document.querySelector('.scr-list .on').getBoundingClientRect();return t.left>=l.left-1&&t.right<=l.right+1`)); await a.ev(`st.doUndo();return 1`); await sleep(100);
  await titled('Add a screen'); ok('adding one says when to use a page', /add a page instead/.test(await a.ev(`document.querySelector('.dialog').textContent`)) && /Actions or Logic/.test(await a.ev(`document.querySelector('.dialog').textContent`))); await a.shot('note.png'); await click('Cancel', '.dialog footer button');
  // going to one on the finished site
  await a.ev(`st.commit(()=>{const r=st.root();r.children[0].children.push(M.N('button','Start','padding:10px',{tag:'button',html:'Start'}),M.N('button','Break','padding:10px',{tag:'button',html:'Break'}));M.walk(r,n=>{delete n.away});M.adopt(state.project,r.children[0],{})});return 1`); await sleep(200);
  const does = async (n, to) => { await pick(n); await click('Actions', '#right .tabs button'); await click('When clicked', '.do-when button'); await a.ev(`const s=document.querySelector('.do select');s.value='toscreen';s.dispatchEvent(new Event('change'));return 1`); await sleep(200); const p = await probs(); await a.ev(`const s=document.querySelector('.do-line select');s.value=[...s.options].find(o=>o.textContent===${J(to)}).value;s.dispatchEvent(new Event('change'));return 1`); await sleep(200); return p; };
  const probs = () => a.ev(`const N=await import('./js/logic-nodes.js');return N.logicProblems(st.page(),id=>id&&M.find(st.root(),id),state.project.pages).map(b=>b.text)`), away = () => a.ev(`const r=[];M.walk(st.root(),n=>{if(n.away)r.push(n.name)});return r.join()`);
  ok('it asks which screen', (await does('Start', 'Log in')).some((x) => /needs a screen/.test(x))); ok('the page then opens on its first screen', await away() === 'Login,Trouble', await away()); await a.shot('goto.png');
  await does('Break', 'Problems'); ok('nothing is wrong with the steps', !(await probs()).length, await probs());
  await a.ev(`let e;M.walk(st.root(),n=>{if(n.name==='Logo')e=n});st.commit(()=>{st.page().logic.nodes.push({id:'tpl',t:'load',x:0,y:900,p:{}},{id:'mk',t:'make',x:300,y:900,p:{el:(()=>{let r;M.walk(st.root(),n=>{if(n.name==='Form')r=n});r.screens=[st.page().screens[1].id];return r.id})(),item:'',tag:''}});st.page().logic.wires.push({from:'tpl',port:'out',to:'mk',into:'in'})});return 1`);
  const u = await a.ev(`const X=await import('./js/exporter.js');const o=await host.call('export.run',{...X.buildSite({preview:true}),dir:${J(T)},name:'site',zip:false});return host.call('export.serve',{path:o.path})`), b = await openBrowser(T, 9532, kill); await b.go(u.url || u);
  const cls = await a.ev(`const r={};M.walk(st.root(),n=>{r[n.name]=n.cls});return r`), vis = async () => { const r = []; for (const n of ['Logo', 'Login', 'Trouble', 'Game']) if (await b.ev(`!!document.querySelector('.${cls[n]}')?.getClientRects().length`)) r.push(n); return r.join(); }, hit = async (n) => { await b.ev(`document.querySelector('.${cls[n]}').click()`); await sleep(350); };
  ok('the site opens on the first screen', await vis() === 'Logo,Game', await vis()); await hit('Start'); ok('one step shows a screen and hides the rest', await vis() === 'Logo,Login', await vis());
  ok('what gets copied stays hidden', await b.ev(`[...document.querySelectorAll('.${cls.Form}')].filter(e=>e.classList.contains('is-shown')).length`) === 0);
  await hit('Break'); ok('a part of a screen brings its box along', await vis() === 'Logo,Login,Trouble', await vis()); await hit('Start'); ok('and goes again', await vis() === 'Logo,Login', await vis()); ok('nothing went wrong on the site', !b.errors.filter((x) => !/favicon/.test(x)).length, b.errors);
  await a.ev(`st.emit('logic',true);return 1`); await sleep(400); ok('Logic shows the same step', await a.ev(`[...document.querySelectorAll('.lg-card select')].some(s=>s.selectedOptions[0]?.textContent==='Problems')`)); await a.shot('logic.png'); await a.ev(`st.emit('logic',false);return 1`); await sleep(200);
  await click('Problems', '#screens button'); await titled('Options for Problems'); await click('Delete', '.pop button'); await click('Delete screen', '.dialog footer button'); await sleep(150); ok('it says when a screen is gone', (await probs()).some((x) => /screen that’s gone/.test(x)), await probs());
  ok('nothing went wrong in the editor', !a.errors.length, a.errors);
} catch (e) { bad++; console.log('FAIL', e.stack); await a.shot('stuck.png').catch(() => {}); }
console.log(`${good} passed, ${bad} failed`); kill.forEach((f) => { try { typeof f === 'function' ? f() : f.kill(); } catch { } }); await a.close(); process.exit(bad ? 1 : 0);
