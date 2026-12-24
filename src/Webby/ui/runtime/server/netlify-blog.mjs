import { run } from '../../server/app.mjs';
export default (req, context) => run(req, { ip: context.ip });
export const config = { path: ['/api/*', '/blog/*'] };
