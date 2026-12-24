import { DBS, dataOf, allTables, setupSql } from './integrations.js';

// key: [name, file, where it fits]
export const SCHEMAS = {
  supabase: ['Supabase', 'supabase.sql', 'Paste into Supabase > SQL Editor. Includes the access rules.'],
  postgres: ['PostgreSQL', 'postgresql.sql', 'Neon, Railway, Render, Amazon RDS, Azure, Google Cloud SQL, CockroachDB and others.'],
  mysql: ['MySQL', 'mysql.sql', 'PlanetScale, TiDB, MariaDB, Amazon RDS and others.'],
  sqlite: ['SQLite', 'sqlite.sql', 'Turso, Cloudflare D1 or a plain SQLite file.'],
  mssql: ['SQL Server', 'sql-server.sql', 'Microsoft SQL Server and Azure SQL.'],
  mongo: ['MongoDB', 'mongodb.js', 'Run with mongosh, or paste into the MongoDB shell.'],
  json: ['JSON Schema', 'schema.json', 'For databases and tools that read JSON Schema, and for typing data in code.'],
};
const TEXT = ['text', 'longtext', 'email', 'url', 'choice', 'tags', 'date', 'link'];
const size = (f) => Number(f.max) || (f.type === 'longtext' ? 20000 : f.type === 'link' ? 36 : f.type === 'date' ? 10 : 500);
const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;
const RULE_WORDS = { admin: 'admins only', owner: 'its creator, and admins', user: 'anyone signed in', anyone: 'everyone' };
const rulesText = (t) => `read: ${RULE_WORDS[t.access.read] || 'admins only'}${t.publicWhen ? ` (only where ${t.publicWhen} is true)` : ''}; add: ${RULE_WORDS[t.access.create] || 'admins only'}; change: ${RULE_WORDS[t.access.update] || 'admins only'}; delete: ${RULE_WORDS[t.access.delete] || 'admins only'}`;
const gone = (t, f) => (t.within === f.name ? 'cascade' : f.required && !f.locked ? 'no action' : 'set null');
const NOTE = 'This file makes the tables only. Your own server has to enforce who may read and change them.';

