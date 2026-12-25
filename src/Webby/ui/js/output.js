export const fileName = (pr, p) => (pr.pages[0] === p ? 'index.html' : pr.notFound === p.id ? '404.html' : `${p.slug}.html`);

export const clean = (u) => { try { const x = new URL(u); return (x.host + x.pathname).replace(/\/index\.html?$/i, '/').replace(/\/$/, '').toLowerCase(); } catch { return u; } };
export const siteOf = (u) => { try { const p = new URL(u).hostname.split('.'); return p.slice(p.length > 2 && p.at(-1).length === 2 && p.at(-2).length <= 3 ? -3 : -2).join('.'); } catch { return ''; } };
// links to the site a project was copied from: a copied page opens, the rest stay put
export function ownLink(pr, v) {
  if (!pr.copied?.length || pr.leave || !/^https?:/i.test(v) || !pr.copied.includes(siteOf(v))) return v;
  const p = pr.pages.find((x) => x.from === clean(v)); if (!p) return '#none';
  return `page:${p.id}`;
}

// pages that run their own code, in a sealed frame
export const short = (s) => { let a = 5381; for (const c of s) a = (a * 33 + c.charCodeAt(0)) >>> 0; return a.toString(36); };
export const CSP = "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; frame-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'";
const SEAL = 'allow-scripts allow-pointer-lock';
export function liveAttrs(l, edit) {
  const some = (o) => Object.keys(o || {}).length > 0, name = JSON.stringify({ ...(some(l.text) ? { text: l.text } : {}), ...(some(l.pics) ? { pics: l.pics } : {}), ...(some(l.three) ? { three: l.three } : {}), ...(some(l.look) ? { look: l.look } : {}), ...(some(l.draw) ? { draw: l.draw } : {}), ...(some(l.tints) ? { tints: l.tints } : {}), ...(some(l.fonts) ? { fonts: l.fonts } : {}), ...(some(l.links) ? { links: l.links } : {}), ...((l.speed ?? 1) !== 1 ? { speed: l.speed } : {}), ...(l.js ? { js: l.js } : {}), ...(l.only ? { only: 1 } : {}), ...(l.rev ? { rev: l.rev } : {}), ...(edit ? { edit: 1 } : {}) });
  return { name, src: `live/${l.dir}/${l.file}?${short(name)}`, sandbox: SEAL, allow: 'autoplay; fullscreen', referrerpolicy: 'no-referrer' };
}
export const held = (src) => `https://app.webby.example/live.html?${encodeURIComponent(src)}`; // inside the app
export const liveHeaders = [['Access-Control-Allow-Origin', '*'], ['Content-Security-Policy', `sandbox ${SEAL}; ${CSP}`]];

export const LANGUAGES = ['ar', 'bg', 'bn', 'ca', 'cs', 'da', 'de', 'el', 'en', 'es', 'et', 'fa', 'fi', 'fr', 'he', 'hi', 'hr', 'hu', 'id', 'it', 'ja', 'ko', 'lt', 'lv', 'ms', 'nb', 'nl', 'pl', 'pt', 'pt-BR', 'ro', 'ru', 'sk', 'sl', 'sr', 'sv', 'th', 'tr', 'uk', 'ur', 'vi', 'zh-Hans', 'zh-Hant'];
export function langName(code) { try { const n = new Intl.DisplayNames([code], { type: 'language' }).of(code); return n[0].toLocaleUpperCase(code) + n.slice(1); } catch { return code; } }
export const isLang = (c) => /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(c);
export const isRtl = (code) => /^(ar|fa|he|ur|ps|sd|yi)\b/.test(code);
export const langsOf = (pr) => (pr.langs || []).filter((l) => isLang(l.code));
export const onlyOnce = (pr, p) => p.id === pr.notFound || (!!pr.data?.blog?.on && [pr.data.blog.page, pr.data.blog.write].includes(p.id));
export const SAID = ['alt', 'placeholder', 'title', 'aria-label'];

