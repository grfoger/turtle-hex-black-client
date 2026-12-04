// Дороги: сеть между поселениями на верхнем уровне (ранг по трафику), уточнение до детей, хутора и тропы.
import { K } from '../core/hex.js';
import { pathTo } from '../core/graph.js';
import { TOP, world } from '../world/config.js';
import { dirW, distW } from '../world/topology.js';
import { BIOMES, WATER } from '../world/biomes.js';
import { LINEAR, NS_KH, edgeSlot, addPort, nodeOf, portsAlong, hasLine, refineLinear, isLakeOrSea } from './linear.js';

// Поселения: случайные клетки суши, где их можно ставить, не ближе 4 гексов друг к другу.
// Размер: 3 — город (доля big %), 2 — посёлок, 1 — деревня. Крупные — первыми: они подключаются раньше → магистраль между ними.
function placeTowns(ctx, pass) {
  const candidates = ctx.cells.filter(c => pass(c) && BIOMES[c.b].towns !== false).sort((a, b) => ctx.rand(b.q, b.r, 1) - ctx.rand(a.q, a.r, 1));
  const towns = [];
  for (const c of candidates) {
    if (towns.length >= ctx.p.towns) break;
    if (towns.every(t => distW(TOP, [t.q, t.r], [c.q, c.r]) >= 4)) towns.push(c);
  }
  const big = ctx.p.big, sizeOf = t => { const x = ctx.rand(t.q, t.r, 2) * 100; return x < big ? 3 : x < big + (100 - big) / 2 ? 2 : 1; };
  const size = new Map(towns.map(t => [t, sizeOf(t)]));
  towns.sort((a, b) => size.get(b) - size.get(a));
  return { towns, size };
}
// Самый дешёвый путь от start до любой клетки сети onRoad (Дейкстра; идти по сети дёшево). [start, …, сеть] или null
function cheapestToNetwork(ctx, start, onRoad, pass) {
  const dist = new Map([[start, 0]]), prev = new Map(), open = [start];
  while (open.length) {
    open.sort((a, b) => dist.get(a) - dist.get(b));
    const x = open.shift();
    if (onRoad.has(x)) { const path = []; for (let p = x; p; p = prev.get(p)) path.unshift(p); return path; }
    for (const n of ctx.nb(x)) {
      if (!pass(n)) continue;
      const nd = dist.get(x) + (onRoad.has(n) ? 0.3 : (BIOMES[n.b].travelCost || 2));
      if (nd < (dist.has(n) ? dist.get(n) : Infinity)) { dist.set(n, nd); prev.set(n, x); if (!open.includes(n)) open.push(n); }
    }
  }
  return null;
}
// Сеть: поселения по очереди подключаются к уже построенной сети. Недостижимое (остров) начинает свою сеть.
// Возвращает граф дорог adj (клетка → соседи по дороге) и число проложенных дорог.
function connectTowns(ctx, towns, pass) {
  const adj = new Map(), link = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) { if (!adj.has(x)) adj.set(x, new Set()); adj.get(x).add(y); } };
  const onRoad = new Set(towns.slice(0, 1));
  let roads = 0;
  for (const t of towns.slice(1)) {
    const path = cheapestToNetwork(ctx, t, onRoad, pass);
    if (path) {
      for (let i = path.length - 1; i > 0; i--) link(path[i - 1], path[i]);   // от сети к поселению (порядок связей = порядок точек стыковки)
      path.forEach(c => onRoad.add(c));
      roads++;
    }
    onRoad.add(t);
  }
  return { adj, roads };
}
const segKey = (a, b) => { const ka = K(a.q, a.r), kb = K(b.q, b.r); return ka < kb ? ka + '|' + kb : kb + '|' + ka; };
// Трафик: каждая пара связанных сетью поселений добавляет sizeA·sizeB на все отрезки пути между ними. Отрезок → трафик
function countTraffic(towns, size, adj) {
  const traffic = new Map();
  towns.forEach((a, i) => {
    if (!adj.has(a)) return;
    const prev = new Map([[a, null]]), queue = [a];   // дерево путей от a по сети
    while (queue.length) { const x = queue.shift(); for (const y of adj.get(x) || []) if (!prev.has(y)) { prev.set(y, x); queue.push(y); } }
    for (const b of towns.slice(i + 1)) {
      if (!prev.has(b)) continue;
      const w = size.get(a) * size.get(b);
      for (let x = b; prev.get(x); x = prev.get(x)) { const k = segKey(x, prev.get(x)); traffic.set(k, (traffic.get(k) || 0) + w); }
    }
  });
  return traffic;
}

