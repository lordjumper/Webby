import { fileName, checkRedirects, forVercel, forToml, liveHeaders } from './output.js';
export const DBS = { supabase: 'Supabase', postgres: 'PostgreSQL', mysql: 'MySQL', mongo: 'MongoDB' };
export const DB_NOTES = {
  supabase: 'Pages talk to Supabase directly. Its row level security decides who sees what.',
  postgres: 'Neon, Railway, Render, Amazon RDS, CockroachDB or your own server.', mysql: 'PlanetScale, TiDB, Amazon RDS, MariaDB or your own server.', mongo: 'MongoDB Atlas or your own server.',
};
// id: [name, icon, works without Supabase, where to get the keys]
export const SIGNINS = {
  google: ['Google', 'chrome', 1, 'https://console.cloud.google.com/apis/credentials'], microsoft: ['Microsoft', 'layout-grid', 1, 'https://entra.microsoft.com'], github: ['GitHub', 'github', 1, 'https://github.com/settings/developers'],
  apple: ['Apple', 'apple', 0], facebook: ['Facebook', 'facebook', 0], twitter: ['X', 'at-sign', 0], discord: ['Discord', 'message-circle', 1, 'https://discord.com/developers/applications'], linkedin: ['LinkedIn', 'linkedin', 1, 'https://www.linkedin.com/developers/apps'],
  slack: ['Slack', 'slack', 1, 'https://api.slack.com/apps'], gitlab: ['GitLab', 'gitlab', 1, 'https://gitlab.com/-/user_settings/applications'], spotify: ['Spotify', 'music', 1, 'https://developer.spotify.com/dashboard'], twitch: ['Twitch', 'tv', 0],
  oidc: ['Company sign-on', 'building-2', 2, 'your Auth0, Okta, Cognito, Clerk or Keycloak dashboard'],
};
export const FIELD_TYPES = { text: 'Short text', longtext: 'Long text', email: 'Email', url: 'Web address', number: 'Number', integer: 'Whole number', yesno: 'Yes / no', date: 'Date', choice: 'Choice', link: 'Link to a table' };
export const RULES = { admin: 'Only admins', owner: 'Whoever created it', user: 'Anyone signed in', anyone: 'Everyone' };

export const dataOf = (pr) => (pr.data ||= { db: '', supabase: { url: '', key: '' }, tables: [], auth: { on: false, email: true, providers: [], issuer: '', signIn: '', after: '' }, apis: [], widgets: {}, consent: true, turnstile: '' });
export const blogOf = (d) => (d.db && d.blog?.on ? d.blog : null);
function blogTables(b) {
  const admin = { create: 'admin', update: 'admin', delete: 'admin' }, F = (name, type, x) => ({ name, type, ...x });
  return [
    { name: 'blog_posts', publicWhen: 'published', access: { read: 'anyone', ...admin }, fields: [F('title', 'text', { required: true, max: 200 }), F('slug', 'text', { required: true, unique: true, max: 100, slug: true }), F('summary', 'text', { max: 300 }), F('cover', 'text', { max: 500 }), F('tags', 'tags', { max: 320 }), F('author', 'text', { max: 80 }), F('published_on', 'date'), F('published', 'yesno'), F('body', 'longtext', { max: 200000, big: true })] },
    { name: 'blog_images', access: { read: 'admin', ...admin }, fields: [F('data', 'longtext', { required: true, max: 1400000, big: true, picture: true })] },
    ...(b.comments ? [{ name: 'blog_comments', within: 'post', ...(b.approve === false ? {} : { publicWhen: 'approved' }), access: { read: 'anyone', create: b.comments, update: 'admin', delete: 'owner' }, fields: [F('post', 'link', { to: 'blog_posts', required: true }), F('name', 'text', { required: true, max: 60 }), F('comment', 'longtext', { required: true, max: 2000 }), F('approved', 'yesno', { locked: true })] }] : []),
  ];
}
export const allTables = (d) => { const b = blogOf(d); return b ? [...d.tables, ...blogTables(b)] : d.tables; };
export const usesServer = (d) => (!!d.db && d.db !== 'supabase') || d.apis.length > 0 || !!blogOf(d);
export const isHosted = (d) => !!d.db || d.apis.length > 0;

