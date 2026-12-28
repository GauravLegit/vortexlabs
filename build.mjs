// Rebuilds the public pages from content.json:  node build.mjs
// (The admin panel does this by itself when you press Publish.)
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { renderAll } = createRequire(import.meta.url)('./assets/render.js');
const pages = renderAll(JSON.parse(fs.readFileSync('content.json', 'utf8')));
for (const [file, html] of Object.entries(pages)) fs.writeFileSync(file, html);
console.log('Built', Object.keys(pages).join(', '));
