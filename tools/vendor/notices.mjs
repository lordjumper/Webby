import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
const nm = 'node_modules', skip = /^(\.|esbuild$|@esbuild$)/, out = ['Webby includes the open source software below. Each part keeps its own licence.\n'];
const names = readdirSync(nm).filter((d) => !skip.test(d)).flatMap((d) => (d[0] === '@' ? readdirSync(`${nm}/${d}`).map((x) => `${d}/${x}`) : [d]));
for (const n of names) {
  const p = JSON.parse(readFileSync(`${nm}/${n}/package.json`)), f = readdirSync(`${nm}/${n}`).find((x) => /^licen[cs]e/i.test(x));
  out.push(`${'='.repeat(70)}\n${n} ${p.version} (${p.license})\n${'='.repeat(70)}\n${f ? readFileSync(`${nm}/${n}/${f}`, 'utf8').trim() : `Licence: ${p.license}. Source: ${p.repository?.url || p.homepage || ''}`}\n`);
}
const wv = process.argv[2]; if (wv && existsSync(wv)) out.push(`${'='.repeat(70)}\nMicrosoft.Web.WebView2\n${'='.repeat(70)}\n${readFileSync(wv, 'utf8').trim()}\n`);
out.push(`${'='.repeat(70)}\n.NET\n${'='.repeat(70)}\nCopyright (c) .NET Foundation and Contributors. MIT licence.\nhttps://github.com/dotnet/runtime/blob/main/LICENSE.TXT\n`);
writeFileSync('../../THIRD-PARTY-NOTICES.txt', out.join('\n').replace(/\r\n/g, '\n')); console.log(names.length, 'libraries');