const bearer = (k) => [{ name: 'Authorization', value: `Bearer {{${k}}}` }];
const msg = [{ name: 'name', max: 100 }, { name: 'email', max: 200 }, { name: 'message', required: true, max: 4000 }];
const TEXT = 'New message from {name} ({email})\n\n{message}';
const hook = (name, url, key, where, body) => ({ name, access: 'anyone', perMinute: 5, method: 'POST', url, params: msg, body, quiet: true, env: { [key]: where } });
export const SERVICES = [
  { group: 'Payments', items: [
    ['stripe', 'Stripe checkout', { name: 'checkout', access: 'anyone', perMinute: 10, method: 'POST', url: 'https://api.stripe.com/v1/checkout/sessions', headers: bearer('STRIPE_SECRET_KEY'), form: true, body: { mode: 'payment', 'line_items[0][price]': '{{STRIPE_PRICE_ID}}', 'line_items[0][quantity]': '1', success_url: '{{SITE_URL}}/?paid=1', cancel_url: '{{SITE_URL}}/' }, pick: 'url', redirect: true, env: { STRIPE_SECRET_KEY: 'Stripe > Developers > API keys. A restricted key that can only write Checkout Sessions is safest.', STRIPE_PRICE_ID: 'Stripe > Product catalogue > your product > the price’s id' } }],
  ] },
  { group: 'Email and messages', items: [
    ['resend', 'Resend', { name: 'contact', access: 'anyone', perMinute: 5, method: 'POST', url: 'https://api.resend.com/emails', headers: bearer('RESEND_API_KEY'), params: msg, body: { from: '{{EMAIL_FROM}}', to: ['{{EMAIL_TO}}'], subject: 'New message from the website', text: TEXT }, quiet: true, env: { RESEND_API_KEY: 'resend.com/api-keys, with sending access only', EMAIL_FROM: 'An address on a domain you verified', EMAIL_TO: 'Where messages should arrive' } }],
    ['sendgrid', 'SendGrid', { name: 'contact', access: 'anyone', perMinute: 5, method: 'POST', url: 'https://api.sendgrid.com/v3/mail/send', headers: bearer('SENDGRID_API_KEY'), params: msg, body: { personalizations: [{ to: [{ email: '{{EMAIL_TO}}' }] }], from: { email: '{{EMAIL_FROM}}' }, subject: 'New message from the website', content: [{ type: 'text/plain', value: TEXT }] }, quiet: true, env: { SENDGRID_API_KEY: 'SendGrid > Settings > API Keys, with Mail Send only', EMAIL_FROM: 'A verified sender', EMAIL_TO: 'Where messages should arrive' } }],
    ['postmark', 'Postmark', { name: 'contact', access: 'anyone', perMinute: 5, method: 'POST', url: 'https://api.postmarkapp.com/email', headers: [{ name: 'X-Postmark-Server-Token', value: '{{POSTMARK_TOKEN}}' }], params: msg, body: { From: '{{EMAIL_FROM}}', To: '{{EMAIL_TO}}', Subject: 'New message from the website', TextBody: TEXT }, quiet: true, env: { POSTMARK_TOKEN: 'Postmark > your server > API Tokens', EMAIL_FROM: 'A verified sender', EMAIL_TO: 'Where messages should arrive' } }],
    ['slack', 'Slack message', hook('slack', 'https://hooks.slack.com/services/{{SLACK_WEBHOOK_PATH}}', 'SLACK_WEBHOOK_PATH', 'The part of your Slack webhook address after /services/', { text: 'New message from the website', blocks: [{ type: 'section', text: { type: 'plain_text', text: TEXT } }] })],
    ['discord', 'Discord message', hook('discord', 'https://discord.com/api/webhooks/{{DISCORD_WEBHOOK_PATH}}', 'DISCORD_WEBHOOK_PATH', 'The part of your Discord webhook address after /webhooks/', { content: TEXT, allowed_mentions: { parse: [] } })],
    ['telegram', 'Telegram message', { ...hook('telegram', 'https://api.telegram.org/bot{{TELEGRAM_BOT_TOKEN}}/sendMessage', 'TELEGRAM_BOT_TOKEN', 'From @BotFather in Telegram', { chat_id: '{{TELEGRAM_CHAT_ID}}', text: TEXT }), env: { TELEGRAM_BOT_TOKEN: 'From @BotFather in Telegram', TELEGRAM_CHAT_ID: 'The chat that should get the messages' } }],
    ['twilio', 'Text message (Twilio)', { name: 'sms', access: 'anyone', perMinute: 2, method: 'POST', form: true, url: 'https://api.twilio.com/2010-04-01/Accounts/{{TWILIO_ACCOUNT_SID}}/Messages.json', headers: [{ name: 'Authorization', value: '{{TWILIO_ACCOUNT_SID}}:{{TWILIO_AUTH_TOKEN}}', basic: true }], params: [{ name: 'message', required: true, max: 300 }], body: { To: '{{TWILIO_TO}}', From: '{{TWILIO_FROM}}', Body: '{message}' }, quiet: true, env: { TWILIO_ACCOUNT_SID: 'Twilio console home page', TWILIO_AUTH_TOKEN: 'Twilio console home page', TWILIO_FROM: 'Your Twilio number', TWILIO_TO: 'Your own number. Visitors can’t change it.' } }],
  ] },
  { group: 'Newsletters and customers', items: [
    ['mailchimp', 'Mailchimp', { name: 'subscribe', access: 'anyone', perMinute: 5, method: 'POST', url: 'https://us1.api.mailchimp.com/3.0/lists/{{MAILCHIMP_AUDIENCE_ID}}/members', headers: [{ name: 'Authorization', value: 'site:{{MAILCHIMP_API_KEY}}', basic: true }], params: [{ name: 'email', required: true, max: 200 }], body: { email_address: '{email}', status: 'pending' }, quiet: true, env: { MAILCHIMP_API_KEY: 'Mailchimp > Profile > Extras > API keys. Change us1 in the address to the ending of your key.', MAILCHIMP_AUDIENCE_ID: 'Audience > Settings > Audience name and defaults' } }],
    ['brevo', 'Brevo', { name: 'subscribe', access: 'anyone', perMinute: 5, method: 'POST', url: 'https://api.brevo.com/v3/contacts', headers: [{ name: 'api-key', value: '{{BREVO_API_KEY}}' }], params: [{ name: 'email', required: true, max: 200 }], body: { email: '{email}' }, quiet: true, env: { BREVO_API_KEY: 'Brevo > SMTP and API > API keys' } }],
    ['hubspot', 'HubSpot contact', { name: 'lead', access: 'anyone', perMinute: 5, method: 'POST', url: 'https://api.hubapi.com/crm/v3/objects/contacts', headers: bearer('HUBSPOT_TOKEN'), params: [{ name: 'email', required: true, max: 200 }, { name: 'name', max: 100 }], body: { properties: { email: '{email}', firstname: '{name}' } }, quiet: true, env: { HUBSPOT_TOKEN: 'HubSpot > Settings > Private apps, with contacts write only' } }],
  ] },
  { group: 'AI', items: [
    ['claude', 'Claude', { name: 'ask', access: 'user', perMinute: 6, timeout: 60000, method: 'POST', url: 'https://api.anthropic.com/v1/messages', headers: [{ name: 'x-api-key', value: '{{ANTHROPIC_API_KEY}}' }, { name: 'anthropic-version', value: '2023-06-01' }], params: [{ name: 'question', required: true, max: 2000 }], body: { model: 'claude-haiku-5-5', max_tokens: 1000, system: 'You answer questions from visitors of this website. Be brief and friendly.', messages: [{ role: 'user', content: '{question}' }] }, pick: 'content.0.text', env: { ANTHROPIC_API_KEY: 'The API keys page of the Claude Console. Set a monthly spend limit there too.' } }],
    ['openai', 'OpenAI', { name: 'ask', access: 'user', perMinute: 6, timeout: 60000, method: 'POST', url: 'https://api.openai.com/v1/chat/completions', headers: bearer('OPENAI_API_KEY'), params: [{ name: 'question', required: true, max: 2000 }], body: { model: '{{OPENAI_MODEL}}', messages: [{ role: 'system', content: 'You answer questions from visitors of this website. Be brief and friendly.' }, { role: 'user', content: '{question}' }] }, pick: 'choices.0.message.content', env: { OPENAI_API_KEY: 'platform.openai.com/api-keys. Set a monthly spend limit there too.', OPENAI_MODEL: 'The name of the model to use' } }],
  ] },
  { group: 'Content', items: [
    ['airtable', 'Airtable', { name: 'records', access: 'anyone', perMinute: 60, method: 'GET', url: 'https://api.airtable.com/v0/{{AIRTABLE_BASE_ID}}/{{AIRTABLE_TABLE_ID}}?pageSize=50', headers: bearer('AIRTABLE_TOKEN'), pick: 'records', env: { AIRTABLE_TOKEN: 'airtable.com/create/tokens, read only, for this base only', AIRTABLE_BASE_ID: 'Starts with app, in the base’s address', AIRTABLE_TABLE_ID: 'Starts with tbl, in the table’s address' } }],
    ['notion', 'Notion', { name: 'pages', access: 'anyone', perMinute: 60, method: 'POST', url: 'https://api.notion.com/v1/databases/{{NOTION_DATABASE_ID}}/query', headers: [...bearer('NOTION_TOKEN'), { name: 'Notion-Version', value: '2022-06-28' }], body: { page_size: 50 }, pick: 'results', env: { NOTION_TOKEN: 'notion.so/my-integrations, with read access only', NOTION_DATABASE_ID: 'The long id in the database’s address' } }],
    ['contentful', 'Contentful', { name: 'entries', access: 'anyone', perMinute: 60, method: 'GET', url: 'https://cdn.contentful.com/spaces/{{CONTENTFUL_SPACE_ID}}/entries?limit=50', headers: bearer('CONTENTFUL_TOKEN'), pick: 'items', env: { CONTENTFUL_TOKEN: 'Settings > API keys > Content Delivery API token', CONTENTFUL_SPACE_ID: 'Settings > General settings' } }],
    ['shopify', 'Shopify products', { name: 'products', access: 'anyone', perMinute: 60, method: 'POST', url: 'https://your-store.myshopify.com/api/2026-10/graphql.json', headers: [{ name: 'Shopify-Storefront-Private-Token', value: '{{SHOPIFY_STOREFRONT_TOKEN}}' }], body: { query: '{ products(first: 20) { nodes { title description onlineStoreUrl featuredImage { url } priceRange { minVariantPrice { amount currencyCode } } } } }' }, pick: 'data.products.nodes', env: { SHOPIFY_STOREFRONT_TOKEN: 'Shopify > Headless channel > Storefront API private token' } }],
  ] },
  { group: 'Automation', items: [
    ['zapier', 'Zapier', hook('zapier', 'https://hooks.zapier.com/hooks/catch/{{ZAPIER_HOOK_PATH}}', 'ZAPIER_HOOK_PATH', 'The part of your Zapier webhook address after /catch/', { name: '{name}', email: '{email}', message: '{message}' })],
    ['make', 'Make, n8n or any webhook', hook('webhook', '{{WEBHOOK_URL}}', 'WEBHOOK_URL', 'The full webhook address, starting with https://', { name: '{name}', email: '{email}', message: '{message}' })],
  ] },
  { group: 'Anything else', items: [['custom', 'Any other API', { name: 'api', access: 'admin', perMinute: 20, method: 'GET', url: 'https://api.example.com/v1/items', headers: bearer('API_KEY'), params: [], body: {}, pick: '', env: { API_KEY: 'From the service’s dashboard' } }]] },
];

