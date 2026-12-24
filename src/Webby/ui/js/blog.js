import * as M from './model.js';
import { dataOf } from './integrations.js';

export function blogKit({ N, H, P, Btn, Ghost, Box, Stack, Row, Grid, Sec, Field, theme }) {
  const show = (field) => ({ 'show-field': { field } }), part = (p) => ({ post: { part: p } });
  const link = (label, href, css = '', x = {}) => N('button', label, `color:inherit;font-size:16px;${css}`, { html: label, attrs: { href }, hover: 'opacity:.65', ...x });
  const small = 'font-size:16px;color:var(--muted)';

  const entry = () => Box('Post in list', 'display:grid;grid-template-columns:minmax(0, 1fr) auto;gap:20px 48px;align-items:start;padding:36px 0;border-width:1px 0 0 0;border-style:solid;border-color:var(--line)', [
    Stack('gap:12px;align-items:flex-start', [
      N('text', 'Date', small, { html: '2 March 2026', fx: show('published_on') }),
      N('button', 'Post title', 'font-family:var(--font-head);font-size:clamp(28px, 3.4vw, 46px);font-weight:600;line-height:1.1;letter-spacing:-0.03em;color:inherit;overflow-wrap:anywhere', { html: 'The title of a post', attrs: { href: 'blog:post' }, hover: 'color:var(--accent)', fx: { ...show('title'), 'post-link': { on: true } } }),
      P('A sentence or two that says what it is about.', 'max-width:58ch;font-size:20px', { name: 'Summary', fx: show('summary') }), Box('Tags', 'min-height:0', [], { fx: show('tags') })]),
    N('image', 'Cover', 'width:240px;aspect-ratio:4 / 3;object-fit:cover;border-radius:10px', { attrs: { src: '', alt: '' }, fx: show('cover'), mobile: 'width:100%;grid-row:1' }),
  ], { mobile: 'grid-template-columns:minmax(0, 1fr)' });
  const list = () => Box('Post list', 'display:flex;flex-direction:column;width:100%', [entry()], { fx: { list: { table: 'blog_posts', limit: 10, sort: '-published_on', more: true, empty: 'No posts yet.' } } });

  const article = () => Stack('gap:28px;width:100%;max-width:740px;margin:0 auto', [
    H('The title of a post', 'font-size:clamp(38px, 6vw, 72px);line-height:1.04;overflow-wrap:anywhere', { tag: 'h1', name: 'Post title', fx: part('title') }),
    Row('gap:6px 18px', [N('text', 'Date', small, { html: '2 March 2026', fx: part('date') }), N('text', 'Author', small, { html: 'By you', fx: part('author') }), Box('Tags', 'min-height:0', [], { fx: part('tags') })]),
    N('image', 'Cover', 'width:100%;height:auto;border-radius:14px', { attrs: { src: '', alt: '' }, fx: part('cover') }),
    N('text', 'Post text', 'font-size:21px;line-height:1.7;overflow-wrap:anywhere', { tag: 'div', html: '<p>Your post appears here. Change how this text looks, and every post follows.</p><h2>A heading inside a post</h2><p>Posts can hold <strong>bold</strong> and <em>italic</em> words, links, lists, quotes, code, pictures and videos.</p><blockquote>A quote stands out a little.</blockquote>', fx: part('body') }),
  ], { tag: 'article', name: 'Article' });

  const comments = () => Box('Comments', 'display:flex;flex-direction:column;gap:28px;width:100%;max-width:740px;margin:0 auto;padding-top:56px;border-width:1px 0 0 0;border-style:solid;border-color:var(--line)', [
    H('Comments', 'font-size:32px', { tag: 'h2' }),
    Box('Comment list', 'display:flex;flex-direction:column;gap:26px', [Stack('gap:6px', [Row('gap:12px', [N('text', 'Name', 'font-weight:600', { html: 'A reader', fx: show('name') }), N('text', 'Date', small, { html: 'Today', fx: show('created_at') })]), P('What they had to say.', 'color:var(--ink);white-space:pre-wrap', { name: 'Comment', fx: show('comment') }), Ghost('Delete', 'padding:6px 12px;font-size:14px;align-self:flex-start', { tag: 'button', name: 'Delete button', attrs: {}, fx: { delete: { on: true } } })], { name: 'Comment' })],
      { fx: { list: { table: 'blog_comments', post: true, limit: 50, sort: 'created_at', more: true, empty: 'No comments yet.' } } }),
    N('form', 'Comment form', 'display:flex;flex-direction:column;gap:14px', { attrs: { method: 'post' }, fx: { save: { table: 'blog_comments', post: true, thanks: 'Thank you. New comments may be checked before they appear.' } }, children: [Field('Name', { name: 'name', required: true, maxlength: '60', autocomplete: 'name' }), Field('Comment', { name: 'comment', required: true, maxlength: '2000', rows: '4' }, 'textarea'), Btn('Post comment', 'align-self:flex-start', { tag: 'button', attrs: { type: 'submit' } })] }),
  ], { fx: { comments: { on: true } } });

  const writer = () => Box('Writing screen', 'width:100%;min-height:420px', [H('Your posts', 'font-size:32px', { tag: 'h2' }), P('Posts, drafts, pictures and comments appear here. Press Preview to try the editor.', 'max-width:52ch')], { fx: { writer: { on: true } } });

  const authForm = (kind, button) => N('form', 'Email form', 'display:flex;flex-direction:column;gap:14px;width:100%', { attrs: { method: 'post' }, fx: { 'auth-form': { kind } }, children: [Field('Email', { type: 'email', name: 'email', required: true, autocomplete: 'email' }), Field('Password', { type: 'password', name: 'password', required: true, ...(kind === 'signup' ? { minlength: '10' } : {}), autocomplete: kind === 'signup' ? 'new-password' : 'current-password' }), Btn(button, 'text-align:center', { tag: 'button', attrs: { type: 'submit' } })] });
  const provider = (p, name) => Ghost(`Continue with ${name}`, 'width:100%;text-align:center', { tag: 'button', name: `${name} button`, attrs: {}, fx: { 'signin-with': { provider: p } } });
  const signIn = () => Stack('gap:18px;width:100%;max-width:400px;margin:0 auto', [H('Sign in', 'font-size:44px', { tag: 'h1' }), provider('google', 'Google'), provider('github', 'GitHub'), authForm('signin', 'Sign in'),
    N('box', 'New account', 'padding-top:10px', { tag: 'details', children: [N('text', 'Question', 'font-size:17px;padding-bottom:16px', { tag: 'summary', html: 'I don’t have an account yet' }), authForm('signup', 'Create account')] })], { name: 'Sign in' });

  const bar = (name) => N('section', 'Navigation', 'display:flex;align-items:center;justify-content:space-between;gap:24px;padding:22px 6vw', { tag: 'header', children: [link(name, 'blog:home', 'font-family:var(--font-head);font-weight:700;font-size:21px;letter-spacing:-0.02em', { name: 'Logo' }), Row('gap:26px', [link('Posts', 'blog:home'), link('RSS', '/blog/feed.xml')])] });
  const foot = (name) => N('section', 'Footer', 'display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap;padding:48px 6vw;border-width:1px 0 0 0;border-style:solid;border-color:var(--line)', { tag: 'footer', children: [N('text', 'Brand', 'font-weight:600', { html: name }), link('Write', 'blog:write', 'color:var(--muted)')] });
  const home = (name = 'Loose Ends', line = 'Notes on mending things, mostly slowly.') => [bar(name), Sec('Intro', 'padding-top:72px;padding-bottom:72px;gap:24px', [H(name, 'font-size:clamp(64px, 13vw, 210px);line-height:.9;letter-spacing:-0.06em;font-weight:700', { tag: 'h1', fx: { text: { effect: 'rise', by: 'chars', stagger: 28, duration: 900 } } }), P(line, 'font-size:24px;max-width:34ch')], { mobile: 'padding-top:40px;padding-bottom:40px' }), Sec('Posts', 'padding-top:0;padding-bottom:120px', [list()]), foot(name)];

  function addBlog(pr, home0) {
    const d = dataOf(pr), brand = home0 ? 'Loose Ends' : pr.name.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const page = (name, sections, x = {}) => { const p = M.newPage(pr, name, sections); let s = p.slug; for (let i = 2; pr.pages.some((q) => q !== p && q.slug === s); i++) s = `${p.slug}-${i}`; p.slug = s; return Object.assign(p, x); };
    const homePage = home0 || page('Blog', home(brand, 'New posts, newest first.'));
    const postPage = page('Post', [bar(brand), Sec('Post', 'padding-top:64px;gap:80px', [article(), comments()], { mobile: 'padding-top:32px' }), foot(brand)]);
    const writePage = page('Write', [Sec('Write', 'padding-top:40px;padding-bottom:80px;gap:32px', [Row('justify-content:space-between', [link(brand, 'blog:home', 'font-family:var(--font-head);font-weight:700;font-size:21px', { name: 'Logo' }), Box('Signed-in area', 'display:flex;align-items:center;gap:16px', [N('text', 'Person’s name', small, { html: 'Name', fx: { me: { on: true } } }), Ghost('Sign out', 'padding:9px 16px;font-size:15px', { tag: 'button', attrs: {}, fx: { signout: { on: true } } })], { fx: { for: { who: 'in' } } })]), writer()])], { guard: true });
    const has = pr.pages.some((p) => p.id === d.auth.signIn);
    if (!has) d.auth.signIn = page('Sign in', [bar(brand), Sec('Sign in', 'min-height:70vh;padding-top:64px', [signIn()])]).id;
    if (!d.db) d.db = 'supabase';
    if (!d.auth.on) { d.auth.on = true; d.auth.email = true; if (!pr.pages.some((p) => p.id === d.auth.after)) d.auth.after = writePage.id; }
    d.blog = { on: true, home: homePage.id, page: postPage.id, write: writePage.id, comments: 'user', approve: true };
    const to = { 'blog:home': homePage.id, 'blog:post': postPage.id, 'blog:write': writePage.id };
    pr.pages.forEach((p) => M.walk(p.root, (n) => { if (to[n.attrs.href]) n.attrs.href = `page:${to[n.attrs.href]}`; }));
    return homePage;
  }
  const items = [
    ['b-posts', 'Post list', 'newspaper', list], ['b-article', 'Post', 'file-text', article], ['b-comments', 'Comments', 'messages-square', comments], ['b-writer', 'Writing screen', 'pencil', writer],
  ];
  const template = { key: 'blog', name: 'Blog', note: 'Posts, comments and a private editor', theme: theme(['#fbf0ef', '#f3dfdd', '#2a1216', '#75545a', '#e2c6c4', '#b01e3c', '#ffffff'], 'Manrope', 'Newsreader'), smooth: false, sections: () => home(), setup: (pr) => addBlog(pr, pr.pages[0]) };
  return { items, template, addBlog };
}
