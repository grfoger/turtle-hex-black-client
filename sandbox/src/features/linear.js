// Линейные объекты (реки, дороги): общий механизм.
// Узел в клетке: data[ns] = { ports: [{e: ребро 0..5, s: слот -1|0|1, size: ширина в метрах, io: in|out|both, t?: ранг}], town? }
// или полоса: data[ns] = { band: true, size, under, segs: [{size, pts}] } — когда объект шире порога для масштаба клетки.
import { DIRS, K, toPx, parentOf, childRound, hexDist, hexLine, dirIndex, unitDir, canonEdge, portXY } from '../core/hex.js';
import { hash, strHash, vnoise } from '../core/random.js';
import { pathTo } from '../core/graph.js';
import { wrap } from '../world/topology.js';
import { SEA, WATER, FRESH, ROAD } from '../world/biomes.js';

// Виды линейных объектов. Общий код опирается на их свойства, а не на имена:
//   directed      — у линии есть направление (in → out), иначе точки стыковки двусторонние (both)
//   endsInWater   — объект кончается в воде и не идёт линией по водоёму; тупик в сухом гексе → пруд; исток ручья — родник
//   junctionOnLand — развилка и поселение в центре гекса не ставятся на воду
//   bandBiome     — биом клеток, когда объект шире клетки (полоса)
export const LINEAR = {
  rivers: { ns: 'rivers', directed: true, endsInWater: true, junctionOnLand: false, bandBiome: FRESH },
  roads: { ns: 'roads', directed: false, endsInWater: false, junctionOnLand: true, bandBiome: ROAD },
};
export const NS_KH = { rivers: strHash('rivers'), roads: strHash('roads') };
// у полосы какого вида спрашивать «что под ней» (дорога может лежать поверх реки-моста)
const BAND_PRIORITY = ['roads', 'rivers'];

// ---- что лежит в клетке ----
// вода «как водоём»: пресная/морская клетка, не являющаяся полосой реки
export const isLakeOrSea = c => !!c && WATER.has(c.b) && !isBand(c, 'rivers');
export const isBand = (c, ns) => !!(c.data[ns] && c.data[ns].band);
// есть ли в клетке линия или полоса вида ns (к ней можно подвести ручей или тропу)
export const hasLine = (c, ns) => !!(c.data[ns] && (c.data[ns].ports || c.data[ns].band));
// есть ли в клетке какой-нибудь линейный объект (реки, дороги…)
export const hasLinear = c => Object.keys(LINEAR).some(ns => c.data[ns]);
// биом «под» полосой — его видят дети при смешивании
export const groundOf = c => {
  if (!c) return SEA;
  for (const ns of BAND_PRIORITY) if (isBand(c, ns)) return c.data[ns].under;
  return c.b;
};
// узел вида ns в клетке (создаётся пустым при первом обращении)
export const nodeOf = (c, ns) => c.data[ns] || (c.data[ns] = { ports: [] });
const hasIo = (node, io) => !!node && node.ports.some(p => p.io === io);

// ---- точки стыковки ----
// слот на ребре: хэш КАНОНИЧЕСКОГО ребра (владелец + своё ребро) → обе стороны получают одно и то же
export function edgeSlot(lvl, q, r, e, kh) {
  const [q0, r0, ce] = canonEdge(q, r, e), [cq, cr] = wrap(lvl, q0, r0);
  return Math.floor(hash(kh, lvl, cq, cr, ce, 991) * 3) - 1;
}
// добавить точку стыковки; на уже занятом ребре — расширить и взять старший ранг
export function addPort(node, e, s, size, io, t) {
  const old = node.ports.find(p => p.e === e);
  if (old) {
    old.size = Math.max(old.size, size);
    if (t != null) old.t = old.t == null ? t : Math.min(old.t, t);
    return;
  }
  const p = { e, s, size, io };
  if (t != null) p.t = t;
  node.ports.push(p);
}
// точки стыковки вдоль пути клеток (ручей, тропа). Последняя клетка-полоса точку не получает: полоса принимает любую линию
export function portsAlong(lvl, path, ns, size, [ioFrom, ioTo], t) {
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], d = dirIndex([a.q, a.r], [b.q, b.r]), s = edgeSlot(lvl, a.q, a.r, d, NS_KH[ns]);
    addPort(nodeOf(a, ns), d, s, size, ioFrom, t);
    if (!isBand(b, ns)) addPort(nodeOf(b, ns), (d + 3) % 6, s, size, ioTo, t);
  }
}

