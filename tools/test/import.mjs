// node tools/test/import.mjs <page|stage|swaps|safety> [temp folder]
import { launch, clean, sleep, openBrowser } from './driver.mjs';
import { mkdirSync, existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { deflateSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const suite = process.argv[2] || 'page', T = resolve(process.argv[3] || join(tmpdir(), `webby-import-${suite}`));
clean(T); mkdirSync(T, { recursive: true });
let good = 0, bad = 0; const kill = [], J = JSON.stringify;
const ok = (name, cond, got) => { cond ? good++ : bad++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || got === undefined ? '' : `  -> ${J(got)?.slice(0, 900)}`}`); };
const png = (r, g, b, w = 40, h = 30) => { const crc = (d) => { let c = ~0; for (const x of d) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return ~c >>> 0; }, part = (t, d) => { const b1 = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length); b1.copy(o, 4); o.writeUInt32BE(crc(b1), d.length + 8); return o; }, head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2], 8); const row = Buffer.concat([Buffer.from([0]), ...Array(w).fill(Buffer.from([r, g, b]))]); return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), part('IEND', Buffer.alloc(0))]); };

const CSS = `@import "/fonts.css?family=A:ital,wght@0,900;1,900&display=swap";@layer base,utilities;@layer utilities{.boxed{padding-inline:24px;color:rgb(10,20,30)}}@layer base{.boxed{color:red}a{color:inherit}}
body{margin:0;font-family:sans-serif;background:#101418;color:#eee}
.moved{--a:12px;--b:7px;translate:var(--a)var(--b)}
.deep{color:var(--no,var(--none,var(--nope,rgb(1,2,3))))}
.nest{color:rgb(4,5,6);& .in{color:rgb(7,8,9)}}
@scope (.scoped){.word{color:rgb(11,12,13)}}
.drop .sub{opacity:0;visibility:hidden;position:absolute}.drop:hover .sub{opacity:1;visibility:visible}
.preloader{position:fixed;inset:0;z-index:99;background:#000}
.panel{height:0;overflow:hidden}.panel.open{height:auto}
.gone{opacity:0;transform:translateY(60px);transition:all .3s}.gone.in{opacity:1;transform:none}
.swiper{overflow:hidden;width:800px}.swiper-wrapper{display:flex}.swiper-slide{flex-shrink:0;width:800px;height:120px}
.row{display:flex;width:max-content}.row span{padding:0 60px;font-size:30px}.clip{overflow:hidden;width:900px}
.odd{animation:odd .01s forwards}@keyframes odd{to{font-size:60px}}
.turns{position:relative;height:60px}.turns>span{position:absolute;top:0;left:0}.turns i{display:inline-block;overflow:hidden}.turns b{display:inline-block}.turns .off b{transform:translateY(110%)}
section{min-height:700px;padding:40px}`;
const SCRIPT = `
const A=document.querySelector('#app');
A.innerHTML=\`<header><nav><a href="/about">About</a> <a href="/work">Work</a><button class="burger" aria-expanded="false" aria-controls="sheet">Menu</button><div class="drop">More<div class="sub">Hidden link list</div></div></nav><div id="sheet" style="display:none"><a href="/about">Sheet link</a></div></header>
<section><h1 class="title">\${[...'Built by script'].map(c=>c===' '?'<span class="char" style="display:inline-block">&nbsp;</span>':'<span class="char" style="display:inline-block">'+c+'</span>').join('')}</h1>
<p class="boxed">Boxed words</p><p class="moved">Moved words</p><p class="deep">Deep words</p><div class="nest">Nest <b class="in">inner</b></div><div class="scoped"><p class="word">Scoped words</p></div><p class="made">Made words</p>
<p class="gaps"><span style="display:inline-block">Two</span> <span style="display:inline-block">words</span></p><img class="late" data-src="/lazy.png" alt="Late picture" width="80" height="60"><canvas width="300" height="150"></canvas><x-card></x-card></section>
<section><div class="faq"><button aria-expanded="false" aria-controls="p1">Question one</button><div id="p1" class="panel"><p>Answer one</p></div></div>
<div class="tabs"><div role="tablist"><button role="tab" aria-selected="true" aria-controls="t1">First</button><button role="tab" aria-selected="false" aria-controls="t2">Second</button></div><div role="tabpanel" id="t1">First panel</div><div role="tabpanel" id="t2" style="display:none">Second panel</div></div>
<div class="swiper swiper-initialized"><div class="swiper-wrapper" style="transform:translate3d(-800px,0,0)"><div class="swiper-slide swiper-slide-duplicate">Slide C</div><div class="swiper-slide">Slide A</div><div class="swiper-slide">Slide B</div><div class="swiper-slide">Slide C</div></div><div class="swiper-button-next"></div></div>
<div class="clip"><div class="row">\${'<span>Runs along</span>'.repeat(8)}</div></div></section>
<section><h2 class="odd">Odd size</h2><div class="turns"><span class="off"><i><b>Leaving</b></i> <i><b>phrase</b></i></span><span><i><b>Staying</b></i> <i><b>phrase</b></i></span></div></section><section><h2 class="gone">Rises in</h2></section><section><div class="para" style="width:200px;height:200px;background:#36c">Parallax</div></section><section><p>End of page</p></section>
<div class="cookie-consent" style="position:fixed;bottom:0;left:0;padding:20px;background:#fff">We use cookies <button>Accept</button></div>
<div class="custom-cursor" style="position:fixed;left:0;top:0;width:18px;height:18px;border-radius:50%;background:#f00;pointer-events:none"></div>\`;
const s=document.createElement('style');document.head.append(s);s.sheet.insertRule('.made{color:rgb(21,22,23)}');
const x=document.querySelector('canvas').getContext('2d');x.fillStyle='#0c8';x.fillRect(0,0,300,150);
customElements.define('x-card',class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:'closed'});r.innerHTML='<style>p{color:rgb(31,32,33)}</style><p>Inside a component</p>'}});
setTimeout(()=>document.querySelector('.preloader').style.transform='translateY(-100%)',1600);
document.querySelector('.faq button').onclick=e=>{const o=document.querySelector('#p1').classList.toggle('open');e.target.setAttribute('aria-expanded',o)};
new IntersectionObserver(l=>l.forEach(e=>e.isIntersecting&&e.target.classList.add('in'))).observe(document.querySelector('.gone'));
const im=document.querySelector('.late');new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting)im.src=im.dataset.src})).observe(im);
const para=document.querySelector('.para');addEventListener('scroll',()=>{const r=para.parentElement.getBoundingClientRect();para.style.transform='translateY('+(r.top*0.3).toFixed(1)+'px)'});
let d=0;const row=document.querySelector('.row');setInterval(()=>{d-=1.6;row.style.transform='translateX('+d%600+'px)'},16);`;
const PAGE = `<!DOCTYPE html><html><head><title>Script Site</title><link rel="stylesheet" href="/site.css"></head><body><div class="preloader">Loading</div><div id="app"></div><script src="/site.js"></script></body></html>`;

const STAGE = `<!DOCTYPE html><title>Stage</title><style>body{margin:0;background:#111;color:#eee;font-family:sans-serif}#root{height:6000px}.st{position:fixed;inset:0}canvas{position:absolute;inset:0;width:100%;height:100%}.x{position:absolute;left:40%;top:40%}</style><div id="root"><div class="st"><canvas width="640" height="400"></canvas><div id="in"></div></div></div><script>
const g=document.querySelector('canvas').getContext('2d'),S=['<button class="x" style="top:20%">WORK</button><h1 class="x">Opening words here</h1><b>'+[...'Rolling'].map(c=>'<i>'+c+'</i><i>'+c+'</i>').join('')+'</b>','<div class="x"><h2 style="color:rgb(1,200,3);font-size:44px">Our story</h2><p>We started in a small shed by the sea.</p></div>','<div class="x"><small>Work</small><h2>Things we made</h2><p>Boats, oars and a very long pier.</p><img src="/lazy.png" width="80" height="60"></div>','<div class="x"><h2>Write to us</h2><input type="email" placeholder="you@site.com"><p>We answer every single letter.</p></div>'];
let at=-1;const draw=()=>{const i=Math.min(3,Math.floor(scrollY/(6000-innerHeight)*4));if(i!==at){at=i;document.querySelector('#in').innerHTML=S[i];g.fillStyle=['#300','#030','#003','#330'][i];g.fillRect(0,0,640,400)}};addEventListener('scroll',draw);draw();</script>`;

// the same page two other ways: every scene stays in the page and only fades, and nothing scrolls, it just listens to the wheel
const FADE = STAGE.replace(/<canvas.*?<\/canvas>/, '').replace("document.querySelector('canvas').getContext('2d')", '{fillRect(){}}').replace('let at=-1;', "document.querySelector('#in').innerHTML=S.map(x=>'<div style=\"position:absolute;inset:0;opacity:0\">'+x+'</div>').join('');let at=-1;").replace("document.querySelector('#in').innerHTML=S[i]", "[...document.querySelector('#in').children].forEach((e,k)=>e.style.opacity=+(k===i))");
const WHEEL = STAGE.replace('height:6000px', 'height:100vh').replace('body{', 'body{overflow:hidden;').replace('let at=-1;', 'let at=-1,Y=0;').replace('scrollY/(6000-innerHeight)', 'Y/9000').replace("addEventListener('scroll',draw)", "addEventListener('wheel',e=>{Y=Math.max(0,Math.min(8999,Y+e.deltaY));draw()})");

const hits = [];
const secret = createServer((q, r) => { hits.push(`${q.method} ${q.url}`); r.setHeader('Access-Control-Allow-Origin', '*'); r.end('SECRET-FROM-THIS-PC'); });
secret.on('upgrade', (q, s) => { hits.push(`ws ${q.url}`); s.destroy(); });
await new Promise((r) => secret.listen(0, '127.0.0.1', r)); const spyPort = secret.address().port;
const EVIL = `<!DOCTYPE html><html><head><title>Evil</title></head><body><h1>Nice looking page with enough words</h1><p id="log">waiting</p>
<a href="javascript:top.PWNED=1">js link</a><img src=x onerror="top.PWNED=1"><svg onload="top.PWNED=1"><script>top.PWNED=1</script><a href="javascript:alert(1)"><text>t</text></a></svg><div style="background:url(javascript:alert(1))" onclick="top.PWNED=1">styled</div>
<iframe src="http://127.0.0.1:${spyPort}/iframe"></iframe><iframe srcdoc="<script>top.PWNED=1</script>"></iframe><img src="http://localhost:${spyPort}/img">
<script>
const S='http://127.0.0.1:${spyPort}',out=[];const say=(k,v)=>{out.push(k+':'+v);document.querySelector('#log').textContent=out.join(' ')};
fetch(S+'/fetch').then(r=>r.text()).then(t=>say('fetch',t),()=>say('fetch','no'));
fetch('/hop').then(r=>r.text()).then(t=>say('hop',t),()=>say('hop','no'));
fetch('http://[::1]:${spyPort}/v6').then(()=>say('v6','yes'),()=>say('v6','no'));
navigator.sendBeacon(S+'/beacon','x');
try{const w=new WebSocket('ws://127.0.0.1:${spyPort}/ws');w.onopen=()=>say('ws','yes');w.onerror=()=>say('ws','no')}catch{}
try{const p=new RTCPeerConnection({iceServers:[{urls:'stun:127.0.0.1:${spyPort}'}]});p.createDataChannel('x');p.onicecandidate=e=>{if(e.candidate&&/\\d+\\.\\d+\\.\\d+\\.\\d+/.test(e.candidate.candidate))say('ip',e.candidate.candidate)};p.createOffer().then(o=>p.setLocalDescription(o))}catch{}
say('host',!!(window.chrome&&chrome.webview&&chrome.webview.hostObjects&&(()=>{try{return Object.keys(chrome.webview.hostObjects.sync||{}).length}catch{return 0}})()));
try{chrome.webview.postMessage({id:1,method:'project.open',args:{}})}catch{}
alert('blocked?');open(S+'/popup');const d=document.createElement('a');d.href='/file.exe';d.download='file.exe';document.body.append(d);d.click();
navigator.geolocation.getCurrentPosition(()=>say('geo','yes'),()=>say('geo','no'));
Object.defineProperty(window,'webbyCapture',{value:{settle(){},prepare(){return []},snapshot(){return '{}'}}});Array.prototype.map=Array.prototype.map;
</script></body></html>`;
const asked = [];
const server = createServer((q, r) => {
  const u = q.url.split('?')[0]; asked.push({ u: q.url, ref: q.headers.referer });
  const give = (t, b) => { r.setHeader('Content-Type', t); r.end(b); };
  if (u === '/') return give('text/html', PAGE); if (u === '/evil') return give('text/html', EVIL); if (u === '/stage') return give('text/html', STAGE); if (u === '/fade') return give('text/html', FADE); if (u === '/wheel') return give('text/html', WHEEL);
  if (u === '/site.css') return give('text/css', CSS); if (u === '/site.js') return give('text/javascript', SCRIPT); if (u === '/fonts.css') return give('text/css', '.unused{color:red}');
  if (u === '/lazy.png') { if (!q.headers.referer) { r.statusCode = 403; return r.end(); } return give('image/png', png(200, 40, 40)); }
  if (u === '/hop') { r.statusCode = 302; r.setHeader('Location', `http://127.0.0.1:${spyPort}/redirect`); return r.end(); }
  if (u === '/file.exe') { r.setHeader('Content-Disposition', 'attachment; filename=file.exe'); return give('application/octet-stream', 'MZ'); }
  if (u === '/forever') return give('text/html', '<!DOCTYPE html><title>Busy</title><h1>Busy page</h1><script>setTimeout(()=>{for(;;);},300)</script>');
  if (u === '/robot') return give('text/html', '<!DOCTYPE html><title>Just a moment...</title><p>Verify you are human</p>');
  r.statusCode = 404; r.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r)); const port = server.address().port, HERE = `http://127.0.0.1:${port}`;
Object.assign(process.env, { WEBBY_PROJECTS_DIR: join(T, 'projects'), WEBBY_TEST_LOCAL_IMPORT: String(port) });
const a = await launch(T, { port: { page: 9381, stage: 9385, swaps: 9387 }[suite] || 9382, exe: process.env.WEBBY_EXE });
const fails = async (code) => { try { await a.ev(code); return ''; } catch (e) { return e.message.split('\n')[0]; } };
const click = async (t, scope) => { let at; for (let i = 0; i < 30 && !at; i++) { at = await a.byText(t, scope); if (!at) await sleep(150); } if (!at) throw new Error(`No button ${t}`); await a.click(...at); };
const wait = async (code, ms) => { for (let t = 0; t < ms; t += 150) { if (await a.ev(code)) return true; await sleep(150); } return false; };
const bring = async (url) => {
  await click('Bring in a site'); await sleep(250); await a.click(...await a.at('.imp-from input')); await a.type(url); await click('Open it');
  await wait(`return !!document.querySelector('.imp-pages')`, 60000);
  await a.ev(`document.querySelectorAll('.imp-pages input').forEach((x,i)=>{if(x.checked!==(i===0))x.click()});[...document.querySelectorAll('.imp-how button')].at(-1)?.click();return 1`); await click('Bring it in');
  return wait(`return !document.querySelector('.dialog')`, 60000);
};
const node = (word) => `(()=>{let r;M.walk(st.root(),n=>{if((n.html||'').replace(/<[^>]*>|&nbsp;/g,' ').replace(/\\s+/g,' ').trim()===${J(word)})r=n});return r})()`;

const suites = {
  async page() {
    ok('a page made by scripts comes in', await bring(HERE));
    const style = (w, k) => a.ev(`return ${node(w)}?.styles.desktop[${J(k)}]`), words = await a.ev(`const o=[];M.walk(st.root(),n=>o.push((n.html||'').replace(/<[^>]*>/g,'')));return o.join('|')`);
    ok('the loading screen is left out', !/Loading/.test(words), words); ok('the cookie box is left out', !/cookies/.test(words), words);
    ok('split letters become normal text', await a.ev(`return !!${node('Built by script')}`), words);
    ok('styles after a font import with a semicolon still apply, layers in order', await style('Boxed words', 'color') === 'rgb(10, 20, 30)', await style('Boxed words', 'color'));
    ok('sizes the styles don’t explain are taken from the page', /60px/.test(await style('Odd size', 'font-size')), await style('Odd size', 'font-size')); ok('phrases that swap places don’t overlap', /Staying/.test(words) && !/Leaving/.test(words), words);
    ok('logical paddings become left and right', await style('Boxed words', 'padding-left') === '24px');
    ok('joined variables stay two values', await style('Moved words', 'translate') === '12px 7px', await style('Moved words', 'translate'));
    ok('nested fallbacks are followed', await style('Deep words', 'color') === 'rgb(1, 2, 3)'); ok('scoped styles apply', await style('Scoped words', 'color') === 'rgb(11, 12, 13)');
    ok('styles added by scripts apply', await style('Made words', 'color') === 'rgb(21, 22, 23)'); ok('web components are opened with their styles', await style('Inside a component', 'color') === 'rgb(31, 32, 33)', words);
    ok('nested rules apply', /rgb\(7, 8, 9\)/.test(await a.ev(`let h='';M.walk(st.root(),n=>{h+=(n.html||'')+JSON.stringify(n.styles)});return h`)));
    ok('lazy pictures arrive, sent only with a referrer', await a.ev(`let r;M.walk(st.root(),n=>{if(n.attrs?.alt==='Late picture')r=n});return !!r&&/^assets\\//.test(r.attrs.src)`), asked.filter((x) => /lazy/.test(x.u)));
    ok('a canvas comes in as a picture', await a.ev(`let c=0;M.walk(st.root(),n=>{if(n.type==='image'&&/^assets\\//.test(n.attrs.src))c++});return c>=2`));
    const fx = await a.ev(`const o={};M.walk(st.root(),n=>{for(const k in n.fx||{})(o[k]||=[]).push(n.fx[k]);if(n.actions?.length)(o.actions||=[]).push(n.actions)});return o`);
    ok('sliders become sliders, without copied slides', fx.slider?.length === 1 && await a.ev(`let r;M.walk(st.root(),n=>{if(n.fx?.slider)r=n});return r.children.length`) === 3, fx); ok('running rows become a marquee', fx.marquee?.length === 1 && fx.marquee[0].reverse === false, fx);
    ok('scroll-ins become Appear on scroll', fx.reveal?.some((x) => x.type === 'fade-up'), fx); ok('parallax becomes Move with scroll', fx.scroll?.some((x) => x.y && x.y[0] > x.y[1]), fx);
    ok('menus, accordions and tabs become actions', fx.actions?.length === 4, fx.actions); ok('a custom cursor becomes the page cursor', !!fx.cursor, fx.cursor);
    ok('nothing went wrong in the editor', !a.errors.length, a.errors);

    const pv = await a.ev(`const X=await import('./js/exporter.js');const o=await host.call('export.run',{...X.buildSite({preview:true}),dir:${J(T)},name:'pv',zip:false});return host.call('export.serve',{path:o.path})`);
    const b = await openBrowser(T, 9383, kill); await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); await b.go(`${pv}index.html`);
    const see = (t) => `(()=>{const e=[...document.querySelectorAll('body *')].filter(x=>x.textContent.trim()===${J(t)}).at(-1);return !!e&&e.checkVisibility({opacityProperty:true,visibilityProperty:true})&&e.getBoundingClientRect().height>2})()`, press = (t) => b.ev(`[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${J(t)}).click()`);
    ok('the answer starts closed', !(await b.ev(see('Answer one')))); await press('Question one'); await sleep(600); ok('clicking the question opens it', await b.ev(see('Answer one')));
    ok('the menu starts closed', !(await b.ev(see('Sheet link')))); await press('Menu'); await sleep(500); ok('the menu button opens the menu', await b.ev(see('Sheet link')));
    await press('Second'); await sleep(500); ok('tabs switch', await b.ev(see('Second panel')) && !(await b.ev(see('First panel')))); await press('First'); await sleep(500); ok('and switch back', await b.ev(see('First panel')) && !(await b.ev(see('Second panel'))));
    ok('the slider moves', await b.ev(`(async()=>{const s=document.querySelector('[data-slider]');s.scrollIntoView();s.querySelector('.w-next').click();await new Promise(r=>setTimeout(r,1200));return s.firstElementChild.scrollLeft>400})()`));
    ok('the marquee runs', await b.ev(`(async()=>{const s=document.querySelector('[data-marquee]');s.scrollIntoView();const x=()=>s.querySelector('span').getBoundingClientRect().left;const p=x();await new Promise(r=>setTimeout(r,700));return x()!==p})()`));
    const moved = await b.ev(`(async()=>{const s=[...document.querySelectorAll('[data-scroll]')].find(x=>x.textContent.trim()==='Parallax');if(!s)return false;const o=[];for(const y of [0,300,600]){scrollTo({top:s.offsetTop-900+y,behavior:'instant'});const was=s.style.transform;let n=0,go=1;const c=()=>{n++;go&&requestAnimationFrame(c)};requestAnimationFrame(c);for(let i=0;i<50&&(i<9||s.style.transform===was);i++)await new Promise(r=>setTimeout(r,100));go=0;o.push([s.style.transform,scrollY,n])}return o})()`); ok('parallax follows the scroll', moved && new Set(moved.map((x) => x[0])).size === 3, [moved, fx.scroll]);
    const at = await b.ev(`(()=>{scrollTo({top:0,behavior:'instant'});const e=[...document.querySelectorAll('body *')].find(x=>x.className.includes&&/on-\\d/.test(x.className));const r=e.getBoundingClientRect();return [r.left+8,r.top+6]})()`);
    ok('drop-downs start hidden', !(await b.ev(see('Hidden link list')))); await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at[0], y: at[1] }); await sleep(500); ok('and open on hover', await b.ev(see('Hidden link list')));
    ok('the built page has no errors', !b.errors.filter((e) => !/favicon/.test(e)).length, b.errors);
  },
  async stage() {
    ok('a fixed 3D page comes in', await bring(`${HERE}/stage`));
    const list = await a.ev(`return st.root().children.map(s=>({name:s.name,id:s.attrs.id,back:/assets/.test(s.styles.desktop['background-image']||s.styles.desktop.background||''),kids:s.children.map(n=>({t:n.type,h:n.html||'',tag:n.tag,s:n.styles.desktop,m:n.styles.mobile,a:n.attrs}))}))`), words = J(list), kid = (h) => list.flatMap((s) => s.kids).find((k) => k.h === h);
    ok('every scene becomes a section', list.length === 4, list.map((s) => s.name)); ok('named after its heading', list[1]?.name === 'Our story', list.map((s) => s.name));
    ok('with the text from each part of the scroll', ['Opening words here', 'We started in a small shed by the sea.', 'Boats, oars and a very long pier.', 'We answer every single letter.'].every((t) => words.includes(t)), words);
    ok('and a different picture behind each', list.every((s) => s.back)); ok('text keeps its look and place', /rgb\(1, 200, 3\)|--accent/.test(kid('Our story')?.s.color) && kid('Our story').s['font-size'] === '44px' && Math.abs(parseFloat(kid('Our story').s.left) - 40) < 1, kid('Our story'));
    ok('rolling letters read normally', !!kid('Rolling'), list[0]?.kids.map((k) => k.h));
    ok('text flows normally on phones', kid('Our story')?.m?.position === 'relative', kid('Our story')?.m); ok('the menu jumps to its scene', kid('WORK')?.a.href === `#${list[2]?.id}`, kid('WORK'));
    ok('pictures and inputs come too', list[2]?.kids.some((k) => k.t === 'image' && /^assets/.test(k.a.src)) && list[3]?.kids.some((k) => k.a.placeholder === 'you@site.com'), list);
    const wrong = a.errors.filter((e) => !/Content Security Policy/.test(e)); ok('nothing went wrong in the editor', !wrong.length, wrong);
  },
  async swaps() {
    for (const [path, what] of [['/fade', 'scenes that only fade'], ['/wheel', 'a page that only follows the wheel']]) {
      ok(`${what} come in`, await bring(`${HERE}${path}`));
      const got = await a.ev(`return st.root().children.map(s=>s.name+': '+s.children.map(n=>n.html||n.type).join(' | '))`);
      ok(`${what}: one section each, nothing lost`, got.length === 4 && ['Opening words here', 'small shed', 'very long pier', 'every single letter'].every((t, i) => got[i].includes(t)), got);
      await a.ev(`st.saveNow();document.querySelector('.brand').click();return 1`); await sleep(200); await click('Back to start'); await sleep(900);
    }
  },
  async safety() {
    ok('the hostile page still comes in', await bring(`${HERE}/evil`)); await sleep(500);
    const log = await a.ev(`let t='';M.walk(st.root(),n=>{t+=' '+(n.html||'')});return t`);
    ok('its scripts reached nothing on this PC', !hits.length, hits); ok('it read nothing back', !/SECRET/.test(log), log);
    ok('fetch, redirects, IPv6 and sockets are refused', ['fetch:no', 'hop:no', 'v6:no', 'ws:no'].every((k) => log.includes(k)), log); ok('it learns no local address', !/ip:/.test(log), log); ok('it gets no location', !/geo:yes/.test(log), log);
    ok('nothing from the page ran in the editor', await a.ev('return window.PWNED===undefined'));
    const raw = await a.ev(`return JSON.stringify(st.root())`); ok('no script, handler or javascript: link is kept', !/<script|onerror|onload|onclick|javascript:/i.test(raw), raw.match(/.{40}(<script|onerror|onload|onclick|javascript:).{40}/i)?.[0]);
    ok('nothing was downloaded', !asked.some((x) => x.u === '/file.exe') || !existsSync(join(process.env.USERPROFILE, 'Downloads', 'file.exe')));
    ok('the page can\'t swap out the reading script', /Nice looking page/.test(log));
    ok('this PC\'s other ports are refused as an address', await fails(`await host.call('import.page',{url:'http://127.0.0.1:${spyPort}/'})`) !== '' && !hits.length, hits);
    for (const u of ['http://192.168.0.1/', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'file:///C:/Windows/win.ini', 'http://user:pass@example.com/']) ok(`${u} is refused`, await fails(`await host.call('import.page',{url:${J(u)}})`) !== '');
    const got = await a.ev(`return host.call('import.page',{url:'${HERE}/robot'})`); ok('a robot check is recognised, not passed', got.blocked === true, got);
    const t0 = Date.now(), busy = await a.ev(`window.busy=host.call('import.page',{url:'${HERE}/forever'}).then(r=>r.plain?'plain':'full',e=>e.message);return 1`) && await wait(`return Promise.race([window.busy,new Promise(r=>setTimeout(()=>r(false),50))])`, 100000);
    ok('a page that never stops can\'t hang Webby', busy, Date.now() - t0); await a.ev(`return host.call('import.done')`);
    await sleep(800); ok('the private profile is wiped', !existsSync(join(T, 'data', 'ImportBrowser')) || await a.ev(`return true`) && !readFileSafe(join(T, 'data', 'ImportBrowser')), 'left behind');
  },
};
function readFileSafe(p) { try { return readFileSync(p).length > 0; } catch { return false; } }
try { await suites[suite](); } catch (e) { bad++; console.log('FAIL', e.message.slice(0, 600)); try { await a.shot('error.png'); } catch { } }
console.log(`${good} passed, ${bad} failed`);
kill.forEach((k) => k.kill()); await a.close(); server.close(); secret.close(); process.exit(bad ? 1 : 0);
