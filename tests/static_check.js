// Structural invariants (fast, no browser). Run: node tests/static_check.js
// 1. Engines stay DOM-free so they run in Node, Web Workers and the Workbench.
// 2. Every local script/style referenced by index.html is precached by sw.js (offline).
// 3. No third-party network requests: no external <script>/<link> sources.
// 4. Version strings agree.
const fs=require('fs'),path=require('path'),assert=require('assert');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
let n=0;const ok=(c,m)=>{assert.ok(c,m);n++;};
for(const f of ['field-solver.js','impedance-engine.js','via-fence-engine.js']){
 const src=read(f).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/.*$/gm,'');
 ok(!/\bdocument\b|\blocalStorage\b|\bfetch\(|XMLHttpRequest/.test(src),`${f} must not use DOM, storage or network`);
}
{const src=read('field-view.js');ok(!/\bdocument\.|localStorage|fetch\(/.test(src),'field-view.js draws only on the canvas it is given');}
const html=read('index.html'),sw=read('sw.js');
const refs=[...html.matchAll(/(?:src|href)="\.\/([^"?#]+)(?:\?[^"]*)?"/g)].map(m=>m[1]).filter(f=>/\.(js|css|svg|webmanifest|png)$/.test(f));
for(const f of new Set(refs))ok(sw.includes(`'./${f}`),`sw.js must precache ${f}`);
ok(sw.includes("'./field-worker.js'"),'sw.js must precache the worker');
ok(!/<script[^>]+src="https?:/i.test(html)&&!/<link[^>]+href="https?:\/\/(?!simonlation\.com)/i.test(html),'no third-party scripts or styles');
const ver=read('impedance-ui.js').match(/APP_VERSION='([^']+)'/)[1];
ok(sw.includes("simonlation-stackup-v"+ver.replace('-beta','')),'service-worker cache name matches APP_VERSION');
ok(read('README.md').includes(ver.replace('-beta','')),'README mentions the current version');
console.log(`PASS static check: ${n} invariants (DOM-free engines, offline precache, no third-party requests, versions)`);
