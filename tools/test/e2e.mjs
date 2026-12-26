// node tools/test/e2e.mjs <editing|pages|keys|motion|output> [temp folder]
import { launch, clean, sleep } from './driver.mjs';
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync, createReadStream, utimesSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { join, extname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const suite = process.argv[2] || 'editing', T = resolve(process.argv[3] || join(tmpdir(), `webby-e2e-${suite}`));
clean(T); mkdirSync(T, { recursive: true });
let bad = 0;
const ok = (name, cond, got) => { if (!cond) bad++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || got === undefined ? '' : `  -> ${JSON.stringify(got)}`}`); };
const found = join(T, 'found'); for (const [k, n, t] of [['a', 'Newer "one"', 1.7e9], ['b', 'Older', 1.6e9]]) if (suite === 'pages') { mkdirSync(join(found, k), { recursive: true }); const f = join(found, k, 'site.webby'); writeFileSync(f, JSON.stringify({ version: 1, name: n, lang: 'en', url: '', favicon: '', fps: 30, theme: { colors: [], fonts: { head: 'Archivo', body: 'Archivo' } }, fonts: [], pages: [{ id: 'p', name: 'Home', slug: 'home', head: '', css: '', js: '', root: { id: 'r', type: 'page', name: 'Home', cls: 'page-home', styles: { desktop: {} }, attrs: {}, fx: {}, children: [] } }], css: '', js: '', head: '', blocks: [], external: [], libs: {} }, null, 1)); utimesSync(f, t, t); }
process.env.WEBBY_PROJECTS_DIR = found;
const a = await launch(T, { port: { editing: 9341, motion: 9342, output: 9343, keys: 9345, pages: 9347 }[suite], exe: process.env.WEBBY_EXE });
const J = JSON.stringify, near = (x, y, t = 3) => Math.abs(x - y) <= t;
const create = (key, name = key) => a.ev(`const E=await import('./js/elements.js');const t=E.TEMPLATES.find(x=>x.key==='${key}');const p=M.newProject('${name}',t.theme||undefined);p.smooth=!!t.smooth;M.newPage(p,'Home',t.sections());t.setup?.(p);const r=await host.call('project.create',{name:p.name,dir:${J(join(T, 'projects'))},json:JSON.stringify(p)});document.querySelector('#start').hidden=true;document.querySelector('#app').classList.remove('away');st.load(r);cv.layout();return r.path`);
const tile = (label) => a.byText(label, '.tile');
const add = (key) => a.ev(`const E=await import('./js/elements.js');const n=st.insertSmart(E.make('${key}'));return n.id`);

const suites = {
  async editing() {
    let p = await a.byText('BlankAn empty page', '.tpl'); ok('start screen offers templates', !!p);
    await a.click(...p); await a.sleep(200); ok('naming dialog opens', await a.ev(`!!document.querySelector('.dialog')`));
    await a.key('Escape', 'Escape', 27); ok('Escape closes dialog', await a.ev(`!document.querySelector('.dialog')`));
    await create('blank');
    const wide = (s) => a.ev(`document.querySelector('#${s}').offsetWidth`), grip = async (s, dx) => { const g = await a.at(`.for-${s}`); await a.drag(g[0], g[1], g[0] + dx, g[1]); };
    for (const db of ['', 'supabase', 'postgres']) for (const w of [200, 244, 480]) {
      const odd = await a.ev(`(await import('./js/integrations.js')).dataOf(state.project).db='${db}';const out=[];for(const b of document.querySelectorAll('#rail button')){b.click();if(document.querySelector('#app').classList.contains('no-left'))b.click();document.documentElement.style.setProperty('--left-w','${w}px');const L=document.querySelector('#left'),s=L.querySelector('.scroll');if(s.scrollWidth>s.clientWidth+1)out.push(b.textContent+' scrolls sideways');for(const x of L.querySelectorAll('.btn,.in:not(textarea),.ib')){const r=x.getBoundingClientRect();if(r.height>34||r.height<20)out.push(b.textContent+': '+x.textContent+' '+Math.round(r.height))}}return out`);
      ok(`left panels are laid out well (${db || 'no database'}, ${w}px)`, !odd.length, odd);
    }
    await a.ev(`const {dataOf}=await import('./js/integrations.js');dataOf(state.project).db='';document.querySelector('#rail [aria-label=Data]').click();return 1`); await a.sleep(100); await a.shot('data-empty.png');
    await a.ev(`document.querySelector('#rail [aria-label=Insert]').click();return 1`); ok('opening another tab keeps the panel open', await wide('left') > 0); await grip('left', -80); const gl = await a.at('.for-left'); await a.dbl(...gl); ok('double-click resets the panel', await wide('left') === 244, await wide('left'));
    await grip('left', 120); ok('left panel resizes', near(await wide('left'), 364), await wide('left')); await grip('right', -100); ok('right panel resizes', near(await wide('right'), 388), await wide('right')); await a.sleep(150); await a.shot('panels.png');
    ok('sizes are remembered', await a.ev(`(await host.call('app.info')).prefs.panels.left`) > 350);
    await grip('left', -360); ok('dragging it closed hides it', await wide('left') === 0); await a.sleep(150); await a.shot('panel-shut.png'); await grip('left', 260); ok('and it drags back out', await wide('left') >= 200, await wide('left'));
    await a.key('\\', 'Backslash', 220, 2); ok('Ctrl \\ hides both', await wide('left') + await wide('right') === 0); await a.key('\\', 'Backslash', 220, 2); ok('and brings them back', await wide('left') > 0 && await wide('right') > 0);
    await a.click(...await a.byText('Insert', '#rail button')); ok('clicking the open tab hides the panel', await wide('left') === 0); await a.click(...await a.byText('Insert', '#rail button'));
    for (const s of ['left', 'right']) await a.dbl(...await a.at(`.for-${s}`)); await a.sleep(100);
    await a.click(...await tile('Section')); await a.sleep(200);
    ok('clicking a tile adds it', await a.ev(`st.root().children.length`) === 1);
    let sec = await a.node('Section'), t = await tile('Heading');
    await a.drag(t[0], t[1], sec.x, sec.y); let hd = await a.node('Heading');
    ok('dragging a tile drops it inside the section', await a.ev(`st.root().children[0].children[0]?.name`) === 'Heading');
    await a.dbl(hd.x, hd.y); ok('double-click edits text', await a.ev(`cv.isEditing()`));
    await a.type('Hello world'); sec = await a.node('Section');
    await a.click(sec.l + sec.w - 6, sec.t + sec.h - 6); await a.sleep(150);
    ok('typed text is stored', await a.ev(`st.root().children[0].children[0].html`) === 'Hello world', await a.ev(`st.root().children[0].children[0].html`));
    hd = await a.node('Heading'); await a.click(hd.x, hd.y);
    p = await a.at('.numbox input[title], input[aria-label="font-size"]'); await a.click(...p); await a.key('a', 'KeyA', 65, 2); await a.type('50'); await a.key('Enter', 'Enter', 13, 0, '\r'); await a.sleep(150);
    ok('inspector sets font size and adds the unit', await a.ev(`cv.computed(st.primary().id,'font-size')`) === '50px', await a.ev(`cv.computed(st.primary().id,'font-size')`));
    await add('text'); await a.sleep(150); const tx = await a.node('Text'); hd = await a.node('Heading');
    await a.drag(tx.x, tx.y, hd.x, hd.t + 9); 
    ok('dragging reorders elements', (await a.ev(`st.root().children[0].children.map(c=>c.name)`)).join() === 'Text,Heading', await a.ev(`st.root().children[0].children.map(c=>c.name)`));
    await a.key('z', 'KeyZ', 90, 2); ok('Ctrl+Z undoes', (await a.ev(`st.root().children[0].children.map(c=>c.name)`)).join() === 'Heading,Text');
    await a.key('y', 'KeyY', 89, 2); ok('Ctrl+Y redoes', (await a.ev(`st.root().children[0].children.map(c=>c.name)`)).join() === 'Text,Heading');
    await a.ev(`st.select([])`); await add('free'); await a.sleep(500); let fr = await a.node('Free layers');
    await a.ev(`cv.canvas.win.scrollTo(0,9999)`); await a.sleep(200); fr = await a.node('Free layers');
    await a.ev(`document.querySelector('#left .scroll').scrollTop=0`); t = await tile('Shape'); await a.drag(t[0], t[1], fr.l + 80, fr.t + 80);
    let s = await a.ev(`st.primary().styles.desktop`); ok('dropping in Free layers places it freely', s.position === 'absolute' && near(parseFloat(s.left), 80 / (await a.ev(`cv.canvas.zoom`)), 4), s);
    let sh = await a.node('Shape'); await a.drag(sh.x, sh.y, sh.x + 100, sh.y + 60, 1); let s2 = await a.node('Shape');
    ok('free elements follow the pointer', near(s2.x - sh.x, 100) && near(s2.y - sh.y, 60), [s2.x - sh.x, s2.y - sh.y]);
    await a.drag(s2.l + s2.w, s2.t + s2.h, s2.l + s2.w + 50, s2.t + s2.h + 40); let s3 = await a.node('Shape');
    ok('corner handle resizes', near(s3.w - s2.w, 50) && near(s3.h - s2.h, 40), [s3.w - s2.w, s3.h - s2.h]);
    await a.key('ArrowRight', 'ArrowRight', 39, 8); ok('arrow keys nudge', near((await a.node('Shape')).l - s3.l, 10 * await a.ev(`cv.canvas.zoom`), 1));
    await a.key('d', 'KeyD', 68, 2); ok('Ctrl+D duplicates', await a.ev(`st.root().children[1].children.length`) === 2);
    ok('copies get their own class', await a.ev(`new Set(st.root().children[1].children.map(c=>c.cls)).size`) === 2);
    await a.key('Delete', 'Delete', 46); ok('Delete removes', await a.ev(`st.root().children[1].children.length`) === 1);
    hd = await a.ev(`const n=M.find(st.root(),st.root().children[0].children[1].id);st.select(n.id);st.setBp('mobile');st.setStyle('font-size','20px');return n.styles`);
    ok('phone edits stay separate', hd.mobile['font-size'] === '20px' && hd.desktop['font-size'] === '50px', hd);
    await a.sleep(200); ok('canvas shows the phone style', await a.ev(`cv.computed(st.primary().id,'font-size')`) === '20px'); await a.ev(`st.setBp('desktop')`); await a.sleep(200); ok('desktop keeps its own', await a.ev(`cv.computed(st.primary().id,'font-size')`) === '50px');
    await a.ev(`st.setSt('hover');st.setStyle('color','#ff0000');st.setSt('')`); ok('hover style stored apart', await a.ev(`st.primary().styles['desktop:hover'].color`) === '#ff0000');
    await a.key('g', 'KeyG', 71, 2); ok('Ctrl+G groups', await a.ev(`st.primary().name`) === 'Group'); await a.key('g', 'KeyG', 71, 10);
    p = await a.at('#rail button[title=Layers]'); await a.click(...p); await a.sleep(100); ok('layers list everything', await a.ev(`document.querySelectorAll('.ly').length`) === 5, await a.ev(`document.querySelectorAll('.ly').length`));
    const rows = await a.ev(`return [...document.querySelectorAll('.ly')].map(r=>{const b=r.getBoundingClientRect();return [r.node.name,b.left+60,b.top+b.height/2]})`);
    const from = rows.find((r) => r[0] === 'Shape'), to = rows.find((r) => r[0] === 'Heading'); await a.drag(from[1], from[2], to[1], to[2] + 11);
    ok('dragging a layer moves it to another parent', await a.ev(`st.root().children[0].children.at(-1).name`) === 'Shape');
    for (const n of ['Pages', 'Files', 'Theme', 'Insert']) { await a.click(...await a.at(`#rail button[title=${n}]`)); await a.shot(`panel-${n}.png`); }
    await a.ev(`st.commit(()=>M.newPage(state.project,'About'));st.goPage(state.project.pages[1].id)`); await add('b-hero-split'); await a.sleep(300); await a.ev(`st.saveNow()`);
    const saved = JSON.parse(readFileSync(join(T, 'projects/blank/Blank.webby'), 'utf8')); ok('project saves to disk', saved.pages.length === 2 && saved.pages[1].root.children.length === 1);
    await a.ev(`const r=await host.call('project.open',{path:state.path});st.load(r)`); ok('project reopens the same', await a.ev(`state.project.pages.length`) === 2);
    for (const tab of ['Design', 'Motion', 'Settings']) { await a.ev(`st.goPage(state.project.pages[1].id);st.select(st.root().children[0].children[1].id)`); await a.click(...await a.byText(tab, '#right .tabs button')); await a.sleep(400); await a.shot(`tab-${tab}.png`); }
    const kinds = await a.ev(`const E=await import('./js/elements.js'),I=await import('./js/inspector.js');const bad=[];for(const k of [...E.ELEMENTS.flatMap(g=>g.items.map(i=>i[0])),...E.BLOCKS.map(b=>b[0])]){try{st.select([]);const n=st.insertSmart(E.make(k));await new Promise(r=>setTimeout(r,12));for(const t of ['design','motion','settings']){st.select(n.id);I.showTab(t);}for(const c of n.children||[]){st.select(c.id);I.showTab('settings');}st.select(n.id);st.remove();}catch(e){bad.push(k+': '+e.message)}}return bad`);
    ok('every element inserts and inspects cleanly', kinds.length === 0, kinds);
    await a.ev(`host.call('app.theme',{theme:'light'});document.documentElement.dataset.theme='light';`); await a.sleep(200); await a.shot('light.png');
    await a.ev(`st.commit(()=>{state.project.lang='xx-test'});return 1`); try { execFileSync('taskkill', ['/PID', String(a.app.pid)]); } catch { }
    for (let i = 0; i < 24 && a.app.exitCode === null; i++) await sleep(250);
    ok('closing the window saves first', a.app.exitCode !== null && JSON.parse(readFileSync(join(T, 'projects/blank/Blank.webby'), 'utf8')).lang === 'xx-test', a.app.exitCode);
  },

  async pages() {
    ok('start screen finds existing projects', await a.ev(`[...document.querySelectorAll('.rec-row strong')].map(x=>x.textContent).join()`) === 'Newer "one",Older');
    ok('above the templates', await a.ev(`document.querySelector('.recents').getBoundingClientRect().top<document.querySelector('.tpls').getBoundingClientRect().top`)); await a.sleep(400); await a.shot('start.png');
    await a.ev(`document.querySelectorAll('.rec-row .ib')[1].click();return 1`); await a.sleep(400); ok('and removed ones stay off the list', await a.ev(`document.querySelectorAll('.rec-row').length`) === 1 && existsSync(join(T, 'found', 'b', 'site.webby')));
    await a.click(...await a.at('.rec-row .grow')); await a.sleep(700); ok('clicking one opens it', await a.ev(`state.project?.name`) === 'Newer "one"');
    for (const k of await a.ev(`(await import('./js/elements.js')).TEMPLATES.map(t=>t.key)`)) { await create(k, 'tpl ' + k); const r = await a.ev(`const s=(await import('./js/exporter.js')).buildSite(),t=s.files.find(f=>f.path==='index.html').text,d=new DOMParser().parseFromString(t,'text/html');return [...d.querySelectorAll('a[href^="#"]')].filter(x=>x.getAttribute('href').length>1&&!d.getElementById(x.getAttribute('href').slice(1))).length+(t.includes('undefined')?100:0)`); ok(`template ${k} opens and its links work`, r === 0, r); }
    await create('restaurant', 'board'); await a.ev(`const E=await import('./js/elements.js');for(const k of ['app','event','personal'])M.newPage(state.project,k,E.TEMPLATES.find(t=>t.key===k).sections());const p=state.project.pages;p[0].root.children[0].children[0].attrs.href='page:'+p[1].id;p[0].root.children[1].children[1].children[1].attrs.href='page:'+p[2].id;st.commit(()=>{});return 1`);
    await a.key('O', 'KeyO', 79, 2 + 8); await a.sleep(2600);
    const cards = () => a.ev(`return [...document.querySelectorAll('.bd-card')].map(c=>{const r=c.querySelector('.bd-shot').getBoundingClientRect(),b=document.querySelector('#board').getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height,cx:r.left+r.width/2,cy:r.top+40,in:r.left>=b.left&&r.right<=b.right&&r.top>=b.top&&r.bottom<=b.bottom}})`);
    let c = await cards(); ok('Ctrl Shift O shows every page, all in view', c.length === 4 && c.every((x) => x.in), c); ok('pages do not overlap', c.every((x, i) => c.every((y, j) => i >= j || x.x + x.w <= y.x || y.x + y.w <= x.x || x.y + x.h <= y.y || y.y + y.h <= x.y))); await a.shot('board.png');
    await a.ev(`document.querySelectorAll('.bd-card')[0].dispatchEvent(new PointerEvent('pointerenter'));return 1`); await a.shot('board-lines.png');
    ok('lines show where a page links', await a.ev(`document.querySelectorAll('.bd-lines path').length`) === 2, await a.ev(`document.querySelectorAll('.bd-lines path').length`));
    ok('page pictures cannot run code', await a.ev(`[...document.querySelectorAll('.bd-frame')].every(f=>f.getAttribute('sandbox')==='allow-same-origin')`));
    await a.drag(c[3].cx, c[3].cy, c[3].cx - 90, c[3].cy + 60); let d = await cards(); ok('dragging a page moves it', near(d[3].x, c[3].x - 90) && near(d[3].y, c[3].y + 60) && near(d[0].x, c[0].x), [c[3], d[3]]); ok('and its place is saved', await a.ev(`!!state.project.pages[3].board`));
    await a.key('z', 'KeyZ', 90, 2); await a.sleep(200); d = await cards(); ok('undo puts it back', near(d[3].x, c[3].x), d[3]);
    const g = await a.at('#board'); const by = await a.ev(`document.querySelector('#board').getBoundingClientRect().top`) + 22; await a.drag(g[0], by, g[0] + 120, by + 30); d = await cards(); ok('dragging the space pans', near(d[0].x, c[0].x + 120), [c[0].x, d[0].x]); await a.key('0', 'Digit0', 48, 2); d = await cards(); ok('Ctrl 0 shows all again', d.every((x) => x.in));
    await a.ev(`st.setBp('mobile');return 1`); await a.sleep(2200); await a.shot('board-phone.png'); d = await cards(); ok('phone view fits too', d.every((x) => x.in), d); await a.ev(`st.setBp('desktop');return 1`); await a.sleep(1800);
    d = await cards(); await a.dbl(d[2].cx, d[2].cy); await a.sleep(400); ok('double-click opens the page', await a.ev(`st.page().name+document.querySelector('#board').hidden`) === 'eventtrue', await a.ev(`st.page().name`)); ok('the editor is back', await a.ev(`document.querySelector('#stage').clientWidth>300&&!!state.sel`));
    await a.click(...await a.byText('Pages', '#rail button')); await a.ev(`document.querySelector('[aria-label="See all pages"]')?.click();return 1`); await a.sleep(300); ok('opens from the Pages panel', await a.ev(`!document.querySelector('#board').hidden`)); await a.key('Escape', 'Escape', 27); ok('Escape goes back', await a.ev(`document.querySelector('#board').hidden`));
  },
  async keys() {
    await create('blank', 'keys'); await add('heading'); await a.ev(`st.addAnim({duration:1000,tracks:{opacity:[{t:0,v:'0'},{t:500,v:'1'}],scale:[{t:0,v:'1'},{t:200,v:'2'}]}});return 1`); await a.sleep(150);
    const Ctrl = (x) => a.key(x, 'Key' + x.toUpperCase(), x.toUpperCase().charCodeAt(0), 2), on = () => a.ev(`document.querySelectorAll('.kf.on').length`), tr = () => a.ev(`JSON.stringify(Object.fromEntries(Object.entries(st.activeAnim().tracks).map(([p,l])=>[p,l.map(k=>k.t)])))`);
    await Ctrl('a'); ok('Ctrl A selects every keyframe', await on() === 4, await on()); ok('and never the interface', await a.ev(`getSelection().toString()`) === ''); await a.shot('keys.png');
    await a.key('ArrowRight', 'ArrowRight', 39); ok('arrows move them by a frame', await tr() === '{"opacity":[33,533],"scale":[33,233]}', await tr());
    let k = await a.ev(`const r=document.querySelectorAll('.kf')[1].getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`); await a.drag(k[0], k[1], k[0] + 60, k[1]); const mv = JSON.parse(await tr()); ok('dragging one moves the group', mv.opacity[1] - mv.opacity[0] === 500 && mv.scale[1] - mv.scale[0] === 200 && mv.scale[0] > 33, mv);
    await Ctrl('z'); await Ctrl('a'); await Ctrl('c'); await a.ev(`(await import('./js/timeline.js')).setTime(600);return 1`); await Ctrl('v'); const ps = JSON.parse(await tr()); ok('copy and paste at the playhead', ps.opacity.length === 4 && ps.opacity[2] === 600 && await a.ev(`st.activeAnim().duration`) === 1100, ps);
    await a.key('Delete', 'Delete', 46); ok('Delete removes the selected ones', JSON.parse(await tr()).opacity.length === 2 && await a.ev(`st.root().children.length`) === 1);
    await Ctrl('a'); await Ctrl('a'); ok('again selects elements instead', await on() === 0 && await a.ev(`state.sel.length`) === 1);
    await a.ev(`(await import('./js/timeline.js')).toggleTimeline(false);const E=await import('./js/elements.js');for(const k of ['section','section']){st.select([]);st.insertSmart(E.make(k))}st.select([]);return 1`); await Ctrl('a'); ok('Ctrl A selects every section', await a.ev(`state.sel.length`) === 3);
    await a.ev(`document.querySelector('#left .search').focus();document.querySelector('#left .search').value='abc';return 1`); await Ctrl('a'); ok('text boxes still select their text', await a.ev(`const i=document.querySelector('#left .search');return i.selectionEnd-i.selectionStart`) === 3); await a.ev(`document.activeElement.blur();st.select([]);return 1`);
  },
  async motion() {
    await create('blank'); const id = await add('heading'); await a.sleep(200);
    await a.click(...await a.byText('Motion', '#right .tabs button')); await a.click(...await a.byText('New', '#right .btn')); await a.sleep(200);
    ok('New opens the timeline', await a.ev(`state.timeline.open&&!document.querySelector('#timeline').hidden`));
    await a.click(...await a.at('.rec')); ok('record switches on', await a.ev(`state.timeline.rec`));
    let n = await a.node('Heading'); await a.drag(n.x, n.y, n.x + 120, n.y - 40, 1);
    let tr = await a.ev(`st.activeAnim().tracks`); ok('moving while recording sets a keyframe', tr.translate?.length === 1 && tr.translate[0].t === 0, tr);
    const rl = await a.ev(`const r=document.querySelector('.tl-ruler').getBoundingClientRect(),e=document.querySelector('.tl-end').getBoundingClientRect();return [r.left,r.top+10,e.left]`);
    await a.click(rl[2], rl[1]); ok('ruler moves the playhead to the end', near(await a.ev(`state.timeline.time`), 1000, 20), await a.ev(`state.timeline.time`));
    n = await a.node('Heading'); await a.drag(n.x, n.y, n.x - 120, n.y + 40, 1); await a.ev(`st.setStyle('opacity','0.5')`);
    tr = await a.ev(`st.activeAnim().tracks`); ok('second keyframe lands at the playhead', tr.translate.length === 2 && tr.translate[1].t > 980, tr); ok('styles record too', tr.opacity?.length === 1);
    ok('recording leaves the base style alone', await a.ev(`!st.primary().styles.desktop.opacity&&!st.primary().styles.desktop.translate`));
    const mid = await a.ev(`const T=await import('./js/timeline.js');T.setTime(500);return cv.computed(st.primary().id,'translate')`); ok('scrubbing shows in-between frames', !/^0px|none/.test(mid) && mid !== tr.translate[0].v, mid);
    await a.ev(`document.activeElement.blur()`); await a.key('.', 'Period', 190); ok('frame stepping', near(await a.ev(`state.timeline.time`), 533, 2), await a.ev(`state.timeline.time`));
    await a.key(' ', 'Space', 32); ok('space plays', await a.ev(`state.timeline.playing`)); await a.sleep(900); ok('playback stops at the end', !await a.ev(`state.timeline.playing`));
    const kf = await a.at('.kf'); await a.click(...kf); await a.sleep(100); await a.shot('timeline.png');
    await a.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: kf[0], y: kf[1], button: 'right', clickCount: 1 }); await a.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: kf[0], y: kf[1], button: 'right', clickCount: 1 }); await a.sleep(150);
    const sp = await a.byText('Spring', '.menu button'); ok('keyframe menu offers easings', !!sp); if (sp) { await a.click(...sp); ok('easing applies', await a.ev(`st.activeAnim().tracks.translate[0].e`) === 'spring', await a.ev(`st.activeAnim().tracks`)); }
    await a.drag(kf[0], kf[1], kf[0] + 100, kf[1]); ok('keyframes drag along the lane', await a.ev(`st.activeAnim().tracks.translate[0].t`) > 100);
    await a.click(...await a.at('#timeline button[title="Close timeline"]')); ok('closing the timeline restores the design', await a.ev(`cv.computed(${J(id)},'translate')`) === 'none');
    await a.ev(`st.setFx('reveal',{type:'flip',duration:800});st.setFx('text',{effect:'rise',by:'chars',stagger:20,duration:500});cv.playOnce(${J(id)},'text')`); await a.sleep(100);
    ok('text effect splits letters', await a.ev(`cv.elOf(${J(id)}).querySelectorAll('span').length`) > 10); await a.sleep(1800); ok('and puts the text back', await a.ev(`cv.elOf(${J(id)}).innerHTML`) === 'Write a headline', await a.ev(`cv.elOf(${J(id)}).innerHTML`));
    await a.ev(`const C=await import('./js/code.js');C.openCode('css','element')`); await a.sleep(700); await a.click(...await a.at('.cm-content')); await a.type('&:hover { color: rgb(1, 2, 3); }\nborder-top: 7px solid red;'); await a.sleep(300);
    ok('element CSS applies live', await a.ev(`cv.computed(${J(id)},'border-top-width')`) === '7px', await a.ev(`st.byId(${J(id)}).css`));
    await a.ev(`st.setStyle('letter-spacing','3px');const C=await import('./js/code.js');C.openCode('html','page')`); await a.sleep(300); await a.shot('code.png');
    await a.click(...await a.at('.cm-content')); await a.key('a', 'KeyA', 65, 2);
    await a.type('<section class="section"><h2 class="heading extra" title="tip">Changed</h2><div class="cards"><p style="color:red;padding:4px 8px">New <b>bold</b></p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="y"></div></section>'); await a.sleep(150); await a.click(...await a.at('.apply')); await a.sleep(300);
    const doc = await a.ev(`st.root().children`); const hh = doc[0].children[0];
    ok('HTML edits keep styles and effects', hh.id === id && hh.styles.desktop['letter-spacing'] === '3px' && hh.fx.text && hh.html === 'Changed' && hh.classes[0] === 'extra' && hh.attrs.title === 'tip', hh);
    ok('new markup becomes elements', doc[0].children[1].type === 'box' && doc[0].children[1].children.map((c) => c.type).join() === 'text,image' && doc[0].children[1].children[0].styles.desktop['padding-left'] === '8px', doc[0].children[1]);
    await a.key('Escape', 'Escape', 27); await a.ev(`const C=await import('./js/code.js');C.openCode('css','output')`); await a.sleep(300); ok('output shows the generated files', (await a.ev(`document.querySelector('.cm-content').textContent`)).includes('DOCTYPE'));
    await a.ev(`const C=await import('./js/code.js');C.closeCode()`);
    for (const k of ['sh-mesh', 'sh-aurora', 'sh-liquid', 'sh-waves', 'sh-grid', 'sh-stars', 'sh-halftone', 'sh-ripple', 'particles', 'draw', 'morph', 'pin', 'horizontal', 'stackcards']) { await a.ev(`state.sel=[];st.root().children=[]`); const x = await add(k); if (['draw', 'morph'].includes(k)) await a.ev(`cv.playOnce(${J(x)},'${k}')`); await a.sleep(420); if (/sh-|part/.test(k)) await a.shot(`${k}.png`); }
  },

  async output() {
    const src = join(T, 'src'); mkdirSync(join(src, 'textures'), { recursive: true });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    writeFileSync(join(src, 'textures/skin.png'), png); for (const i of [1, 2, 10]) writeFileSync(join(src, `frame${i}.png`), png);
    writeFileSync(join(src, 'crate.mtl'), 'newmtl m\nKd 1 1 1\nmap_Kd C:\\art\\skin.png\n');
    const V = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], F = [[1, 4, 3, 2], [5, 6, 7, 8], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8]];
    writeFileSync(join(src, 'crate.obj'), `mtllib crate.mtl\n${V.map((v) => `v ${v.join(' ')}`).join('\n')}\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nusemtl m\n${F.map((f) => `f ${f.map((x, i) => `${x}/${i + 1}`).join(' ')}`).join('\n')}\n`);
    writeFileSync(join(src, 'cube.fbx'), `; FBX 7.3.0 project file\nFBXHeaderExtension:  {\n\tFBXHeaderVersion: 1003\n\tFBXVersion: 7300\n}\nObjects:  {\n\tGeometry: 100, "Geometry::", "Mesh" {\n\t\tVertices: *24 {\n\t\t\ta: ${V.flat().join(',')}\n\t\t}\n\t\tPolygonVertexIndex: *24 {\n\t\t\ta: ${F.map((f) => f.map((x, i) => (i === 3 ? -x : x - 1)).join(',')).join(',')}\n\t\t}\n\t\tGeometryVersion: 124\n\t}\n\tModel: 200, "Model::Cube", "Mesh" {\n\t\tVersion: 232\n\t}\n}\nConnections:  {\n\tC: "OO",200,0\n\tC: "OO",100,200\n}\n`);
    await create('launch', 'My Site!');
    const files = ['crate.obj', 'cube.fbx', 'frame10.png', 'frame2.png', 'frame1.png'].map((f) => join(src, f));
    const im = await a.ev(`const r=await host.call('assets.importPaths',{paths:${J(files)}});state.assets=r.assets;return r`);
    ok('frames import in number order', im.added.filter((x) => x.includes('frame')).join() === 'assets/images/frame1.png,assets/images/frame2.png,assets/images/frame10.png', im.added);
    ok('OBJ brings its material and texture', ['crate.mtl', 'skin.png'].every((f) => im.assets.some((x) => x.path === `assets/models/crate/${f}`)), im.assets.map((x) => x.path));
    await a.ev(`window.ready=[];cv.canvas.doc.addEventListener('model-ready',e=>ready.push(e.target.dataset.w));cv.canvas.doc.addEventListener('model-error',e=>ready.push('ERR '+e.detail))`);
    await a.ev(`const L=await import('./js/left.js');st.select([]);for(const p of ['assets/models/crate/crate.obj','assets/models/cube/cube.fbx']){const n=L.nodeFor(p);n.styles.desktop.height='300px';st.insertSmart(n)}`); await a.sleep(1500);
    const rd = await a.ev(`ready`); ok('OBJ and FBX both load in the canvas', rd.length >= 2 && !rd.some((x) => x.startsWith('ERR')), rd);
    await a.ev(`const E=await import('./js/elements.js');st.select([]);const f=E.make('frames');f.fx.frames.images=['assets/images/frame1.png','assets/images/frame2.png','assets/images/frame10.png'];st.insertSmart(f);for(const k of ['counter','draw','morph','marquee','slider','tabs','accordion','modal','tilt','compare','form','sh-liquid','particles','stackcards','trail','progress']){st.select([]);st.insertSmart(E.make(k))}
      st.select([]);const h=st.insertSmart(E.make('heading'));h.name='Anim';h.js="el.dataset.ran='yes';";st.addAnim({trigger:'view',name:'Drop',duration:400,tracks:{opacity:[{t:0,v:'0'},{t:400,v:'1'}],translate:[{t:0,v:'0px -50px'},{t:400,v:'0px 0px'}]}});
      state.project.js="window.siteJs=1;";state.project.css='.nothing{color:red}';st.commit(()=>M.newPage(state.project,'About'));const b=M.find(st.root(),st.root().children[0].id);b.children[0].attrs.href='page:'+state.project.pages[1].id;state.project.url='https://example.com';`);
    const run = (zip) => a.ev(`const X=await import('./js/exporter.js');return await host.call('export.run',{...X.buildSite(),dir:${J(join(T, 'out'))},name:'my-site',zip:${zip}})`);
    const r = await run(true), out = join(T, 'out/my-site'); console.log(`     ${r.count} files, ${Math.round(r.bytes / 1024)} KB`);
    for (const f of ['index.html', 'about.html', 'css/base.css', 'css/effects.css', 'css/custom.css', 'css/pages/home.css', 'js/webby.js', 'js/main.js', 'js/pages/home.js', 'js/vendor/anime.min.js', 'js/vendor/webby-3d.js', 'js/vendor/lenis.min.js', 'assets/models/crate/skin.png', 'assets/models/cube/cube.fbx', 'assets/images/frame10.png', 'sitemap.xml', 'robots.txt']) ok(`export has ${f}`, existsSync(join(out, f)));
    ok('unused library left out', !existsSync(join(out, 'js/vendor/lottie.min.js'))); ok('zip made', existsSync(r.zip) && statSync(r.zip).size > 1000);
    const html = readFileSync(join(out, 'index.html'), 'utf8'), all = html + readFileSync(join(out, 'css/pages/home.css'), 'utf8'); ok('nothing editor-only leaks out', !/data-w=|webby\.example|undefined|NaN|\[object/.test(all), /.{40}(data-w=|webby\.example|undefined|NaN|\[object).{30}/.exec(all)?.[0]);
    writeFileSync(join(out, 'mine.txt'), 'keep'); await a.ev(`st.commit(()=>{state.project.pages.pop();state.project.js=''})`); await run(false);
    ok('re-export removes what it no longer needs', !existsSync(join(out, 'about.html')) && !existsSync(join(out, 'js/main.js'))); ok('but keeps files you added', existsSync(join(out, 'mine.txt')));
    let esc = 'allowed'; try { await a.ev(`return await host.call('export.run',{files:[{path:'../../escape.txt',text:'x'}],runtime:[],assets:[],dir:${J(join(T, 'out'))},name:'my-site',zip:false})`); } catch { esc = 'refused'; } ok('paths outside the folder are refused', esc === 'refused' && !existsSync(join(T, 'escape.txt')));
    const srv = await a.ev(`return await host.call('export.serve',{path:${J(out)}})`), g = (p, h) => fetch(srv + p, { headers: h });
    ok('local server serves the export', (await (await g('')).text()) === readFileSync(join(out, 'index.html'), 'utf8')); const rg = await g('css/base.css', { Range: 'bytes=2-5' }); ok('and byte ranges', rg.status === 206 && (await rg.text()).length === 4); for (const up of ['..%2f..%2fsrc%2fcrate.obj', '..%5c..%5csrc%5ccrate.obj', '%2e%2e/%2e%2e/src/crate.obj']) { const o = await g(up); ok(`and nothing outside it (${o.status})`, o.status >= 400 && !(await o.text()).includes('mtllib')); }
    writeFileSync(join(src, 'spin.json'), J({ v: '5.7.0', fr: 30, ip: 0, op: 60, w: 100, h: 100, layers: [{ ty: 4, ip: 0, op: 60, st: 0, ks: { o: { a: 0, k: 100 }, r: { a: 1, k: [{ t: 0, s: [0], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } }, { t: 60, s: [360] }] }, p: { a: 0, k: [50, 50] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] } }, shapes: [{ ty: 'gr', it: [{ ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [50, 50] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0, 1] }, o: { a: 0, k: 100 } }, { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } }] }] }] }));
    await a.ev(`cv.canvas.win.scrollTo(0,0);st.select([]);st.setBp('desktop');const T=await import('./js/timeline.js');T.toggleTimeline(false);`); await a.sleep(300);
    const data = { items: [], files: [join(src, 'spin.json'), join(src, 'frame1.png')], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop']) await a.send('Input.dispatchDragEvent', { type, x: 640, y: 400, data }); await a.sleep(1200);
    const dr = await a.ev(`const o=[];M.walk(st.root(),n=>{if(n.fx.lottie?.src||n.attrs.src==='assets/images/frame1-2.png')o.push([n.type,cv.elOf(n.id).querySelectorAll('svg').length])});return o`); ok('files dropped from Explorer become elements', dr.length === 2, dr); ok('Lottie plays in the canvas', dr.some((d) => d[0] === 'lottie' && d[1] === 1), dr); await a.key('z', 'KeyZ', 90, 2); await a.key('z', 'KeyZ', 90, 2);
    await a.key('p', 'KeyP', 80, 2); await a.sleep(2500); ok('preview opens', await a.ev(`!!document.querySelector('#preview iframe')`)); await a.shot('preview.png'); await a.key('p', 'KeyP', 80, 2);
    await a.key('e', 'KeyE', 69, 2); await a.sleep(300); await a.shot('export.png');
    await inBrowser(out);
  },
};

