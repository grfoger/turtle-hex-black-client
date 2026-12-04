// Проверки, общие для всех правил: запрещённые соседства (forbids правил) и непрерывность рек/дорог на стыках.
import { DIRS, K } from '../core/hex.js';
import { setSeed, getSeed } from '../core/random.js';
import { TOP, world } from '../world/config.js';
import { getRules, resetCache, generateTop, getTopCells, getBatch } from '../gen/engine.js';
import { EDITS } from '../gen/edits.js';
import { LINEAR } from '../features/linear.js';

// запрещённые пары биомов включённых правил: [биом, биом, exempt(клетка) — исключение]
export const forbiddenPairs = () => getRules().filter(r => r.enabled && r.forbids).flatMap(r => r.forbids.map(p => [...p, r.exempt || (() => false)]));
// Нарушения в наборе пачек: total — запрещённых соседств (border — из них на стыке пачек),
// breaks — разрывов рек/дорог (у соседа нет ответной точки стыковки и он не полоса того же вида)
export function countViolations(batches) {
  const pairs = forbiddenPairs();
  const bad = (a, b) => pairs.some(([x, y, ex]) => ((a.b === x && b.b === y) || (a.b === y && b.b === x)) && !ex(a) && !ex(b));
  const all = new Map();   // клетка → [номер пачки, клетка]
  batches.forEach((b, i) => b.cells.forEach(c => all.set(K(c.q, c.r), [i, c])));
  const at = (c, e) => all.get(K(c.q + DIRS[e][0], c.r + DIRS[e][1]));
  let total = 0, border = 0, breaks = 0;
  for (const [i, c] of all.values()) {
    for (const e of [0, 1, 2]) {   // каждую пару соседей — один раз
      const n = at(c, e);
      if (n && bad(c, n[1])) { total++; if (n[0] !== i) border++; }
    }
    for (const { ns } of Object.values(LINEAR)) {
      const nd = c.data[ns];
      if (!nd || !nd.ports) continue;
      for (const p of nd.ports) {
        const o = at(c, p.e);
        if (!o) continue;
        const on = o[1].data[ns], answered = on && (on.band || (on.ports && on.ports.some(x => x.e === (p.e + 3) % 6 && x.s === p.s)));
        if (!answered) breaks++;
      }
    }
  }
  return { total, border, breaks };
}
// прогон по сидам: швы замыкания + выборка, два уровня вглубь, и независимость от порядка открытия.
// Правки текущего мира на время проверки откладываются; состояние (сид, кэш, верхний уровень) восстанавливается.
export function runSeamCheck(seeds = 6) {
  const savedEdits = new Map(EDITS); EDITS.clear();
  const saved = getSeed();
  let views = 0, total = 0, border = 0, breaks = 0, orderOk = true;
  const view = (L, q, r) => [[q, r], ...DIRS.map(([a, b]) => [q + a, r + b])].map(([a, b]) => getBatch(L, a, b));   // пачка + 6 соседей
  const linearCell = cells => cells.find(c => c.data.rivers && c.data.rivers.ports) || cells.find(c => c.data.roads && c.data.roads.ports) || cells[50];
  const fingerprint = t => JSON.stringify(getBatch(TOP, t.q, t.r).cells.map(c => [c.b, c.data.rivers, c.data.roads]));
  for (let sd = 1; sd <= seeds; sd++) {
    setSeed(sd); resetCache(); generateTop();
    const topCells = getTopCells(), N = world.N, onSeam = c => c.q === 0 || c.r === 0 || c.q === N - 1 || c.r === N - 1;
    for (const t of topCells.filter((c, i) => onSeam(c) || i % 11 === 0)) {
      const v1 = view(TOP, t.q, t.r), c = linearCell(v1[0].cells), v2 = view(TOP - 1, c.q, c.r);
      for (const v of [countViolations(v1), countViolations(v2)]) { views++; total += v.total; border += v.border; breaks += v.breaks; }
    }
    // та же пачка, открытая после соседей, должна совпасть с открытой первой
    const t = topCells[(sd * 37) % topCells.length], first = fingerprint(t);
    resetCache();
    DIRS.forEach(([a, b]) => getBatch(TOP, t.q + a, t.r + b));
    if (first !== fingerprint(t)) orderOk = false;
  }
  setSeed(saved); savedEdits.forEach((v, k) => EDITS.set(k, v)); resetCache(); generateTop();
  return { views, total, border, breaks, orderOk, pairs: forbiddenPairs() };
}
