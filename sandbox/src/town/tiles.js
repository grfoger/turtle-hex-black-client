// Город как мозаика плиток-гексов 10 м внутри квартала (100 гексов, та же зубчатая граница, что у местности).
// Договор на каждом ребре плитки: S — улица поперёк (через середину ребра), W — стена дома по ребру, O — открыто (двор, мостовая).
// Совместимость: S только с S; W и O — друг с другом и сами с собой.
// Шаги: улицы от выходов квартала прокладываются по плиткам (прямо, плавные повороты на 60°) → к улицам торцом
// пристраиваются дома из 1–3 плиток (фасад 5,2 м, вглубь 10–30 м) → остальное — дворы.
import { CHILD_OFFSETS, toPx, childRound } from '../core/hex.js';
import { rngFrom, strHash } from '../core/random.js';
import { portXY } from '../features/linear.js';
import { edgeStreets } from './town.js';
import { QR } from './quarter.js';
import { frame, rectPoly } from './walls.js';

export const R10 = 10 / Math.sqrt(3);                                   // радиус плитки 10 м
export const NB = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];    // сосед через ребро k (нормаль 60k+30°)
const KE = [0, 5, 4, 3, 2, 1];                                           // ребро квартала e (hex.js DIRS) → номер ребра плитки
const K = (q, r) => q + ',' + r;
export const tileCenter = (q, r) => toPx(q, r, R10);
export const edgeMid = (q, r, k) => { const c = tileCenter(q, r), a = Math.PI / 3 * k + Math.PI / 6; return [c[0] + 5 * Math.cos(a), c[1] + 5 * Math.sin(a)]; };
const FRONT = ['shop', 'dwelling', 'workshop', 'shop', 'bakery', 'dwelling'], MID = ['dwelling', 'bedroom', 'store'], BACK = ['kitchen', 'store', 'bedroom', 'kitchen'];

