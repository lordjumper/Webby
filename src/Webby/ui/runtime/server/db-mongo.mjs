import { MongoClient } from 'mongodb';
export async function connect({ url, ssl, config, env }, make) {
  const client = new MongoClient(url, { ...(ssl ? { tls: true, ...(ssl.ca ? { ca: ssl.ca } : {}) } : {}), maxPoolSize: 5, serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(env.MONGODB_DB || undefined), once = (c, k, x = {}) => db.collection(c).createIndex(k, { unique: true, ...x });
  await Promise.all([once('webby_sessions', { id: 1 }), once('webby_users', { login_key: 1 }), once('webby_limits', { id: 1 }), db.collection('webby_limits').createIndex({ gone: 1 }, { expireAfterSeconds: 0 }),
    ...(config.tables || []).flatMap((t) => [once(t.name, { id: 1 }), db.collection(t.name).createIndex({ owner_id: 1 }), ...t.fields.filter((f) => f.unique).map((f) => once(t.name, { [f.name]: 1 }, { partialFilterExpression: { [f.name]: { $exists: true, $type: ['number', 'integer'].includes(f.type) ? 'number' : 'string' } } }))])]);
  return make.mongo(db);
}
