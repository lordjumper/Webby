// npm install && npm run build
import { build } from 'esbuild';
import { copyFileSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const ui = '../../src/Webby/ui/', rt = ui + 'runtime/';
mkdirSync(ui + 'js/vendor', { recursive: true });
await build({ entryPoints: ['webby-3d.src.js'], bundle: true, minify: true, format: 'iife', target: 'es2021', outfile: rt + 'webby-3d.js', legalComments: 'inline', banner: { js: '/*! webby-3d.js - 3D models for this site. Includes three.js (MIT, https://threejs.org) */' } });
await build({ entryPoints: ['codemirror.src.js'], bundle: true, minify: true, format: 'esm', outfile: ui + 'js/vendor/codemirror.js' });
copyFileSync('node_modules/animejs/dist/bundles/anime.umd.min.js', rt + 'anime.min.js');
writeFileSync(rt + "lenis.min.js", "/*! Lenis smooth scroll (MIT, https://lenis.dev) */\n" + readFileSync("node_modules/lenis/dist/lenis.min.js", "utf8").replace(/\n?\/\/# sourceMappingURL.*$/m, ""));
copyFileSync('node_modules/lottie-web/build/player/lottie_svg.min.js', rt + 'lottie.min.js');
writeFileSync(rt + 'supabase.min.js', '/*! supabase-js (MIT, https://github.com/supabase/supabase-js) */\n' + readFileSync('node_modules/@supabase/supabase-js/dist/umd/supabase.js', 'utf8'));
const icons = {};
for (const f of readdirSync('node_modules/lucide-static/icons').filter((f) => f.endsWith('.svg')))
  icons[f.slice(0, -4)] = readFileSync('node_modules/lucide-static/icons/' + f, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '').replace(/\s*\n\s*/g, '');
writeFileSync(ui + 'js/vendor/icons.json', JSON.stringify(icons));
console.log(Object.keys(icons).length, 'icons');
