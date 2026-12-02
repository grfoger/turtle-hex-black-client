// Поселения на карте: метка поселения (её ставят дороги верхнего уровня и спускают к узлу дорог) на уровне 100 м
// разворачивается в пятно кварталов — биом «город»; дети городского квартала (10 м) — целиком город,
// содержимое квартала рисуется отдельно (пока — квартал parcity: 2 блока + 2 крыла с рисунками деталей).
import { DIRS, K, hexDist } from '../core/hex.js';
import { B, WATER } from '../world/biomes.js';

const LVL_QUARTER = 2;                   // 100 м
const SIZE_QUARTERS = { 1: 1, 2: 7, 3: 19 }; // деревня / посёлок / город

export const townRules = {
  footprint: { id: 'final.towns', ns: 'town', stage: 'final', name: 'Поселения: пятно кварталов 100 м', params: [
      { key: 'roads', label: 'Тяга к дорогам', min: 0, max: 2, step: 0.1, value: 0.6 }, { key: 'round', label: 'Округлость', min: 0, max: 1, step: 0.05, value: 0.3 }],
    apply(ctx) {
      // дети городского квартала — город (кроме воды: река через город остаётся рекой)
      if (ctx.lvl === LVL_QUARTER - 1 && ctx.dom === B.town) { let n = 0; for (const c of ctx.cells) if (!WATER.has(c.b)) { c.b = B.town; n++; } return { 'клеток города': n }; }
      if (ctx.lvl !== LVL_QUARTER) return {};
      let quarters = 0;
      for (const start of ctx.cells.filter(c => c.data.roads && c.data.roads.town && !WATER.has(c.b))) {
        const size = start.data.roads.town, target = SIZE_QUARTERS[size] || 1, blob = new Set([start]);
        // неровное пятно: каждый шаг берём соседа с лучшей оценкой — случай + дорога + близость к центру
        const score = c => ctx.rand(c.q, c.r) + (c.data.roads && c.data.roads.ports && c.data.roads.ports.length ? ctx.p.roads : 0) - ctx.p.round * hexDist([c.q, c.r], [start.q, start.r]);
        while (blob.size < target) {
          let best = null, bs = -Infinity;
          for (const c of blob) for (const [a, b] of DIRS) { const n = ctx.byKey.get(K(c.q + a, c.r + b));
            if (!n || blob.has(n) || WATER.has(n.b) || n.b === B.town) continue; const s = score(n); if (s > bs) { bs = s; best = n; } }
          if (!best) break; blob.add(best);
        }
        for (const c of blob) { c.b = B.town; c.data[this.ns] = { size, core: c === start || undefined }; quarters++; }
      }
      return quarters ? { кварталов: quarters } : {};
    } },
};
