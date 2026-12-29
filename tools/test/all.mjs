// node tools/test/all.mjs [--at-once 5] [names…]   every test, several at a time. Names pick some of them: node tools/test/all.mjs logic e2e
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir, setPriority, constants } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '../..'), OUT = join(tmpdir(), 'webby-all'), TIMES = join(OUT, 'times.json'), args = process.argv.slice(2);
const n = args.indexOf('--at-once'), most = n < 0 ? Math.max(1, Math.min(5, Math.floor(cpus().length / 3))) : Math.max(1, +args.splice(n, 2)[1] || 1);
const PARTS = { e2e: ['editing', 'pages', 'keys', 'motion', 'output'], features: ['site', 'online'], import: ['page', 'stage', 'swaps', 'safety'], plugins: ['make', 'bad'], share: ['updates', 'video', 'phone'] };
const FILES = ['backend', 'blog', 'change', 'data', 'does', 'e2e', 'easy', 'features', 'folders', 'groups', 'import', 'kit', 'live', 'logic', 'look', 'many', 'own', 'packs', 'place', 'plugins', 'run', 'screens', 'security', 'share', 'shortcuts', 'studio', 'tabs', 'tidy'];
const jobs = FILES.flatMap((f) => (PARTS[f] || ['']).map((part) => ({ f, part, name: part ? `${f} ${part}` : f }))).filter((j) => !args.length || args.includes(j.f) || args.includes(j.name));
if (!jobs.length) { console.log(`Nothing called ${args.join(', ')}. There is ${FILES.join(', ')}.`); process.exit(1); }
mkdirSync(OUT, { recursive: true });
let times = {}; try { times = JSON.parse(readFileSync(TIMES, 'utf8')); } catch { }
const run = (j) => new Promise((done) => {
  const at = Date.now(), p = spawn(process.execPath, [join(HERE, `${j.f}.mjs`), ...(j.part ? [j.part] : []), ...(j.f === 'security' ? [] : [join(OUT, j.name.replace(' ', '-'))])], { cwd: ROOT }); let text = '';
  try { setPriority(p.pid, constants.priority.PRIORITY_BELOW_NORMAL); } catch { }
  const stop = setTimeout(() => { text += '\nFAIL took longer than 6 minutes'; p.kill(); }, 36e4);
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { text += d; });
  p.on('close', (code) => { clearTimeout(stop); j.took = (Date.now() - at) / 1000; j.good = code === 0 && !/^FAIL/m.test(text); writeFileSync(join(OUT, `${j.name.replace(' ', '-')}.log`), text); done(text); });
});
const why = (text) => { const l = text.split('\n').filter((x) => /^FAIL|Error/.test(x)); return (l.length ? l : text.trim().split('\n').slice(-4)).slice(0, 8).map((x) => `       ${x.slice(0, 300)}`).join('\n'); };
// the slowest go first, so nothing long is left on its own at the end
const line = [...jobs].sort((a, b) => (times[b.name] ?? 999) - (times[a.name] ?? 999)), again = [], began = Date.now();
await Promise.all(Array.from({ length: most }, async () => {
  for (let j; (j = line.shift());) { const text = await run(j); if (j.good) { times[j.name] = j.took; writeFileSync(TIMES, JSON.stringify(times, null, 1)); } else again.push(j); console.log(`${j.good ? 'ok  ' : 'FAIL'} ${j.name}  ${j.took.toFixed(0)}s${j.good ? '' : `\n${why(text)}`}`); }
}));
if (again.length) console.log(`\n${jobs.length - again.length} of ${jobs.length} passed in ${Math.round((Date.now() - began) / 1000)}s. Trying the rest on their own…`);
// a busy computer can upset the timing, so a failure gets one more go with nothing else running
const bad = [], shaky = [];
for (const j of again) { const text = await run(j); (j.good ? shaky : bad).push(j.name); console.log(`${j.good ? 'ok  ' : 'FAIL'} ${j.name}, on its own  ${j.took.toFixed(0)}s${j.good ? '' : `\n${why(text)}`}`); }
console.log(`\n${jobs.length - bad.length} of ${jobs.length} passed in ${Math.round((Date.now() - began) / 1000)}s, ${most} at a time.${shaky.length ? ` Only passed on their own: ${shaky.join(', ')}.` : ''}${bad.length ? ` Failed: ${bad.join(', ')}. Logs are in ${OUT}` : ''}`);
process.exit(bad.length ? 1 : 0);
