// Реки: верхний уровень (стекание по высоте, озёра и их сток), уточнение до детей, родники и ручьи внутри гекса.
import { TOP } from '../world/config.js';
import { BIOMES, WATER, FRESH } from '../world/biomes.js';
import { waterComponents, pathTo } from '../core/graph.js';
import { LINEAR, NS_KH, edgeSlot, addPort, nodeOf, portsAlong, hasLine, refineLinear } from './linear.js';
import { streamPorts } from './streams.js';

// Расход: через сколько клеток русла стекает вода в каждую клетку (впадение в проточное озеро засчитывается его выходу).
// down — клетка → { next }; target(c) — куда на самом деле уходит вода, попавшая в c. Возвращает клетка → расход.
function flowAmounts(down, target) {
  const nodes = [...down.keys()], indeg = new Map(nodes.map(c => [c, 0])), flow = new Map(nodes.map(c => [c, 1]));
  for (const c of nodes) { const t = target(down.get(c).next); if (indeg.has(t)) indeg.set(t, indeg.get(t) + 1); }
  const queue = nodes.filter(c => !indeg.get(c));   // истоки
  while (queue.length) {
    const c = queue.shift(), t = target(down.get(c).next);
    if (!indeg.has(t)) continue;
    flow.set(t, flow.get(t) + flow.get(c));
    indeg.set(t, indeg.get(t) - 1);
    if (!indeg.get(t)) queue.push(t);
  }
  return flow;
}

