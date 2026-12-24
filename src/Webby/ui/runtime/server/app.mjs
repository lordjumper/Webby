import config from './config.mjs';
import { createHandler } from './handler.mjs';
import { openStore } from './store.mjs';

let ready;
export async function run(req, where) {
  try {
    ready ||= openStore(config, process.env).then((store) => createHandler({ config, env: process.env, store }));
    return await (await ready)(req, where);
  } catch (e) {
    ready = null; // retry on the next request
    console.error(`Setup problem: ${e.message}`);
    return new Response(JSON.stringify({ error: 'This site is not fully set up yet.' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }
}
