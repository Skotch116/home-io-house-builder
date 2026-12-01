#!/usr/bin/env node
// node build.mjs house.json [out folder]  ->  <Name>.homeio (for Home.io), <Name>.usdz (the plain model) and
// <Name> preview.html (the house in 3D in a browser, with a Download button). Prints what it found wrong.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
await import('./house_builder.js');
const H = globalThis.HomeioHouse;
const [specPath, outDir = path.dirname(path.resolve(process.argv[2] || '.'))] = process.argv.slice(2);
if (!specPath) { console.error('usage: node build.mjs house.json [out folder]'); process.exit(2); }
const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const model = H.build(spec);
const stem = model.fileName.replace(/\.usdz$/, '');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, stem + '.usdz'), H.usdz(model));
fs.writeFileSync(path.join(outDir, stem + '.homeio'), H.homeio(model));
const page = fs.readFileSync(path.join(here, 'preview_template.html'), 'utf8')
  .replace('/*BUILDER*/', () => fs.readFileSync(path.join(here, 'house_builder.js'), 'utf8'))
  .replace('/*SPEC*/null', () => JSON.stringify(spec).replace(/</g, '\\u003c'))
  .replace(/__TITLE__/g, () => model.name.replace(/[<&]/g, ''));
fs.writeFileSync(path.join(outDir, stem + ' preview.html'), page);
console.log(`${model.name}: ${model.stats.rooms} rooms, ${model.floors.length} floors, ${model.stats.triangles} triangles`);
console.log('wrote', ['.homeio', '.usdz', ' preview.html'].map(e => path.join(outDir, stem + e)).join('\n      '));
if (model.problems.length) { console.log('\nTo fix:'); for (const p of model.problems) console.log(' -', p); process.exitCode = 1; }
else console.log('No problems found.');
