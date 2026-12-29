// Finds keys and passwords that would end up where every visitor can read them
const KNOWN = [
  [/\bsb_secret_[\w-]{6,}/, 'a Supabase secret key'], [/\bsbp_[a-f0-9]{40}\b/, 'a Supabase access token'], [/\b[sr]k_(live|test)_\w{10,}/, 'a Stripe secret key'], [/\bwhsec_\w{10,}/, 'a webhook secret'], [/\b(sk-[A-Za-z0-9_-]{20,}|gsk_\w{40,}|xai-\w{40,}|pplx-\w{40,}|hf_[A-Za-z0-9]{30,}|r8_[A-Za-z0-9]{30,})/, 'an AI service key'], [/\bxox[abeprs]-[\w-]{10,}/, 'a Slack token'], [/\b(AKIA|ASIA)[A-Z0-9]{16}\b/, 'an AWS key'],
  [/\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{12,}/, 'a Resend key'], [/\bSG\.[\w-]{16,}\.[\w-]{16,}/, 'a SendGrid key'], [/\b(gh[pousr]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{15,})/, 'a code hosting token'], [/\bnpm_[A-Za-z0-9]{36}\b/, 'an npm token'], [/\bGOCSPX-[\w-]{10,}/, 'a Google client secret'], [/\bya29\.[\w-]{30,}/, 'a Google access token'], [/\bpat[A-Za-z0-9]{14}\.[a-f0-9]{30,}/, 'an Airtable token'],
  [/\b(ntn_|secret_)[A-Za-z0-9]{30,}/, 'a Notion token'], [/\bpat-(na|eu)\d-[\w-]{20,}/, 'a HubSpot token'], [/\bxkeysib-\w{20,}/, 'a Brevo key'], [/\bkey-[a-f0-9]{32}\b/, 'a Mailgun key'], [/\bSK[a-f0-9]{32}\b/, 'a Twilio key'], [/\bshp(at|ss|ca|pa)_[a-fA-F0-9]{32}\b/, 'a Shopify token'], [/\bsq0(csp|atp)-[\w-]{22,}/, 'a Square key'], [/\blin_api_\w{30,}/, 'a Linear key'], [/\bfig[du]_[\w-]{30,}/, 'a Figma token'], [/\bdo[op]_v1_[a-f0-9]{64}\b/, 'a DigitalOcean token'],
  [/\b\d{8,10}:AA[\w-]{32,}/, 'a Telegram bot token'], [/\b[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,}/, 'a Discord bot token'], [/hooks\.slack\.com\/services\/T\w+\/B\w+\/\w+/, 'a Slack webhook'], [/discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]{20,}/, 'a Discord webhook'], [/-----BEGIN [A-Z ]*PRIVATE KEY/, 'a private key'], [/\b(mongodb(\+srv)?|postgres(ql)?|mysql|rediss?|amqps?):\/\/[^\s:@/"']*:[^\s@"'{]+@/, 'a database password']];
export function findSecret(text) {
  const t = String(text || '');
  for (const [r, what] of KNOWN) if (r.test(t)) return what;
  for (const m of t.matchAll(/\beyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g)) { try { if (JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role') return 'a Supabase service key'; } catch { } }
  return null;
}

// made by a machine rather than typed as words: letters and digits mixed, hardly repeating
function random(v, least = 16) {
  if (v.length < least || !/\d/.test(v) || !/[a-z]/i.test(v) || /^(sha\d+-|https?:|data:|assets\/|page:|#)/i.test(v)) return false;
  if (v.split(/[-_./:+=~]+/).every((p) => /^([a-z]*|[a-z]{3,}\d{1,3}|v?\d{1,4}(px|rem|em|ms|s)?)$/i.test(p))) return false;
  if (/^[a-z_$][\w$]{0,24}(\.[a-z_$][\w$]{0,24})+$/i.test(v)) return false; // code, such as box.value
  const n = {}; for (const c of v) n[c] = (n[c] || 0) + 1; return Object.values(n).reduce((s, x) => s - (x / v.length) * Math.log2(x / v.length), 0) >= 2.9;
}
const V = '([\\w\\-.~+/=]{12,})', NAMED = '(?:key|token|secret|passw(?:or)?d|pwd|credentials?|authorization|appid)';
const PLACES = [
  [new RegExp(`${NAMED}\\w*["'\`\\]]*\\s*[:=]\\s*\\\\?["'\`]?${V}`, 'gi'), 12], [new RegExp(`(?:[?&;]|\\b)(?:key|sig|code|auth)=${V}`, 'gi'), 16], [new RegExp(`\\b(?:Bearer|Basic|Token)\\s+${V}`, 'g'), 12],
  [new RegExp(`(?:setRequestHeader|headers\\.(?:set|append)|\\.set)\\(\\s*["'\`][^"'\`]*["'\`]\\s*,\\s*["'\`]${V}`, 'gi'), 16], [new RegExp(`"name":"[^"]*${NAMED}[^"]*","type":"\\w+","value":"${V}"`, 'gi'), 12], [/\b(AIza[\w-]{35})/g, 16],
  // nothing nearby says key, but a long random value on its own is rarely anything else
  [/["'`>\s]([A-Fa-f0-9]{32}|[A-Fa-f0-9]{40}|[A-Fa-f0-9]{64})["'`<\s]/g, 16, true], [/["'`>]([\w-]{32,})["'`<]/g, 32, true]];
// values that look like keys. They might be meant for everyone, so whoever made the site gets the last word
export function likelyKeys(text, known = []) {
  const t = ` ${String(text || '').replace(/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g, '')} `, out = new Set();
  for (const [r, least, alone] of PLACES) for (const m of t.matchAll(r)) { const v = m[1].replace(/[.=/]+$/, (x) => (/^=+$/.test(x) ? x : '')); if (random(v, least) && !(alone && !/^[a-f\d]+$/i.test(v) && !(/[a-z]/.test(v) && /[A-Z]/.test(v) && (v.match(/\d/g) || []).length > 2)) && !known.includes(v)) out.add(v); }
  return [...out];
}
export const masked = (v) => `${v.slice(0, 4)}…${v.slice(-3)}`;
const place = (path) => { const p = path.replace('public/', ''), m = /^js\/pages\/(.+?)(\.logic)?\.js$/.exec(p); return m ? `${m[2] ? 'Logic' : 'Custom code'} on ${m[1]}` : p === 'js/main.js' ? 'Custom code for the whole site' : p.startsWith('server/') ? 'a service under Data' : p; };
const FIX = 'Take it out and add it under Data > Services, where only your server can read it.';
// throws when a site holds a key. Only values that merely look like one can be let through
export function checkKeys(files, okay = []) {
  for (const f of files) { const s = findSecret(f.text); if (s) throw new Error(`Export stopped: ${place(f.path)} contains ${s}. ${FIX} Then replace that key at the service, in case anyone has seen it.`); }
  const likely = files.filter((f) => !f.sure && !/\.css$|data-config\.js$/.test(f.path)).flatMap((f) => likelyKeys(f.text, okay).map((value) => ({ value, where: place(f.path) }))).filter((x, i, l) => l.findIndex((y) => y.value === x.value) === i);
  if (likely.length) throw Object.assign(new Error(`Export stopped: ${likely[0].where} has what looks like a key (${masked(likely[0].value)}). ${FIX}`), { likely });
}
