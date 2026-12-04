// Квартал = улицы → полосы «за фасадом» → участки вдоль улицы → дома по правилам стиля.
// Механизм один для любой эпохи; облик задаёт СТИЛЬ (данные): ширина улиц, каталог участков, правила застройки.
// Шаги: каждая клетка 1 м относится к ближайшей стороне ближайшей улицы (полосы двух улиц встречаются посередине блока);
// полоса режется на участки подряд вдоль улицы (одномерная задача — без остатков); на участке ставятся дом и постройки.
import { hexNorm } from '../../core/hex.js';
import { rngFrom, strHash } from '../../core/random.js';
import { buildQuarterPlan } from './quarter.js';
import { px, cellAt, frame, rectPoly } from '../walls.js';
import { QR, inPoly } from '../geom.js';

// ---- стили поселений (данные) ----
// streetW — ширина улиц по типу ('=' главная, '.' улица, ',' переулок); lots — каталог ширин фасада [от, до] и вес;
// streets — какие схемы улиц квартала годятся и сколько переулков (иначе — как у района); maxDepth — глубже этого от улицы участков нет (общий двор, сад, пустырь); house — главный дом; back — дворовые постройки
export const STYLES = {
  medieval: { name: 'Средневековый город', streetW: { '=': 5, '.': 4, ',': 2.5 }, lots: [[[4, 6], 3], [[6, 9], 3], [[9, 13], 1]], maxDepth: 26,
    house: { setback: [0, 0], gap: [0, 0], depth: [7, 11], minW: 3.5, rooms: true, color: '#c9a57a' }, back: { p: 0.7, w: [3, 5], d: [3, 4.5], gap: [2, 5], color: '#a88a66', name: 'сарай' },
    lotColor: ['#dccfb2', '#d3c4a3'], interior: '#9fc47a', interiorName: 'огороды', street: '#c8bca2', note: 'дома вплотную к улице и друг к другу, сараи во дворах' },
  suburb: { name: 'Современный пригород', streetW: { '=': 11, '.': 9, ',': 7 }, streets: { schemes: ['through', 'bend', 'fork', 'diagonal'], alleys: 0 }, lots: [[[16, 22], 3], [[22, 28], 1]], maxDepth: 34,
    house: { setback: [4, 6], gap: [3, 5], depth: [8, 11], minW: 7, rooms: false, color: '#e8e3dc' }, back: { p: 0.6, w: [4, 6], d: [5.5, 6.5], gap: [3, 8], color: '#c7c2bb', name: 'гараж' },
    lotColor: ['#a9d48a', '#9dcc7c'], interior: '#7fb35f', interiorName: 'парк', street: '#9a9a96', note: 'отдельные дома с отступом, газоны, гаражи' },
  slum: { name: 'Трущобы', streetW: { '=': 4, '.': 2.5, ',': 1.5 }, streets: { alleys: 7 }, lots: [[[3, 5], 4], [[5, 7], 1]], maxDepth: 14,
    house: { setback: [0, 1.5], gap: [0, 1], depth: [3, 5], minW: 2.5, rooms: false, color: '#9a8f80' }, back: { p: 0.8, w: [2, 3.5], d: [2, 3], gap: [0.5, 1.5], color: '#857a6c', name: 'хибара' },
    lotColor: ['#c9b996', '#bfae89'], interior: '#b39e74', interiorName: 'пустырь', street: '#b5a88a', note: 'мелкие участки, лачуги вперемешку' },
};

const dSegInfo = (p, s) => { const dx = s.B[0] - s.A[0], dy = s.B[1] - s.A[1], L2 = dx * dx + dy * dy, t = Math.max(0, Math.min(1, ((p[0] - s.A[0]) * dx + (p[1] - s.A[1]) * dy) / L2));
  return { d: Math.hypot(p[0] - s.A[0] - t * dx, p[1] - s.A[1] - t * dy), side: Math.sign(dx * (p[1] - s.A[1]) - dy * (p[0] - s.A[0])) || 1 }; };

