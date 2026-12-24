import pg from 'pg';
pg.types.setTypeParser(1082, (v) => v); // return dates as strings
export function connect({ url, ssl }, make) {
  const pool = new pg.Pool({ connectionString: url, ssl: ssl || false, max: 5 });
  pool.on('error', (e) => console.error(`Database connection lost: ${e.code || e.message}`));
  return make.postgres((t, a) => pool.query(t, a));
}
