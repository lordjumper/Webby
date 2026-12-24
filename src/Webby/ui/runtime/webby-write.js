/*! webby-write.js */
(function () {
  'use strict';
  const T = window.webbyText, cfg = window.WEBBY_DATA || {}, demo = cfg.preview && !window.webby.supabase;
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => { if (v === undefined || v === null || v === false) return; if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'text') n.textContent = v; else if (k === 'value') n.value = v; else n.setAttribute(k, v === true ? '' : v); });
    n.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false)); return n;
  };
  const btn = (text, onclick, kind = '') => el('button', { type: 'button', class: `ww-btn ${kind}`, onclick, text });
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const day = (v) => (v ? new Date(`${String(v).slice(0, 10)}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' }) : '');

  const memory = { blog_posts: [...((cfg.samples || {}).blog_posts || [])], blog_comments: [], blog_images: [] };
  const table = (name) => (demo ? {
    list: async () => memory[name].map((r) => ({ ...r })), get: async (id) => ({ ...memory[name].find((r) => r.id === id) }),
    add: async (row) => { const id = String(Date.now()); memory[name].unshift({ ...row, id }); return { id }; },
    change: async (id, row) => { Object.assign(memory[name].find((r) => r.id === id), row); }, remove: async (id) => { memory[name] = memory[name].filter((r) => r.id !== id); },
  } : window.webby.data(name));
  const posts = () => table('blog_posts'), comments = () => table('blog_comments');

  const MARK = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', S: 's', STRIKE: 's', DEL: 's', CODE: 'code' };
  const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'PRE', 'FIGURE', 'HR', 'IMG', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'TABLE', 'TBODY', 'TR']);
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'TITLE', 'META', 'LINK', 'IFRAME', 'OBJECT', 'SVG']);
  function inline(node) {
    const out = [], add = (x) => { if (typeof x === 'string' && typeof out[out.length - 1] === 'string') out[out.length - 1] += x; else out.push(x); };
    node.childNodes.forEach((c) => {
      if (c.nodeType === 3) { const t = c.data.replace(/[\n\t]+/g, ' ').replace(/\u200b/g, ''); if (t) add(t); return; }
      if (c.nodeType !== 1 || SKIP.has(c.tagName.toUpperCase())) return;
      if (c.tagName === 'BR') { out.push(['br']); return; }
      const inner = inline(c); if (!inner.length) return;
      if (c.tagName === 'A' && T.link(c.getAttribute('href'))) out.push(['a', T.link(c.getAttribute('href')), inner]);
      else if (MARK[c.tagName]) out.push([MARK[c.tagName], inner]); else inner.forEach(add);
    });
    return out;
  }
  const trim = (l) => { while (l.length && (l[l.length - 1]?.[0] === 'br' && Array.isArray(l[l.length - 1]) || (typeof l[l.length - 1] === 'string' && !l[l.length - 1].trim()))) l.pop(); return l; };
  function blocks(root) {
    const out = []; let loose = document.createElement('p');
    const flush = () => { const l = trim(inline(loose)); if (l.length) out.push(['p', l]); loose = document.createElement('p'); };
    const text = (kind, n) => { const l = trim(inline(n)); if (l.length) out.push([kind, l]); };
    root.childNodes.forEach((c) => {
      const tag = c.nodeType === 1 ? c.tagName.toUpperCase() : '';
      if (SKIP.has(tag) || (c.nodeType !== 1 && c.nodeType !== 3)) return;
      if (!BLOCK.has(tag)) { if (tag && c.querySelector([...BLOCK].join())) { flush(); out.push(...blocks(c)); } else loose.append(c.cloneNode(true)); return; }
      flush();
      if (tag === 'H1' || tag === 'H2') text('h2', c);
      else if (/^H[3-6]$/.test(tag)) text('h3', c);
      else if (tag === 'BLOCKQUOTE') text('quote', c);
      else if (tag === 'PRE') { if (c.textContent.trim()) out.push(['code', c.textContent.replace(/\n$/, '')]); }
      else if (tag === 'HR') out.push(['hr']);
      else if (tag === 'UL' || tag === 'OL') { const l = [...c.querySelectorAll('li')].map((li) => { const own = li.cloneNode(true); own.querySelectorAll('ul, ol').forEach((x) => x.remove()); return trim(inline(own)); }).filter((x) => x.length); if (l.length) out.push([tag.toLowerCase(), l]); }
      else if (tag === 'IMG' || (tag === 'FIGURE' && !c.dataset.video)) { const i = tag === 'IMG' ? c : c.querySelector('img'), u = i && T.image(i.getAttribute('src')); if (u) out.push(['img', u, i.alt || '']); }
      else if (tag === 'FIGURE') out.push(['video', ...c.dataset.video.split(':')]);
      else if (c.querySelector([...BLOCK].join())) out.push(...blocks(c)); else text('p', c);
    });
    flush(); return out;
  }
  function show(area, saved) {
    area.innerHTML = T.render(saved) || '<p><br></p>'; // render() escapes its input
    let v = 0; const videos = T.parse(saved).filter((b) => b[0] === 'video' && T.render(JSON.stringify([b])));
    area.querySelectorAll('figure').forEach((f) => { f.contentEditable = 'false'; if (f.classList.contains('w-video')) { const b = videos[v++]; f.dataset.video = `${b[1]}:${b[2]}`; f.replaceChildren(el('span', { text: `${b[1] === 'vimeo' ? 'Vimeo' : 'YouTube'} video` })); } });
  }

  async function shrink(file) {
    if (!/^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(file.type)) throw new Error('Choose a PNG, JPG, WebP or GIF picture.');
    let pic; try { pic = await createImageBitmap(file); } catch { throw new Error('That picture could not be opened.'); }
    for (const [size, quality] of [[1800, 0.84], [1600, 0.76], [1200, 0.7], [900, 0.6]]) {
      const k = Math.min(1, size / Math.max(pic.width, pic.height)), c = el('canvas'), g = c.getContext('2d');
      c.width = Math.max(1, Math.round(pic.width * k)); c.height = Math.max(1, Math.round(pic.height * k)); g.drawImage(pic, 0, 0, c.width, c.height);
      let url = c.toDataURL('image/webp', quality);
      if (!url.startsWith('data:image/webp')) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); url = c.toDataURL('image/jpeg', quality); }
      if (url.length < 1300000) return url;
    }
    throw new Error('That picture is too large.');
  }
  async function upload(file) {
    const data = await shrink(file); if (demo) throw new Error('Pictures can be uploaded once the site is online or running with npm run dev.');
    const { id } = await window.webby.data('blog_images').add({ data }, undefined, true); return `/blog/image/${id}`;
  }
  const pick = (then) => { const i = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif' }); i.addEventListener('change', () => i.files[0] && then(i.files[0])); i.click(); };

  let dirty = false;
  addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
  function start(root) {
    const say = el('p', { class: 'ww-say', role: 'status' }), view = el('div', { class: 'ww-view' });
    const tell = (text, good) => { say.textContent = text || ''; say.classList.toggle('is-good', !!good); };
    const wrong = (e) => tell(e.message || 'Something went wrong. Please try again.');
    root.replaceChildren(view, say); root.classList.add('ww');
    const sure = (label, run) => { const b = btn(label, async () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again to delete'; setTimeout(() => { delete b.dataset.sure; b.textContent = label; }, 4000); return; } try { await run(); } catch (e) { wrong(e); } }, 'is-quiet'); return b; };
    const tabs = (on) => el('div', { class: 'ww-bar' }, el('div', { class: 'ww-tabs' }, btn('Posts', () => list(), on === 'posts' ? 'is-on' : ''), cfg.blog?.comments ? btn('Comments', () => talk(), on === 'comments' ? 'is-on' : '') : null), btn('New post', () => write({}), 'is-main'));

    async function list(message) {
      dirty = false; tell(message, true);
      const rows = el('div', { class: 'ww-rows', 'aria-busy': 'true' }); view.replaceChildren(tabs('posts'), rows);
      let from = 0;
      const more = async () => {
        const got = await posts().list({ limit: 50, offset: from, sort: '-created_at' }); from += got.length;
        got.forEach((p) => rows.append(el('button', { type: 'button', class: 'ww-row', onclick: async () => { try { tell(''); write(await posts().get(p.id)); } catch (e) { wrong(e); } } }, el('span', { class: 'ww-name', text: p.title }), el('span', { class: `ww-state ${p.published ? 'is-live' : ''}`, text: p.published ? 'Published' : 'Draft' }), el('span', { class: 'ww-day', text: day(p.published_on || p.created_at) }))));
        if (got.length === 50) { const b = btn('Show more', () => { b.remove(); more().catch(wrong); }); rows.append(b); }
        if (!from) rows.append(el('p', { text: 'No posts yet. Write the first one.' }));
      };
      try { await more(); } catch (e) { wrong(e); }
      rows.removeAttribute('aria-busy');
    }

    async function talk() {
      tell(''); const rows = el('div', { class: 'ww-rows' }); view.replaceChildren(tabs('comments'), rows);
      try {
        const got = await comments().list({ limit: 100, sort: '-created_at' }), names = new Map((await posts().list({ limit: 100 })).map((p) => [p.id, p.title]));
        got.forEach((c) => {
          const state = el('span', { class: `ww-state ${c.approved ? 'is-live' : ''}`, text: c.approved ? 'Visible' : 'Waiting' });
          const flip = btn(c.approved ? 'Hide' : 'Approve', async () => { try { await comments().change(c.id, { approved: !c.approved }); talk(); } catch (e) { wrong(e); } });
          const row = el('div', { class: 'ww-comment' }, el('p', {}, el('strong', { text: c.name }), ` on ${names.get(c.post) || 'an older post'}, ${day(c.created_at)} `, state), el('p', { class: 'ww-said', text: c.comment }), el('div', { class: 'ww-tabs' }, flip, sure('Delete', async () => { await comments().remove(c.id); row.remove(); })));
          rows.append(row);
        });
        if (!got.length) rows.append(el('p', { text: 'No comments yet.' }));
      } catch (e) { wrong(e); }
    }

    function write(p) {
      let id = p.id, live = !!p.published, cover = p.cover || '', ownSlug = !!p.slug, range = null;
      const touch = () => { dirty = true; tell(''); };
      const field = (label, props, tag = 'input') => { const i = el(tag, { 'aria-label': label, oninput: touch, ...props }); return [i, el('label', {}, el('span', { text: label }), i)]; };
      const title = el('textarea', { class: 'ww-title', rows: 1, maxlength: 200, placeholder: 'Title', 'aria-label': 'Title', value: p.title || '', oninput: () => { touch(); grow(); if (!ownSlug) slug.value = T.slug(title.value); } });
      const grow = () => { title.style.height = 'auto'; title.style.height = `${title.scrollHeight}px`; };
      const [slug, slugBox] = field('Address', { value: p.slug || '', maxlength: 100, oninput: () => { ownSlug = true; touch(); } }), [summary, sumBox] = field('Summary', { value: p.summary || '', maxlength: 300, rows: 3 }, 'textarea');
      const [tags, tagBox] = field('Tags, separated by commas', { value: T.tags(p.tags).join(', ') }), [author, byBox] = field('Author', { value: p.author || '', maxlength: 80 }), [date, dayBox] = field('Date', { type: 'date', value: String(p.published_on || '').slice(0, 10) });
      const pic = el('div', { class: 'ww-cover' });
      const drawCover = () => { const u = T.image(cover); pic.replaceChildren(el('span', { text: 'Cover picture' }), ...(u ? [el('img', { src: u, alt: '' })] : []), el('div', { class: 'ww-tabs' }, btn(u ? 'Replace' : 'Upload', () => pick(async (f) => { try { tell('Uploading…', true); cover = await upload(f); touch(); drawCover(); } catch (e) { wrong(e); } })), btn('Use an address', () => ask('Address of the picture', 'https://', '', (v) => { if (!T.image(v)) return 'Use a full address starting with https://'; cover = v; touch(); drawCover(); return ''; })), u ? btn('Remove', () => { cover = ''; touch(); drawCover(); }) : null)); };

      const area = el('div', { class: 'ww-area w-post', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Post', oninput: touch });
      show(area, p.body);
      const askBox = el('form', { class: 'ww-ask', hidden: true });
      function ask(label, ph, value, done, extra) {
        const i = el('input', { placeholder: ph, value, 'aria-label': label }), why = el('small', {});
        const close = () => { askBox.hidden = true; };
        askBox.replaceChildren(el('label', {}, el('span', { text: label }), i), el('button', { type: 'submit', class: 'ww-btn is-main', text: 'OK' }), ...(extra ? [btn(extra[0], () => { close(); extra[1](); })] : []), btn('Cancel', close), why);
        askBox.onsubmit = (e) => { e.preventDefault(); const bad = done(i.value.trim()); if (bad) why.textContent = bad; else close(); };
        askBox.hidden = false; i.focus(); i.select();
      }
      const keep = () => { const s = getSelection(); if (s.rangeCount && area.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange(); };
      const back = () => { if (document.activeElement === area) { keep(); return; } area.focus();
        if (range) { const s = getSelection(); s.removeAllRanges(); s.addRange(range); } };
      const run = (cmd, v) => { back(); document.execCommand('styleWithCSS', false, false); document.execCommand(cmd, false, v); keep(); touch(); marks(); };
      const inBlock = () => (document.queryCommandValue('formatBlock') || '').toLowerCase();
      const block = (tag) => run('formatBlock', inBlock() === tag ? 'p' : tag);
      const place = (b) => {
        const box = el('div'); show(box, JSON.stringify([b])); const n = box.firstElementChild, next = el('p', {}, el('br'));
        if (document.activeElement === area) keep();
        let at = range && area.contains(range.startContainer) ? range.startContainer : area.lastChild; while (at && at.parentNode !== area) at = at.parentNode;
        if (at) at.after(n, next); else area.append(n, next); if (at && at.tagName === 'P' && !at.textContent.trim()) at.remove();
        const r = document.createRange(); r.setStart(next, 0); area.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); range = r; touch(); return n;
      };
      const describe = (f) => { const i = f.querySelector('img'); if (i) ask('Describe the picture for people who can’t see it', 'A red boat on the beach', i.alt, (v) => { i.alt = v; touch(); return ''; }, ['Remove picture', () => { f.remove(); touch(); }]); else ask('Video', '', f.dataset.video, () => '', ['Remove video', () => { f.remove(); touch(); }]); };
      const addPicture = async (file) => { try { tell('Uploading…', true); const u = await upload(file); tell(''); describe(place(['img', u, ''])); } catch (e) { wrong(e); } };
      const TOOLS = [
        ['B', 'Bold', () => run('bold'), 'bold'], ['I', 'Italic', () => run('italic'), 'italic'], ['S', 'Strike through', () => run('strikeThrough'), 'strikeThrough'], '|',
        ['Heading', 'Heading', () => block('h2'), 'h2'], ['Small heading', 'Small heading', () => block('h3'), 'h3'], ['Quote', 'Quote', () => block('blockquote'), 'blockquote'], ['Code', 'Code', () => block('pre'), 'pre'], '|',
        ['List', 'Bulleted list', () => run('insertUnorderedList'), 'insertUnorderedList'], ['1, 2, 3', 'Numbered list', () => run('insertOrderedList'), 'insertOrderedList'], ['Line', 'Dividing line', () => place(['hr'])], '|',
        ['Link', 'Link', () => { const a = range && (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest('a'); if (!a && (!range || range.collapsed)) return tell('Select the words to link first.'); ask('Address', 'https://', a ? a.getAttribute('href') : '', (v) => { const u = T.link(/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(v) ? `https://${v}` : v); if (!u) return 'Use a full address starting with https://'; if (a) { a.setAttribute('href', u); touch(); } else run('createLink', u); return ''; }, a ? ['Remove link', () => { a.replaceWith(...a.childNodes); touch(); }] : null); }],
        ['Picture', 'Add a picture', () => pick(addPicture)], ['Picture by address', 'Add a picture from the web', () => ask('Address of the picture', 'https://', '', (v) => { if (!T.image(v)) return 'Use a full address starting with https://'; setTimeout(() => describe(place(['img', v, '']))); return ''; })],
        ['Video', 'Add a YouTube or Vimeo video', () => ask('YouTube or Vimeo address', 'https://', '', (v) => { const x = T.video(v); if (!x) return 'That isn’t a YouTube or Vimeo address.'; place(['video', ...x]); return ''; })],
      ];
      const bar = el('div', { class: 'ww-tools', role: 'toolbar', 'aria-label': 'Formatting', onmousedown: (e) => { if (e.target.closest('button')) e.preventDefault(); } }, TOOLS.map((t) => { if (t === '|') return el('i', {}); const b = btn(t[0], t[2], 'is-tool'); b.title = t[1]; b.setAttribute('aria-label', t[1]); if (t[3]) b.dataset.mark = t[3]; return b; }));
      const marks = () => { const now = inBlock(); bar.querySelectorAll('[data-mark]').forEach((b) => { const m = b.dataset.mark; let on = false; try { on = /^(h2|h3|pre|blockquote)$/.test(m) ? now === m : document.queryCommandState(m); } catch { } b.setAttribute('aria-pressed', on); }); };
      area.addEventListener('input', (e) => { if (e.inputType !== 'insertParagraph') return; const s = getSelection(), n = s.anchorNode, at = (n?.nodeType === 1 ? n : n?.parentElement)?.closest('h2, h3, blockquote'); if (at && area.contains(at) && !at.textContent.trim()) document.execCommand('formatBlock', false, 'p'); });
      const follow = () => { if (!area.isConnected) { document.removeEventListener('selectionchange', follow); return; } if (document.activeElement === area) { keep(); marks(); } };
      document.addEventListener('selectionchange', follow);
      area.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); const f = e.target.closest('figure'); if (f) describe(f); });
      area.addEventListener('paste', (e) => {
        e.preventDefault(); const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/')), html = e.clipboardData.getData('text/html'), text = e.clipboardData.getData('text/plain');
        if (file && !text) { addPicture(file); return; }
        // parse pasted HTML in an inert document
        const b = html ? blocks(new DOMParser().parseFromString(html, 'text/html').body) : [];
        if (b.length > 1 || (b.length && b[0][0] !== 'p')) { const box = el('div'); show(box, JSON.stringify(b)); document.execCommand('insertHTML', false, box.innerHTML); } else if (b.length) document.execCommand('insertHTML', false, T.render(JSON.stringify(b)).replace(/^<p>|<\/p>$/g, '')); else document.execCommand('insertText', false, text);
        touch();
      });
      area.addEventListener('dragover', (e) => e.preventDefault());
      area.addEventListener('drop', (e) => { const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')); e.preventDefault(); if (f) addPicture(f); });

      const acts = el('div', { class: 'ww-tabs' });
      const drawActs = () => acts.replaceChildren(...[live && !demo ? el('a', { class: 'ww-btn is-quiet', href: `/blog/${encodeURIComponent(slug.value)}`, target: '_blank', rel: 'noopener', text: 'View' }) : null, id ? sure('Delete', async () => { await posts().remove(id); list('Post deleted.'); }) : null, live ? btn('Unpublish', () => save(false)) : btn('Save draft', () => save(false)), btn(live ? 'Save changes' : 'Publish', () => save(true), 'is-main')].filter(Boolean));
      async function save(publish) {
        const name = title.value.replace(/\s+/g, ' ').trim(); if (!name) { tell('Give the post a title first.'); title.focus(); return; }
        const b = blocks(area); slug.value = T.slug(slug.value) || T.slug(name) || `post-${Date.now().toString(36)}`; if (publish && !date.value) date.value = today();
        const row = { title: name, slug: slug.value, summary: summary.value.trim() || null, cover: cover || null, tags: T.packTags(tags.value), author: author.value.trim() || null, published_on: date.value || null, published: publish, body: JSON.stringify(b) };
        if (row.body.length > 200000) { tell('This post is too long. Split it in two.'); return; }
        acts.querySelectorAll('button').forEach((x) => { x.disabled = true; });
        try {
          if (id) await posts().change(id, row); else id = (await posts().add(row, undefined, true)).id;
          const was = live; live = publish; dirty = false; ownSlug = true; tell(publish ? (was ? 'Changes saved. They show within a minute.' : 'Published.') : was ? 'Unpublished. It can take a minute to disappear.' : 'Draft saved.', true);
        } catch (e) { tell(e.message === 'That already exists.' ? 'Another post already has that address. Change it and save again.' : e.message); }
        drawActs();
      }
      const leave = btn('All posts', () => { if (dirty && !leave.dataset.sure) { leave.dataset.sure = 1; leave.textContent = 'Leave without saving?'; setTimeout(() => { delete leave.dataset.sure; leave.textContent = 'All posts'; }, 4000); return; } list(); }, 'is-quiet');
      drawCover(); drawActs();
      view.replaceChildren(el('div', { class: 'ww-bar' }, leave, acts), el('div', { class: 'ww-edit' }, el('div', { class: 'ww-main' }, title, bar, askBox, area), el('div', { class: 'ww-side' }, pic, sumBox, tagBox, byBox, dayBox, slugBox)));
      grow(); document.execCommand('defaultParagraphSeparator', false, 'p'); if (!p.id) title.focus();
    }

    (async () => {
      if (demo) { tell('Trying it out: nothing you write here is kept.', true); await list('Trying it out: nothing you write here is kept.'); return; }
      const me = await window.webby.auth.user();
      if (!me) { view.replaceChildren(el('p', {}, 'Sign in to write. ', cfg.signIn ? el('a', { href: `${cfg.signIn}?next=${encodeURIComponent(location.pathname)}`, text: 'Sign in' }) : '')); return; }
      if (!me.admin) { view.replaceChildren(el('p', { text: `${me.email || 'This account'} can’t write here. The site’s owner can add it as an admin; SETUP.md in the site’s folder says how.` }), btn('Sign out', () => window.webby.auth.signOut())); return; }
      await list();
    })().catch(wrong);
  }
  const go = () => document.querySelectorAll('[data-writer]').forEach(start);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
}());
