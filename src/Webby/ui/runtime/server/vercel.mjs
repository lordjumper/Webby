import { run } from '../server/app.mjs';
export default {
  fetch(req) {
    const path = new URL(req.url).searchParams.get('__path');
    return run(req, { ...(path === null ? {} : { path }), ip: req.headers.get('x-vercel-forwarded-for') || req.headers.get('x-real-ip') || 'unknown' });
  },
};