// key: [name, group, id pattern, example, snippet, allowed hosts]
export const WIDGETS = {
  ga: ['Google Analytics', 'Analytics', /^G-[A-Z0-9]{4,20}$/, 'G-XXXXXXXXXX', (id) => `load('https://www.googletagmanager.com/gtag/js?id=${id}');\nwindow.dataLayer = window.dataLayer || [];\nwindow.gtag = function () { dataLayer.push(arguments); };\ngtag('js', new Date());\ngtag('config', '${id}');`, { script: 'https://www.googletagmanager.com', connect: 'https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com' }],
  gtm: ['Google Tag Manager', 'Analytics', /^GTM-[A-Z0-9]{4,12}$/, 'GTM-XXXXXXX', (id) => `window.dataLayer = window.dataLayer || [];\ndataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });\nload('https://www.googletagmanager.com/gtm.js?id=${id}');`, { script: 'https://www.googletagmanager.com', connect: 'https://*.google-analytics.com https://*.googletagmanager.com' }],
  plausible: ['Plausible', 'Analytics', /^[a-z0-9.-]+\.[a-z]{2,}$/, 'example.com', (id) => `load('https://plausible.io/js/script.js', { 'data-domain': '${id}' });`, { script: 'https://plausible.io', connect: 'https://plausible.io' }],
  fathom: ['Fathom', 'Analytics', /^[A-Z]{6,12}$/, 'ABCDEFGH', (id) => `load('https://cdn.usefathom.com/script.js', { 'data-site': '${id}' });`, { script: 'https://cdn.usefathom.com', connect: 'https://cdn.usefathom.com' }],
  cloudflare: ['Cloudflare Web Analytics', 'Analytics', /^[a-f0-9]{32}$/, '32-character token', (id) => `load('https://static.cloudflareinsights.com/beacon.min.js', { 'data-cf-beacon': '{"token":"${id}"}' });`, { script: 'https://static.cloudflareinsights.com', connect: 'https://cloudflareinsights.com' }],
  clarity: ['Microsoft Clarity', 'Analytics', /^[a-z0-9]{6,14}$/, 'abcdefghij', (id) => `window.clarity = window.clarity || function () { (clarity.q = clarity.q || []).push(arguments); };\nload('https://www.clarity.ms/tag/${id}');`, { script: 'https://*.clarity.ms', connect: 'https://*.clarity.ms https://c.bing.com' }],
  hotjar: ['Hotjar', 'Analytics', /^\d{5,9}$/, '1234567', (id) => `window.hj = window.hj || function () { (hj.q = hj.q || []).push(arguments); };\nwindow._hjSettings = { hjid: ${id}, hjsv: 6 };\nload('https://static.hotjar.com/c/hotjar-${id}.js?sv=6');`, { script: 'https://*.hotjar.com', connect: 'https://*.hotjar.com https://*.hotjar.io wss://*.hotjar.com' }],
  meta: ['Meta Pixel', 'Advertising', /^\d{10,20}$/, '123456789012345', (id) => `const f = (window.fbq = window._fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); });\nf.push = f; f.loaded = true; f.version = '2.0'; f.queue = [];\nload('https://connect.facebook.net/en_US/fbevents.js');\nfbq('init', '${id}');\nfbq('track', 'PageView');`, { script: 'https://connect.facebook.net', connect: 'https://www.facebook.com https://connect.facebook.net' }],
  intercom: ['Intercom', 'Chat', /^[a-z0-9]{6,12}$/, 'abcd1234', (id) => `window.Intercom = window.Intercom || function () { (Intercom.q = Intercom.q || []).push(arguments); };\nwindow.intercomSettings = { app_id: '${id}' };\nload('https://widget.intercom.io/widget/${id}');`, { script: 'https://widget.intercom.io https://js.intercomcdn.com', connect: 'https://*.intercom.io wss://*.intercom.io https://*.intercomcdn.com' }],
  crisp: ['Crisp', 'Chat', /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/, 'Website ID', (id) => `window.$crisp = [];\nwindow.CRISP_WEBSITE_ID = '${id}';\nload('https://client.crisp.chat/l.js');`, { script: 'https://client.crisp.chat', style: 'https://client.crisp.chat', font: 'https://client.crisp.chat', connect: 'https://client.crisp.chat https://storage.crisp.chat wss://client.relay.crisp.chat' }],
  tawk: ['Tawk.to', 'Chat', /^[a-f0-9]{24}\/[a-z0-9]{6,12}$/, 'property/widget', (id) => `window.Tawk_API = window.Tawk_API || {};\nwindow.Tawk_LoadStart = new Date();\nload('https://embed.tawk.to/${id}');`, { script: 'https://embed.tawk.to', style: 'https://embed.tawk.to', font: 'https://embed.tawk.to', connect: 'https://*.tawk.to wss://*.tawk.to' }],
  hubspot: ['HubSpot chat and tracking', 'Chat', /^\d{5,12}$/, '12345678', (id) => `load('https://js.hs-scripts.com/${id}.js');`, { script: 'https://*.hs-scripts.com https://*.hs-analytics.net https://*.hs-banner.com https://*.hscollectedforms.net https://*.usemessages.com https://*.hsadspixel.net', connect: 'https://*.hubspot.com https://*.hubapi.com https://*.hscollectedforms.net' }],
};
const widgetsOn = (d) => Object.entries(d.widgets || {}).filter(([k, id]) => WIDGETS[k]?.[2].test(id));
export const hasWidgets = (d) => widgetsOn(d).length > 0;
export function widgetJs(d) {
  const body = widgetsOn(d).map(([k, id]) => `  // ${WIDGETS[k][0]}\n  () => {\n${WIDGETS[k][4](id).split('\n').map((l) => `    ${l}`).join('\n')}\n  },`).join('\n');
  return `// Analytics and chat${d.consent ? ', loaded after consent' : ''}
(function () {
const load = (src, attrs = {}) => { const s = document.createElement('script'); s.async = true; s.src = src; Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v)); document.head.append(s); };
const tools = [
${body}
];
${d.consent ? `const start = () => tools.forEach((t) => t());
let choice = null; try { choice = localStorage.getItem('site-consent'); } catch { }
if (choice === 'yes') start();
else if (choice !== 'no') {
  const bar = document.createElement('div'); bar.className = 'w-consent'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Privacy');
  const text = document.createElement('p'); text.textContent = 'May we use analytics and chat tools that store data on your device?'; bar.append(text);
  [['No thanks', 'no'], ['Allow', 'yes']].forEach(([label, value]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', () => { try { localStorage.setItem('site-consent', value); } catch { } bar.remove(); if (value === 'yes') start(); }); bar.append(b); });
  document.body.append(bar);
}` : 'tools.forEach((t) => t());'}
}());
`;
}

export function findSecret(text) {
  const t = String(text || '');
  const rules = [[/\bsb_secret_[\w-]{6,}/, 'a Supabase secret key'], [/\b[sr]k_(live|test)_\w{10,}/, 'a Stripe secret key'], [/\bwhsec_\w{10,}/, 'a webhook secret'], [/\bsk-[A-Za-z0-9_-]{20,}/, 'an AI service key'], [/\bxox[abeprs]-[\w-]{10,}/, 'a Slack token'], [/\bAKIA[A-Z0-9]{16}\b/, 'an AWS key'], [/\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{12,}/, 'a Resend key'], [/\bSG\.[\w-]{16,}\.[\w-]{16,}/, 'a SendGrid key'], [/\b(gh[pousr]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{15,})/, 'a code hosting token'], [/\bGOCSPX-[\w-]{10,}/, 'a Google client secret'], [/\bpat[A-Za-z0-9]{14}\.[a-f0-9]{30,}/, 'an Airtable token'], [/\b(ntn_|secret_)[A-Za-z0-9]{30,}/, 'a Notion token'], [/\bpat-(na|eu)\d-[\w-]{20,}/, 'a HubSpot token'], [/\bxkeysib-\w{20,}/, 'a Brevo key'], [/hooks\.slack\.com\/services\/T\w+\/B\w+\/\w+/, 'a Slack webhook'], [/discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]{20,}/, 'a Discord webhook'], [/-----BEGIN [A-Z ]*PRIVATE KEY/, 'a private key'], [/\b(mongodb(\+srv)?|postgres(ql)?|mysql):\/\/[^\s:@/"']+:[^\s@"'{]+@/, 'a database password']];
  for (const [r, what] of rules) if (r.test(t)) return what;
  for (const m of t.matchAll(/\beyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g)) { try { if (JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role') return 'a Supabase service key'; } catch { } }
  return null;
}
export function envNeeds(pr) {
  const d = dataOf(pr), out = {};
  if (!usesServer(d)) return out;
  out.SITE_URL = 'The full address of the live site, such as https://example.com';
  if (['postgres', 'mysql'].includes(d.db)) out.DATABASE_URL = `The ${DBS[d.db]} connection address from your database provider`;
  if (d.db === 'mongo') { out.MONGODB_URI = 'The connection address from MongoDB Atlas'; out.MONGODB_DB = 'The name of the database'; }
  if (d.auth.on && d.db !== 'supabase') signIns(d).forEach((p) => { const u = p.toUpperCase(); out[`${u}_CLIENT_ID`] = `From ${SIGNINS[p][3]}`; out[`${u}_CLIENT_SECRET`] = 'From the same place'; });
  if (d.db !== 'supabase' || d.apis.length) out.ADMIN_EMAILS = 'Email addresses that count as admins, separated by commas';
  if (d.turnstile) out.TURNSTILE_SECRET = 'Cloudflare dashboard > Turnstile > your widget > Secret key';
  d.apis.forEach((a) => { const used = new Set([...JSON.stringify([a.url, a.headers, a.method === 'GET' ? '' : a.body]).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1])); used.delete('SITE_URL'); used.forEach((k) => { out[k] ||= a.env?.[k] || `Used by the “${a.name}” connection`; }); });
  return out;
}
export const signIns = (d) => (d.auth.providers || []).filter((p) => SIGNINS[p] && (d.db === 'supabase' ? SIGNINS[p][2] !== 2 : SIGNINS[p][2]));

const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;
const max = (f) => Math.min(Number(f.max) || (f.type === 'longtext' ? 20000 : 500), f.type === 'longtext' ? 2000000 : 500);
function pgCheck(f, q) {
  const c = [];
  if (f.required && !f.locked) c.push(`${q} is not null`);
  if (['text', 'longtext', 'email', 'url', 'choice', 'tags'].includes(f.type)) c.push(`char_length(${q}) <= ${max(f)}`);
  if (f.type === 'email') c.push(`${q} ~ '^[^[:space:]@<>"]+@[^[:space:]@<>"]+[.][^[:space:]@<>"]+$'`);
  if (f.type === 'url') c.push(`${q} ~* '^https?://[^[:space:]]+$'`);
  if (f.type === 'tags') c.push(`${q} ~ '^([|][^|<>%_]{1,30}){1,10}[|]$'`);
  if (f.slug) c.push(`${q} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`);
  if (f.picture) c.push(`${q} ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$'`);
  if (f.type === 'choice') c.push(`${q} in (${(f.options || []).map(lit).join(', ') || "''"})`);
  // null passes a CHECK, so optional fields can stay empty
  return c.join(' and ');
}
const PG = { text: 'text', longtext: 'text', email: 'text', url: 'text', choice: 'text', tags: 'text', number: 'double precision', integer: 'bigint', yesno: 'boolean', date: 'date', link: 'uuid' };
const onDelete = (t, f) => (t.within === f.name ? 'cascade' : f.required && !f.locked ? 'restrict' : 'set null');
function pgTables(d, supabase) {
  const T = (n) => (supabase ? `public."${n}"` : `"${n}"`);
  let s = '';
  const all = allTables(d);
  for (const t of all) {
    s += `\n-- ${t.name}\ncreate table if not exists ${T(t.name)} (\n  id uuid primary key${supabase ? ' default gen_random_uuid()' : ''},\n  owner_id ${supabase ? 'uuid default auth.uid() references auth.users on delete cascade' : 'text'},\n  created_at ${supabase ? 'timestamptz not null default now()' : 'bigint not null'}\n);\nalter table ${T(t.name)} enable row level security;\n`;
    for (const f of t.fields) {
      s += `alter table ${T(t.name)} add column if not exists "${f.name}" ${PG[f.type]};\nalter table ${T(t.name)} drop constraint if exists "${t.name}_${f.name}_ok";\n`;
      const c = pgCheck(f, `"${f.name}"`); if (c) s += `alter table ${T(t.name)} add constraint "${t.name}_${f.name}_ok" check (${c}) not valid;\n`;
      if (f.unique) s += `create unique index if not exists "${t.name}_${f.name}_once" on ${T(t.name)} ("${f.name}");\n`;
    }
    s += `create index if not exists "${t.name}_owner" on ${T(t.name)} (owner_id);\n`;
  }
  for (const t of all) for (const f of t.fields) if (f.type === 'link' && all.some((x) => x.name === f.to)) s += `alter table ${T(t.name)} drop constraint if exists "${t.name}_${f.name}_link";\nalter table ${T(t.name)} add constraint "${t.name}_${f.name}_link" foreign key ("${f.name}") references ${T(f.to)} (id) on delete ${onDelete(t, f)} not valid;\n`;
  return s;
}
export function setupSql(pr) {
  const d = dataOf(pr);
  if (d.db === 'supabase') return supabaseSql(d);
  if (d.db === 'postgres') return `-- Run on your database. Safe to run again after changing tables.\ncreate table if not exists webby_users (id text primary key, login_key text not null unique, provider text not null, email text, name text, verified integer not null default 0, created_at bigint not null);\ncreate table if not exists webby_sessions (id text primary key, user_id text not null references webby_users (id) on delete cascade, expires bigint not null);\ncreate table if not exists webby_limits (id text primary key, n integer not null, expires bigint not null);\n-- Private tables\nalter table webby_users enable row level security;\nalter table webby_sessions enable row level security;\nalter table webby_limits enable row level security;\n${pgTables(d, false)}`;
  if (d.db === 'mysql') return mysqlSql(d);
  return '';
}
function supabaseSql(d) {
  const cols = (l) => l.map((c) => `"${c}"`).join(', ');
  let s = `-- Run in Supabase > SQL Editor. Run again after changing tables.
-- It never deletes data. Everything is closed first, then only what you chose is opened.
begin;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- Admins. Add yourself once with:
--   insert into private.admins select id from auth.users where email = 'you@example.com';
create table if not exists private.admins (user_id uuid primary key references auth.users on delete cascade);
create table if not exists private.hits (who text, slot bigint, n integer not null, primary key (who, slot));
alter table private.admins enable row level security;
alter table private.hits enable row level security;
revoke all on private.admins, private.hits from public, anon, authenticated;

create or replace function private.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from private.admins where user_id = (select auth.uid())) $$;
create or replace function private.signed_in() returns boolean language sql stable security definer set search_path = '' as
$$ select (select auth.uid()) is not null and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) $$;

-- Slows down floods: per person or address, and for all visitors who aren't signed in together.
create or replace function private.slow_down() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); now_slot bigint := floor(extract(epoch from now()) / 600); total integer;
  ip text := split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', 'unknown'), ',', 1);
begin
  if current_setting('request.headers', true) is null then return new; end if; -- the dashboard and SQL editor
  insert into private.hits values (coalesce(me::text, md5(ip)), now_slot, 1) on conflict (who, slot) do update set n = private.hits.n + 1 returning n into total;
  if total > (case when me is null then 10 else 120 end) then raise exception 'Too many requests' using errcode = 'PT429'; end if;
  if me is null then
    insert into private.hits values ('everyone', now_slot, 1) on conflict (who, slot) do update set n = private.hits.n + 1 returning n into total;
    if total > 300 then raise exception 'Too many requests' using errcode = 'PT429'; end if;
  end if;
  delete from private.hits where slot < now_slot - 1;
  return new;
end $$;
revoke all on function private.is_admin(), private.signed_in(), private.slow_down() from public;
grant execute on function private.is_admin(), private.signed_in() to anon, authenticated;
${pgTables(d, true)}`;
  for (const t of allTables(d)) {
    const T = `public."${t.name}"`, vis = t.fields.filter((f) => !f.hidden).map((f) => f.name), R = (k) => t.access[k] || 'admin', open = (k) => t.fields.filter((f) => !f.locked || R(k) === 'admin').map((f) => f.name);
    const rule = (k) => ({ anyone: 'true', user: 'private.signed_in()', owner: '(private.signed_in() and owner_id = (select auth.uid())) or private.is_admin()', admin: 'private.is_admin()' }[R(k)]);
    // drafts are admin only; child rows follow the parent table's policy
    const up = t.within && t.fields.find((f) => f.name === t.within).to;
    const extra = (k) => `${t.publicWhen && k === 'read' ? ` and ("${t.publicWhen}" is true or private.is_admin())` : ''}${up && k !== 'delete' ? ` and exists (select 1 from public."${up}" up where up.id = "${t.within}")` : ''}`;
    // owner_id is never writable by clients
    s += `\n-- Policies: ${t.name}\nrevoke all on ${T} from public, anon, authenticated;\ngrant select (${cols(['id', 'created_at', ...vis])}) on ${T} to ${R('read') === 'anyone' ? 'anon, ' : ''}authenticated;\ngrant select (owner_id) on ${T} to authenticated;\n`;
    if (open('create').length) s += `grant insert (${cols(open('create'))}) on ${T} to ${R('create') === 'anyone' ? 'anon, ' : ''}authenticated;\ngrant update (${cols(open('update'))}) on ${T} to ${R('update') === 'anyone' ? 'anon, ' : ''}authenticated;\n`;
    s += `grant delete on ${T} to ${R('delete') === 'anyone' ? 'anon, ' : ''}authenticated;\n`;
    for (const [k, name, sql] of [['read', 'read', (r) => `for select using (${r})`], ['create', 'add', (r) => `for insert with check (${r})`], ['update', 'change', (r) => `for update using (${r}) with check (${r})`], ['delete', 'remove', (r) => `for delete using (${r})`]]) s += `drop policy if exists "webby ${name}" on ${T};\ncreate policy "webby ${name}" on ${T} ${sql(extra(k) ? `(${rule(k)})${extra(k)}` : rule(k))};\n`;
    s += `drop trigger if exists webby_slow_down on ${T};\ncreate trigger webby_slow_down before insert on ${T} for each row execute function private.slow_down();\n`;
  }
  if (blogOf(d)) s += `\n-- Blog functions\ncreate or replace function public.webby_is_admin() returns boolean language sql stable set search_path = '' as $$ select private.is_admin() $$;\ncreate or replace function public.webby_image(image uuid) returns text language sql stable security definer set search_path = '' as $$ select data from public.blog_images where id = image $$;\nrevoke all on function public.webby_is_admin(), public.webby_image(uuid) from public, anon, authenticated;\ngrant execute on function public.webby_is_admin() to authenticated;\ngrant execute on function public.webby_image(uuid) to anon, authenticated;\n`;
  return `${s}commit;\n`;
}
function mysqlSql(d) {
  const MY = (f) => ({ longtext: 'mediumtext', number: 'double', integer: 'bigint', yesno: 'boolean', date: 'date', link: 'char(36)' }[f.type] || `varchar(${max(f)})`), end = ') character set utf8mb4;\n';
  let s = `-- Run once on your database.\n-- If you add fields to a table later, add them with: alter table \`name\` add column ...\ncreate table if not exists webby_users (id varchar(64) primary key, login_key varchar(64) not null unique, provider varchar(20) not null, email varchar(254), name varchar(200), verified tinyint not null default 0, created_at bigint not null${end}create table if not exists webby_sessions (id varchar(64) primary key, user_id varchar(64) not null, expires bigint not null, foreign key (user_id) references webby_users (id) on delete cascade${end}create table if not exists webby_limits (id varchar(64) primary key, n int not null, expires bigint not null${end}`;
  const all = allTables(d);
  for (const t of all) s += `\ncreate table if not exists \`${t.name}\` (\n  id char(36) primary key,\n  owner_id varchar(64),\n  created_at bigint not null,\n${t.fields.map((f) => `  \`${f.name}\` ${MY(f)}${f.required && !f.locked ? ' not null' : ''}${f.unique ? ' unique' : ''},\n`).join('')}  index (owner_id)\n${end}`;
  for (const t of all) for (const f of t.fields) if (f.type === 'link' && all.some((x) => x.name === f.to)) s += `alter table \`${t.name}\` add foreign key (\`${f.name}\`) references \`${f.to}\` (id) on delete ${onDelete(t, f)};\n`;
  return s;
}

export function publicConfig(pr, fileOf, preview) {
  const d = dataOf(pr), page = (id) => { const p = pr.pages.find((x) => x.id === id); return p ? fileOf(p) : ''; };
  const c = { tables: Object.fromEntries(allTables(d).map((t) => { const big = t.fields.filter((f) => f.big).map((f) => f.name); return [t.name, { fields: t.fields.filter((f) => !f.hidden).map((f) => f.name), ...(big.length ? { big } : {}) }]; })), auth: !!d.db && d.auth.on, connect: Object.fromEntries(d.apis.map((a) => [a.name, a.method === 'GET' ? 'GET' : 'POST'])) };
  if (d.db === 'supabase' && d.supabase.url && d.supabase.key) c.supabase = { url: d.supabase.url, key: d.supabase.key };
  if (d.turnstile) c.turnstile = d.turnstile;
  if (page(d.auth.signIn)) c.signIn = page(d.auth.signIn);
  if (page(d.auth.after)) c.afterSignIn = page(d.auth.after);
  const b = blogOf(d); if (b) c.blog = { home: page(b.home) || 'index.html', post: page(b.page), comments: b.comments || '' };
  if (preview) { c.preview = true; if (d.blog?.on) { c.blog ||= { home: page(d.blog.home) || 'index.html', post: page(d.blog.page), comments: d.blog.comments || '' }; c.samples = { blog_posts: SAMPLE_POSTS }; } }
  return `// Public settings\nwindow.WEBBY_DATA = ${JSON.stringify(c, null, 2)};\n`;
}
export function serverConfig(pr, fileOf, headers = []) {
  const d = dataOf(pr), sup = d.db === 'supabase', sign = pr.pages.find((p) => p.id === d.auth.signIn);
  const c = {
    db: d.db || null, ...(sup ? { supabase: { url: d.supabase.url, key: d.supabase.key } } : {}),
    ...(d.auth.on && d.db && !sup ? { auth: { providers: signIns(d), ...(d.auth.providers.includes('oidc') ? { oidc: { issuer: d.auth.issuer } } : {}) }, signIn: `/${sign ? fileOf(sign) : ''}` } : {}),
    turnstile: !!d.turnstile, tables: sup ? [] : allTables(d), apis: d.apis.map(({ env, id, preset, ...a }) => a),
  };
  const b = blogOf(d), home = b && pr.pages.find((p) => p.id === b.home);
  if (b) c.blog = { name: pr.name, lang: pr.lang || 'en', home: `/${home ? fileOf(home) : 'index.html'}`.replace(/^\/index\.html$/, '/'), headers: Object.fromEntries(headers), page: '' };
  const text = `// {{NAMES}} are filled from environment variables\nexport default ${JSON.stringify(c, null, 2)};\n`;
  return b ? `import './blog-text.mjs';\nimport page from './post-page.mjs';\n${text.replace(/"page": ""/, 'page')}` : text;
}
export function postTemplate(html) {
  const d = new DOMParser().parseFromString(html, 'text/html'), base = d.createElement('base'), first = d.head.querySelector('meta[charset]');
  d.head.querySelectorAll('title, meta[name=description], meta[property^="og:"], link[rel=canonical]').forEach((x) => { if (x.previousSibling?.nodeType === 3) x.previousSibling.remove(); x.remove(); });
  base.setAttribute('href', '/'); first.after('\n  ', base, '\n  ', d.createComment('post:head'));
  d.querySelectorAll('[data-post]').forEach((el) => {
    let part = ''; try { part = JSON.parse(el.getAttribute('data-post')).part; } catch { }
    el.removeAttribute('data-post'); if (!/^\w+$/.test(part)) return;
    if (part === 'cover') { el.setAttribute('src', '%%post-cover%%'); el.setAttribute('data-has', '%%post-hascover%%'); el.removeAttribute('loading'); el.removeAttribute('srcset'); } else { el.replaceChildren(d.createComment(`post:${part}`)); el.classList.add('w-part'); }
  });
  d.body.setAttribute('data-post-id', '%%post-id%%');
  d.querySelectorAll('a[href^="#"]').forEach((a) => a.setAttribute('href', `%%post-url%%${a.getAttribute('href')}`));
  return `<!DOCTYPE html>\n${d.documentElement.outerHTML}\n`;
}
const SAMPLE = (title, slug, summary, tags, day) => ({ id: slug, title, slug, summary, tags, author: 'You', published: true, published_on: day, cover: '', body: JSON.stringify([['p', [summary]], ['h2', ['A heading']], ['p', ['This sample post is only here while you try the site in Webby.']]]) });
const SAMPLE_POSTS = [SAMPLE('A sample post', 'a-sample-post', 'Your own posts take the place of these once the site is online.', '|news|', '2026-03-02'), SAMPLE('Another one to try', 'another-one', 'Open the writing screen to see how editing works.', '|news|ideas|', '2026-02-11'), SAMPLE('And a third', 'and-a-third', 'Three is enough to see how the list looks.', '|ideas|', '2026-01-20')];
const originOf = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.origin : ''; } catch { return ''; } };
export async function contentPolicy(pr, files) {
  const d = dataOf(pr), S = { script: new Set(["'self'"]), style: new Set(["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com']), font: new Set(["'self'", 'data:', 'https://fonts.gstatic.com']), connect: new Set(["'self'"]), form: new Set(["'self'"]) };
  const add = (k, v) => String(v || '').split(' ').filter(Boolean).forEach((x) => S[k].add(x));
  for (const f of files) {
    if (f.path.endsWith('.html')) {
      for (const m of f.text.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
        const src = /\bsrc="([^"]+)"/.exec(m[1]);
        if (src) add('script', originOf(src[1])); else if (m[2]) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m[2])); add('script', `'sha256-${btoa(String.fromCharCode(...new Uint8Array(h)))}'`); }
      }
      for (const m of f.text.matchAll(/<link[^>]+href="(https:[^"]+)"/gi)) if (/stylesheet/.test(m[0])) add('style', originOf(m[1]));
      for (const m of f.text.matchAll(/\baction="(https:[^"]+)"/gi)) add('form', originOf(m[1]));
    }
    if (/^js\/(pages\/|main\.js)/.test(f.path) || f.path.endsWith('.html')) for (const m of f.text.matchAll(/(?:fetch\(|import\(|"src":)\s*['"`]?(https:\/\/[^'"`\s]+)/g)) { add('connect', originOf(m[1])); if (m[0].startsWith('import')) add('script', originOf(m[1])); }
  }
  if (d.db === 'supabase') { const o = originOf(d.supabase.url); if (o) add('connect', `${o} ${o.replace('https:', 'wss:')}`); }
  if (d.turnstile) add('script', 'https://challenges.cloudflare.com');
  widgetsOn(d).forEach(([k]) => Object.entries(WIDGETS[k][5]).forEach(([a, b]) => add(a, b)));
  const j = (k) => [...S[k]].join(' ');
  return `default-src 'self'; script-src ${j('script')}; style-src ${j('style')}; font-src ${j('font')}; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src ${j('connect')} blob: data:; worker-src 'self' blob:; frame-src 'self' https:; form-action ${j('form')}; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; upgrade-insecure-requests`;
}
const DRIVERS = { postgres: ['pg', '8.23.1'], mysql: ['mysql2', '3.27.0'], mongo: ['mongodb', '8.0.0'] };
export const widgetHosts = (d) => widgetsOn(d).flatMap(([k]) => Object.values(WIDGETS[k][5]).flatMap((v) => String(v).split(/\s+/))).filter((v) => /^https:/.test(v));
export async function packageSite(pr, site, fileOf) {
  const d = dataOf(pr);
  if (!isHosted(d)) return site;
  const blog = blogOf(d), postFile = blog && fileOf(pr.pages.find((p) => p.id === blog.page) || {}), postHtml = blog && site.files.find((f) => f.path === postFile)?.text;
  // two policies on one address both apply, so with a copied page the main one goes in the pages themselves
  const policy = await contentPolicy(pr, site.files), sealed = !!site.live?.length;
  if (sealed) site = { ...site, files: site.files.map((f) => (f.path.endsWith('.html') ? { ...f, text: f.text.replace(/<head>/, () => `<head>\n<meta http-equiv="Content-Security-Policy" content="${policy.replace(/ frame-ancestors [^;]+;/, '').replace(/"/g, '&quot;')}">`) } : f)) };
  const server = usesServer(d), files = site.files.filter((f) => !blog || f.path !== postFile).map((f) => ({ ...f, path: `public/${f.path}` })), runtime = site.runtime.map((r) => ({ ...r, to: `public/${r.to}` })), add = (path, text) => files.push({ path, text });
  const moved = checkRedirects(pr).good, headers = [['Content-Security-Policy', sealed ? "frame-ancestors 'self'" : policy], ['Strict-Transport-Security', 'max-age=31536000; includeSubDomains'], ['X-Content-Type-Options', 'nosniff'], ['X-Frame-Options', 'SAMEORIGIN'], ['Referrer-Policy', 'strict-origin-when-cross-origin'], ['Cross-Origin-Opener-Policy', 'same-origin-allow-popups'], ['Permissions-Policy', 'camera=(), microphone=(), geolocation=()']];
  add('vercel.json', `${JSON.stringify({ $schema: 'https://openapi.vercel.sh/vercel.json', outputDirectory: 'public', ...(moved.length ? { redirects: forVercel(moved) } : {}), ...(server ? { rewrites: [{ source: '/api/:path*', destination: '/api/index?__path=:path*' }, ...(blog ? [{ source: '/blog/:path*', destination: '/api/index?__path=blog/:path*' }] : [])] } : {}), headers: [{ source: '/(.*)', headers: headers.map(([key, value]) => ({ key, value })) }, ...(sealed ? [{ source: '/live/(.*)', headers: liveHeaders.map(([key, value]) => ({ key, value })) }] : [])] }, null, 2)}\n`);
  add('netlify.toml', `[build]\n  publish = "public"\n${server ? '\n[functions]\n  directory = "netlify/functions"\n  node_bundler = "esbuild"\n' : ''}\n[[headers]]\n  for = "/*"\n  [headers.values]\n${headers.map(([k, v]) => `    ${k} = ${JSON.stringify(v)}`).join('\n')}\n${sealed ? `\n[[headers]]\n  for = "/live/*"\n  [headers.values]\n${liveHeaders.map(([k, v]) => `    ${k} = ${JSON.stringify(v)}`).join('\n')}\n` : ''}${forToml(moved)}`);
  const sql = setupSql(pr); if (sql) add('database.sql', sql);
  add('.gitignore', '.env\n.env.*\n!.env.example\nnode_modules/\n.vercel/\n.netlify/\n');
  if (server) {
    const drv = DRIVERS[d.db], needs = envNeeds(pr);
    add('server/config.mjs', serverConfig(pr, fileOf, headers));
    if (blog) { add('server/post-page.mjs', `// Post template\nexport default ${JSON.stringify(postTemplate(postHtml || '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1 data-post=\'{"part":"title"}\'></h1><div data-post=\'{"part":"body"}\'></div></body></html>'))};\n`); runtime.push({ from: 'blog-text.js', to: 'server/blog-text.mjs' }); }
    ['app', 'handler', 'store', 'local'].forEach((n) => runtime.push({ from: `server/${n}.mjs`, to: `server/${n}.mjs` }));
    runtime.push({ from: `server/db-${drv ? d.db : 'none'}.mjs`, to: 'server/database.mjs' }, { from: 'server/vercel.mjs', to: 'api/index.mjs' }, { from: `server/netlify${blog ? '-blog' : ''}.mjs`, to: 'netlify/functions/api.mjs' });
    add('package.json', `${JSON.stringify({ name: 'site', private: true, type: 'module', engines: { node: '>=20.6' }, scripts: { dev: 'node --env-file=.env server/local.mjs' }, dependencies: drv ? { [drv[0]]: drv[1] } : {} }, null, 2)}\n`);
    add('.env.example', `# Copy to .env for local testing. Do not commit .env.\n${Object.entries(needs).map(([k, v]) => `\n# ${v}\n${k}=${k === 'SITE_URL' ? 'http://localhost:5500' : ''}`).join('\n')}\n`);
  }
  add('SETUP.md', setupGuide(pr, server));
  return { ...site, files, runtime, assetRoot: 'public' };
}
const pageName = (pr, p) => fileName(pr, p).replace(/^index\.html$/, '');
function setupGuide(pr, server) {
  const d = dataOf(pr), sup = d.db === 'supabase', live = pr.url || 'https://your-site.example', steps = [], ps = signIns(d);
  if (setupSql(pr)) steps.push(sup ? 'Open Supabase > SQL Editor, paste `database.sql` and run it. Then add yourself as an admin with the line near its top.' : 'Run `database.sql` on your database.');
  if (d.db === 'mongo') steps.push('In MongoDB Atlas, make a database user that can only read and write this one database. Collections are created by themselves.');
  if (['postgres', 'mysql'].includes(d.db)) steps.push('Use a database that only this site uses, with its own user and password.');
  if (d.auth.on && d.db && ps.length) steps.push(sup ? `In Supabase > Authentication > Providers, switch on ${ps.map((p) => SIGNINS[p][0]).join(', ')} and paste each one's client id and secret there.` : `Register the site with each sign-in service, using exactly these return addresses:\n${ps.map((p) => `   - ${SIGNINS[p][0]}: \`${live}/api/auth/callback/${p}\``).join('\n')}`);
  if (sup && d.auth.on) steps.push(`In Supabase > Authentication > URL Configuration, set the site address to \`${live}\` and list only your own pages as redirect addresses.${blogOf(d)?.comments === 'user' ? ` For comments, add \`${live}/blog/**\` too.` : ''}${d.turnstile ? ' Under Attack Protection, switch on Turnstile and paste its secret key.' : ''}`);
  if (server) steps.push(`Add these settings to your host (Vercel: Settings > Environment Variables. Netlify: Site configuration > Environment variables) and mark them as secret:\n${Object.entries(envNeeds(pr)).map(([k, v]) => `   - \`${k}\`: ${v}`).join('\n')}`);
  const write = blogOf(d) && pr.pages.find((p) => p.id === d.blog.write);
  if (write) steps.push(`To write posts, sign in and open \`${live}/${pageName(pr, write)}\`. Only admins can use it: ${sup ? 'make your account first, then run the admin line near the top of `database.sql`.' : 'your email address has to be in `ADMIN_EMAILS`. Use Google, GitHub or another service that confirms email addresses; Microsoft and Spotify accounts never count as admins.'}`);
  steps.push('Deploy this whole folder to Vercel or Netlify. Both read the settings file that is already here.');
  return `# Putting ${pr.name} online\n\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\n${server ? '## Trying it on this computer\n\nInstall Node.js, copy `.env.example` to `.env`, fill it in, then run `npm install` and `npm run dev`.\n\n' : ''}## Keeping it safe\n\n- Secret keys belong in your host's settings${server ? ' or `.env`' : ''}, never in a page. Webby stops an export if it finds one.\n- Give each key the fewest rights it needs, and set spending limits where a service charges by use.\n- If a key leaks, replace it at the service. Deleting it from a file is not enough.\n- "Visible to signed-in people" only hides things from view. Anything private belongs in a table with rules.\n- Security headers are in \`vercel.json\` and \`netlify.toml\`. On another host, copy them over.\n${server ? '- Run `npm audit` now and then, and update when it reports a problem.\n' : ''}`;
}
export function problems(pr) {
  const d = dataOf(pr), w = [];
  if (d.db === 'supabase' && !(d.supabase.url && d.supabase.key)) w.push('Supabase needs its project address and publishable key');
  if (d.db && d.auth.on && !signIns(d).length && !(d.db === 'supabase' && d.auth.email)) w.push('Accounts are on but there is no way to sign in');
  if (d.db && d.auth.on && !d.auth.signIn) w.push('Choose which page people sign in on');
  if (d.auth.on && d.auth.providers.includes('oidc') && d.db !== 'supabase' && !/^https:\/\//.test(d.auth.issuer)) w.push('Company sign-on needs its issuer address');
  const accounts = !!d.db && d.auth.on, b = d.blog?.on ? d.blog : null;
  if (b && !d.db) w.push('The blog needs a database to keep its posts in');
  if (b && d.db && !accounts) w.push('Turn on accounts so you can sign in and write posts');
  if (b && [b.home, b.page, b.write].some((id) => !pr.pages.some((p) => p.id === id))) w.push('Choose the pages your blog uses');
  if (b && b.page === pr.pages[0]?.id) w.push('The page for a single post can’t be the home page');
  if (b && b.comments && b.approve === false) w.push('Comments appear without you checking them first');
  d.tables.forEach((t) => { if (!accounts && Object.values(t.access).some((r) => r !== 'anyone')) w.push(`Some of “${t.name}” needs people to sign in, but accounts are off`); if (['update', 'delete'].some((k) => t.access[k] === 'anyone')) w.push(`Everyone on the internet can change or delete “${t.name}”`); t.fields.forEach((f) => { if (f.type === 'choice' && !f.options?.length) w.push(`“${f.name}” in “${t.name}” has no choices yet`); }); });
  d.apis.forEach((a) => { if (a.access !== 'anyone' && !accounts) w.push(`“${a.name}” needs people to sign in, but accounts are off`); });
  const open = d.apis.some((a) => a.access === 'anyone' && a.method !== 'GET') || (usesServer(d) && allTables(d).some((t) => t.access.create === 'anyone'));
  if (open && !d.turnstile) w.push('Forms are open to bots. Turn on the spam check to stop them');
  return w;
}
