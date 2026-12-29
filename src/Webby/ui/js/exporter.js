import * as M from './model.js';
import { state } from './store.js';
import { BASE_CSS, scrollbarCss, featureCss, themeCss, treeCss, renderHtml, describe, attrString, googleFontsUrl, linkedIds } from './generate.js';
import { esc } from './util.js';
import { fileName, langsOf, onlyOnce, isRtl, checkRedirects, forVercel, forNetlify, ownLink, liveHeaders } from './output.js';
import { forSite, knowSite } from './logic-nodes.js';
import { PROJECT_URL } from './host.js';
import { checkKeys } from './secrets.js';
import { shrinkSite } from './shrink.js';
import { dataOf, publicConfig, widgetJs, hasWidgets, packageSite, blogOf, widgetHosts, SIGNINS, signIns } from './integrations.js';

const LIBS = { anime: 'anime.min.js', lenis: 'lenis.min.js', lottie: 'lottie.min.js', '3d': 'webby-3d.js' };
const fileOf = (p) => fileName(state.project, p);
const nameOf = (p) => { const n = fileOf(p).replace('.html', ''); return n === 'index' && !state.project.pages.some((q) => q !== p && q.slug === 'home') ? 'home' : n; };

knowSite(() => { const d = state.project?.data || {}, db = d.db || ''; return { db, tables: db ? d.tables || [] : [], auth: !!db && !!d.auth?.on, ways: db && d.auth?.on ? signIns(d).map((k) => [k, SIGNINS[k][0]]) : [], check: !!d.turnstile, okay: state.project ? openKeys(state.project) : [] }; });
const DATA_STEPS = ['getrows', 'saverow', 'deleterow', 'signed', 'me', 'signin', 'signout'];
export function buildSite({ preview = false, show = null, watch = null } = {}) {
  const pr = state.project, d = dataOf(pr), blog = blogOf(d), widgets = !preview && hasWidgets(d), assets = new Set(), lives = new Set(), allFeatures = new Set(), usedLibs = new Set(), files = [];
  const linked = linkedIds(pr).add(show), index = new Map();
  pr.pages.forEach((p) => M.walk(p.root, (n) => { index.set(n.id, [n, p]); }));
  const add = (path, text) => files.push({ path, text });
  const fonts = googleFontsUrl(pr);
  const pageJs = (p) => {
    let js = '';
    M.walk(p.root, (n) => { if (n.hidden) return false; if (n.js?.trim()) js += `// ${n.name}\ndocument.querySelectorAll('.${n.cls}').forEach((el) => {\n${n.js.trim().split('\n').map((l) => `  ${l}`).join('\n')}\n});\n\n`; });
    return js + (p.js?.trim() ? `${p.js.trim()}\n` : '');
  };
  const langs = langsOf(pr), picks = pr.dark?.on && pr.pages.some((p) => { let r = false; M.walk(p.root, (n) => { if (n.fx['look-toggle']) r = true; }); return r; });
  const versions = pr.pages.flatMap((p) => [[p, ''], ...(onlyOnce(pr, p) ? [] : langs.map((l) => [p, l.code]))]);
  const at = (p, lang) => (lang && !onlyOnce(pr, p) ? `${lang}/` : '') + fileOf(p);
  const built = versions.map(([p, lang]) => {
    // 404 can be served from any path, so use root-relative links
    const up = lang ? '../' : p.id === pr.notFound && !preview ? '/' : '', go = (t) => (lang && !onlyOnce(pr, t) ? fileOf(t) : up + fileOf(t));
    const env = {
      page: p, lang, langHref: (code) => (up || '') + (onlyOnce(pr, p) ? at(pr.pages[0], code) : at(p, code)),
      project: pr, linked, assets, lives, features: new Set(), libs: new Set(Object.keys(pr.libs).filter((k) => pr.libs[k])), asset: (a) => up + a, find: (id) => index.get(id)?.[0],
      href: (v) => { v = ownLink(pr, v); if (v.startsWith('page:')) { const t = pr.pages.find((x) => x.id === v.slice(5)); return t ? go(t) : '#'; } if (v.startsWith('el:')) { const t = index.get(v.slice(3)); return t ? `${t[1] === p ? '' : go(t[1])}#${t[0].attrs.id || t[0].cls}` : '#'; } return v; },
    };
    if (pr.smooth) env.libs.add('lenis');
    if (p.guard && d.db && d.auth.on) { env.features.add('data'); env.libs.add('data'); }
    if (widgets && d.consent) env.features.add('consent');
    const body = describe(p.root, env, null);
    if (p.guard && d.db && d.auth.on) body.attrs['data-guard'] = '';
    const inner = p.root.children.map((c) => renderHtml(c, env, 1, p.root)).join('');
    env.steps = pr.steps; const logic = forSite(p.logic, env); if (logic?.nodes.some((n) => n.t === 'move' && n.p.op === 'own')) env.features.add('click-anim'); if (logic) usedLibs.add('logic'); if (logic?.nodes.some((n) => DATA_STEPS.includes(n.t) || n.p.op === 'room')) env.libs.add('data');
    env.sealed = env.features.has('live'); env.features.forEach((f) => allFeatures.add(f)); env.libs.forEach((l) => usedLibs.add(l));
    return { p, lang, up, env, body, inner, logic, js: pageJs(p), css: treeCss(p.root, { prefix: '../../' }) + (p.css?.trim() ? `\n/* Custom code */\n${p.css.trim()}\n` : '') };
  });
  const runtime = allFeatures.size > 0 || usedLibs.has('lenis');

  add('css/base.css', `/* Theme and defaults */\n${themeCss(pr, '../')}\n${BASE_CSS}${scrollbarCss(pr)}${pr.transitions ? '@view-transition { navigation: auto; }\n' : ''}`);
  if (allFeatures.size) { const f = featureCss(allFeatures).trim(); if (f) add('css/effects.css', `/* Effects */\n${f}\n`); }
  if (pr.css?.trim()) add('css/custom.css', `${pr.css.trim()}\n`);
  if (pr.js?.trim()) add('js/main.js', `${pr.js.trim()}\n`);
  if (usedLibs.has('data')) add('js/data-config.js', publicConfig(pr, fileOf, preview));
  if (widgets) add('js/integrations.js', widgetJs(d));
  const has = (f) => files.some((x) => x.path === f);

  for (const { p, lang, up, env, body, inner, logic, js, css } of built) {
    const said = (lang && p.tr?.[lang]) || {}, desc = said.desc || p.desc, name = nameOf(p), title = said.title || p.title || (pr.pages[0] === p ? pr.name : `${p.name} | ${pr.name}`);
    if (css.trim() && !lang) add(`css/pages/${name}.css`, css);
    if (js.trim() && !lang) add(`js/pages/${name}.js`, js);
    if (logic && !lang) add(`js/pages/${name}.logic.js`, (watch ? `WebbyTrace.page = ${JSON.stringify(p.id)}; WebbyTrace.paused = ${!!watch.paused};\n` : '') + logic.js);
    [p.image, pr.favicon].filter(Boolean).forEach((a) => assets.add(a));
    const abs = (x) => (pr.url ? `${pr.url}/${x}` : up + x), web = (code) => abs(at(p, code).replace(/(^|\/)index\.html$/, '$1')), again = pr.url && langs.length && !onlyOnce(pr, p), ext = pr.external;
    const local = [...['anime', 'lottie', 'lenis'].filter((l) => env.libs.has(l)).map((l) => `js/vendor/${LIBS[l]}`), ...(env.features.size || pr.smooth ? ['js/webby.js'] : []), ...(env.libs.has('3d') ? ['js/vendor/webby-3d.js'] : []), ...(env.libs.has('data') ? ['js/data-config.js', ...(d.db === 'supabase' ? ['js/vendor/supabase.min.js'] : []), 'js/webby-data.js'] : []), ...(env.libs.has('writer') ? ['js/blog-text.js', 'js/webby-write.js'] : []), ...(widgets && !takesPasswords(p) ? ['js/integrations.js'] : []), ...(logic ? [...(watch ? ['js/webby-trace.js'] : []), 'js/webby-logic.js', `js/pages/${name}.logic.js`] : []), ...(has('js/main.js') ? ['js/main.js'] : []), ...(js.trim() ? [`js/pages/${name}.js`] : [])];
    const head = [
      '<meta charset="utf-8">', env.sealed && `<meta http-equiv="Content-Security-Policy" content="frame-src 'self' ${[...new Set([...[...inner.matchAll(/<iframe[^>]*\ssrc="(https:\/\/[\w.:-]+)/g)].map((m) => m[1]), ...(widgets ? widgetHosts(d) : [])])].join(' ')}">`, '<meta name="viewport" content="width=device-width, initial-scale=1">', `<title>${esc(title)}</title>`,
      p.id === pr.notFound && '<meta name="robots" content="noindex">', desc && `<meta name="description" content="${esc(desc)}">`, `<meta property="og:title" content="${esc(title)}">`, desc && `<meta property="og:description" content="${esc(desc)}">`, p.image && `<meta property="og:image" content="${esc(abs(p.image))}">`,
      pr.url && p.id !== pr.notFound && `<link rel="canonical" href="${esc(web(lang))}">`, ...(again ? [...['', ...langs.map((l) => l.code)].map((c) => `<link rel="alternate" hreflang="${esc(c || pr.lang || 'en')}" href="${esc(web(c))}">`), `<link rel="alternate" hreflang="x-default" href="${esc(web(''))}">`] : []), pr.favicon && `<link rel="icon" href="${esc(up + pr.favicon)}">`,
      ...(fonts ? ['<link rel="preconnect" href="https://fonts.googleapis.com">', '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>', `<link rel="stylesheet" href="${esc(fonts)}">`] : []),
      ...ext.filter((u) => /\.css(\?|$)/.test(u)).map((u) => `<link rel="stylesheet" href="${esc(u)}">`),
      `<link rel="stylesheet" href="${up}css/base.css">`, has('css/effects.css') && `<link rel="stylesheet" href="${up}css/effects.css">`, css.trim() && `<link rel="stylesheet" href="${up}css/pages/${name}.css">`, has('css/custom.css') && `<link rel="stylesheet" href="${up}css/custom.css">`,
      picks && "<script>try { const l = localStorage.getItem('look'); if (l === 'dark' || l === 'light') document.documentElement.dataset.look = l; } catch {}</script>",
      env.features.size && "<script>document.documentElement.classList.add('js')</script>",
      ...ext.filter((u) => !/\.css(\?|$)/.test(u)).map((u) => `<script defer src="${esc(u)}"></script>`), ...local.map((s) => `<script defer src="${up}${s}"></script>`),
      blog && '<link rel="alternate" type="application/rss+xml" href="/blog/feed.xml">', blog && p.id === blog.write && '<meta name="robots" content="noindex">',
      ...[pr.head, p.head].map((x) => x?.trim() && (up ? x.trim().replace(/(["'(])assets\//g, `$1${up}assets/`) : x.trim())),
    ].filter(Boolean).flatMap((l) => l.split('\n')).map((l) => `  ${l}`).join('\n');
    const speaks = lang || pr.lang || 'en';
    add(at(p, lang), `<!DOCTYPE html>\n<html lang="${esc(speaks)}"${isRtl(speaks) ? ' dir="rtl"' : ''}${pr.smooth ? ' data-smooth' : ''}>\n<head>\n${head}\n</head>\n<body${attrString(body.attrs)}>\n${inner}</body>\n</html>\n`);
  }
  if (pr.url) {
    add('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${versions.filter(([p]) => p.id !== pr.notFound && (!blog || ![blog.page, blog.write].includes(p.id))).map(([p, lang]) => `  <url><loc>${esc(`${pr.url}/${at(p, lang).replace(/(^|\/)index\.html$/, '$1')}`)}</loc></url>`).join('\n')}\n</urlset>\n`);
    add('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${pr.url}/sitemap.xml\n${blog ? `Sitemap: ${pr.url}/blog/sitemap.xml\n` : ''}`);
  }
  files.sort((a, b) => a.path.includes('/') - b.path.includes('/') || a.path.localeCompare(b.path));

  files.forEach((f) => { for (const m of f.text.matchAll(/assets\/[^"'()\s<>\\]+/g)) { const a = state.assets.find((x) => x.path === m[0] || x.path === decodeURIComponent(m[0])); if (a) assets.add(a.path); } });
  [...assets].filter((a) => a.startsWith('assets/models/')).forEach((a) => { const dir = a.slice(0, a.lastIndexOf('/') + 1); state.assets.forEach((x) => { if (x.path.startsWith(dir)) assets.add(x.path); }); });
  return { files, live: [...lives], assets: [...assets].filter((a) => a.startsWith('assets/')), runtime: [...(runtime ? [{ from: 'webby.js', to: 'js/webby.js' }] : []), ...(usedLibs.has('data') ? [{ from: 'webby-data.js', to: 'js/webby-data.js' }, ...(d.db === 'supabase' ? [{ from: 'supabase.min.js', to: 'js/vendor/supabase.min.js' }] : [])] : []), ...(usedLibs.has('logic') ? [{ from: 'webby-logic.js', to: 'js/webby-logic.js' }, ...(watch ? [{ from: 'webby-trace.js', to: 'js/webby-trace.js' }] : [])] : []), ...(usedLibs.has('writer') ? ['blog-text.js', 'webby-write.js'].map((f) => ({ from: f, to: `js/${f}` })) : []), ...[...usedLibs].filter((l) => LIBS[l]).map((l) => ({ from: LIBS[l], to: `js/vendor/${LIBS[l]}` }))] };
}
const takesPasswords = (p) => { let r = false; M.walk(p.root, (n) => { if (n.attrs.type === 'password' || n.fx.writer) r = true; }); return r; };
export const pageFile = fileOf;
function plainExtras(pr, site, online) {
  if (site.assetRoot) return site;
  const moved = checkRedirects(pr).good, files = [...site.files], safe = online ? [['X-Content-Type-Options', 'nosniff'], ['X-Frame-Options', 'SAMEORIGIN'], ['Referrer-Policy', 'strict-origin-when-cross-origin'], ['Strict-Transport-Security', 'max-age=31536000']] : [];
  const rules = [...(safe.length ? [['/', safe]] : []), ...(site.live?.length ? [['/live/', liveHeaders]] : [])];
  if (moved.length) files.push({ path: '_redirects', text: `${forNetlify(moved)}\n` });
  if (rules.length) files.push({ path: '_headers', text: rules.map(([at, l]) => `${at}*\n${l.map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n`).join('') });
  if (site.live?.length) files.push({ path: 'live/.htaccess', text: `<IfModule mod_headers.c>\n${liveHeaders.map(([k, v]) => `  Header set ${k} "${v}"`).join('\n')}\n</IfModule>\n` });
  if (moved.length || rules.length) files.push({ path: 'vercel.json', text: `${JSON.stringify({ $schema: 'https://openapi.vercel.sh/vercel.json', ...(moved.length ? { redirects: forVercel(moved) } : {}), ...(rules.length ? { headers: rules.map(([at, l]) => ({ source: `${at}(.*)`, headers: l.map(([key, value]) => ({ key, value })) })) } : {}) }, null, 2)}\n` });
  return { ...site, files };
}
// keys the person said are meant for everyone, and the ones Webby puts on the page itself
export const openKeys = (pr) => [...(pr.publicKeys || []), pr.data?.supabase?.key, pr.data?.turnstile].filter(Boolean);
// files people added that hold words, which can carry a key as easily as code can
const textFiles = (assets) => Promise.all(assets.filter((a) => /\.(txt|json|m?js|csv|xml|md|env|html?|ya?ml|ini|log|toml)$/i.test(a)).map(async (path) => ({ path, text: await fetch(PROJECT_URL + path.split('/').map(encodeURIComponent).join('/')).then((r) => (r.ok ? r.text() : '')).catch(() => '') })));
export async function finishSite({ shrink = false, online = false, tell } = {}) {
  const pr = state.project;
  let built = buildSite(); const d = dataOf(pr);
  checkKeys([...built.files, { path: 'server/', text: JSON.stringify(d.apis) }, ...await textFiles(built.assets)], openKeys(pr));
  // some sites can't read WebP share images
  if (shrink) built = await shrinkSite(built, new Set([pr.favicon, ...pr.pages.map((p) => p.image)].filter(Boolean)), tell);
  const site = plainExtras(pr, await packageSite(pr, built, fileOf), online);
  checkKeys(site.files.map((f) => ({ ...f, sure: true })));
  return site;
}
