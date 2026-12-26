// node tools/test/tabs.mjs [temp folder]   several projects open at once
import { launch, clean, sleep } from './driver.mjs';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const T = resolve(process.argv[2] || join(tmpdir(), 'webby-tabs')), J = JSON.stringify;
clean(T); mkdirSync(T, { recursive: true });
let good = 0, bad = 0;
const ok = (name, cond, got) => { cond ? good++ : bad++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || got === undefined ? '' : `  -> ${J(got)?.slice(0, 600)}`}`); };
process.env.WEBBY_PROJECTS_DIR = join(T, 'projects'); const at = (n) => join(T, 'projects', n), disk = (n) => readFileSync(join(at(n), readdirSync(at(n)).find((f) => /.\.webby$/.test(f))), 'utf8');
let a = await launch(T, { port: 9395, exe: process.env.WEBBY_EXE });
const click = async (t, scope) => { let p; for (let i = 0; i < 25 && !p; i++) { p = await a.byText(t, scope); if (!p) await sleep(120); } if (!p) throw new Error(`No button ${t}`); await a.click(...p); await sleep(350); };
const names = () => a.ev(`return [...document.querySelectorAll('.ptab')].map(x=>x.querySelector('button').textContent+(x.classList.contains('on')?'*':'')).join()`), wait = async (c) => { for (let i = 0; i < 40; i++) { if (await a.ev(c)) return true; await sleep(120); } return false; };
const make = async (name) => { await a.ev(`document.querySelector('#start').hidden||0;return 1`); await click('Blank', '#start .tpl strong'); await a.ev(`document.querySelector('.dialog input').value=${J(name)};return 1`); await click('Create', '.dialog footer button'); await wait(`return state.project?.name===${J(name)}`); await sleep(300); };
const heading = (t) => a.ev(`const r=st.root();st.select([]);const n=st.insertSmart(M.N('heading',${J(t)},'font-size:40px',{html:${J(t)}}));return n.id`);
const pic = async (project, w) => { mkdirSync(join(T, `in${w}`), { recursive: true }); const f = join(T, `in${w}`, 'same.svg'); writeFileSync(f, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}"><rect width="${w}" height="${w}"/></svg>`); return a.ev(`const r=await host.call('assets.importPaths',{paths:[${J(f)}]});state.assets=r.assets;st.select([]);st.insertSmart(M.N('image','Pic','',{attrs:{src:r.added[0],alt:'x'}}));return r.added[0]`); };
const shown = () => a.ev(`const i=[...cv.canvas.doc.images];await Promise.all(i.map(x=>x.decode().catch(()=>0)));return i.map(x=>x.naturalWidth)`);
try {
  ok('no tabs with nothing open', await a.ev(`return document.querySelector('#tabs').hidden`));
  await make('Alpha'); await heading('Alpha words'); await pic('Alpha', 50); await sleep(300); ok('an open project gets a tab', await names() === 'Alpha*', await names());
  await a.click(...await a.at('#tabs > button:last-child')); await sleep(400); ok('+ goes to the start screen and keeps the tab', await a.ev(`return !document.querySelector('#start').hidden`) && await names() === 'Alpha', await names());
  await make('Beta'); await heading('Beta words'); await pic('Beta', 90); await sleep(400); ok('a second project opens next to it', await names() === 'Alpha,Beta*', await names()); await a.shot('tabs.png');
  ok('same-named pictures don’t get mixed up', (await shown()).join() === '90', await shown());
  await click('Alpha', '.ptab button'); ok('clicking a tab switches', await a.ev(`return state.project.name`) === 'Alpha' && await names() === 'Alpha*,Beta', await names()); ok('with its own picture', (await shown()).join() === '50', await shown());
  await a.key('z', 'KeyZ', 90, 2); await sleep(200); ok('undo still knows this project', !(await shown()).length && /Alpha words/.test(await a.ev(`return JSON.stringify(state.project)`))); await a.key('y', 'KeyY', 89, 2);
  await a.key('Tab', 'Tab', 9, 2); await wait(`return state.project.name==='Beta'`); ok('Ctrl Tab goes to the next one', await a.ev(`return state.project.name`) === 'Beta');

  await a.ev(`st.commit(()=>{state.project.lang='beta-late'});document.querySelector('.ptab button').click();return 1`); await wait(`return state.project.name==='Alpha'`); await sleep(400);
  ok('unsaved work is saved to its own project', J(JSON.parse(disk('Beta')).lang) === '"beta-late"' && !disk('Alpha').includes('beta-late') && disk('Alpha').includes('Alpha words'));
  await a.ev(`st.commit(()=>{state.project.lang='alpha-late'});const p=st.saveNow();host.call('project.open',{path:${J(at('Beta'))}});await p;await host.call('project.open',{path:${J(at('Alpha'))}});return 1`); ok('a slow save can’t land in another project', disk('Alpha').includes('alpha-late') && !disk('Beta').includes('alpha-late'));
  const no = async (c) => { try { await a.ev(c); return false; } catch { return true; } }; mkdirSync(join(T, 'elsewhere')); ok('saving anywhere else is refused', await no(`await host.call('project.save',{json:'{}',path:${J(join(T, 'elsewhere'))}})`) && !readdirSync(join(T, 'elsewhere')).some((f) => /.\.webby$/.test(f))); ok('so is copying files from anywhere else', await no(`await host.call('assets.bring',{from:'C:/Windows',files:['win.ini']})`));

  await a.ev(`st.commit(()=>{st.page().css='.big{letter-spacing:3px}';const n=st.root().children.at(-1);(function f(x){if(x.name==='Pic')x.classes=['big'];(x.children||[]).forEach(f)})(st.root())});let id;M.walk(st.root(),n=>{if(n.name==='Pic')id=n.id});st.select(id);st.copy();return 1`);
  await click('Beta', '.ptab button'); await a.ev(`st.select([]);document.querySelector('#stage').focus?.();return 1`); await a.key('v', 'KeyV', 86, 2); await sleep(600);
  const w = await shown(); ok('pasting into another project brings the picture', w.sort().join() === '50,90', w); ok('and its styles', await a.ev(`return /letter-spacing/.test(state.project.css)`));
  writeFileSync(join(at('Alpha'), 'assets', 'images', 'same.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="70" height="70"/>');
  const again = await a.ev(`const m=async()=>Object.values((await host.call('assets.bring',{from:${J(at('Alpha'))},files:['assets/images/same.svg']})).map)[0];return [await m(),await m()]`); ok('a changed picture gets its own copy, once', again[0] === again[1] && /alpha-2\//.test(again[0]) && disk('Beta') && readFileSync(join(at('Beta'), again[0]), 'utf8').includes('70'), again);
  writeFileSync(join(T, 'late.bin.png'), Buffer.alloc(3e7)); await a.ev(`const T=await import('./js/tabs.js');host.call('assets.importPaths',{paths:[${J(join(T, 'late.bin.png'))}]}).then(r=>{window.late=state.project.name}).catch(e=>{window.late=state.project.name+' '+e.message});await T.goTab(T.openTabs()[0]);return 1`); const late = await a.ev(`return [window.late,state.project.name]`); ok('switching waits for files still being added', late[0]?.startsWith('Beta') && late[1] === 'Alpha', late); await click('Beta', '.ptab button');
  await a.click(...await a.at('#tabs > button:first-child')); await sleep(400); await click('Alpha', '.ptab button'); ok('tabs work from the start screen', await a.ev(`return state.project.name==='Alpha'&&document.querySelector('#start').hidden`));
  await a.ev(`document.querySelector('.brand').click();return 1`); await sleep(200); await click('Back to start', '.menu button'); await a.ev(`[...document.querySelectorAll('.rec-row .grow')].find(x=>x.textContent.startsWith('Beta')).click();return 1`); await wait(`return state.project?.name==='Beta'`); ok('opening an open project goes to its tab', await names() === 'Alpha,Beta*', await names());
  await a.key('w', 'KeyW', 87, 2); await wait(`return state.project?.name==='Alpha'`); ok('Ctrl W closes the tab and shows the next', await names() === 'Alpha*', await names()); ok('closing keeps the project', disk('Beta').includes('Beta words'));
  await make2(); await sleep(300); ok('nothing went wrong', !a.errors.length, a.errors); await a.close();

  renameSync(at('Gone'), at('Moved')); a = await launch(T, { port: 9396, exe: process.env.WEBBY_EXE }); ok('tabs are still there next time', await names() === 'Alpha,Gone', await names()); await click('Gone', '.ptab button'); await sleep(300); ok('a project that moved away is explained and its tab removed', await names() === 'Alpha' && await a.ev(`return !!document.querySelector('.toast')`), await names());
  await click('Alpha', '.ptab button'); ok('and the others open', await a.ev(`return state.project?.name`) === 'Alpha'); await a.click(...await a.at('.ptab.on > button:last-child')); await sleep(400); ok('closing the last tab goes back to the start', await a.ev(`return !document.querySelector('#start').hidden&&document.querySelector('#tabs').hidden`));
} catch (e) { bad++; console.log('FAIL', e.message.slice(0, 600)); try { await a.shot('error.png'); } catch { } }
async function make2() { await a.click(...await a.at('#tabs > button:last-child')); await sleep(400); await make('Gone'); }
console.log(`${good} passed, ${bad} failed`); await a.close(); process.exit(bad ? 1 : 0);