export function buildLots(Q, R, styleId) {
  const S = STYLES[styleId], plan = buildQuarterPlan(Q, R, S.streets || {}), C = plan.center;
  const rng = rngFrom(strHash('lots'), Q, R, strHash(styleId)), rr = ([a, b]) => a + rng() * (b - a);
  const segs = [...plan.streets, ...plan.alleys].map(s => ({ ...s, w: S.streetW[s.kind] || 4, f: frame(s.k, s.A) }));
  // клетки 1 м квартала
  const cells = new Map(); const [q0] = cellAt(C[0] - 60, 0), [q1] = cellAt(C[0] + 60, 0);
  for (let q = q0; q <= q1; q++) for (let r = Math.floor(C[1] - 52 - q / 2); r <= Math.ceil(C[1] + 52 - q / 2); r++) {
    const [x, y] = px(q, r); if (hexNorm(x - C[0], y - C[1], QR) > 1) continue;
    const c = { q, r, x, y, kind: 'none' }; cells.set(q + ',' + r, c);
    if (plan.plaza && inPoly([x, y], plan.plaza)) { c.kind = 'plaza'; continue; }
    let best = null; segs.forEach((s, i) => { const inf = dSegInfo([x, y], s), d = inf.d - s.w / 2; if (!best || d < best.d) best = { i, d, side: inf.side }; });
    if (best.d <= 0) { c.kind = 'street'; c.seg = best.i; continue; }
    if (best.d > S.maxDepth) { c.kind = 'interior'; continue; }
    const s = segs[best.i]; c.kind = 'lot'; c.terr = best.i + ':' + best.side; c.seg = best.i; c.side = best.side; c.depth = best.d;
    c.u = (x - s.f.o[0]) * s.f.eu[0] + (y - s.f.o[1]) * s.f.eu[1];          // положение вдоль улицы, м
  }
  // ---- участки: каждая полоса режется подряд вдоль улицы по каталогу ширин ----
  const terr = new Map(); for (const c of cells.values()) if (c.kind === 'lot') { if (!terr.has(c.terr)) terr.set(c.terr, []); terr.get(c.terr).push(c); }
  const lots = []; const total = S.lots.reduce((a, [, w]) => a + w, 0), pickW = () => { let x = rng() * total; for (const [range, w] of S.lots) { x -= w; if (x <= 0) return rr(range); } return rr(S.lots[0][0]); };
  const minW = Math.min(...S.lots.map(([r]) => r[0]));
  for (const [key, list] of terr) {
    const us = list.map(c => c.u), u0 = Math.min(...us), u1 = Math.max(...us), cuts = [u0 - 0.5]; let u = u0 - 0.5;
    while (u1 + 0.5 - u > 0) { let w = pickW(); if (u1 + 0.5 - (u + w) < minW) w = u1 + 0.5 - u; u += w; cuts.push(u); }
    const base = lots.length;
    for (let k = 0; k + 1 < cuts.length; k++) lots.push({ id: base + k, terr: key, seg: list[0].seg, side: list[0].side, u0: cuts[k], u1: cuts[k + 1], cells: [] });
    for (const c of list) { let k = 1; while (k < cuts.length - 1 && c.u > cuts[k]) k++; c.lot = base + k - 1; lots[c.lot].cells.push(c); }
  }
  // обрезки (слишком мелкие для дома) сливаем с соседом по той же улице
  const minArea = minW * Math.max(S.house.depth[0], 4) * 0.9 / (Math.sqrt(3) / 2);   // в клетках 1 м
  for (const [key] of terr) { const row = lots.filter(l => l.terr === key && l.cells.length);
    for (let k = 0; k < row.length; k++) { const l = row[k]; if (l.cells.length >= minArea || row.length < 2) continue;
      const to = k > 0 ? row[k - 1] : row[k + 1]; for (const c of l.cells) { c.lot = to.id; to.cells.push(c); } to.u0 = Math.min(to.u0, l.u0); to.u1 = Math.max(to.u1, l.u1); l.cells = []; } }
  const live = lots.filter(l => l.cells.length);
  // ---- застройка: дом у фасада по правилам стиля, постройки в глубине участка ----
  const lotAt = (x, y) => { const [q, r] = cellAt(x, y), c = cells.get(q + ',' + r); return c ? c.lot : -1; };
  // дом внутри участка: проверяем точки чуть внутри прямоугольника (стена лежит по границе клеток — её точки спорные)
  const inside = (poly, lotId) => { const m = [(poly[0][0] + poly[2][0]) / 2, (poly[0][1] + poly[2][1]) / 2];
    const inset = p => { const dx = m[0] - p[0], dy = m[1] - p[1], L = Math.hypot(dx, dy) || 1, k = Math.min(0.6, L * 0.5) / L; return [p[0] + dx * k, p[1] + dy * k]; };
    for (let i = 0; i < 4; i++) { const a = poly[i], b = poly[(i + 1) % 4]; for (let j = 0; j < 6; j++) { const p = inset([a[0] + (b[0] - a[0]) * j / 6, a[1] + (b[1] - a[1]) * j / 6]); if (lotAt(...p) !== lotId) return false; } }
    return lotAt(...m) === lotId; };
  const buildings = [];
  for (const L of live) {
    const s = segs[L.seg], f = s.f, sv = Math.sign(L.side * (f.ev[0] * -(s.B[1] - s.A[1]) + f.ev[1] * (s.B[0] - s.A[0]))) || 1;   // в какую сторону v растёт вглубь участка
    const vLine = ((s.A[0] - f.o[0]) * f.ev[0] + (s.A[1] - f.o[1]) * f.ev[1]) / f.dv;
    // ширина дома — по фактическим клеткам участка в полосе глубины, где он встаёт (участок у перекрёстка — клин)
    const vOf = c => ((c.x - f.o[0]) * f.ev[0] + (c.y - f.o[1]) * f.ev[1]) / f.dv;
    const place = (frontOff, depthM, gap, minWm, kind, color, door) => {
      const vFront = sv > 0 ? Math.ceil(vLine + (s.w / 2 + frontOff) / f.dv - 1e-9) : Math.floor(vLine - (s.w / 2 + frontOff) / f.dv + 1e-9);
      for (let ds = Math.round(depthM / f.dv); ds >= Math.max(2, Math.round(2.5 / f.dv)); ds--) {
        const v = sv > 0 ? [vFront, vFront + ds] : [vFront - ds, vFront];
        const band = L.cells.filter(c => { const cv = vOf(c); return cv >= v[0] - 1 && cv <= v[1] + 1; }); if (!band.length) continue;
        const bu0 = Math.max(L.u0, Math.min(...band.map(c => c.u)) - 0.5), bu1 = Math.min(L.u1, Math.max(...band.map(c => c.u)) + 0.5);
        for (let shrink = 0; shrink < 12; shrink++) {
          const ua = Math.ceil((bu0 + gap) / f.du - 1e-6 + shrink * 0.5), ub = Math.floor((bu1 - gap) / f.du + 1e-6 - shrink * 0.5); if ((ub - ua) * f.du < minWm) break;
          const b = { k: s.k, at: s.A, u: [ua, ub], v, lot: L.id, kind, color }, poly = rectPoly(b); if (!inside(poly, L.id)) continue;
          b.poly = poly; b.doors = door ? [{ wall: sv > 0 ? 0 : 2, at: 0.3 + 0.4 * rng() }] : [];
          return b; } }
      return null; };
    const H = S.house, front = rr(H.setback), gap = rr(H.gap) / 2, house = place(front, rr(H.depth), gap, H.minW, 'house', H.color, true);
    if (!house) continue;
    if (H.rooms && (house.u[1] - house.u[0]) * f.du >= 5) { const mid = Math.round((house.v[0] + house.v[1]) / 2); house.cuts = [{ axis: 'v', at: mid, door: 0.5 }]; }
    buildings.push(house);
    const B = S.back; if (rng() < B.p) {
      const depthHouse = Math.abs(house.v[1] - house.v[0]) * f.dv, off = front + depthHouse + rr(B.gap), wB = rr(B.w);
      const width = (L.u1 - L.u0), g2 = Math.max(0.3, (width - wB) / 2 * rng());
      const shed = place(off, rr(B.d), g2, Math.min(wB, 2), 'back', B.color, true); if (shed) buildings.push(shed);
    }
  }
  return { plan, style: S, styleId, segs, cells, lots: live, buildings };
}
