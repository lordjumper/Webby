import { createPool } from 'mysql2/promise';
export function connect({ url, ssl }, make) {
  const pool = createPool({ uri: url, ...(ssl ? { ssl } : {}), connectionLimit: 5, dateStrings: true, multipleStatements: false });
  return make.mysql((t, a) => pool.execute(t, a));
}
