// node tools/test/groups.mjs [temp folder]   moving steps about inside, out of and between groups
import { launch, clean, sleep } from './driver.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const T = resolve(process.argv[2] || join(tmpdir(), 'webby-groups')), J = JSON.stringify;
clean(T); mkdirSync(T, { recursive: true }); let good = 0, bad = 0;
const ok = (name, cond, got) => { cond ? good++ : bad++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || got === undefined ? '' : `  -> ${J(got)?.slice(0, 900)}`}`); };
process.env.WEBBY_PROJECTS_DIR = join(T, 'projects'); const a = await launch(T, { port: 9451, exe: process.env.WEBBY_EXE });
// what's in each group, and whether its box goes right round exactly those
const LOOK = `const g=st.page().logic,box=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]},out={};for(const x of g.groups){const f=box(document.querySelector('.lg-group[data-gid='+x.id+']')),inn=g.nodes.filter(n=>{const c=box(document.querySelector('.lg-card[data-id='+n.id+']'));return c[0]>=f[0]&&c[1]>=f[1]&&c[2]<=f[2]&&c[3]<=f[3]}).map(n=>n.id).join('');out[x.id]=[g.nodes.filter(n=>n.g===x.id).map(n=>n.id).join(''),inn]}return out`;
const look = () => a.ev(LOOK), mouse = (type, x, y) => a.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
// drags in small moves, looking at every one. Distances are in the board's own size
const pull = async (ids, dx, dy) => {
  const [x, y, z] = await a.ev(`const L=await import('./js/logic.js');L.fitLogic();const c=document.querySelector('.lg-card[data-id=${ids[0]}]');return new Promise(r=>requestAnimationFrame(()=>{const b=c.querySelector('header strong').getBoundingClientRect();r([b.left+4,b.top+4,c.getBoundingClientRect().width/c.offsetWidth])}))`), seen = [];
  for (const [i, id] of [...ids.slice(1), ids[0]].entries()) { const p = await a.ev(`const b=document.querySelector('.lg-card[data-id=${id}] header strong').getBoundingClientRect();return [b.left+4,b.top+4]`), m = i ? 8 : 0; if (ids.length === 1) break; for (const type of ['mousePressed', 'mouseReleased']) await a.send('Input.dispatchMouseEvent', { type, x: p[0], y: p[1], button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, modifiers: m }); }
  await mouse('mousePressed', x, y); for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', x + dx * z * i / 12, y + dy * z * i / 12); seen.push(await look()); } await mouse('mouseReleased', x + dx * z, y + dy * z); await sleep(150); const end = await look(), after = await a.ev(`return Object.fromEntries(st.page().logic.nodes.map(n=>[n.id,[n.x,n.y]]))`); await a.ev('st.doUndo();return 1'); await sleep(120);
  return { seen, end, after, inn: (g) => seen.map((s) => s[g][1]) };
};
try {
  await a.ev(`const p=M.newProject('groups');M.newPage(p,'Home',[]);const N=await import('./js/logic-nodes.js'),n=(id,x,y,g)=>({id,t:'wait',x,y,p:{...N.defaults('wait')},...(g?{g}:{})});p.pages[0].logic={order:1,vars:[],groups:[{id:'g1',name:'One',color:'green'},{id:'g2',name:'Two',color:'blue'}],wires:[],nodes:[n('a',0,0,'g1'),n('b',300,0,'g1'),n('c',600,0,'g1'),n('d',0,250,'g1'),n('e',0,500,'g1'),n('f',0,750,'g1'),n('k',1500,0,'g2'),n('l',1800,300,'g2'),n('z',900,1300)]};
    const r=await host.call('project.create',{name:p.name,json:JSON.stringify(p)});document.querySelector('#start').hidden=true;document.querySelector('#app').classList.remove('away');st.load(r);cv.layout();st.emit('logic',true);return 1`); await sleep(700);
  const start = await look(); ok('each box goes round its own steps', start.g1.join() === 'abcdef,abcdef' && start.g2.join() === 'kl,kl', start);
  let r = await pull(['d', 'e', 'f'], 200, 160); ok('steps moved together stay in, and the box grows with them all the way', r.inn('g1').every((x) => x === 'abcdef') && r.end.g1.join() === 'abcdef,abcdef', [r.inn('g1'), r.end]);
  r = await pull(['f'], 20, 15); ok('nudging a step that was far off keeps it in', r.inn('g1').every((x) => x === 'abcdef') && r.end.g1[0] === 'abcdef', r.end);
  r = await pull(['f'], 0, 90); ok('and it can go a little further', r.end.g1.join() === 'abcdef,abcdef', r.end);
  r = await pull(['f'], 0, 500); ok('pulled well away, it leaves', r.end.g1.join() === 'abcde,abcde', r.end); ok('and leaves once, without going back and forth', r.inn('g1').join(' ').replace(/abcdef /g, '') === r.inn('g1').filter((x) => x === 'abcde').join(' '), r.inn('g1'));
  r = await pull(['d', 'e', 'f'], 0, 700); ok('several pulled away leave together', r.end.g1.join() === 'abc,abc', r.end); ok('never one before another', r.inn('g1').every((x) => x === 'abcdef' || x === 'abc'), r.inn('g1'));
  r = await pull(['e', 'f'], 1600, -350); ok('dropped on another group, they all join it', r.end.g1.join() === 'abcd,abcd' && r.end.g2.join() === 'efkl,efkl', r.end);
  r = await pull(['z'], 700, -1100); ok('a loose step joins the group it’s dropped on', r.end.g2[0] === 'klz', r.end); r = await pull(['z'], 60, 60); ok('and stays loose elsewhere', !/z/.test(r.end.g1[0] + r.end.g2[0]), r.end);
  r = await pull(['a', 'b', 'c', 'd', 'e', 'f'], 100, 900); ok('moving every step moves the group', r.end.g1.join() === 'abcdef,abcdef', r.end); ok('undo puts everything back', J(await look()) === J(start), await look());
  await a.shot('groups.png'); ok('no mistakes in the editor', !(a.errors || []).length, a.errors);
} catch (e) { bad++; console.log('FAIL', e.stack); await a.shot('stopped.png').catch(() => {}); } finally { await a.close(); }
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
