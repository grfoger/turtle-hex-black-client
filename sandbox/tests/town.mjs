// Эталонный снимок города (без браузера): node sandbox/tests/town.mjs [--write]
// Хэш SVG всех рисунков деталей и планов parcity/города. Рефакторинг без изменения поведения обязан дать тот же хэш.
// --write — записать текущий хэш как эталон (только после сознательного изменения рисунков).
import { readFile, writeFile } from 'node:fs/promises';
import { setSeed } from '../src/core/random.js';
import { renderDrawing } from '../src/town/drawing-svg.js';
import { PLANS } from '../src/town/drawings.js';
import { buildParCity } from '../src/town/parcity.js';
import { buildTown } from '../src/town/history/cell-town.js';
import { patterns } from '../src/town/paint.js';

const fnv = (str, h = 2166136261) => { for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; };
// планы города ссылаются сами на себя (клетка → квартал → клетки): повтор объекта пишется как «^»
const flat = v => { const seen = new WeakSet();
  return JSON.stringify(v, (k, x) => { if (x instanceof Set || x instanceof Map) x = [...x]; if (x && typeof x === 'object') { if (seen.has(x)) return '^'; seen.add(x); } return x; }); };
const parts = [patterns()];
for (const key of Object.keys(PLANS)) for (const opts of [{}, { roofs: true }, { open: false }]) {
  const D = renderDrawing(key, opts);
  parts.push(key, D.g, D.clip('c'), JSON.stringify(D.box));
}
for (const seed of [1, 2]) {
  setSeed(seed);
  parts.push(flat(buildParCity({ seed })), flat(buildParCity({ R: 3, seed, rotMode: '60', river: 'meander', contract: 'all' })), flat(buildTown()));
}
const hash = parts.reduce((h, s) => fnv(s, h), 2166136261).toString(16);
const url = new URL('./town-golden.json', import.meta.url);
if (process.argv.includes('--write')) { await writeFile(url, JSON.stringify({ hash }) + '\n'); console.log('эталон записан:', hash); process.exit(0); }
const golden = JSON.parse(await readFile(url, 'utf8')).hash;
console.log(`город: ${hash}, эталон ${golden} → ${hash === golden ? 'совпадает ✔' : 'ОТЛИЧАЕТСЯ ✘'}`);
process.exit(hash === golden ? 0 : 1);