function sqlite(tables) {
  let s = `-- ${NOTE}\npragma foreign_keys = on;\n`;
  for (const t of tables) {
    const lines = ['  "id" text primary key', '  "owner_id" text', '  "created_at" integer not null'];
    for (const f of t.fields) {
      const q = `"${f.name}"`, c = [];
      if (f.type === 'yesno') c.push(`${q} in (0, 1)`); else if (f.type === 'choice') c.push(`${q} in (${(f.options || []).map(lit).join(', ') || "''"})`); else if (TEXT.includes(f.type)) c.push(`length(${q}) <= ${size(f)}`);
      const link = f.type === 'link' && tables.some((x) => x.name === f.to) ? ` references "${f.to}" ("id") on delete ${gone(t, f)}` : '';
      lines.push(`  ${q} ${{ number: 'real', integer: 'integer', yesno: 'integer' }[f.type] || 'text'}${f.required && !f.locked ? ' not null' : ''}${f.unique ? ' unique' : ''}${c.length ? ` check (${c.join(' and ')})` : ''}${link}`);
    }
    s += `\n-- ${t.name}. ${rulesText(t)}\ncreate table if not exists "${t.name}" (\n${lines.join(',\n')}\n);\ncreate index if not exists "${t.name}_owner" on "${t.name}" ("owner_id");\n`;
  }
  return s;
}
function mssql(tables) {
  const type = (f) => ({ number: 'float', integer: 'bigint', yesno: 'bit', date: 'date', link: 'char(36)' }[f.type] || (size(f) > 4000 ? 'nvarchar(max)' : `nvarchar(${size(f)})`));
  let s = `-- ${NOTE}\n`;
  for (const t of tables) {
    const lines = ['  [id] char(36) not null primary key', '  [owner_id] nvarchar(64) null', '  [created_at] bigint not null', ...t.fields.map((f) => `  [${f.name}] ${type(f)} ${f.required && !f.locked ? 'not null' : 'null'}${f.type === 'choice' ? ` check ([${f.name}] in (${(f.options || []).map((o) => `N${lit(o)}`).join(', ') || "''"}))` : ''}`)];
    s += `\n-- ${t.name}. ${rulesText(t)}\nif object_id(N'[${t.name}]', N'U') is null\nbegin\n  create table [${t.name}] (\n${lines.map((l) => `  ${l}`).join(',\n')}\n  );\n  create index [${t.name}_owner] on [${t.name}] ([owner_id]);\n${t.fields.filter((f) => f.unique).map((f) => `  create unique index [${t.name}_${f.name}_once] on [${t.name}] ([${f.name}]) where [${f.name}] is not null;\n`).join('')}end;\n`;
  }
  for (const t of tables) for (const f of t.fields) if (f.type === 'link' && tables.some((x) => x.name === f.to)) s += `\nif object_id(N'[${t.name}_${f.name}_link]', N'F') is null\n  alter table [${t.name}] add constraint [${t.name}_${f.name}_link] foreign key ([${f.name}]) references [${f.to}] ([id]) on delete ${f.to === t.name ? 'no action' : gone(t, f)};\n`;
  return s;
}
const jsonField = (f) => ({
  ...(f.type === 'yesno' ? { type: 'boolean' } : f.type === 'number' ? { type: 'number' } : f.type === 'integer' ? { type: 'integer' } : { type: 'string', maxLength: size(f) }),
  ...(f.type === 'choice' ? { enum: f.options || [] } : {}), ...({ email: { format: 'email' }, url: { format: 'uri' }, date: { format: 'date' }, link: { format: 'uuid', description: `The id of an entry in ${f.to}` } }[f.type] || {}),
});
const need = (t) => ['id', 'created_at', ...t.fields.filter((f) => f.required && !f.locked).map((f) => f.name)];
const nullable = (o, on) => (on ? { ...o, type: [o.type, 'null'], ...(o.enum ? { enum: [...o.enum, null] } : {}) } : o);
const jsonSchema = (tables) => `${JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', $comment: NOTE, $defs: Object.fromEntries(tables.map((t) => [t.name, { type: 'object', description: `Who can do what. ${rulesText(t)}`, properties: { id: { type: 'string', format: 'uuid' }, owner_id: { type: ['string', 'null'] }, created_at: { type: 'integer', description: 'Milliseconds since 1970' }, ...Object.fromEntries(t.fields.map((f) => [f.name, nullable(jsonField(f), !f.required || f.locked)])) }, required: need(t), additionalProperties: false }])) }, null, 2)}\n`;
function mongo(tables) {
  const field = (f) => { const { type, format, description, ...o } = jsonField(f), k = { boolean: ['bool'], number: ['number'], integer: ['number'], string: ['string'] }[type]; return nullable2({ bsonType: k, ...o }, !f.required || f.locked); };
  const nullable2 = (o, on) => (on ? { ...o, bsonType: [...o.bsonType, 'null'], ...(o.enum ? { enum: [...o.enum, null] } : {}) } : o);
  let s = `// ${NOTE}\nconst make = (name, schema, indexes) => {\n  const validator = { $jsonSchema: schema };\n  if (db.getCollectionNames().includes(name)) db.runCommand({ collMod: name, validator }); else db.createCollection(name, { validator });\n  indexes.forEach(([keys, options]) => db.getCollection(name).createIndex(keys, options));\n};\n`;
  for (const t of tables) {
    const schema = { bsonType: 'object', required: need(t), properties: { id: { bsonType: 'string' }, owner_id: { bsonType: ['string', 'null'] }, created_at: { bsonType: 'number' }, ...Object.fromEntries(t.fields.map((f) => [f.name, field(f)])) } };
    const indexes = [[{ id: 1 }, { unique: true }], [{ owner_id: 1 }, {}], ...t.fields.filter((f) => f.unique).map((f) => [{ [f.name]: 1 }, { unique: true, partialFilterExpression: { [f.name]: { $exists: true, $type: ['number', 'integer'].includes(f.type) ? 'number' : 'string' } } }])];
    s += `\n// ${t.name}. ${rulesText(t)}\nmake(${JSON.stringify(t.name)}, ${JSON.stringify(schema, null, 2)}, ${JSON.stringify(indexes)});\n`;
  }
  return s;
}
export function schemaFor(pr, kind) {
  const d = dataOf(pr), tables = allTables(d);
  if (kind in DBS && kind !== 'mongo') return setupSql({ ...pr, data: { ...d, db: kind } });
  return { sqlite, mssql, mongo, json: jsonSchema }[kind](tables);
}
