// Поселения на карте: метка поселения (её ставят дороги верхнего уровня и спускают к узлу дорог) на уровне 100 м
// разворачивается в пятно кварталов — биом «город»; дети городского квартала (10 м) — целиком город,
// содержимое квартала рисуется отдельно (пока — квартал parcity: 2 блока + 2 крыла с рисунками деталей).
// Пятно может выходить за свой гекс 1 км: принадлежность клетки зависит только от её положения (расстояние до
// метки + хэш клетки в каноничных координатах тора), поэтому каждый гекс 1 км считает одно и то же пятно
// и красит свою часть. Метку соседнего гекса видно из черновиков 6 соседей (этап final).
import { DIRS, K, hexDist } from '../core/hex.js';
import { B, WATER } from '../world/biomes.js';
import { wrap } from '../world/topology.js';

const LVL_QUARTER = 2;                                         // 100 м
const REACH = { 1: 0, 2: 1.5, 3: 2.5 };                        // деревня / посёлок / город: ≈ 1 / 7 / 19 кварталов

// пятно поселения вокруг метки m: связная область клеток, у которых расстояние до метки плюс неровность (хэш клетки) не дальше порога
function footprint(ctx, m) {
  const T = REACH[m.data.roads.town] ?? 0, R = Math.ceil(T + ctx.p.ragged / 2) + 1;
  const inside = (q, r) => {
    const d = hexDist([q, r], [m.q, m.r]);
    if (d === 0) return true;
    if (d > R) return false;
    const [wq, wr] = wrap(ctx.lvl, q, r); // хэш в каноничных координатах тора: соседние гексы 1 км считают так же
    return d + ctx.p.ragged * (ctx.rand(wq, wr) - 0.5) <= T;
  };
  const blob = new Set([K(m.q, m.r)]), queue = [[m.q, m.r]];
  while (queue.length) {
    const [q, r] = queue.shift();
    for (const [a, b] of DIRS) {
      const k = K(q + a, r + b);
      if (!blob.has(k) && inside(q + a, r + b)) { blob.add(k); queue.push([q + a, r + b]); }
    }
  }
  return blob;
}
// дети городского квартала — город (кроме воды: река через город остаётся рекой)
function fillQuarter(ctx) {
  let n = 0;
  for (const c of ctx.cells) if (!WATER.has(c.b)) { c.b = B.town; n++; }
  return { 'клеток города': n };
}

export const townRules = {
  footprint: { id: 'final.towns', ns: 'town', stage: 'final', name: 'Поселения: пятно кварталов 100 м', params: [
      { key: 'ragged', label: 'Неровность края', min: 0, max: 3, step: 0.1, value: 1.6 }],
    apply(ctx) {
      if (ctx.lvl === LVL_QUARTER - 1 && ctx.dom === B.town) return fillQuarter(ctx);
      if (ctx.lvl !== LVL_QUARTER) return {};
      // метки поселений в своей пачке и у соседей (по черновикам); красим только свои клетки
      const marks = [...ctx.cells, ...ctx.neighborDrafts.flatMap(d => d.cells)].filter(c => c.data.roads && c.data.roads.town);
      const own = new Map(ctx.cells.map(c => [K(c.q, c.r), c]));
      let quarters = 0;
      for (const m of marks) for (const k of footprint(ctx, m)) {
        const c = own.get(k);
        if (!c || WATER.has(c.b)) continue;
        c.b = B.town;
        c.data[this.ns] = { size: m.data.roads.town, core: (c.q === m.q && c.r === m.r) || undefined };
        quarters++;
      }
      return quarters ? { кварталов: quarters } : {};
    } },
};