async function inBrowser(dir) {
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png' }, missing = [];
  const srv = createServer((q, s) => { const p = join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')); if (!existsSync(p)) { missing.push(q.url); s.writeHead(404).end(); return; } s.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }); createReadStream(p).pipe(s); }).listen(0);
  await new Promise((r) => srv.on('listening', r)); const url = `http://localhost:${srv.address().port}/`;
  const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  const br = spawn(edge, ['--headless=new', '--remote-debugging-port=9350', '--remote-allow-origins=*', `--user-data-dir=${join(T, 'edge')}`, '--window-size=1280,800', '--no-first-run', url]);
  let tg; for (let i = 0; i < 40 && !tg; i++) { await sleep(250); try { tg = (await (await fetch('http://127.0.0.1:9350/json')).json()).find((t) => t.url.startsWith(url)); } catch { } }
  const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); let id = 0; const w = new Map(), errs = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) w.get(d.id)?.(d); else if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errs.push(d.params.args.map((x) => x.value || x.description).join(' ')); };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; w.set(i, (d) => r(d.result)); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const shot = async (f) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(T, f), Buffer.from(r.data, 'base64')); };
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.reload'); await sleep(2500); for (let i = 0; i < 40 && !(await ev(`return !!window.Webby`)); i++) await sleep(250); await shot('site-top.png');
  const go = (sel) => ev(`const e=document.querySelector('${sel}');Webby.lenis?.stop();scrollTo({top:e.getBoundingClientRect().top+scrollY-200,behavior:'instant'});await new Promise(r=>setTimeout(r,900))`);
  ok('site: smooth scroll runs', await ev(`return !!Webby.lenis`)); ok('site: shader background runs', await ev(`return !!document.querySelector('.hero > canvas.w-fill')`));
  ok('site: headline split and revealed', await ev(`const h=document.querySelector('h1');return h.classList.contains('is-revealed')&&h.querySelectorAll('span').length>10`));
  await ev(`const s=document.querySelector('.turntable');Webby.lenis.stop();scrollTo({top:s.offsetTop+s.offsetHeight*.3,behavior:'instant'});await new Promise(r=>setTimeout(r,900))`); await shot('site-scene.png'); ok('site: pinned scene sticks', await ev(`return Math.abs(document.querySelector('.turntable .w-pin').getBoundingClientRect().top)<2`));
  await go('.anim, [data-view-anim]'); await sleep(500); ok('site: keyframes play when seen', await ev(`const e=document.querySelector('[data-view-anim]');return e.classList.contains('is-in')&&getComputedStyle(e).opacity==='1'`)); ok('site: element code ran', await ev(`return document.querySelector('[data-view-anim]').dataset.ran==='yes'`));
  await go('[data-marquee]'); ok('site: marquee loops', await ev(`return document.querySelectorAll('[data-clone]').length>0`));
  ok('site: tabs switch', await ev(`const t=document.querySelector('[data-tabs]');t.querySelectorAll('[role=tab]')[1].click();return t.children[2].hidden===false&&t.children[1].hidden===true`));
  ok('site: slider has controls', await ev(`return document.querySelectorAll('[data-slider] .w-arrow').length===2`));
  ok('site: pop-up opens and closes', await ev(`const b=[...document.querySelectorAll('[data-actions]')].find(x=>x.textContent==='Open pop-up'),m=document.querySelector('.pop-up');b.click();const o=getComputedStyle(m).display;m.querySelector('[data-actions]').click();await new Promise(r=>setTimeout(r,400));return o==='grid'&&getComputedStyle(m).display==='none'`));
  await go('[data-counter]'); await sleep(1700); ok('site: counter ends on its number', await ev(`return document.querySelector('[data-counter]').textContent`) === '1,250+', await ev(`return document.querySelector('[data-counter]').textContent`));
  await go('[data-w3d*=crate]'); await sleep(600); ok('site: imported models load', await ev(`return document.querySelectorAll('[data-w3d*=assets].is-loaded').length`) === 2); await shot('site-models.png');
  await go('[data-frames]'); ok('site: frame animation advances', await ev(`const g=()=>[...document.querySelectorAll('[data-frames] img')].findIndex(i=>i.classList.contains('is-on'));const s=new Set();for(let i=0;i<14;i++){s.add(g());await new Promise(r=>setTimeout(r,40))}return s.size`) > 1);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await ev(`scrollTo({top:0,behavior:'instant'});await new Promise(r=>setTimeout(r,600))`); await shot('site-phone.png'); ok('site: no sideways overflow on a phone', await ev(`return document.documentElement.scrollWidth<=390`), await ev(`return document.documentElement.scrollWidth`));
  ok('site: phone menu opens', await ev(`document.querySelector('.menu-button').click();return getComputedStyle(document.querySelector('.menu')).display==='flex'`));
  ok('site: no missing files', missing.filter((m) => !/favicon/.test(m)).length === 0, missing); ok('site: no script errors', errs.length === 0, errs);
  ws.close(); br.kill(); srv.close(); srv.closeAllConnections();
}

try { await suites[suite](); } catch (e) { bad++; console.log('FAIL (stopped)', e.stack); await a.shot('stopped.png').catch(() => {}); }
ok('app: no script errors', a.errors.length === 0, [...new Set(a.errors)].slice(0, 5));
await a.close();
console.log(bad ? `${bad} failed` : 'all passed', `(${suite})`); process.exit(bad ? 1 : 0);