export const roadRules = {
  top: { id: 'top.roads', ns: 'roads', stage: 'top', name: 'Дороги между городами (ранг по трафику)', params: [
      { key: 'towns', label: 'Поселений', min: 0, max: 16, step: 1, value: 8 }, { key: 'big', label: 'Доля крупных, %', min: 0, max: 100, step: 5, value: 25 }],
    apply(ctx) {
      const types = world.roadTypes, pass = c => c && !WATER.has(c.b);
      const { towns, size } = placeTowns(ctx, pass);
      towns.forEach(t => { nodeOf(t, this.ns).town = size.get(t); });
      const { adj, roads } = connectTowns(ctx, towns, pass);
      const traffic = countTraffic(towns, size, adj);
      // ранг 0 — самый загруженный; самый мелкий тип оставлен для троп нижних уровней (если типов больше одного)
      const nTop = Math.max(1, types.length - 1), tmax = Math.max(1, ...traffic.values());
      const rankOf = tr => Math.min(nTop - 1, Math.floor((1 - tr / tmax) * nTop));
      const counts = new Array(nTop).fill(0);
      for (const [a, set] of adj) for (const b of set) {
        if (K(a.q, a.r) > K(b.q, b.r)) continue;   // каждый отрезок один раз
        const t = rankOf(traffic.get(segKey(a, b)) || 0), d = dirW(TOP, [a.q, a.r], [b.q, b.r]), s = edgeSlot(TOP, a.q, a.r, d, NS_KH.roads), w = types[t].w;
        addPort(nodeOf(a, this.ns), d, s, w, 'both', t);
        addPort(nodeOf(b, this.ns), (d + 3) % 6, s, w, 'both', t);
        counts[t]++;
      }
      const st = { поселений: towns.length, дорог: roads };
      counts.forEach((n, t) => { st[types[t].name] = n; });
      return st;
    } },

  refine: { id: 'draft.roads', ns: 'roads', stage: 'draft', name: 'Дороги родителя → цепочки / полосы детей', params: [
      { key: 'meander', label: 'Извилистость', min: 0, max: 5, step: 0.25, value: 0.75 }, { key: 'K', label: 'Порог полосы (ширина / клетка)', min: 0.2, max: 2, step: 0.1, value: 0.5 }],
    apply(ctx) { return refineLinear(ctx, LINEAR.roads, ctx.p); } },

  paths: { id: 'draft.paths', ns: 'roads', stage: 'draft', name: 'Хутора и тропы к дорогам (внутри гекса)', params: [
      { key: 'rate', label: 'Частота, %', min: 0, max: 5, step: 0.1, value: 0.8 }, { key: 'maxLen', label: 'Макс. длина, клеток', min: 3, max: 30, step: 1, value: 12 }],
    apply(ctx) {
      const types = world.roadTypes;
      if (ctx.lvl < 1 || types.length < 2) return {};   // самый мелкий тип — только внизу; на 1 м хуторов нет
      const t = types.length - 1, isTarget = c => hasLine(c, 'roads'), dry = c => !isLakeOrSea(c);
      let n = 0;
      for (const c of ctx.cells) {
        const rate = BIOMES[c.b].hamletRate;
        if (isTarget(c) || !dry(c) || rate == null || ctx.rand(c.q, c.r) >= ctx.p.rate / 100 * rate) continue;
        const path = pathTo(c, ctx.nb, isTarget, dry);   // хутор → тропа по суше к ближайшей дороге
        if (!path || path.length - 1 > ctx.p.maxLen) continue;
        nodeOf(path[0], this.ns).hamlet = true;
        portsAlong(ctx.lvl, path, this.ns, types[t].w, ['both', 'both'], t);
        n++;
      }
      return { хуторов: n };
    } },
};