export function buildTiles(Q, R, seed = 1) {
  const rng = rngFrom(strHash('tiles'), Q, R, seed), pick = a => a[Math.floor(rng() * a.length)];
  const tiles = new Map();
  for (const [dq, dr] of CHILD_OFFSETS) { const q = 10 * Q + dq, r = 10 * R + dr; tiles.set(K(q, r), { q, r, kind: 'free', edges: Array(6).fill('O') }); }
  const at = (q, r) => tiles.get(K(q, r)), nbr = (t, k) => at(t.q + NB[k][0], t.r + NB[k][1]);
  // ---- выходы улиц на гранях квартала (их решили рёбра квартала) ----
  const entries = [];
  for (let e = 0; e < 6; e++) { const st = edgeStreets(Q, R, e), k = KE[e];
    for (const s of [-1, 0, 1]) if (st[s]) { const p = portXY(Q, R, e, s, QR), [cq, cr] = childRound(p[0] / R10, p[1] / R10);
      const t = at(cq, cr) || at(cq - NB[k][0], cr - NB[k][1]);   // клетка выхода у соседа — берём нашу, внутрь от неё
      if (t) entries.push({ t, k, main: st[s] === '=' }); } }
  // ---- улицы: из каждого выхода к центру или к уже проложенной улице, предпочитая прямые и повороты на 120° ----
  const hub = at(10 * Q, 10 * R); hub.kind = 'street';
  const link = (a, k) => { const b = nbr(a, k); a.edges[k] = 'S'; if (b) b.edges[(k + 3) % 6] = 'S'; };
  for (const en of entries) {
    en.t.edges[en.k] = 'S'; if (en.t.kind === 'street') continue;
    // Дейкстра по состояниям (плитка, направление движения)
    const start = { t: en.t, d: (en.k + 3) % 6 }, key = s => K(s.t.q, s.t.r) + '|' + s.d, dist = new Map([[key(start), 0]]), prev = new Map(), open = [start]; let goal = null;
    while (open.length) { let bi = 0; for (let i = 1; i < open.length; i++) if (dist.get(key(open[i])) < dist.get(key(open[bi]))) bi = i;
      const cur = open.splice(bi, 1)[0], cd = dist.get(key(cur)); if (cur.t.kind === 'street' && cur !== start) { goal = cur; break; }
      for (let d = 0; d < 6; d++) { const n = nbr(cur.t, d); if (!n) continue; const turn = Math.min(Math.abs(d - cur.d), 6 - Math.abs(d - cur.d)); if (turn >= 2) continue;   // острые повороты запрещены
        const c = cd + 1 + (turn === 1 ? 2 : 0) + rng() * 0.3, nk = key({ t: n, d });
        if (c < (dist.has(nk) ? dist.get(nk) : Infinity)) { dist.set(nk, c); prev.set(nk, cur); open.push({ t: n, d }); } } }
    for (let s = goal; s && prev.has(key(s)); s = prev.get(key(s))) { const p = prev.get(key(s)); p.t.kind = 'street'; s.t.kind = 'street'; link(p.t, s.d); }
    en.t.kind = 'street';
  }
  // ---- дома: торцом к улице, вглубь на 1–3 плитки; плитки дома заняты целиком ----
  const houses = [], cand = [];
  for (const t of tiles.values()) if (t.kind === 'street') for (let k = 0; k < 6; k++) { const n = nbr(t, k); if (n && n.kind === 'free') cand.push({ t: n, k }); }
  cand.sort(() => rng() - 0.5);
  for (const c of cand) {
    if (c.t.kind !== 'free') continue;
    const want = rng() < 0.25 ? 1 : rng() < 0.75 ? 2 : 3; let depth = 0; const cells = [];
    for (let i = 0, x = c.t; i < want && x && x.kind === 'free'; i++, x = nbr(x, c.k)) { cells.push(x); depth++; }
    if (!depth) continue;
    cells.forEach((x, i) => { x.kind = 'house'; x.house = houses.length; x.edges[(c.k + 3) % 6] = i === 0 ? 'W' : x.edges[(c.k + 3) % 6]; if (i === depth - 1) x.edges[c.k] = 'W'; });
    houses.push(makeHouse(c.t, c.k, depth));
  }
  for (const t of tiles.values()) if (t.kind === 'free') t.kind = 'yard';
  // ---- проверка договоров на рёбрах ----
  let bad = 0; for (const t of tiles.values()) for (let k = 0; k < 6; k++) { const n = nbr(t, k); if (!n) continue; const a = t.edges[k], b = n.edges[(k + 3) % 6]; if ((a === 'S') !== (b === 'S')) bad++; }
  return { Q, R, tiles, houses, entries, bad, center: tileCenter(10 * Q, 10 * R) };

  // дом из depth плиток, начиная с плитки t, вглубь в направлении k (фасад — на ребре k+3 плитки t, к улице)
  function makeHouse(t, k, depth) {
    const c = tileCenter(t.q, t.r), kf = (2 * k + 4) % 12, f = frame(kf, c), a = Math.PI / 3 * k + Math.PI / 6, dd = [Math.cos(a), Math.sin(a)];
    const s = Math.sign(dd[0] * f.ev[0] + dd[1] * f.ev[1]), vF = -10 * s, vB = (10 + 20 * (depth - 1)) * s, v = [Math.min(vF, vB), Math.max(vF, vB)];
    const D = 10 * depth, cutsM = depth === 1 ? [5.5] : depth === 2 ? [8, 14] : [9, 18, 24], types = [pick(depth > 1 && rng() < 0.3 ? ['tavern', 'hall'] : FRONT), ...(depth > 1 ? [pick(MID)] : []), ...(depth > 2 ? [pick(MID)] : []), pick(BACK)];
    const vAt = m => vF + s * m / f.dv, bounds = [0, ...cutsM, D];
    const rooms = types.map((type, i) => { const a1 = vAt(bounds[i]), b1 = vAt(bounds[i + 1]); return { type, v: [Math.min(a1, b1), Math.max(a1, b1)] }; });
    const b = { k: kf, at: c, u: [-3, 3], v, side: s, f, rooms, depth, dir: k, tile: K(t.q, t.r),
      doors: [{ wall: s > 0 ? 0 : 2, at: 0.5 }], cuts: cutsM.map(m => ({ axis: 'v', at: Math.round(vAt(m)), door: 0.3 + 0.4 * rng() })) };
    // задняя дверь во двор, если за домом свободно
    const back = (() => { let x = t; for (let i = 0; i < depth; i++) x = x && nbr(x, k); return x; })();
    if (back && back.kind === 'free') b.doors.push({ wall: s > 0 ? 2 : 0, at: 0.5 });
    b.poly = rectPoly(b); return b;
  }
}