export const riverRules = {
  top: { id: 'top.rivers', ns: 'rivers', stage: 'top', name: 'Реки: стекание по высоте, сток из озёр', params: [
      { key: 'sources', label: 'Истоков, %', min: 0, max: 40, step: 1, value: 15 }, { key: 'k', label: 'Ширина на ед. расхода, м', min: 5, max: 300, step: 5, value: 60 },
      { key: 'dry', label: 'Бессточные озёра при влажности <', min: 0, max: 1, step: 0.05, value: 0.3 }, { key: 'grow', label: 'Разлив озера до выхода, клеток', min: 0, max: 20, step: 1, value: 6 }],
    apply(ctx) {
      const water = c => c && WATER.has(c.b), base = c => c.data['top.base'];
      const elev = c => !c ? -1 : water(c) ? -0.5 : (base(c) ? base(c).высота : 0.5);   // край карты < вода < суша
      const moist = c => base(c) ? base(c).влажность : 0.5;
      const down = new Map();      // русло: клетка → { d: ребро стока, next: клетка ниже }
      const exitOf = new Map();    // клетка проточного озера → его клетка-выход
      const target = c => exitOf.get(c) || c;
      const done = new Set();      // клетки уже рассмотренных озёр
      const st = { pits: 0, drained: 0, endorheic: 0, grown: 0 };

      // Стекание от start по самому крутому спуску до воды или уже проложенного русла; яма → озеро.
      // excl — клетки своего озера (не рассматриваются). Возвращает добавленное русло и созданные озёра (для отката).
      const trace = (start, excl) => {
        const added = [], madeLakes = [];
        let cur = start;
        while (cur && !water(cur) && !down.has(cur)) {
          let best = null, bd = -1, be = elev(cur);
          ctx.nb(cur).forEach((n, d) => { if (n && excl && excl.has(n)) return; const e = elev(n); if (e < be) { be = e; best = n; bd = d; } });
          if (bd < 0) {   // яма
            if (cur !== start || excl) { madeLakes.push([cur, cur.b]); cur.b = FRESH; st.pits++; }
            break;
          }
          down.set(cur, { d: bd, next: best });
          added.push(cur);
          cur = best;
        }
        return { added, madeLakes };
      };
      // ведёт ли сток из from обратно в озеро lake (тогда выход отсюда — петля)
      const reaches = (from, lake) => {
        const seen = new Set();
        for (let x = from; x && !seen.has(x);) {
          seen.add(x);
          if (lake.has(x)) return true;
          const dn = down.get(target(x));
          if (!dn) return false;
          x = dn.next;
        }
        return false;
      };
      // Сток озера: самая низкая клетка берега, откуда вода может уйти не обратно в озеро.
      // Если с такой клетки уйти некуда — озеро разливается на неё (не больше grow раз). true — сток найден.
      const drain = lake => {
        const tried = new Set();
        let spilled = 0;
        for (;;) {
          const shore = [...new Set([...lake].flatMap(c => ctx.nb(c)).filter(n => n && !lake.has(n) && !water(n) && !tried.has(n)))].sort((a, b) => elev(a) - elev(b));
          const o = shore[0];
          if (!o) return false;
          const canFlow = ctx.nb(o).some(n => !(n && lake.has(n)) && (!n || water(n) || elev(n) < elev(o)));
          if (!canFlow) {
            if (spilled++ >= ctx.p.grow) return false;
            o.b = FRESH; down.delete(o); lake.add(o); done.add(o); st.grown++;
            continue;
          }
          const exit = ctx.nb(o).filter(n => n && lake.has(n)).sort((a, b) => elev(a) - elev(b))[0];
          const t = trace(o, lake);
          if (reaches(o, lake)) {   // петля → откатить и попробовать следующую клетку берега
            t.added.forEach(c => down.delete(c));
            t.madeLakes.forEach(([c, b]) => { c.b = b; st.pits--; });
            tried.add(o);
            continue;
          }
          down.set(exit, { d: ctx.nb(exit).indexOf(o), next: o });
          for (const c of lake) if (c !== exit) exitOf.set(c, exit);
          return true;
        }
      };

      const sources = ctx.cells.filter(c => !water(c) && elev(c) > 0.5 && ctx.rand(c.q, c.r) < ctx.p.sources / 100).sort((a, b) => elev(b) - elev(a));
      for (const s of sources) trace(s);
      // озёра, в которые что-то втекает, по одному: сухие — бессточные, остальным ищем сток
      for (let iter = 0; iter < 60; iter++) {
        const inflow = new Set([...down.values()].map(v => v.next).filter(Boolean));
        const comp = waterComponents(ctx.cells, ctx.nb, c => c.b === FRESH).find(cp => !cp.cells.some(c => done.has(c)) && cp.cells.some(c => inflow.has(c)));
        if (!comp) break;
        const lake = new Set(comp.cells);
        comp.cells.forEach(c => done.add(c));
        const dry = comp.cells.reduce((a, c) => a + moist(c), 0) / comp.cells.length < ctx.p.dry;
        if (!dry && drain(lake)) st.drained++; else st.endorheic++;
      }
      // точки стыковки: ширина реки растёт с расходом
      for (const [c, f] of flowAmounts(down, target)) {
        const { d, next } = down.get(c), s = edgeSlot(TOP, c.q, c.r, d, NS_KH.rivers), size = Math.round(ctx.p.k * Math.pow(f, 1.2));
        addPort(nodeOf(c, this.ns), d, s, size, 'out');
        if (next) addPort(nodeOf(next, this.ns), (d + 3) % 6, s, size, 'in');   // в т.ч. водоём-приёмник: там река заканчивается
      }
      return { истоков: sources.length, 'клеток с рекой': down.size, 'ям → озёр': st.pits, 'проточных озёр': st.drained, 'бессточных': st.endorheic, 'клеток разлива': st.grown };
    } },

  refine: { id: 'draft.rivers', ns: 'rivers', stage: 'draft', name: 'Реки родителя → цепочки / полосы детей', params: [
      { key: 'meander', label: 'Извилистость', min: 0, max: 5, step: 0.25, value: 2.5 }, { key: 'K', label: 'Порог полосы (ширина / клетка)', min: 0.2, max: 2, step: 0.1, value: 0.5 },
      { key: 'streams', label: 'Ручьи через границы гексов, %', min: 0, max: 80, step: 5, value: 30 }],
    apply(ctx) {
      // ширина ручья, пересекающего границы гексов, — по масштабу детей
      const STREAM_W = { 4: 100, 3: 20, 2: 4, 1: 1 };
      const extraPorts = (lc, pq, pr) => ctx.p.streams && STREAM_W[lc] ? streamPorts(ctx, lc + 1, pq, pr, ctx.p.streams, STREAM_W[lc]) : [];
      return refineLinear(ctx, LINEAR.rivers, ctx.p, { extraPorts });
    } },

  springs: { id: 'draft.springs', ns: 'rivers', stage: 'draft', name: 'Родники и ручьи (внутри гекса)', params: [
      { key: 'rate', label: 'Частота, %', min: 0, max: 5, step: 0.1, value: 1 }, { key: 'maxLen', label: 'Макс. длина, клеток', min: 3, max: 30, step: 1, value: 15 }],
    apply(ctx) {
      const size = { 3: 20, 2: 4, 1: 1 }[ctx.lvl];
      if (!size) return {};   // ручьи «своего» масштаба; на 1 м не появляются
      const isTarget = c => WATER.has(c.b) || hasLine(c, 'rivers');
      let n = 0;
      for (const c of ctx.cells) {
        const wet = BIOMES[c.b].wetness;
        if (isTarget(c) || wet == null || ctx.rand(c.q, c.r) >= ctx.p.rate / 100 * wet) continue;
        const path = pathTo(c, ctx.nb, isTarget);   // родник → ближайшая река или водоём
        if (!path || path.length - 1 > ctx.p.maxLen) continue;
        nodeOf(path[0], this.ns).spring = true;
        portsAlong(ctx.lvl, path, this.ns, size, ['out', 'in']);
        n++;
      }
      return { родников: n };
    } },
};
