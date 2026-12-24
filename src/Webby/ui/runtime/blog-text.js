/*! blog-text.js */
(function () {
  'use strict';
  const str = (v) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
  const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
  const esc = (v) => str(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const own = /^\/blog\/image\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  const address = (v, kinds) => { try { const u = new URL(str(v)); return kinds.includes(u.protocol) ? u.href : ''; } catch { return ''; } };
  const link = (v) => address(v, ['https:', 'http:', 'mailto:']);
  const image = (v) => (own.test(str(v)) ? v : address(v, ['https:']));
  const VIDEO = { youtube: [/^[\w-]{11}$/, 'https://www.youtube-nocookie.com/embed/'], vimeo: [/^\d{6,12}$/, 'https://player.vimeo.com/video/'] };
  const MARKS = { b: 'strong', i: 'em', s: 's', code: 'code' };
  const list = (v) => (Array.isArray(v) ? v : []);

  function inline(items, depth = 0) {
    if (depth > 12) return '';
    return list(items).map((n) => {
      if (typeof n === 'string') return esc(n);
      if (!Array.isArray(n)) return '';
      if (n[0] === 'br') return '<br>';
      if (n[0] === 'a') { const u = link(n[1]), t = inline(n[2], depth + 1); return u ? `<a href="${esc(u)}" rel="noopener">${t}</a>` : t; }
      return has(MARKS, n[0]) ? `<${MARKS[n[0]]}>${inline(n[1], depth + 1)}</${MARKS[n[0]]}>` : '';
    }).join('');
  }
  const BLOCKS = {
    p: (b) => `<p>${inline(b[1])}</p>`, h2: (b) => `<h2>${inline(b[1])}</h2>`, h3: (b) => `<h3>${inline(b[1])}</h3>`, quote: (b) => `<blockquote>${inline(b[1])}</blockquote>`,
    ul: (b) => `<ul>${list(b[1]).map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`, ol: (b) => `<ol>${list(b[1]).map((i) => `<li>${inline(i)}</li>`).join('')}</ol>`,
    code: (b) => `<pre><code>${esc(b[1])}</code></pre>`, hr: () => '<hr>',
    img: (b) => { const u = image(b[1]); return u ? `<figure><img src="${esc(u)}" alt="${esc(b[2])}" loading="lazy"></figure>` : ''; },
    video: (b) => { const v = has(VIDEO, b[1]) ? VIDEO[b[1]] : null; return v && v[0].test(str(b[2])) ? `<figure class="w-video"><iframe src="${v[1]}${b[2]}" title="Video" loading="lazy" allowfullscreen></iframe></figure>` : ''; },
  };
  function parse(saved) {
    try { const v = JSON.parse(saved || '[]'); if (Array.isArray(v)) return v.filter(Array.isArray); } catch { }
    return String(saved).split(/\n{2,}/).map((t) => ['p', [t]]);
  }
  const render = (saved) => parse(saved).map((b) => (has(BLOCKS, b[0]) ? BLOCKS[b[0]](b) : '')).join('\n');
  const words = (v, depth = 0) => (typeof v === 'string' ? v : !Array.isArray(v) || depth > 14 ? '' : v[0] === 'a' ? words(v[2], depth + 1) : v[0] === 'br' ? ' ' : has(MARKS, v[0]) && v.length === 2 && Array.isArray(v[1]) ? words(v[1], depth + 1) : v.map((x) => words(x, depth + 1)).join(''));
  const plain = (saved, max = 160) => { const t = parse(saved).filter((b) => ['p', 'quote', 'ul', 'ol'].includes(b[0])).map((b) => (['ul', 'ol'].includes(b[0]) ? list(b[1]).map((i) => words(i)).join(', ') : words(b[1]))).join(' ').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1).replace(/\s\S*$/, '')}…` : t; };
  // tags are stored as |one|two|
  const tags = (v) => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[|,]/)).map((t) => String(t).toLowerCase().replace(/[^\p{L}\p{N} -]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 30).trim()).filter(Boolean))].slice(0, 10);
  const packTags = (v) => { const t = tags(v); return t.length ? `|${t.join('|')}|` : null; };
  const slug = (v) => String(v || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/^-+|-+$/g, '');
  function video(v) {
    let u; try { u = new URL(v); } catch { return null; }
    const h = u.hostname.replace(/^(www|m)\./, ''), id = h === 'youtu.be' ? u.pathname.slice(1) : h === 'youtube.com' ? u.searchParams.get('v') || u.pathname.split('/')[2] : h === 'vimeo.com' ? u.pathname.split('/')[1] : '', kind = h === 'vimeo.com' ? 'vimeo' : 'youtube';
    return id && VIDEO[kind][0].test(id) ? [kind, id] : null;
  }
  globalThis.webbyText = { esc, link, image, render, parse, plain, tags, packTags, slug, video };
}());