// ---- геометрия осей ----
// кубическая кривая A→B с касательными tA, tB и шумовым изгибом амплитуды amp (0 на концах)
function curvePts([ax, ay], [bx, by], tA, tB, amp, kh, pid, lc, idx) {
  const d = Math.hypot(bx - ax, by - ay), k = 0.35 * d + 1, nx = -(by - ay) / (d || 1), ny = (bx - ax) / (d || 1);
  const p1 = [ax + tA[0] * k, ay + tA[1] * k], p2 = [bx - tB[0] * k, by - tB[1] * k], pts = [], N = Math.max(8, Math.ceil(d * 4));
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t;
    const x = u * u * u * ax + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * bx;
    const y = u * u * u * ay + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * by;
    const off = amp * Math.sin(Math.PI * t) * (2 * vnoise(t * 3, idx, kh, pid, lc) - 1);
    pts.push([x + nx * off, y + ny * off]);
  }
  return pts;
}
// цепочка клеток без петель: при возврате в уже пройденную клетку петля вырезается
function removeLoops(cells) {
  const res = [], idx = new Map();
  for (const c of cells) {
    const k = K(c[0], c[1]);
    if (idx.has(k)) { for (const r of res.splice(idx.get(k) + 1)) idx.delete(K(r[0], r[1])); continue; }
    idx.set(k, res.length);
    res.push(c);
  }
  return res;
}
// точки кривой → непрерывная цепочка клеток (пропуски заполняются прямой по клеткам)
function rasterize(pts) {
  const out = [];
  for (const [x, y] of pts) {
    const c = childRound(x, y), last = out[out.length - 1];
    if (last && last[0] === c[0] && last[1] === c[1]) continue;
    if (last && hexDist(last, c) > 1) for (const m of hexLine(last, c).slice(1, -1)) out.push(m);
    out.push(c);
  }
  return removeLoops(out);
}
// расстояние от точки до ломаной
function segDist(x, y, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[Math.min(i + 1, pts.length - 1)], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
// кусок ломаной в радиусе r от (x, y) (+ по точке с краёв), округлённый до сотых
function windowPts(pts, x, y, r) {
  let i0 = -1, i1 = -1;
  pts.forEach(([px, py], i) => { if (Math.hypot(px - x, py - y) <= r) { if (i0 < 0) i0 = i; i1 = i; } });
  if (i0 < 0) return [];
  return pts.slice(Math.max(0, i0 - 1), i1 + 2).map(([a, b]) => [+a.toFixed(2), +b.toFixed(2)]);
}

// ---- линии родителя → оси и цепочки детей ----
// Какие точки стыковки соединить. from/to — порт или null (= узел J в центре гекса).
function chainSpecs(ports, town) {
  const ins = ports.filter(p => p.io === 'in'), out = ports.find(p => p.io === 'out'), both = ports.filter(p => p.io === 'both');
  if (both.length === 2 && !town) {                       // дорога насквозь
    const [a, b] = both, t = a.t == null ? b.t : b.t == null ? a.t : Math.min(a.t, b.t);
    return [{ from: a, to: b, size: Math.max(a.size, b.size), t }];
  }
  if (both.length) return both.map(p => ({ from: p, to: null, size: p.size, t: p.t }));   // развилка или поселение в центре
  if (out && ins.length === 1) return [{ from: ins[0], to: out, size: out.size }];         // река насквозь
  return [...(out ? [{ from: null, to: out, size: out.size }] : []),                       // исток / слияние в центре / устье
    ...ins.map(p => ({ from: p, to: null, size: p.size }))];
}
// Осевые кривые и цепочки клеток для узла родителя (Q,R). Всё в координатах уровня детей lc.
// Через точку стыковки кривая проходит поперёк ребра: [снаружи, на ребре, внутри] — у обоих соседей одинаково.
// ownedBy(q, r) — клетка принадлежит родителю; fixJ(J) — сдвинуть узел (например, с воды на сушу).
function buildChains(lc, Q, R, node, kh, meander, ownedBy, fixJ) {
  const [px, py] = toPx(Q, R, 10), [Qw, Rw] = wrap(lc + 1, Q, R);
  let J = childRound(px + (hash(kh, lc, Qw, Rw, 31) - 0.5) * 5, py + (hash(kh, lc, Qw, Rw, 32) - 0.5) * 5);
  if (fixJ) J = fixJ(J);
  // у точки стыковки: клетка на ребре (pc), шаг внутрь (inner) и наружу (outer)
  const ports = node.ports.map(p => {
    const pc = childRound(...portXY(Q, R, p.e, p.s, 10)), [dq, dr] = DIRS[p.e];
    return { ...p, pc, inner: [pc[0] - dq, pc[1] - dr], outer: [pc[0] + dq, pc[1] + dr] };
  });
  const toXY = cells => cells.map(c => toPx(...c));
  let fail = 0;
  const chains = chainSpecs(ports, node.town).map(({ from: a, to: b, size, t }, idx) => {
    const start = a ? a.inner : J, end = b ? b.inner : J, S0 = toPx(...start), E0 = toPx(...end);
    const len = Math.hypot(E0[0] - S0[0], E0[1] - S0[1]) || 1, along = [(E0[0] - S0[0]) / len, (E0[1] - S0[1]) / len];
    const tA = a ? unitDir((a.e + 3) % 6) : along, tB = b ? unitDir(b.e) : along;   // у ребра — поперёк ребра
    const pre = a ? [a.outer, a.pc] : [], post = b ? [b.pc, b.outer] : [];
    const middle = cells => cells.slice(pre.length, cells.length - post.length);
    const curve = amp => { const pts = curvePts(S0, E0, tA, tB, amp, kh, Qw * 7919 + Rw, lc, idx); return { pts, cells: removeLoops([...pre, ...rasterize(pts), ...post]) }; };
    const straight = () => { const cells = removeLoops([...pre, ...hexLine(start, end), ...post]); return { pts: toXY(middle(cells)), cells }; };
    const fits = r => middle(r.cells).every(c => ownedBy(c[0], c[1]));
    // извилистая → гладкая → прямая по клеткам; если и прямая вышла за родителя — ошибка трассировки
    let r = curve(meander);
    if (!fits(r)) r = curve(0);
    if (!fits(r)) { r = straight(); if (!fits(r)) fail++; }
    return { fromJ: !a, toJ: !b, cells: r.cells, size, t, pts: [...toXY(pre), ...r.pts, ...toXY(post)] };
  });
  return { chains, J, fail };
}
// ближайшая к J своя клетка суши (город и развилка дорог не ставятся на воду)
function nearestLand(ctx, J) {
  const start = ctx.byKey.get(K(J[0], J[1]));
  if (!start || !isLakeOrSea(start)) return J;
  const path = pathTo(start, ctx.nb, c => !isLakeOrSea(c));
  return path ? [path[path.length - 1].q, path[path.length - 1].r] : J;
}
// Линии родителя и 6 его соседей в координатах детей:
//   segs — оси широких линий (будущая полоса; у своих — ещё и клетки цепочки), lines — свои узкие цепочки,
//   J — узел в центре, node — узел родителя, town — поселение в узле, fail — ошибки трассировки.
function parentLines(ctx, kind, P, hooks) {
  const ns = kind.ns, lc = ctx.lvl, isWide = size => size >= P.K * Math.pow(10, lc);
  const res = { segs: [], lines: [], J: null, node: null, town: false, fail: 0 };
  for (const [a, b] of [[0, 0], ...DIRS]) {
    const pq = ctx.Q + a, pr = ctx.R + b, mine = a === 0 && b === 0, above = ctx.cellAbove(pq, pr);
    let nd = above && above.data[ns];
    if (mine && hooks.extraPorts) {
      const extra = hooks.extraPorts(lc, pq, pr);
      if (extra.length) nd = { ...(nd || {}), ports: [...((nd && nd.ports) || []), ...extra] };
    }
    if (!nd) continue;
    if (nd.ports) {
      const ownedBy = (q, r) => { const [x, y] = parentOf(q, r); return x === pq && y === pr; };
      const fixJ = mine && kind.junctionOnLand ? J => nearestLand(ctx, J) : null;
      const built = buildChains(lc, pq, pr, nd, NS_KH[ns], P.meander, ownedBy, fixJ);
      if (mine) Object.assign(res, { J: built.J, node: nd, town: nd.town || false, fail: built.fail });
      for (const ch of built.chains) {
        if (isWide(ch.size)) res.segs.push({ size: ch.size, pts: ch.pts, cells: mine ? ch.cells : null });
        else if (mine) res.lines.push(ch);
      }
    }
    if (nd.segs) {   // родитель сам полоса: его оси записаны относительно его центра в его координатах
      const [ax, ay] = toPx(pq, pr);
      for (const s of nd.segs) res.segs.push({ size: s.size, pts: s.pts.map(([x, y]) => [(x + ax) * 10, (y + ay) * 10]) });
    }
  }
  return res;
}
// тупик в сухом гексе (вода только втекает) → пруд вокруг узла. true — пруд сделан
function makePond(ctx, ns, { J, node }) {
  if (!J || WATER.has(ctx.dom) || !hasIo(node, 'in') || hasIo(node, 'out')) return false;
  const j = ctx.byKey.get(K(J[0], J[1]));
  if (!j) return false;
  for (const c of [j, ...ctx.nb(j)]) {
    if (!c || (c !== j && ctx.rand(c.q, c.r, 7) >= 0.4)) continue;
    c.b = FRESH;
    c.data[ns] = { ports: [], ...(c.data[ns] || {}), пруд: true };
  }
  return true;
}
// Полоса: свои клетки ближе половины ширины к любой оси (своей или соседской — по обе стороны границы считается одинаково).
// Клетка полосы получает биом полосы, прежний биом (under) и кусочки осей рядом (для рисования). Возвращает клетка → ширина.
function paintBand(ctx, kind, segs) {
  const scale = Math.pow(10, ctx.lvl), halfW = size => size / scale;   // ширина гекса = 2 единицы
  const band = new Map(), put = (c, size) => band.set(c, Math.max(band.get(c) || 0, size));
  for (const s of segs) if (s.cells) for (const [q, r] of s.cells) { const m = ctx.byKey.get(K(q, r)); if (m && !isLakeOrSea(m)) put(m, s.size); }
  for (const c of ctx.cells) if (!isLakeOrSea(c)) for (const s of segs) if (segDist(c.x, c.y, s.pts) <= halfW(s.size)) put(c, s.size);
  for (const [c, size] of band) {
    const under = groundOf(c);
    c.b = kind.bandBiome;
    const near = segs.map(s => ({ size: s.size, pts: windowPts(s.pts, c.x, c.y, halfW(s.size) + 3).map(([a, b]) => [+(a - c.x).toFixed(2), +(b - c.y).toFixed(2)]) }))
      .filter(s => s.pts.length);
    c.data[kind.ns] = { band: true, size, under, segs: near };
  }
  return band;
}
// Река кончается или начинается в водоёме этой пачки: обрезать цепочку по воде или дотянуть до ближайшей воды
function clipToWater(ctx, ch, node) {
  const own = ([q, r]) => ctx.byKey.get(K(q, r)), wet = cc => isLakeOrSea(own(cc));
  const toWater = cc => { const st = own(cc), path = st && pathTo(st, ctx.nb, isLakeOrSea); return path && path.slice(1).map(c => [c.q, c.r]); };
  let cells = ch.cells;
  if (ch.toJ && !hasIo(node, 'out')) {          // река здесь кончается → в первую воду по пути, иначе до ближайшей воды
    const i = cells.findIndex(wet);
    if (i >= 0) cells = cells.slice(0, i + 1);
    else { const p = toWater(cells[cells.length - 1]); if (p) cells = [...cells, ...p]; }
  }
  if (ch.fromJ && !hasIo(node, 'in')) {         // сток из водоёма → от последней воды по пути
    const i = cells.map(wet).lastIndexOf(true);
    if (i >= 0) cells = cells.slice(i);
    else { const p = toWater(cells[0]); if (p) cells = [...p.reverse(), ...cells]; }
  }
  return cells;
}
// Узкие линии: каждая пара соседних клеток цепочки получает ответные точки стыковки.
// Линия обрывается, влившись в уже проложенную ветку или полосу; по водоёму река линией не идёт.
function traceLines(ctx, kind, parent, band, wetParent) {
  const ns = kind.ns, water = kind.endsInWater, own = ([q, r]) => ctx.byKey.get(K(q, r)), wet = cc => isLakeOrSea(own(cc));
  const [ioFrom, ioTo] = kind.directed ? ['out', 'in'] : ['both', 'both'];
  const used = new Set(band.keys());
  for (const ch of parent.lines) {
    const cells = water && wetParent ? clipToWater(ctx, ch, parent.node) : ch.cells;
    let prev = null;
    for (const cc of cells) {
      const cur = own(cc);
      if (prev) {
        const d = dirIndex(prev, cc);
        if (d >= 0 && !(water && wet(prev) && wet(cc))) {
          const s = edgeSlot(ctx.lvl, prev[0], prev[1], d, NS_KH[ns]), pa = own(prev);
          if (pa && !band.has(pa)) addPort(nodeOf(pa, ns), d, s, ch.size, ioFrom, ch.t);
          if (cur && !band.has(cur)) addPort(nodeOf(cur, ns), (d + 3) % 6, s, ch.size, ioTo, ch.t);
        }
        if (cur && used.has(cur)) break;
      }
      if (cur) used.add(cur);
      prev = cc;
    }
  }
}
// Общий шаг «линия родителя → дети»: цепочки (если объект ýже порога) или полоса клеток (если шире).
// kind — вид из LINEAR; P — параметры (meander, K); hooks.extraPorts(lc, pq, pr) — дополнительные точки стыковки
// своего родителя (например, ручьи через границы гексов).
export function refineLinear(ctx, kind, P, hooks = {}) {
  const ns = kind.ns, parent = parentLines(ctx, kind, P, hooks);
  const pond = kind.endsInWater && makePond(ctx, ns, parent);
  const band = paintBand(ctx, kind, parent.segs);
  traceLines(ctx, kind, parent, band, WATER.has(ctx.dom) || pond);
  const j = parent.J && ctx.byKey.get(K(parent.J[0], parent.J[1])), node = parent.node;
  const isSpring = kind.endsInWater && hasIo(node, 'out') && !hasIo(node, 'in') && node.ports.every(p => p.ручей);
  if (j && isSpring && !isLakeOrSea(j)) nodeOf(j, ns).spring = true;
  if (j && parent.town && !band.has(j)) nodeOf(j, ns).town = parent.town;
  const st = { ветвей: parent.lines.length, 'клеток полосы': band.size };
  if (parent.fail) st['ошибок трассировки'] = parent.fail;
  return st;
}
