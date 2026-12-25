// local testing only: npm install && npm run dev
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from './app.mjs';
const root = resolve(fileURLToPath(new URL('../public', import.meta.url))), port = Number(process.env.PORT) || 5500;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
const rules = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url))).headers, sealed = (rules[1]?.headers || []).map((h) => [h.key, h.value]);
const headers = rules[0].headers.filter((h) => h.key !== 'Strict-Transport-Security').map((h) => [h.key, h.value.replace('; upgrade-insecure-requests', '')]);
process.env.SITE_URL ||= `http://localhost:${port}`;
createServer(async (q, s) => {
  try {
    const url = new URL(q.url, `http://localhost:${port}`);
    if (/^\/(api|blog)\//.test(url.pathname)) {
      const chunks = []; let size = 0; for await (const c of q) { size += c.length; if (size > 5000000) { s.writeHead(413).end(); return; } chunks.push(c); }
      const r = await run(new Request(url, { method: q.method, headers: q.headers, body: ['GET', 'HEAD'].includes(q.method) ? undefined : Buffer.concat(chunks) }), { ip: q.socket.remoteAddress });
      s.statusCode = r.status; r.headers.forEach((v, k) => { if (k !== 'set-cookie') s.setHeader(k, v); }); if (r.headers.getSetCookie().length) s.setHeader('set-cookie', r.headers.getSetCookie()); s.end(Buffer.from(await r.arrayBuffer())); return;
    }
    const file = resolve(root, `.${decodeURIComponent(url.pathname).replace(/\/$/, '/index.html')}`);
    if (!file.startsWith(root + sep)) { s.writeHead(404).end(); return; }
    const data = await readFile(file); headers.forEach(([k, v]) => s.setHeader(k, v)); if (file.toLowerCase().startsWith((resolve(root, 'live') + sep).toLowerCase())) sealed.forEach(([k, v]) => s.setHeader(k, v)); s.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream'); s.end(data);
  } catch { s.writeHead(404).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`Open http://localhost:${port}`));
