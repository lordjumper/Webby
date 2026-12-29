import { h, icon, loadIcons, $, clone, fmtSize, drag, clamp } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import * as C from './components.js';
import { call } from './host.js';
import { BREAKPOINTS } from './generate.js';
import { initCanvas, setZoom, canvas, editText, isEditing, endEdit, dropPoint, showDrop, layout, elOf, alignTo, moveBy, isLoose, deskW, chosenW, setDeskW, reveal } from './canvas.js';
import { initLeft, setDocks, dropFiles, nodeFor } from './left.js';
import { initInspector, showTab, goSetting, showEvery } from './inspector.js';
import { initTimeline, toggleTimeline, play, step, keysPicked, pickKeys, pickAllKeys, deleteKeys, copyKeys, pasteKeys, nudgeKeys } from './timeline.js';
import { initCode, openCode, closeCode, codeOpen } from './code.js';
import { buildSite, finishSite } from './exporter.js';
import { withKeys } from './ask-secrets.js';
import { problems } from './integrations.js';
import { TEMPLATES } from './elements.js';
import { langsOf, langName, checkRedirects, onlyOnce, phrases, said } from './output.js';
import { pageFile } from './exporter.js';
import { assetPath } from './shrink.js';
import { historyDialog, translateDialog, publishDialog, warnBox } from './screens.js';
import { importDialog } from './importer.js';
import { saveToLibrary, saveStarter, savedStarters, starterProject, loadLibrary, onLibrary, install, pack_ } from './library.js';
import { isPack } from './packs.js';
import { initPlugins, pluginsDialog, pluginButtons, pluginsOn, openers, onPlugins, addPlugin, isPlugin } from './plugins.js';
import { finder, finderOpen } from './finder.js';
import { links, measure, checkDialog } from './checkup.js';
import { startGuide, guideOn } from './guide.js';
import { initPathTool, drawPath } from './pathtool.js';
import { initBoard, showBoard, boardOpen, fit } from './board.js';
import { stop as stopLive } from './logic-live.js';
import { initLogic, showLogic, logicOpen, logicKey, cancelPick, dropPick, showNode, offerLeftovers } from './logic.js';
import { logicProblems } from './logic-nodes.js';
import { iconBtn, menu, dialog, toast, toggle, row, closePopover, popoverOpen } from './controls.js';
import * as tabs from './tabs.js';
import { initScreens, screenMenu, topMenu, addScreen, screensOf } from './page-screens.js';
import { initUpdates, updatesDialog } from './updates.js';
import { phoneDialog, phoneOn, phoneChanged } from './phone.js';
import { videoDialog } from './video.js';
import { SHORTCUTS, asUsual, keysOf, setOwn } from './keys.js';
import { shortcutsDialog } from './shortcuts.js';
const { state } = st;
let info, previewing = null;

const setTheme = (dark) => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; };

const WIDTHS = { left: [244, 200, 480], right: [288, 240, 520] };
let panels = {};
const tabTo = (t) => { setPanel('right', true); showTab(t); };
function drawPanels() {
  for (const side of ['left', 'right']) {
    const w = panels[side] || WIDTHS[side][0], shut = !!panels[`${side}Shut`];
    $('#app').classList.toggle(`no-${side}`, shut); document.documentElement.style.setProperty(`--${side}-w`, `${w}px`);
    const grip = $(`.for-${side}`); if (grip) grip.setAttribute('aria-valuenow', shut ? 0 : w);
  }
  layout(); topSoon();
}
const keepPanels = () => { info.prefs = { ...info.prefs, panels }; call('app.prefs', { prefs: info.prefs }).catch(() => {}); };
function setPanel(side, on) { if (!panels[`${side}Shut`] === on) return; panels = { ...panels, [`${side}Shut`]: !on }; drawPanels(); keepPanels(); }
function panelSizer(side) {
  const [normal, min, max] = WIDTHS[side], dir = side === 'left' ? 1 : -1;
  const to = (w) => { panels = { ...panels, ...(w < min * 0.6 ? { [`${side}Shut`]: true } : { [side]: Math.round(clamp(w, min, Math.min(max, innerWidth * 0.4))), [`${side}Shut`]: false }) }; drawPanels(); };
  let last = 0;
  const now = () => (panels[`${side}Shut`] ? 0 : $(`#${side}`).offsetWidth);
  $('#app').append(h('div', { class: `vsizer for-${side}`, role: 'separator', tabindex: 0, title: 'Drag to resize, double-click to reset', 'aria-label': `Resize the ${side} panel`, 'aria-orientation': 'vertical', 'aria-valuemin': 0, 'aria-valuemax': max,
    onpointerdown: (e) => { if (e.button !== 0) return; if (e.timeStamp - last < 400) { last = 0; to(normal); return keepPanels(); } last = e.timeStamp; const w0 = now(); drag(e, { cursor: 'ew-resize', move: (dx) => { if (Math.abs(dx) > 2) last = 0; if (dx || !last) to(w0 + dx * dir); }, up: keepPanels }); },
    onkeydown: (e) => { const k = { ArrowLeft: -16, ArrowRight: 16 }[e.key]; if (!k) return; e.preventDefault(); e.stopPropagation(); const w = now() + k * dir; to(!now() && k * dir > 0 ? min : w < min ? 0 : w); keepPanels(); } }));
}