export function phrases(node, out = [], parent = null) {
  if (node.hidden) return out;
  const plainHtml = node.html && !/<svg|<script|<style/i.test(node.html) && /[^\s\d\p{P}\p{S}]/u.test(node.html.replace(/<[^>]*>|&\w+;/g, ''));
  if (plainHtml) out.push({ node, key: 'html', from: node.html });
  for (const k of SAID) if (typeof node.attrs?.[k] === 'string' && node.attrs[k].trim()) out.push({ node, key: k, from: node.attrs[k] });
  if (parent?.fx?.tabs) out.push({ node, key: 'name', from: node.name });
  (node.children || []).forEach((c) => phrases(c, out, node));
  return out;
}
export const said = (x, code) => { const t = x.node.tr?.[code]; return t ? (x.key === 'html' || x.key === 'name' ? t[x.key] : t.attrs?.[x.key]) ?? '' : ''; };
export const outdated = (x, code) => { const was = x.node.tr?.[code]?.of?.[x.key]; return !!said(x, code) && was !== undefined && was !== x.from; };
export function translate(x, code, value) {
  const t = ((x.node.tr ||= {})[code] ||= {});
  if (x.key === 'html' || x.key === 'name') { if (value) t[x.key] = value; else delete t[x.key]; }
  else if (value) (t.attrs ||= {})[x.key] = value; else if (t.attrs) delete t.attrs[x.key];
  if (value) (t.of ||= {})[x.key] = x.from; else if (t.of) delete t.of[x.key];
  if (!Object.keys(t).some((k) => k !== 'of' && (k !== 'attrs' || Object.keys(t.attrs).length))) delete x.node.tr[code];
  if (!Object.keys(x.node.tr).length) delete x.node.tr;
}

const PATH = /^\/[A-Za-z0-9\-._~%/]*$/;
export function checkRedirects(pr) {
  const good = [], bad = [], seen = new Set(), pages = new Set(pr.pages.map((p) => `/${fileName(pr, p)}`));
  (pr.redirects || []).forEach((r, i) => {
    const no = (why) => bad.push({ i, why });
    const from = String(r.from || '').trim(), to = String(r.to || '').trim(), many = from.endsWith('/*'), base = many ? from.slice(0, -1) : from, splat = to.endsWith('/*'), tail = splat ? to.slice(0, -1) : to;
    if (!from || !to) return no('Fill in both addresses');
    if (!PATH.test(base) || base.includes('//') || /(^|\/)\.\.?(\/|$)/.test(base)) return no('The old address starts with / and uses plain letters, such as /old-page');
    if (/^\/(api|blog)(\/|$)/.test(base) || base === '/' ) return no(base === '/' ? (many ? 'That would catch every page' : 'The home page can’t be redirected') : 'Webby uses that address itself');
    if (seen.has(from)) return no('That old address is in the list twice');
    if (pages.has(from)) return no('A page already has that address');
    let out;
    if (to.startsWith('/')) { if (!/^\/(?!\/)[A-Za-z0-9\-._~%/?=&#]*$/.test(tail) || tail.includes('\\') || tail.includes('//')) return no('That new address isn’t valid'); out = tail; } else {
      let u; try { u = new URL(tail); } catch { return no('Start the new address with / or https://'); }
      if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.')) return no('Outside addresses have to start with https://');
      out = u.href;
    }
    if (splat && (!many || !out.endsWith('/'))) return no('Only use * in the new address when the old one ends in /*');
    seen.add(from);
    good.push({ i, from, base, many, to: out, splat, code: r.temporary ? 302 : 301 });
  });
  // detect loops
  const hit = (path) => good.find((g) => (g.many ? path.startsWith(g.base) || path === g.base.slice(0, -1) : g.from === path));
  for (const g of [...good]) {
    let path = g.to.startsWith('/') ? g.to.split(/[?#]/)[0] : '', n = 0;
    const seenHere = new Set();
    while (path) { const next = hit(path); if (!next) break; if (seenHere.has(next) || next === g || ++n > 20) { bad.push({ i: g.i, why: 'This goes round in circles' }); good.splice(good.indexOf(g), 1); break; } seenHere.add(next); path = next.to.startsWith('/') ? next.to.split(/[?#]/)[0] : ''; }
  }
  return { good, bad: bad.sort((a, b) => a.i - b.i) };
}
export const forVercel = (list) => list.map((r) => ({ source: r.many ? `${r.base}:rest*` : r.from, destination: r.to + (r.splat ? ':rest*' : ''), statusCode: r.code }));
export const forNetlify = (list) => list.map((r) => `${r.many ? `${r.base}*` : r.from}  ${r.to}${r.splat ? ':splat' : ''}  ${r.code}!`).join('\n');
export const forToml = (list) => list.map((r) => `\n[[redirects]]\n  from = ${JSON.stringify(r.many ? `${r.base}*` : r.from)}\n  to = ${JSON.stringify(r.to + (r.splat ? ':splat' : ''))}\n  status = ${r.code}\n  force = true\n`).join('');
