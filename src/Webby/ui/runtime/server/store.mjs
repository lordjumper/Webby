import { connect } from './database.mjs';

const NAME = /^[a-z][a-z0-9_]{0,59}$/;
export class Has { constructor(tag) { if (!/^[\p{L}\p{N} -]{1,30}$/u.test(tag)) throw new Error('Unexpected tag'); this.tag = tag; } }
const ok = (n) => { if (!NAME.test(n)) throw new Error('Unexpected name'); return n; };
const local = (h) => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(h);

export function checkUrl(kind, value) {
  if (!value) throw new Error(`Set ${kind === 'mongo' ? 'MONGODB_URI' : 'DATABASE_URL'}.`);
  if (kind === 'mongo') { if (/[?&](tls|ssl)=false|tlsInsecure=true|tlsAllowInvalid\w*=true/i.test(value)) throw new Error('MONGODB_URI turns off encryption checks. Remove that option.'); return { url: value, local: /^mongodb:\/\/([^@/]*@)?(localhost|127\.0\.0\.1)[:/]/.test(value) }; }
  const u = new URL(value); [...u.searchParams.keys()].filter((k) => /^(ssl|uselibpq|channel_binding)/i.test(k)).forEach((k) => u.searchParams.delete(k)); // ssl options are set below
  return { url: u.href, local: local(u.hostname) };
}

const sql = (q, run, up) => {
  const where = (w, args) => Object.entries(w).map(([k, v]) => { if (v === null) return `${q(ok(k))} IS NULL`; if (v instanceof Has) { args.push(`%|${v.tag}|%`); return `${q(ok(k))} LIKE ?`; } args.push(v); return `${q(ok(k))} = ?`; }).join(' AND ') || '1 = 1';
  return {
    async find(t, w, { by = 'created_at', desc, limit = 20, offset = 0 } = {}) { const a = []; return (await run(`SELECT * FROM ${q(ok(t))} WHERE ${where(w, a)} ORDER BY ${q(ok(by))} ${desc ? 'DESC' : 'ASC'} LIMIT ${Number(limit) | 0} OFFSET ${Number(offset) | 0}`, a)).rows; },
    async get(t, w) { const a = []; return (await run(`SELECT * FROM ${q(ok(t))} WHERE ${where(w, a)} LIMIT 1`, a)).rows[0] || null; },
    async insert(t, r) { const k = Object.keys(r); await run(`INSERT INTO ${q(ok(t))} (${k.map((x) => q(ok(x))).join(', ')}) VALUES (${k.map(() => '?').join(', ')})`, Object.values(r)); },
    async update(t, w, r) { const a = Object.values(r); return (await run(`UPDATE ${q(ok(t))} SET ${Object.keys(r).map((x) => `${q(ok(x))} = ?`).join(', ')} WHERE ${where(w, a)}`, a)).n; },
    async remove(t, w) { const a = []; return (await run(`DELETE FROM ${q(ok(t))} WHERE ${where(w, a)}`, a)).n; },
    async clear(t, w) { return this.remove(t, w); },
    async count(id, expires) {
      if (Math.random() < 0.01) for (const t of ['webby_limits', 'webby_sessions']) await run(`DELETE FROM ${q(t)} WHERE expires < ?`, [Date.now()]);
      await run(up, [id, expires]); return Number((await run(`SELECT n FROM webby_limits WHERE id = ?`, [id])).rows[0].n);
    },
  };
};
export const postgres = (query) => sql((n) => `"${n}"`, async (text, args) => { let i = 0; const r = await query(text.replace(/\?/g, () => `$${++i}`), args); return { rows: r.rows, n: r.rowCount ?? r.affectedRows }; }, 'INSERT INTO webby_limits (id, expires, n) VALUES (?, ?, 1) ON CONFLICT (id) DO UPDATE SET n = webby_limits.n + 1');
export const mysql = (execute) => sql((n) => `\`${n}\``, async (text, args) => { const [r] = await execute(text, args); return { rows: Array.isArray(r) ? r : [], n: r.affectedRows }; }, 'INSERT INTO webby_limits (id, expires, n) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE n = n + 1');
export function mongo(db) {
  const eq = (w) => Object.fromEntries(Object.entries(w).map(([k, v]) => [ok(k), v instanceof Has ? { $regex: `\\|${v.tag}\\|` } : { $eq: v }])); // $eq prevents operator injection
  const c = (t) => db.collection(ok(t));
  return {
    find: (t, w, { by = 'created_at', desc, limit = 20, offset = 0 } = {}) => c(t).find(eq(w)).sort({ [ok(by)]: desc ? -1 : 1 }).skip(offset).limit(limit).toArray(),
    get: (t, w) => c(t).findOne(eq(w)),
    insert: async (t, r) => { await c(t).insertOne({ ...r }); },
    update: async (t, w, r) => (await c(t).updateOne(eq(w), { $set: r })).matchedCount,
    remove: async (t, w) => (await c(t).deleteOne(eq(w))).deletedCount,
    clear: async (t, w) => (await c(t).deleteMany(eq(w))).deletedCount,
    count: async (id, expires) => (await c('webby_limits').findOneAndUpdate({ id: { $eq: id } }, { $inc: { n: 1 }, $setOnInsert: { expires, gone: new Date(expires) } }, { upsert: true, returnDocument: 'after' })).n,
  };
}

export async function openStore(config, env) {
  if (!['postgres', 'mysql', 'mongo'].includes(config.db)) return null;
  const { url, local: here } = checkUrl(config.db, config.db === 'mongo' ? env.MONGODB_URI : env.DATABASE_URL);
  const ssl = here ? null : { rejectUnauthorized: true, minVersion: 'TLSv1.2', ...(env.DATABASE_CA ? { ca: env.DATABASE_CA.replace(/\\n/g, '\n') } : {}) };
  return connect({ url, ssl, config, env }, { postgres, mysql, mongo });
}