// how much of a side its second panel takes up
function dockSizer(side) {
  const el = $(`#${side}-dock`), all = $(`#${side}`), to = (v) => { const share = clamp(v, 0.15, 0.8); all.style.setProperty('--dock', `${share * 100}%`); return share; };
  to(panels[`${side}Dock`] || 0.45); const keep = (v) => { panels = { ...panels, [`${side}Dock`]: v }; keepPanels(); };
  el.before(h('div', { class: 'docksizer', role: 'separator', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-label': `Resize the lower ${side} panel`, title: 'Drag to resize', onpointerdown: (e) => { const h0 = el.offsetHeight; let v = h0 / all.offsetHeight; drag(e, { cursor: 'ns-resize', move: (_, dy) => { v = to((h0 - dy) / all.offsetHeight); }, up: () => keep(v) }); }, onkeydown: (e) => { const d = { ArrowUp: 0.04, ArrowDown: -0.04 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); keep(to(el.offsetHeight / all.offsetHeight + d)); } }));
}

const paste = () => tabs.paste().catch(fail);
const fail = (e) => toast(e.message || String(e));

async function boot() {
  await loadIcons();
  info = await call('app.info'); state.prefs = info.prefs || {}; setOwn(state.prefs.keys); showEvery(state.prefs.allSettings);
  st.on('pref', (x) => { info.prefs = { ...info.prefs, ...x }; state.prefs = info.prefs; call('app.prefs', { prefs: info.prefs }).catch(fail); });
  setTheme(info.dark); panels = { ...info.prefs?.panels }; setTimeout(() => setDeskW(info.prefs?.wide));
  $('#app').hidden = false;
  await initCanvas($('#stage')); initScreens($('#screens')); initPathTool();
  initLeft($('#left-main'), $('#rail')); initInspector($('#right-main')); initTimeline($('#timeline')); initCode($('#code')); initBoard($('#board')); initLogic($('#logic')); st.on('logic', (on) => logic(on)); st.on('try', preview); st.on('removed', ({ ids, name }) => offerLeftovers(ids, name)); st.on('does', () => { logic(false); tabTo('does'); toast('Choose something on the page, then say what it does on the right.'); });
  st.on('allpages', () => board(true)); st.on('board', () => { layout(); top(); });
  ['save', 'view', 'zoom', 'doc', 'page', 'panels', 'timeline', 'screen'].forEach((e) => st.on(e, topSoon));
  st.on('import', () => importDialog({ enter: null }).catch(fail)); st.on('panels', layout); st.on('settings', () => { st.select([]); tabTo('settings'); });
  st.on('menu', contextMenu); st.on('textedit', textBar); st.on('key', onKey);
  addEventListener('keydown', onKey);
  initUpdates(info, () => info.prefs || {}, (x) => st.emit('pref', x)); phoneChanged(() => top());
  sizer($('#code'), '--code-h', 160); sizer($('#timeline'), '--tl-h', 130);
  panelSizer('left'); panelSizer('right'); drawPanels(); dockSizer('left'); dockSizer('right');
  setDocks(panels.docks, (docks) => { panels = { ...panels, docks: { ...docks } }; keepPanels(); }); st.on('dock', (side) => setPanel(side, true));
  st.on('starter', (x) => create({ saved: x, name: x.name })); onLibrary(() => { if (!state.project && !$('#start').hidden) starters(); });
  st.on('rail', (same) => setPanel('left', !(same && !panels.leftShut))); ['data', 'library'].forEach((e) => st.on(e, () => setPanel('left', true)));
  $('#stage').addEventListener('pointerdown', () => { if (keysPicked()) pickKeys([]); }, true);
  fileDrops(); onPlugins(() => { if (state.project) topSoon(); st.emit('plugins'); }); initPlugins().catch(fail);
  tabs.initTabs({ fail, home: start, flush: window.webbyFlush, open: (path) => call('project.open', { path }), enter: show, remember: (list) => { info.prefs = { ...info.prefs, tabs: list }; call('app.prefs', { prefs: info.prefs }).catch(() => {}); } }, info.prefs?.tabs);
  if (info.open) { try { return enter(await call('project.open', { path: info.open })); } catch (e) { fail(e); } }
  start(); if (info.oldFolders) askFolders();
  const moved = sessionStorage.getItem('moved'); if (moved) { sessionStorage.removeItem('moved'); toast(moved); }
}
// older versions had a folder in Documents for each kind of thing
function askFolders() {
  dialog('Keep everything in one folder?', h('div', { style: { overflowWrap: 'anywhere' } }, h('p', {}, `Your projects, plugins and exported sites now go in ${info.home}. Webby can move what you already have there too.`), h('p', { class: 'hint', style: { marginTop: '10px' } }, 'If you use another program on those folders, such as a code editor, you’ll need to open them from the new place.')), [['Leave them', () => { call('folders.keep').catch(fail); }], ['Move them', async () => {
    try { const r = await call('folders.move'), n = r.left.length; sessionStorage.setItem('moved', n ? `Moved, except ${r.left.slice(0, 3).join(', ')}${n > 3 ? ` and ${n - 3} more` : ''}. ${n === 1 ? 'It’s' : 'They’re'} in use, or the name is taken. ${n === 1 ? 'It still works' : 'They still work'} from the old folder.` : 'Everything is in one folder now.'); location.reload(); } catch (e) { fail(e); }
  }, 'primary']]);
}
window.webbyFlush = async () => { if (isEditing()) endEdit(); if (st.saveState !== 'saved') await st.saveNow(); return true; };

async function start() {
  if (state.project) { try { await tabs.leave(); } catch { return; } info = await call('app.info'); }
  exitPreview(); showBoard(false); dropPick(); showLogic(false); closeCode(); state.project = null; tabs.draw(); $('#app').classList.add('away');
  const el = $('#start'); el.hidden = false;
  const themes = [['system', 'monitor', 'Match Windows'], ['light', 'sun', 'Light'], ['dark', 'moon', 'Dark']];
  el.replaceChildren(h('div', { class: 'start-in' },
    h('header', {}, h('h1', {}, 'Webby'), h('span', { class: 'grow' }), h('button', { class: 'btn', onclick: () => importDialog({ enter }).catch(fail) }, icon('import', 15), 'Bring in a site'), h('button', { class: 'btn', onclick: () => install() }, icon('package-open', 15), 'Install a pack'), h('button', { class: 'btn', onclick: () => open() }, icon('folder-open', 15), 'Open a project'), iconBtn('puzzle', 'Plugins', plugins), themeBtn(themes)),
    ...projects(), h('div', { class: 'my-tpls' }),
    h('h2', {}, 'Start something new'),
    h('div', { class: 'tpls' }, TEMPLATES.map((t) => h('button', { class: 'tpl', onclick: () => create(t) }, thumb(t), h('strong', {}, t.name), h('small', {}, t.note))))));
  starters(); loadLibrary();
}
function starters() {
  const l = savedStarters(), at = $('#start .my-tpls'); at?.replaceChildren(...(l.length ? [h('h2', {}, 'Your starters'), h('div', { class: 'tpls' }, l.map((x) => h('button', { class: 'tpl', onclick: () => create({ saved: x, name: x.name }) }, swatch(x.look), h('strong', {}, x.name), h('small', {}, x.group || 'From your library'))))] : []));
}
const swatch = (k) => h('div', { class: 'tthumb mine', style: { '--a': k?.bg || '', '--b': k?.ink || '', '--c': k?.accent || '' } }, h('i'), h('i'), h('i'), h('b'));
let allProjects = false;
function projects() {
  const l = info.recent, some = allProjects ? l : l.slice(0, 5); if (!l.length) return [];
  return [h('h2', {}, 'Your projects'), h('div', { class: 'recents' }, some.map((r) => h('div', { class: 'rec-row' }, h('button', { class: 'grow', onclick: () => open(r.path) }, h('strong', {}, r.name), h('small', { title: r.path }, r.path), h('time', {}, ago(r.at))), iconBtn('x', `Remove ${r.name} from this list`, async () => { await call('recent.remove', { path: r.path }); info = await call('app.info'); start(); }, { size: 14 }))),
    l.length > some.length ? h('button', { class: 'rec-more', onclick: () => { allProjects = true; start(); } }, `Show all ${l.length}`) : null)];
}
function themeBtn(list) { return iconBtn('sun-moon', 'Appearance', (e) => menu(e.currentTarget, list.map(([k, ic, l]) => [l, async () => { const r = await call('app.theme', { theme: k }); info.theme = k; info.dark = r.dark; setTheme(r.dark); }, { on: info.theme === k }]))); }
function thumb(t) {
  if (!t.theme) return h('div', { class: 'tthumb blank' }, icon('plus', 26));
  return h('div', { class: 'tthumb', style: { backgroundImage: `url("img/templates/${t.key}.jpg")` } });
}
const ago = (t) => { const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString(); };
function create(t) {
  const i = h('input', { class: 'in', value: t.key === 'blank' ? 'My site' : t.name });
  dialog('Name your site', h('label', { class: 'field' }, 'Name', i, h('small', {}, `Saved in ${info.projectsDir}`)), [['Cancel', () => {}], ['Create', async () => {
    if (t.saved) { try { const name = i.value.trim() || t.name, pr = await starterProject(t.saved, name); if (state.project) await tabs.leave(); enter(await call('project.create', { name, json: JSON.stringify(pr), starter: t.saved.id })); } catch (e) { fail(e.message === 'damaged' ? new Error('That starter is damaged.') : e); return false; } return; }
    const pr = M.newProject(i.value.trim() || 'My site', t.theme || undefined); pr.smooth = !!t.smooth;
    M.newPage(pr, 'Home', t.sections()); t.setup?.(pr);
    try { enter(await call('project.create', { name: pr.name, json: JSON.stringify(pr) })); } catch (e) { fail(e); return false; }
  }, 'primary']]);
  i.select(); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('.dialog .primary').click(); });
}
async function open(path) { const t = path && tabs.tabAt(path); if (t) return tabs.goTab(t); try { const r = await call('project.open', path ? { path } : {}); if (r) enter(r); } catch (e) { fail(e); } }
function enter(res) { const t = tabs.tabAt(res.path); show(res, t?.view); }
function show(res, view) {
  exitPreview(); showBoard(false); dropPick(); showLogic(false); closeCode();
  $('#start').hidden = true; $('#app').classList.remove('away');
  st.load(res, view); tabs.entered(); showTab('design'); layout(); top();
  if (!info.prefs?.guided && !info.test && info.recent.length < 2) startGuide();
}

// a project for trying plugins on, so nobody's own site gets broken
const plugins = () => pluginsDialog(tryOut);
async function tryOut() {
  const was = info.recent.find((r) => r.name === 'Plugin test'); if (was) return open(was.path);
  const pr = M.newProject('Plugin test'), t = (type, name, css, html, x = {}) => M.N(type, name, css, { html, ...x });
  M.newPage(pr, 'Home', [M.N('section', 'Section', 'padding:80px 6vw;display:flex;flex-direction:column;gap:20px;align-items:flex-start', { children: [t('heading', 'Heading', 'font-size:48px', 'Try your plugin here'), t('text', 'Text', 'font-size:18px', 'Nothing on this page matters, so change anything you like.'), t('button', 'Button', 'padding:12px 22px;border-radius:8px;background:var(--accent);color:var(--on-accent)', 'A button', { attrs: { href: '#' } })] })]);
  try { if (state.project) await tabs.leave(); enter(await call('project.create', { name: pr.name, json: JSON.stringify(pr) })); info = await call('app.info'); } catch (e) { fail(e); }
}
let queued = 0;
const topSoon = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; top(); }); };
function top() {
  if (!state.project) return;
  const save = { saved: ['cloud-check', 'Saved'], dirty: ['pencil', 'Saving…'], saving: ['pencil', 'Saving…'], error: ['triangle-alert', 'Not saved. Click to retry'] }[st.saveState];
  $('#top').replaceChildren(
    h('div', { class: 'tl' }, h('button', { class: 'brand', title: 'Menu', onclick: (e) => menu(e.currentTarget, [['Back to start', start, { icon: 'arrow-left' }], ['Save', () => st.saveNow().catch(() => {}), { icon: 'save', key: 'Ctrl S' }], ['Versions', () => historyDialog().catch(fail), { icon: 'history' }], ['Save as a starter', saveStarter, { icon: 'layout-template' }], ['Show project folder', () => call('shell.folder'), { icon: 'folder-open' }], ['Page and site settings', () => st.emit('settings'), { icon: 'settings-2' }], '-', ['See it on your phone', () => phoneDialog().catch(fail), { icon: 'qr-code' }], ['Save as a video', () => film(), { icon: 'clapperboard' }], '-', ['Find anything', () => find(), { icon: 'search', key: 'Ctrl K' }], ['Check the site', checkSite, { icon: 'list-checks' }], ['Getting started', startGuide, { icon: 'footprints', off: guideOn() }], ['Keyboard shortcuts', shortcuts, { icon: 'keyboard' }], ['Plugins', plugins, { icon: 'puzzle' }], ['Updates', updatesDialog, { icon: 'refresh-cw' }], '-', ...[['system', 'Match Windows'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => [l, async () => { const r = await call('app.theme', { theme: k }); info.theme = k; setTheme(r.dark); }, { on: info.theme === k }])]) }, icon('menu', 17)),
      h('strong', { class: 'clip' }, state.project.name), state.project.pages.length > 1 ? h('span', { class: 'dimtext clip' }, st.page().name) : null, h('button', { class: `savemark ${st.saveState}`, title: save[1], 'aria-label': save[1], onclick: () => st.saveNow().catch(() => {}) }, icon(save[0], 14)), previewing ? null : iconBtn('search', 'Find anything (Ctrl K)', () => find())),
    h('div', { class: 'tc2' }, h('div', { class: 'seg' }, Object.entries(BREAKPOINTS).map(([k, b]) => h('button', { class: state.bp === k ? 'on' : '', title: b.label, 'aria-label': b.label, onclick: () => { st.setBp(k); sizePreview(); } }, icon({ desktop: 'monitor', tablet: 'tablet', mobile: 'smartphone' }[k], 16)))),
      state.bp === 'desktop' && !boardOpen() && !logicOpen() ? h('button', { class: 'zoom wide', title: 'Page width. Try others to check your page fits them', onclick: (e) => menu(e.currentTarget, widths()) }, icon('move-horizontal', 14), `${deskW()}`) : null,
      previewing ? null : [state.project.dark?.on ? iconBtn(state.look ? 'sun' : 'moon', state.look ? 'Show the usual look' : 'Show the other look', () => st.setLook(state.look ? '' : 'other'), { on: !!state.look }) : null, langsOf(state.project).length ? h('button', { class: `zoom ${state.lang ? 'lit' : ''}`, title: 'Language you are editing', onclick: (e) => menu(e.currentTarget, [['', langName(state.project.lang || 'en')], ...langsOf(state.project).map((l) => [l.code, l.name])].map(([c, l]) => [l, () => st.setLang(c), { on: state.lang === c }]).concat(['-', ['Translate…', () => translateDialog(), { icon: 'languages' }]])) }, icon('languages', 14), (state.lang || state.project.lang || 'en').toUpperCase()) : null, boardOpen() || logicOpen() ? null : iconBtn('app-window', 'Screens: show one part of this page at a time', (e) => topMenu(e.currentTarget), { on: !!st.screen() }), iconBtn('layout-dashboard', 'See all pages (Ctrl Shift O)', () => board(), { on: boardOpen() }), iconBtn('undo-2', 'Undo', st.doUndo, { disabled: !st.canUndo() }), iconBtn('redo-2', 'Redo', st.doRedo, { disabled: !st.canRedo() }), boardOpen() || logicOpen() ? null : h('button', { class: 'zoom', title: 'Zoom (Ctrl + wheel)', onclick: (e) => menu(e.currentTarget, [['Fit', () => setZoom(0)], ['50%', () => setZoom(0.5)], ['75%', () => setZoom(0.75)], ['100%', () => setZoom(1)], ['150%', () => setZoom(1.5)]]) }, `${Math.round(canvas.zoom * 100)}%`)]),
    h('div', { class: 'tr' }, phoneOn() ? h('button', { class: 'btn sharing', title: 'The preview is open to phones', onclick: () => phoneDialog().catch(fail) }, icon('qr-code', 15), 'Sharing') : null, previewing ? [phoneOn() ? null : h('button', { class: 'btn', onclick: () => phoneDialog().catch(fail) }, icon('qr-code', 15), 'On your phone'), h('button', { class: 'btn', onclick: () => call('preview.browser', { name: previewing.name }).catch(fail) }, icon('external-link', 15), 'Open in browser'), h('button', { class: 'btn', onclick: exitPreview }, 'Back to editing')]
      : [boardOpen() || logicOpen() ? h('button', { class: 'btn', onclick: () => (logicOpen() ? logic(false) : board(false)) }, 'Back to editing') : [iconBtn('panel-left', 'Left panel', () => setPanel('left', !!panels.leftShut), { on: !panels.leftShut }), iconBtn('panel-right', 'Right panel', () => setPanel('right', !!panels.rightShut), { on: !panels.rightShut }), iconBtn('webby-timeline', 'Animation timeline', () => toggleTimeline(), { on: state.timeline.open }), iconBtn('workflow', 'Logic: make the page react (Ctrl L)', () => logic(), { on: !!st.page().logic?.nodes.length }), iconBtn('code', 'Code', () => (codeOpen() ? closeCode() : openCode()), { on: codeOpen() }), pluginsOn() ? iconBtn('puzzle', 'Plugins', (e) => menu(e.currentTarget, [...[...openers(), ...pluginButtons('tools')].map((b) => [b.label, b.press, { icon: b.icon }]), '-', ['All plugins…', plugins, { icon: 'settings-2' }]].filter((x, i) => i || x !== '-'))) : null], h('button', { class: 'btn', title: 'Ctrl P', 'data-go': 'preview', onclick: preview }, icon('play', 14), 'Preview')], h('button', { class: 'btn', title: 'Ctrl E', onclick: exportDialog }, 'Export'), h('button', { class: 'btn primary', title: 'Ctrl Shift P', 'data-go': 'publish', onclick: publish }, 'Publish')));
}

function logic(on = !logicOpen()) { if (isEditing()) endEdit(); if (previewing) exitPreview(); if (boardOpen()) showBoard(false); showLogic(on); if (!on) layout(); top(); }
function board(on = !boardOpen()) { if (on) { dropPick(); showLogic(false); } if (isEditing()) endEdit(); if (previewing) exitPreview(); showBoard(on); if (!on) layout(); top(); }

// at: a section to open the preview on, instead of the top
async function preview(at) {
  at = at?.cls ? at : null;
  dropPick(); stopLive(); if (boardOpen()) board(false);
  if (isEditing()) endEdit();
  try { previewing = await call('preview.write', buildSite({ preview: true, show: at?.id })); } catch (e) { return fail(e); }
  const f = h('iframe', { title: 'Preview', src: `${previewing.url}${state.lang && !onlyOnce(state.project, st.page()) ? `${state.lang}/` : ''}${pageFile(st.page())}${at ? `#${at.attrs.id || at.cls}` : ''}`, allow: 'autoplay; fullscreen' });
  $('#preview').replaceChildren(f); $('#preview').hidden = false; $('#app').classList.add('previewing');
  sizePreview(); top(); f.focus();
}
function sizePreview() {
  const f = $('#preview iframe'); if (!f) return; const w = state.bp === 'desktop' ? deskW() : BREAKPOINTS[state.bp].width, z = Math.min(1, innerWidth / w);
  Object.assign(f.style, { width: `${w}px`, height: `${100 / z}%`, transform: z < 1 ? `scale(${z})` : '' });
}
addEventListener('resize', () => { sizePreview(); if (state.project) topSoon(); });
const setWide = (w) => { setDeskW(w); sizePreview(); top(); st.emit('sel'); info.prefs = { ...info.prefs, wide: w }; call('app.prefs', { prefs: info.prefs }).catch(() => {}); };
const widths = () => [[`This window (${Math.max(1024, innerWidth)})`, 0], ['Small laptop (1280)', 1280], ['Laptop (1440)', 1440], ['Desktop (1920)', 1920], ['Large (2560)', 2560]].map(([l, w]) => [l, () => setWide(w), { on: chosenW() === w }]);
function exitPreview() { if (!previewing) return; previewing = null; $('#preview').replaceChildren(); $('#preview').hidden = true; $('#app').classList.remove('previewing'); top(); layout(); }

const film = () => { if (isEditing()) endEdit(); videoDialog(); };
function publish() {
  if (isEditing()) endEdit();
  publishDialog({ checks, more: () => deepChecks(), all: checkSite, prefs: info.prefs || {}, keepPrefs: (x) => { info.prefs = { ...info.prefs, ...x }; call('app.prefs', { prefs: info.prefs }).catch(() => {}); } }).catch(fail);
}
// the slower look at every page: links, colours and phones
const goTo = (p, n, tab, sec, label = '', bp) => { if (boardOpen()) board(false); if (logicOpen()) logic(false); if (st.page() !== p) st.goPage(p.id); if (bp && state.bp !== bp) st.setBp(bp); st.select(n ? n.id : []); tabTo(tab); if (sec) goSetting({ tab, sec, label }); if (n) requestAnimationFrame(() => reveal(n.id)); };
const deepChecks = async (alive) => [...links(state.project, goTo), ...await measure(state.project, goTo, { alive })];
function checkSite() { if (isEditing()) endEdit(); checkDialog(checks().map(([text, go]) => ({ text, go, kind: /has no (file|description|frames)$/.test(text) ? 'picture' : 'other' })), (alive) => deepChecks(alive)); }
function find() {
  if (!state.project || previewing || document.querySelector('.dim')) return finderOpen() && finder([]); if (isEditing()) endEdit(); const some = state.sel.length > 0;
  finder([['Preview the page', () => preview(), 'play', 'Ctrl P', 'test try run'], ['Publish', publish, 'globe', 'Ctrl Shift P', 'online deploy host vercel netlify upload'], ['Export the files', exportDialog, 'download', 'Ctrl E', 'save zip html download'], ['See it on your phone', () => phoneDialog().catch(fail), 'qr-code', '', 'mobile qr code share device test wifi link'], ['Save as a video', film, 'clapperboard', '', 'mp4 gif record animation export movie film'], ...[...openers(), ...pluginButtons('tools')].map((b) => [b.label, b.press, b.icon, '', 'plugin']), ['Plugins', plugins, 'puzzle', '', 'extension addon api make tool'], ['Install a pack', () => install(), 'package-open', '', 'share library components plugin add download'], ['Make a pack', () => pack_(), 'package-plus', '', 'share library export components steps'], ['Save this project as a starter', saveStarter, 'layout-template', '', 'template reuse'], ['Updates', updatesDialog, 'refresh-cw', '', 'new version upgrade'], ['Check the site', checkSite, 'list-checks', '', 'errors problems contrast accessibility broken links'],
    ['Open the timeline', () => toggleTimeline(true), 'webby-timeline', '', 'animation keyframes animate'], ['Edit logic', () => logic(true), 'workflow', 'Ctrl L', 'steps nodes events code'], ['Edit code', () => openCode(), 'code', '', 'html css javascript'], ['See all pages', () => board(true), 'layout-dashboard', 'Ctrl Shift O', 'board overview'], ...[{ id: '', name: `All of ${st.page().name}` }, ...screensOf()].filter(() => screensOf().length).map((x) => [`Show screen: ${x.name}`, () => { logic(false); board(false); st.setScreen(x.id); }, 'app-window', '', 'screens part view']), ['Add a screen', () => addScreen(), 'app-window', '', 'screens part of the page state popup menu'],
    ...(some ? [['Draw a path to follow', () => { if (!st.activeAnim()) st.addAnim({ name: 'Path', duration: 2000, ease: 'inout' }); toggleTimeline(true); requestAnimationFrame(drawPath); }, 'route', '', 'motion path move along line animate'], ['Duplicate', st.duplicate, 'copy', 'Ctrl D', 'copy again'], ['Group', st.group, 'group', 'Ctrl G', 'wrap box'], ['Delete', st.remove, 'trash-2', 'Del', 'remove'], ['Save to my library', saveToLibrary, 'component', '', 'component reuse'], ['Make a linked component', linkIt, 'link', '', 'reuse symbol master']] : []),
    ['Page and site settings', () => { st.select([]); tabTo('settings'); }, 'settings-2', '', 'title description favicon seo search language redirects'], ['Undo', st.doUndo, 'undo-2', 'Ctrl Z', 'back'], ['Redo', st.doRedo, 'redo-2', 'Ctrl Y', ''], ['Show the phone version', () => { st.setBp('mobile'); }, 'smartphone', '', 'mobile responsive'], ['Show the tablet version', () => { st.setBp('tablet'); }, 'tablet', '', 'responsive'], ['Show the desktop version', () => { st.setBp('desktop'); }, 'monitor', '', 'computer'],
    ['Earlier versions', () => historyDialog().catch(fail), 'history', '', 'history restore backup go back'], ['Bring in a site', () => st.emit('import'), 'import', '', 'import copy website figma'], ['Save', () => st.saveNow().catch(() => {}), 'save', 'Ctrl S', ''], ['Keyboard shortcuts', shortcuts, 'keyboard', '', 'keys help'], ['Getting started', startGuide, 'footprints', '', 'help guide tour tutorial'], ['Back to start', start, 'arrow-left', '', 'home projects close new']]);
}
function checks() {
  const w = problems(state.project).map((t) => [t, () => st.emit('data')]), pr = state.project, set = () => st.emit('settings');
  checkRedirects(pr).bad.forEach((b) => w.push([`Redirect ${b.i + 1} is left out: ${b.why}`, set]));
  for (const l of langsOf(pr)) { const n = pr.pages.filter((p) => !onlyOnce(pr, p)).reduce((s, p) => s + phrases(p.root).filter((x) => !said(x, l.code)).length, 0); if (n) w.push([`${n} piece${n > 1 ? 's' : ''} of text not in ${l.name} yet`, () => translateDialog(l.code)]); }
  if (langsOf(pr).length && !pr.url) w.push(['Add your web address so search engines can match up the languages', set]);
  for (const p of pr.pages) logicProblems(p, (id) => id && M.find(p.root, id), pr.pages).filter((b) => !b.soft).forEach((b) => w.push([`Logic on ${p.name}: ${b.text}`, () => { if (st.page() !== p) st.goPage(p.id); logic(true); showNode(b.id); }]));
  for (const p of state.project.pages) M.walk(p.root, (n) => {
    if (n.hidden) return false;
    const go = () => { if (boardOpen()) board(false); if (st.page() !== p) st.goPage(p.id); st.select(n.id); tabTo('settings'); };
    if (n.fx['look-toggle'] && !pr.dark?.on) w.push([`${n.name} on ${p.name} needs dark mode, in Theme`, go]);
    if (n.fx.langs && !langsOf(pr).length) w.push([`${n.name} on ${p.name} has no languages to show`, set]);
    if (n.fx['show-field'] || n.fx.post) return;
    if (['image', 'video'].includes(n.type) && !n.attrs.src) w.push([`${n.name} on ${p.name} has no file`, go]);
    else if (n.type === 'image' && !n.attrs.alt) w.push([`${n.name} on ${p.name} has no description`, go]);
    if (n.type === 'form' && !n.attrs.action && !n.fx['auth-form'] && !(n.fx.save && (n.fx.save.table || n.fx.save.connect))) w.push([`${n.name} on ${p.name} doesn't send anywhere yet`, go]);
    if (n.type === 'frames' && !n.fx.frames.images.length) w.push([`${n.name} on ${p.name} has no frames`, go]);
  });
  return w;
}
async function exportDialog() {
  if (isEditing()) endEdit();
  let site; try { site = await withKeys(() => finishSite()); } catch (e) { return fail(e); }
  const prefs = { zip: false, ...(info.prefs || {}) }, pr = state.project, warn = checks();
  let dir = prefs.dir || info.exportsDir;
  const name = h('input', { class: 'in', value: pr.name.replace(/[<>:"/\\|?*]/g, '-') }), where = h('button', { class: 'in filebtn', title: dir, onclick: async () => { const d = await call('export.pick'); if (d) { dir = d; where.firstChild.textContent = d; } } }, h('span', {}, dir));
  const paths = [...site.files.map((f) => f.path), ...site.runtime.map((r) => r.to), ...site.assets.map((x) => (site.assetRoot ? `${site.assetRoot}/${assetPath(x)}` : assetPath(x)))], tree = {};
  paths.forEach((p) => { const s = p.split('/'), f = s.pop(); (tree[s.join('/')] ||= []).push(f); });
  let zipBtn; const zipRow = () => { const t = toggle({ value: prefs.zip, label: 'Also make a .zip', set: (v) => { prefs.zip = v; const n = zipRow(); zipBtn.replaceWith(n); zipBtn = n; } }); return t; }; zipBtn = zipRow(); const shrinkRow = () => { const t = toggle({ value: pr.shrink !== false, label: 'Shrink pictures', set: (v) => { st.commit(() => { state.project.shrink = v; }); t.replaceWith(shrinkRow()); } }); return t; };
  const close = dialog('Export site', [
    row('Folder name', name), row('Save in', where), row('Also make a .zip', zipBtn), site.assets.some((x) => /^assets\/images\/.+\.(png|jpe?g|webp)$/i.test(x)) ? [row('Shrink pictures', shrinkRow()), h('p', { class: 'hint' }, 'Large pictures are scaled to 2400 pixels and saved as WebP. The ones in your project stay as they are.')] : null,
    h('div', { class: 'tree' }, Object.keys(tree).sort().map((d) => [d ? h('div', { class: 'td' }, icon('folder', 13), d) : null, tree[d].slice(0, 6).map((f) => h('div', { class: d ? 'tf in1' : 'tf' }, f)), tree[d].length > 6 ? h('div', { class: 'tf in1 dimtext' }, `and ${tree[d].length - 6} more`) : null])),
    warnBox(warn, () => deepChecks(), () => close(), checkSite),
  ], [['Cancel', () => {}], ['Export', async (shut) => {
    try {
      const c = await call('export.check', { dir, name: name.value });
      if (c.exists && !c.ours && !confirm(`"${c.path}" already has files in it that Webby didn't put there. Files with the same names will be replaced. Continue?`)) return false;
      if (state.project.shrink !== false) site = await withKeys(() => finishSite({ shrink: true }));
      const r = await call('export.run', { ...site, dir, name: name.value, zip: prefs.zip });
      info.prefs = { ...prefs, dir }; call('app.prefs', { prefs: info.prefs });
      shut(); done(r, site.assetRoot, site.saved); return false;
    } catch (e) { fail(e); return false; }
  }, 'primary']], { width: 520 });
}
function done(r, web, saved) {
  dialog('Your site is ready', [h('p', {}, `${r.count} files, ${fmtSize(r.bytes)}. ${web ? 'Deploy this folder to Vercel or Netlify. SETUP.md inside lists each step.' : 'Upload the contents of this folder to any web host.'}`), saved?.count ? h('p', {}, `Pictures went from ${fmtSize(saved.before)} to ${fmtSize(saved.after)}.`) : null, h('p', { class: 'mono pathbox' }, r.path), r.zip ? h('p', { class: 'mono pathbox' }, r.zip) : null], [['Open in browser', async () => { await call('export.serve', { path: web ? `${r.path}\\${web}` : r.path }); return false; }], ['Show folder', async () => { await call('shell.folder', { path: r.path }); return false; }], ['Done', () => {}, 'primary']], { width: 520 });
}

function contextMenu(at) {
  const n = st.primary(), isRoot = n === st.root();
  menu(at, isRoot ? [['Paste', paste, { key: 'Ctrl V', off: !state.clipboard }], ['Page settings', () => st.emit('settings')]] : [
    M.isText(n) ? ['Edit text', () => editText(n.id), { icon: 'pencil', key: 'Enter' }] : null, ['Animate', () => { tabTo('motion'); toggleTimeline(true); }, { icon: 'diamond' }], ['Say what it does', () => tabTo('does'), { icon: 'mouse-pointer-click' }], ['Logic', () => logic(true), { icon: 'workflow' }], ['Put on a screen…', () => screenMenu(at), { icon: 'app-window' }], ['Edit code', () => openCode('html', 'element'), { icon: 'code' }], '-',
    ['Copy', st.copy, { key: 'Ctrl C' }], ['Paste', paste, { key: 'Ctrl V', off: !state.clipboard }], ['Duplicate', st.duplicate, { key: 'Ctrl D' }], ['Copy style', st.copyStyle, { key: 'Ctrl Alt C' }], ['Paste style', st.pasteStyle, { key: 'Ctrl Alt V', off: !state.styleClip }], '-',
    ['Group', st.group, { key: 'Ctrl G' }], n.children?.length ? ['Ungroup', st.ungroup, { key: 'Ctrl Shift G' }] : null, ['Bring forward', () => st.arrange('up'), { key: ']' }], ['Send backward', () => st.arrange('down'), { key: '[' }], ['Centre across', () => alignTo('centre'), { key: 'Alt H', icon: 'align-center-vertical' }], ['Select parent', selectParent, { key: 'Esc' }],
    ['Save to my library', saveToLibrary, { icon: 'component' }], ['Save as my block', saveBlock, { icon: 'package' }], ...(n.comp ? [['Put on every page', () => putEverywhere(n), { icon: 'files', off: state.project.pages.length < 2 }], ['Unlink this copy', () => st.commit(() => C.unlink(n)), { icon: 'unlink' }]] : [['Make linked component', linkIt, { icon: 'link' }]]), ...(pluginButtons('element').length ? ['-', ...pluginButtons('element').map((b) => [b.label, b.press, { icon: b.icon }])] : []), '-', ['Delete', st.remove, { danger: true, key: 'Del' }]]);
}
function linkIt() {
  const n = st.primary(), pr = state.project, i = h('input', { class: 'in', value: n.name }), many = pr.pages.length > 1;
  dialog('Make a linked component', [h('label', { class: 'field' }, 'Name', i), h('p', { class: 'hint' }, 'Change one copy and every other copy changes with it. Find it in Library.')], [['Cancel', () => {}], ...[[many ? 'Just here' : 'Link it', false], ...(many ? [['Put on every page', true]] : [])].map(([label, all], k, l) => [label, () => {
    let k2 = 0; st.commit(() => { const d = C.link(pr, n, i.value.trim() || n.name); if (all) k2 = C.everywhere(pr, d.id, st.page(), topOf(n)); });
    toast(all ? `Linked, and added to ${k2} other page${k2 === 1 ? '' : 's'}.` : 'Linked. Copies of this now change together.');
  }, k === l.length - 1 ? 'primary' : ''])]); i.select();
}
const topOf = (n) => M.pathTo(st.root(), n.id)[1];
function putEverywhere(n) { let k = 0; st.commit(() => { k = C.everywhere(state.project, n.comp, st.page(), topOf(n)); }); toast(k ? `Added to ${k} page${k === 1 ? '' : 's'}.` : 'Every page already has it.'); }
function saveBlock() {
  const n = st.primary(), i = h('input', { class: 'in', value: n.name });
  dialog('Save as my block', h('label', { class: 'field' }, 'Name', i, h('small', {}, 'Only in this project. Find it in Library.')), [['Cancel', () => {}], ['Save', () => { st.commit(() => { state.project.blocks.push({ id: Date.now(), name: i.value.trim() || n.name, node: C.plain(n) }); }); toast('Saved to My blocks.'); st.emit('library'); }, 'primary']]); i.select();
}
const selectParent = () => { const p = M.parentOf(st.root(), st.primary().id); st.select(p && p !== st.root() ? p.id : []); };
// tips that are already on the screen are said again
const shortcuts = () => { const old = new Map(SHORTCUTS.map((s) => [s.id, keysOf(s.id)])); shortcutsDialog((keys) => { st.emit('pref', { keys }); for (const s of SHORTCUTS) { const a = old.get(s.id), b = keysOf(s.id); if (a !== b && a && b) document.querySelectorAll('#logic [title], #board [title]').forEach((e) => { if (e.title.endsWith(`(${a})`)) e.title = e.title.replace(`(${a})`, `(${b})`); }); old.set(s.id, b); } top(); }); };

function onKey(press) {
  const t = press.target, typing = t?.closest?.('input:not([type=range]):not([type=checkbox]), textarea, select, .cm-editor, [contenteditable=true]'), e = asUsual(press, typing); if (!e) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (c && k === 'a' && !typing) e.preventDefault();
  if (document.querySelector('.dim')) return;
  if (c && k === 'tab') { e.preventDefault(); return tabs.stepTab(e.shiftKey ? -1 : 1); }
  if (!state.project) return;
  if (c && k === 'w') { e.preventDefault(); return void tabs.closeTab(); }
  const does = (f) => { e.preventDefault(); f(); };
  if (e.key === 'Escape' && popoverOpen()) return does(closePopover);
  if (c && k === 's') return does(() => { t.blur?.(); st.saveNow().then(() => toast('Saved.'), () => {}); });
  if (c && e.shiftKey && k === 'p') return does(() => { if (!previewing) publish(); });
  if (c && k === 'p') return does(() => (previewing ? exitPreview() : preview()));
  if (c && k === 'e') return does(exportDialog);
  if (previewing) { if (e.key === 'Escape') exitPreview(); return; }
  if (c && k === 'k' && !e.shiftKey && !t?.closest?.('[contenteditable=true], .cm-editor')) return does(find);
  if (e.key === 'Escape' && cancelPick()) return e.preventDefault();
  if (typing) return;
  if (c && e.shiftKey && k === 'o') return does(() => board());
  if (c && k === 'l') return does(() => logic());
  if (logicOpen() && !(c && (k === 'z' || k === 'y'))) { if (logicKey(k, c, e.shiftKey)) e.preventDefault(); return; }
  if (boardOpen() && !(c && (k === 'z' || k === 'y'))) { if (c && k === '0') return does(() => fit(true)); if (k === 'escape') return does(() => board(false)); return; }
  if (c && k === 'z') return does(e.shiftKey ? st.doRedo : st.doUndo);
  if (c && k === 'y') return does(st.doRedo);
  if (c && k === '\\') return does(() => { const on = !!(panels.leftShut || panels.rightShut); setPanel('left', on); setPanel('right', on); });
  if (c && k === '0') return does(() => setZoom(0));
  const line = e.altKey && !c && { KeyA: 'left', KeyH: 'centre', KeyD: 'right', KeyW: 'top', KeyV: 'middle', KeyS: 'bottom' }[e.code]; if (line && state.sel.length) return does(() => alignTo(line));
  if (c && e.altKey && k === 'c') return does(st.copyStyle);
  if (c && e.altKey && k === 'v') return does(st.pasteStyle);
  const keys = keysPicked();
  if (c && k === 'a') return does(() => pickAllKeys() || (pickKeys([]), st.selectAll()));
  if (c && k === 'c') return does(keys ? copyKeys : st.copy);
  if (c && k === 'x') return does(keys ? () => { copyKeys(); deleteKeys(); } : () => { st.copy(); st.remove(true); });
  if (c && k === 'v') return does(state.keyClip ? pasteKeys : paste);
  if (c && k === 'd') return does(st.duplicate);
  if (c && k === 'g') return does(e.shiftKey ? st.ungroup : st.group);
  if (c) return;
  if (state.timeline.open) { if (k === ' ') { if (t.tagName === 'BUTTON') t.blur(); return does(play); } if (k === ',') return does(() => step(-1)); if (k === '.') return does(() => step(1)); }
  if (keys) {
    if (k === 'delete' || k === 'backspace') return does(deleteKeys);
    if (k === 'escape') return does(() => pickKeys([]));
    if (k === 'arrowleft' || k === 'arrowright') return does(() => nudgeKeys((k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 10 : 1)));
  }
  if (!state.sel.length) return;
  if (k === 'delete' || k === 'backspace') return does(st.remove);
  if (k === 'escape') return does(selectParent);
  if (k === 'enter' && t.tagName !== 'BUTTON') return does(() => editText(st.primary().id));
  if (k === ']') return does(() => st.arrange('up'));
  if (k === '[') return does(() => st.arrange('down'));
  const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (d) does(() => nudge(d, e.shiftKey ? 10 : 1));
}
function nudge([x, y], n) {
  const cs = canvas.win.getComputedStyle(elOf(st.primary().id));
  if (!['absolute', 'fixed', 'relative'].includes(cs.position)) return st.arrange(x + y > 0 ? 'up' : 'down');
  if (isLoose(st.primary())) return st.commit(() => st.selected().filter(isLoose).forEach((s) => moveBy(s, x * n, y * n)), `nudge:${state.sel}`);
  st.commit(() => st.selected().forEach((s) => { const c = canvas.win.getComputedStyle(elOf(s.id)), o = (s.styles[state.bp] ||= {}); if (x) o.left = `${Math.round((parseFloat(c.left) || 0) + x * n)}px`; if (y) o.top = `${Math.round((parseFloat(c.top) || 0) + y * n)}px`; }), `nudge:${state.sel}`);
}

let bar;
function textBar(el) {
  bar?.remove(); bar = null;
  if (!el) return;
  const cmd = (c, v) => { canvas.doc.execCommand('styleWithCSS', false, false); canvas.doc.execCommand(c, false, v); el.focus(); };
  const b = (ic, t, fn) => h('button', { class: 'ib', title: t, 'aria-label': t, onpointerdown: (e) => { e.preventDefault(); fn(); } }, icon(ic, 15));
  const linkIt = () => { const s = canvas.win.getSelection(); if (s.isCollapsed) return toast('Select the words to link first.'); const r = s.getRangeAt(0).cloneRange(); const i = h('input', { class: 'in', placeholder: 'https:// or page.html', onkeydown: (e) => { if (e.key === 'Enter') { el.focus(); s.removeAllRanges(); s.addRange(r); if (i.value.trim()) cmd('createLink', i.value.trim()); i.remove(); } } }); bar.append(i); i.focus(); };
  bar = h('div', { class: 'textbar' }, b('bold', 'Bold', () => cmd('bold')), b('italic', 'Italic', () => cmd('italic')), b('underline', 'Underline', () => cmd('underline')), b('link', 'Link', linkIt), b('remove-formatting', 'Clear formatting', () => { cmd('removeFormat'); cmd('unlink'); }), h('button', { class: 'btn small', onclick: endEdit }, 'Done'));
  document.body.append(bar);
  const f = $('.overlay').getBoundingClientRect(), r = el.getBoundingClientRect(), y = f.top + r.top * canvas.zoom - bar.offsetHeight - 10;
  bar.style.left = `${clamp(f.left + r.left * canvas.zoom, 8, innerWidth - bar.offsetWidth - 8)}px`; bar.style.top = `${y < 60 ? Math.min(innerHeight - 60, f.top + r.bottom * canvas.zoom + 10) : y}px`;
}

function fileDrops() {
  const files = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragover', (e) => { if (!files(e)) return; e.preventDefault(); if (state.project && !previewing) showDrop(dropPoint(e)?.target); });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) showDrop(null); });
  addEventListener('drop', async (e) => {
    if (!files(e)) return; e.preventDefault(); showDrop(null);
    if (isPlugin(e.dataTransfer.files)) { if (!document.querySelector('.dim')) addPlugin('file', e.dataTransfer.files); return; }
    if (isPack(e.dataTransfer.files)) { if (!document.querySelector('.dim')) install(e.dataTransfer.files); return; }
    if (!state.project || previewing) return;
    const at = dropPoint(e), added = await dropFiles(e.dataTransfer.files);
    if (!at) return;
    if (added.length === 1 && at.over?.type === 'image' && added[0].startsWith('assets/images')) return st.commit(() => { at.over.attrs.src = added[0]; });
    added.map(nodeFor).filter(Boolean).forEach((n, i) => { if (at.target.free) st.floatIn(n, at.target.free.x + i * 24, at.target.free.y + i * 24); st.insert(n, at.target.parent, at.target.index + i); });
  });
}
function sizer(el, v, min) {
  const grip = h('div', { class: 'sizer', onpointerdown: (e) => { const h0 = el.offsetHeight; drag(e, { cursor: 'ns-resize', move: (dx, dy) => { document.documentElement.style.setProperty(v, `${clamp(h0 - dy, min, innerHeight * 0.75)}px`); }, up: layout }); } });
  el.before(grip);
}
boot().catch((e) => { document.body.append(h('p', { class: 'fatal' }, `Webby couldn't start: ${e.message}`)); console.error(e); });
