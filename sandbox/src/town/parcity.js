// Опыт: город из кварталов с одной раскладкой (паркет пользователя): центральная полоса из двух блоков по 35 гексов
// и два крыла по 15. Договор квартала — 3 места выхода улицы на каждом ребре (слоты −1/0/1, как в генераторе мира).
// Оба блока-прямоугольника — одна деталь с одним договором (BLOCK_SLOTS): 3 места по каждой длинной стороне
// (на одной линии с выходами ребра квартала), 2 по каждой короткой — на 3-м изломе сверху и 4-м снизу.
// У верхнего блока верхнее место короткой стороны выходит на косое ребро квартала (стык напрямую с соседом).
// Крыло — вторая деталь: остальные места косых рёбер и ответные места блоков.
// Квартал поворачивается (120° и зеркало — точно; 60° — зубцы на рёбрах передаются соседнему модулю).
// Улицы внутри модуля соединяют его занятые места прямыми и поворотами на 60°.
import { CHILD_OFFSETS, childRound, toPx, DIRS } from '../core/hex.js';
import { rngFrom, strHash, hash } from '../core/random.js';
import { portXY, canonEdge } from '../features/linear.js';
import { edgeStreets, inTown } from './town.js';
import { QR } from './quarter.js';
import { R10, NB, tileCenter } from './tiles.js';

const K = (q, r) => q + ',' + r, KE = [0, 5, 4, 3, 2, 1], NS = strHash('parcity');
const ad = (a, b) => Math.min(Math.abs(a - b), 6 - Math.abs(a - b));
// раскладка пользователя (parquet.json) в порядке CHILD_OFFSETS: T — верхний блок, B — нижний, L/R — крылья.
// Угловые клетки верхнего блока у верхних косых рёбер остаются блоку: место выхода там — стык блока напрямую
// с соседом (улица по перпендикуляру к ребру идёт прямо в блок).
const BASE = 'TTTTTTTTTTTTTTLTTTRTTTTLTTTRLTTTTRLTTTRLTTTTRLLBBBRRLBBBBRLLBBBRRLBBBBRLBBBRLBBBBRLBBBRBBBBLBBBRBBBB';
export const MODS = ['T', 'B', 'L', 'R'];
export const MOD_NAME = { T: 'блок', B: 'блок', L: 'крыло', R: 'крыло' };
const baseMap = new Map(CHILD_OFFSETS.map(([q, r], i) => [K(q, r), BASE[i]]));
const owned = new Set(CHILD_OFFSETS.map(([q, r]) => K(q, r)));
const rot = ([q, r]) => [-r, q + r], mir = ([q, r]) => [-q, r + q];   // поворот на 60°: ребро k → k+1; зеркало: k → 2−k

// ---- договор блока в его собственных координатах: столбец 0..6 слева направо, ряд 0..4 сверху вниз ----
// Оба блока — одна и та же деталь (нижний = верхний, сдвинутый на 5 рядов), поэтому договор у них один.
export const BLOCK_SLOTS = [
  ...[1, 3, 5].map(c => ({ c, row: 0, k: 4 })),   // длинная сторона сверху: 3 места
  ...[1, 3, 5].map(c => ({ c, row: 4, k: 1 })),   // длинная сторона снизу: 3 места
  ...[1, 3].map(row => ({ c: 0, row, k: 3 })),    // короткая слева: 3-й излом сверху и 4-й излом снизу
  ...[1, 3].map(row => ({ c: 6, row, k: 5 })),    // короткая справа — так же
];
// «хребет» блока: места, которые блок обязан соединить насквозь (середины длинных сторон и нижние места коротких)
export const SPINE = [1, 4, 7, 9];
const blockCell = (A, c, row) => { const q = c - 3, col = CHILD_OFFSETS.filter(([a, r]) => a === q && baseMap.get(K(a, r)) === A).sort((x, y) => x[1] - y[1]); return col[row]; };
// места в исходной ориентации: { клетка, ребро наружу из модуля A, сосед B } — только между модулями квартала
// (места блока на краю квартала совпадают с выходами рёбер квартала и берутся оттуда)
function baseSlots() {
  const slots = [], seen = new Set();
  for (const A of ['T', 'B']) BLOCK_SLOTS.forEach((s, i) => { const [q, r] = blockCell(A, s.c, s.row), n = [q + NB[s.k][0], r + NB[s.k][1]], B = baseMap.get(K(n[0], n[1]));
    if (!B || B === A) return; const e1 = K(q, r) + '|' + s.k, e2 = K(n[0], n[1]) + '|' + (s.k + 3) % 6; if (seen.has(e2)) return; seen.add(e1);
    slots.push({ q, r, k: s.k, A, B, bi: i, spine: SPINE.includes(i) }); });
  return slots;
}
const SLOTS = baseSlots();
// места на рёбрах квартала в исходной ориентации: клетка внутри квартала и ребро наружу
const basePorts = () => { const out = []; for (let e = 0; e < 6; e++) { const k = KE[e]; for (const s of [-1, 0, 1]) { const p = portXY(0, 0, e, s, QR); let [q, r] = childRound(p[0] / R10, p[1] / R10); if (!owned.has(K(q, r))) { q -= NB[k][0]; r -= NB[k][1]; } out.push({ q, r, k, s, spine: s === 0 }); } } return out; };
// две детали квартала (блок и крыло; второе крыло — зеркальное) со всеми своими местами
export function pieces() {
  const ports = basePorts();
  const list = ['T', 'L'].map(id => ({ id, name: id === 'T' ? 'Блок (прямоугольник), 35' : 'Крыло (треугольник), 15',
    cells: CHILD_OFFSETS.filter(([q, r]) => baseMap.get(K(q, r)) === id), river: [],
    slots: [...ports.filter(p => baseMap.get(K(p.q, p.r)) === id).map(p => ({ ...p, outer: true })),
      ...SLOTS.filter(s => s.A === id).map(s => ({ q: s.q, r: s.r, k: s.k, outer: false, spine: s.spine, bi: s.bi })),
      ...SLOTS.filter(s => s.B === id).map(s => ({ q: s.q + NB[s.k][0], r: s.r + NB[s.k][1], k: (s.k + 3) % 6, outer: false, spine: s.spine }))] }));
  // третья деталь: блок с рекой — пара центральных мест (середины длинных сторон) становится руслом
  const B = list[0], isMid = sl => (sl.outer && sl.s === 0 && sl.k === 4) || (!sl.outer && sl.bi === 4);
  list.splice(1, 0, { id: 'TR', name: 'Блок с рекой', cells: B.cells, river: B.cells.filter(([q]) => q === 0).flatMap(([q, r]) => [[q, r, 1], [q, r, 4]]),
    slots: B.slots.map(sl => isMid(sl) ? { ...sl, river: true, spine: false } : sl) });
  // четвёртая: крыло с рекой — пара центральных мест крыла (середины его косых рёбер) — русло с поворотом
  const W = list[2], mids = W.slots.filter(sl => sl.outer && sl.s === 0), has = new Set(W.cells.map(([q, r]) => K(q, r))), [A, Bm] = mids;
  const start = { q: A.q, r: A.r, d: (A.k + 3) % 6 }, key = s => K(s.q, s.r) + '|' + s.d, dist = new Map([[key(start), 0]]), prev = new Map(), open = [start]; let goal = null;
  while (open.length) { let bi = 0; for (let i = 1; i < open.length; i++) if (dist.get(key(open[i])) < dist.get(key(open[bi]))) bi = i;
    const cur = open.splice(bi, 1)[0], cd = dist.get(key(cur)); if (cur.q === Bm.q && cur.r === Bm.r && ad(cur.d, Bm.k) <= 1) { goal = cur; break; }
    for (let d = 0; d < 6; d++) { const n = { q: cur.q + NB[d][0], r: cur.r + NB[d][1], d }; if (!has.has(K(n.q, n.r)) || ad(d, cur.d) >= 2) continue; const cost = cd + 1 + (d !== cur.d ? 2 : 0);
      if (cost < (dist.has(key(n)) ? dist.get(key(n)) : Infinity)) { dist.set(key(n), cost); prev.set(key(n), cur); open.push(n); } } }
  const path = []; for (let s = goal; s; s = prev.get(key(s))) path.unshift(s);
  const rl = [[A.q, A.r, A.k], [Bm.q, Bm.r, Bm.k]]; for (let i = 1; i < path.length; i++) rl.push([path[i - 1].q, path[i - 1].r, path[i].d], [path[i].q, path[i].r, (path[i].d + 3) % 6]);
  list.push({ id: 'LR', name: 'Крыло с рекой', cells: W.cells, river: rl, slots: W.slots.map(sl => sl.outer && sl.s === 0 ? { ...sl, river: true, spine: false } : sl) });
  return list;
}

// ---- раскладка квартала в повороте rk (0..5) и зеркале m ----
const layoutCache = new Map();
export function layout(rk, m) {
  const id = rk + '|' + m; if (layoutCache.has(id)) return layoutCache.get(id);
  const T = p => { for (let i = 0; i < rk; i++) p = rot(p); return m ? mir(p) : p; }, TD = k => { k = (k + rk) % 6; return m ? (8 - k) % 6 : k; };
  const g = new Map(); let fixed = 0;
  for (const [q, r] of CHILD_OFFSETS) { const t = T([q, r]), kk = K(t[0], t[1]); if (owned.has(kk)) g.set(kk, baseMap.get(K(q, r))); }
  // зубцы, которых не было в исходной раскладке, — модулю-соседу по клетке
  for (let left = true; left;) { left = false;
    for (const kk of owned) { if (g.has(kk)) continue; const [q, r] = kk.split(',').map(Number), cnt = {};
      for (const [a, b] of NB) { const v = g.get(K(q + a, r + b)); if (v) cnt[v] = (cnt[v] || 0) + 1; }
      const best = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0]; if (best) { g.set(kk, best); fixed++; } else left = true; } }
  const slots = SLOTS.map(s => { const t = T([s.q, s.r]); return { q: t[0], r: t[1], k: TD(s.k), A: s.A, B: s.B, bi: s.bi, spine: s.spine }; });
  // русло реки через блоки: средний столбец обоих блоков (от середины одной длинной стороны до середины другой)
  const river = new Set(CHILD_OFFSETS.filter(([q]) => q === 0).filter(([q, r]) => 'TB'.includes(baseMap.get(K(q, r)))).map(p => { const t = T(p); return K(t[0], t[1]); }).filter(kk => owned.has(kk)));
  const res = { g, slots, fixed, river, rdir: TD(1) }; layoutCache.set(id, res); return res;
}

// ---- город ----
// contract: 'edge' — какие места заняты, решает ребро (edgeStreets + доп. выходы);
//           'all'  — каждое место гарантированно улица; деталь обязана соединить свой хребет, остальные места
//                    с долей thru ведёт насквозь, иначе делает у себя тупик.
// river: 'none' — без реки; 'center' — прямая река через центр (только блоки: пара центральных мест блока — русло);
//        'meander' — река петляет: в квартале она идёт или прямо через блоки, или поворачивает в крыле
//        (пара центральных мест крыла — середины его косых рёбер). Кварталы на пути реки поворачиваются под неё.
export function buildParCity({ R = 2, seed = 1, rotMode = '120', extra = 0.3, contract = 'edge', thru = 0.4, river = 'none' } = {}) {
  const ALL = contract === 'all', RIV = river !== 'none';
  const ORIS = []; for (const a of rotMode === 'none' ? [0] : rotMode === '120' ? [0, 2, 4] : [0, 1, 2, 3, 4, 5]) for (const b of rotMode === 'none' ? [0] : [0, 1]) ORIS.push([a, b]);
  // чей средний выход на ребре e квартала при повороте (rk, m)
  const MID = basePorts().filter(p => p.s === 0).map(p => K(p.q, p.r)), owner = (e, o) => layout(o[0], o[1]).g.get(MID[e]);
  // (у реки — только точные повороты: при нечётном повороте зубцы на рёбрах сдвигают места и русло рвётся)
  const fits = (a, b) => ORIS.filter(o => o[0] % 2 === 0).filter(o => { const A = owner(a, o), B = owner(b, o);
    if (b === (a + 3) % 6) return 'TB'.includes(A) && 'TB'.includes(B) && A !== B;
    return ad(a, b) === 1 && A === B && 'LR'.includes(A); });
  // ---- путь реки по кварталам: из центра в обе стороны, пока не выйдет за город ----
  const riverQ = new Map();
  if (RIV) {
    const rr = rngFrom(NS, 11, seed), opts = e => river === 'center' ? [[(e + 3) % 6, 1]] : [[(e + 3) % 6, 0.5], [(e + 1) % 6, 0.25], [(e + 5) % 6, 0.25]];
    const pick = list => { const t = list.reduce((x, y) => x + y[1], 0); let u = rr() * t; for (const it of list) if ((u -= it[1]) <= 0) return it[0]; return list[list.length - 1][0]; };
    for (let tr = 0; tr < 80; tr++) {
      const path = new Map(), eb = Math.floor(rr() * 6), firsts = opts(eb).filter(([ea]) => ea !== eb && fits(ea, eb).length); if (!firsts.length) continue;
      const ea = pick(firsts); path.set('0,0', { a: ea, b: eb });
      const walk = out => { let cq = DIRS[out][0], cr = DIRS[out][1], entry = (out + 3) % 6;
        while (inTown(cq, cr)) { if (path.has(K(cq, cr))) return false;
          const ok = opts(entry).filter(([x]) => fits(entry, x).length && !path.has(K(cq + DIRS[x][0], cr + DIRS[x][1]))); if (!ok.length) return false;
          const x = pick(ok); path.set(K(cq, cr), { a: entry, b: x }); cq += DIRS[x][0]; cr += DIRS[x][1]; entry = (x + 3) % 6; }
        return true; };
      if (walk(eb) && walk(ea)) { for (const [k, v] of path) riverQ.set(k, v); break; }
    }
  }
  const quarters = [], cells = new Map();
  for (let Q = -R; Q <= R; Q++) for (let Rr = Math.max(-R, -Q - R); Rr <= Math.min(R, -Q + R); Rr++) {
    if (!inTown(Q, Rr)) continue;
    const rng = rngFrom(NS, Q, Rr, seed);
    let rk = rotMode === 'none' ? 0 : rotMode === '120' ? 2 * Math.floor(rng() * 3) : Math.floor(rng() * 6), m = rotMode === 'none' ? 0 : rng() < 0.5 ? 1 : 0;
    const rv = riverQ.get(K(Q, Rr)); let rinfo = null;
    if (rv) { const cand = fits(rv.a, rv.b); [rk, m] = cand[Math.floor(rng() * cand.length)];
      const W = owner(rv.a, [rk, m]); rinfo = { a: rv.a, b: rv.b, type: 'LR'.includes(W) ? 'wing' : 'block', W }; }
    const L = layout(rk, m), qt = { Q, R: Rr, rk, m, fixed: L.fixed, rng, mods: {}, ports: [], slots: [], river: rinfo, rdir: L.rdir };
    for (const id of MODS) qt.mods[id] = { id, cells: [], ports: [] };
    for (const [kk, id] of L.g) { const [dq, dr] = kk.split(',').map(Number), c = { q: 10 * Q + dq, r: 10 * Rr + dr, qt, mod: id, river: false }; cells.set(K(c.q, c.r), c); qt.mods[id].cells.push(c);
      if (rinfo && rinfo.type === 'block' && L.river.has(kk) && 'TB'.includes(id)) { c.river = true; c.rdirs = new Set([L.rdir, (L.rdir + 3) % 6]); } }
    quarters.push(qt);

  }
  const at = (q, r) => cells.get(K(q, r)), nbr = (c, k) => at(c.q + NB[k][0], c.r + NB[k][1]);
  const portCell = (qt, e, s) => { const k = KE[e], p = portXY(qt.Q, qt.R, e, s, QR), [cq, cr] = childRound(p[0] / R10, p[1] / R10); let c = at(cq, cr); if (!c || c.qt !== qt) c = at(cq - NB[k][0], cr - NB[k][1]); return c && c.qt === qt ? c : null; };
  // ---- русло: в блоке — средний столбец (уже отмечен), в крыле — путь от середины одного косого ребра до другой ----
  const riverLinks = [];
  for (const qt of quarters) { const rv = qt.river; if (!rv) continue;
    if (rv.type === 'block') { for (const c of qt.mods.T.cells.concat(qt.mods.B.cells)) if (c.river) for (const k of c.rdirs) riverLinks.push([c, k]); continue; }
    const A = portCell(qt, rv.a, 0), B = portCell(qt, rv.b, 0), ka = KE[rv.a], kb = KE[rv.b], inW = c => c && c.qt === qt && c.mod === rv.W;
    const start = { c: A, d: (ka + 3) % 6 }, key = s => K(s.c.q, s.c.r) + '|' + s.d, dist = new Map([[key(start), 0]]), prev = new Map(), open = [start]; let goal = null;
    while (open.length) { let bi = 0; for (let i = 1; i < open.length; i++) if (dist.get(key(open[i])) < dist.get(key(open[bi]))) bi = i;
      const cur = open.splice(bi, 1)[0], cd = dist.get(key(cur)); if (cur.c === B && ad(cur.d, kb) <= 1) { goal = cur; break; }
      for (let d = 0; d < 6; d++) { const n = nbr(cur.c, d); if (!inW(n) || ad(d, cur.d) >= 2) continue; const cost = cd + 1 + (d !== cur.d ? 2 : 0), nk = key({ c: n, d });
        if (cost < (dist.has(nk) ? dist.get(nk) : Infinity)) { dist.set(nk, cost); prev.set(nk, cur); open.push({ c: n, d }); } } }
    const path = []; for (let s = goal; s; s = prev.get(key(s))) path.unshift(s);
    const mark = (c, k) => { c.river = true; if (!c.rdirs) c.rdirs = new Set(); c.rdirs.add(k); riverLinks.push([c, k]); };
    mark(A, ka); mark(B, kb); for (let i = 1; i < path.length; i++) { mark(path[i - 1].c, path[i].d); mark(path[i].c, (path[i].d + 3) % 6); }
  }
  const straight = c => c.rdirs && c.rdirs.size === 2 && [...c.rdirs].every(k => c.rdirs.has((k + 3) % 6));
  // ---- выходы на рёбрах квартала: как решил город (edgeStreets) + дополнительные слоты по хэшу самого ребра ----
  for (const qt of quarters) for (let e = 0; e < 6; e++) {
    const st = edgeStreets(qt.Q, qt.R, e), k = KE[e], [q0, r0, ce] = canonEdge(qt.Q, qt.R, e);
    for (const s of [-1, 0, 1]) {
      const p = portXY(qt.Q, qt.R, e, s, QR), [cq, cr] = childRound(p[0] / R10, p[1] / R10);
      let c = at(cq, cr); if (!c || c.qt !== qt) c = at(cq - NB[k][0], cr - NB[k][1]); if (!c || c.qt !== qt) continue;
      const other = inTown(qt.Q + [1, 1, 0, -1, -1, 0][e], qt.R + [0, -1, -1, 0, 1, 1][e]);
      const isRiver = !!qt.river && (e === qt.river.a || e === qt.river.b) && s === 0;
      const on = !isRiver && (ALL || !!st[s] || (other && hash(NS, 7, seed, q0, r0, ce, s) < extra)), spine = ALL && s === 0;
      qt.ports.push({ c, k, on, spine, river: isRiver, main: st[s] === '=', outer: true, wall: !other }); if (on) qt.mods[c.mod].ports.push({ c, k, spine });
    }
  }
  // ---- внутренние места: включаем по правилам ----
  for (const qt of quarters) {
    const L = layout(qt.rk, qt.m), rng = qt.rng, outerOn = qt.ports.filter(p => p.on);
    const sl = L.slots.map(s => { const c = at(10 * qt.Q + s.q, 10 * qt.R + s.r); return { c, k: s.k, A: s.A, B: s.B, on: false, outer: false, spine: ALL && s.spine, river: !!qt.river && qt.river.type === 'block' && s.A === 'T' && s.bi === 4 }; }).filter(s => s.c && s.c.mod === s.A && nbr(s.c, s.k) && nbr(s.c, s.k).mod === s.B);
    // границу блоков пересекают улицы, которые идут по прямой от выхода квартала
    const inLine = (s, from, d) => { for (let c = from, i = 0; c && c.qt === qt && i < 12; c = nbr(c, d), i++) if (outerOn.some(p => p.c === c && p.k === d)) return true; return false; };
    if (ALL) sl.forEach(s => s.on = !s.river);
    else for (const s of sl) if (s.A === 'T' && !s.river) s.on = inLine(s, s.c, (s.k + 3) % 6) || inLine(s, nbr(s.c, s.k), s.k) || rng() < 0.15;
    const tb = sl.filter(s => s.A === 'T' && !s.river); if (!ALL && tb.length && !tb.some(s => s.on)) tb[Math.floor(rng() * tb.length)].on = true;
    // крыло связано хотя бы с одним блоком
    if (!ALL) for (const W of ['L', 'R']) { const ws = sl.filter(s => s.B === W); ws.forEach(s => s.on = rng() < 0.35); if (ws.length && !ws.some(s => s.on)) ws[Math.floor(rng() * ws.length)].on = true; }
    for (const s of sl) { qt.slots.push(s); if (s.on) { qt.mods[s.A].ports.push({ c: s.c, k: s.k, spine: s.spine }); const n = nbr(s.c, s.k); qt.mods[s.B].ports.push({ c: n, k: (s.k + 3) % 6, spine: s.spine }); } }
  }
  // ---- улицы внутри модулей ----
  const links = []; let fails = 0, stubs = 0;
  for (const qt of quarters) for (const id of MODS) {
    const md = qt.mods[id], inMod = c => c && c.qt === qt && c.mod === id, street = new Set(), pieces = new Map(), rng = qt.rng;
    const add = (c, k) => { links.push([c, k]); const kk = K(c.q, c.r); if (!pieces.has(kk)) pieces.set(kk, new Set()); pieces.get(kk).add(k); };
    const okJoin = (c, arrive) => { const ps = pieces.get(K(c.q, c.r)); if (!ps || ps.size !== 1) return true; return ad([...ps][0], arrive) >= 2; };
    // Дейкстра по (клетка, направление); goal(state) → true; острые повороты запрещены (sharp — разрешить дорого)
    const route = (p, goal, sharp) => {
      const start = { c: p.c, d: (p.k + 3) % 6 }, key = s => K(s.c.q, s.c.r) + '|' + s.d, dist = new Map([[key(start), 0]]), prev = new Map(), open = [start];
      while (open.length) { let bi = 0; for (let i = 1; i < open.length; i++) if (dist.get(key(open[i])) < dist.get(key(open[bi]))) bi = i;
        const cur = open.splice(bi, 1)[0], cd = dist.get(key(cur)); if (goal(cur, cur === start)) { const path = [cur]; for (let s = cur; prev.has(key(s)); s = prev.get(key(s))) path.push(prev.get(key(s))); return path.reverse(); }
        for (let d = 0; d < 6; d++) { const n = nbr(cur.c, d); if (!inMod(n)) continue; const t = ad(d, cur.d); if (t >= 2 && !sharp) continue;
          // река: через русло — только мостом поперёк (прямо, не вдоль)
          if (cur.c.river && d !== cur.d) continue; if (n.river && (!straight(n) || n.rdirs.has(d))) continue;
          const cost = cd + 1 + (t === 1 ? 4 : t >= 2 ? 30 : 0) + (n.river ? 6 : 0) + rng() * 0.3, nk = key({ c: n, d });
          if (cost < (dist.has(nk) ? dist.get(nk) : Infinity)) { dist.set(nk, cost); prev.set(nk, cur); open.push({ c: n, d }); } } }
      return null;
    };
    const lay = path => { for (let i = 1; i < path.length; i++) { add(path[i - 1].c, path[i].d); add(path[i].c, (path[i].d + 3) % 6); } path.forEach(s => street.add(s.c)); };
    // режим «все места — улицы»: хребет + часть мест насквозь; остальные — тупики внутри детали (после сети)
    // у реки: место, попавшее на изгиб русла, — набережная (улица упирается в реку); в крыле с рекой все
    // остальные места — хребет (полоса за рекой связана с соседями)
    const quay = md.ports.filter(p => p.c.river && !straight(p.c)), ports = md.ports.filter(p => !quay.includes(p));
    const wingRiver = qt.river && qt.river.type === 'wing' && qt.river.W === id;
    const dead = ALL ? ports.filter(p => !p.spine && !wingRiver && rng() >= thru) : [];
    const P = ports.filter(p => !dead.includes(p));
    for (const p of P) add(p.c, p.k);
    const stubAll = () => { const used = new Set();
      for (const p of dead) { add(p.c, p.k); stubs++; if (street.has(p.c)) continue; used.add(p.c);
        const d = (p.k + 3) % 6, len = 1 + Math.floor(rng() * 2);
        for (let c = p.c, i = 0; i < len; i++) { const n = nbr(c, d); if (!inMod(n) || used.has(n) || n.river) break;
          add(c, d); add(n, (d + 3) % 6); if (street.has(n)) break; used.add(n); c = n; } } };
    if (!P.length) { stubAll(); continue; }
    const join = (p, sharp) => route(p, (s, first) => !first && !s.c.river && street.has(s.c) && (sharp || okJoin(s.c, (s.d + 3) % 6)), sharp);
    if (wingRiver) {   // крыло с рекой: полоса за рекой бывает разрезана изгибами русла на карманы — связываем, что связывается
      let left = [...P];
      while (left.length) { let done = false;
        for (let i = 0; i < left.length && !done; i++) for (let j = i + 1; j < left.length && !done; j++) { const a = left[i], b = left[j]; if (street.has(a.c) || street.has(b.c)) continue;
          const pt = route(a, s => s.c === b.c && ad(s.d, b.k) <= 1); if (pt) { lay(pt); done = true; } }
        left = left.filter(p => { if (street.has(p.c)) return false; const pt = join(p, false); if (pt) { lay(pt); return false; } return true; });
        if (!done) { dead.push(...left); break; } }
      stubAll(); continue;
    }
    if (P.length === 1) {   // тупик: улица заходит к середине модуля
      const cx = md.cells.reduce((a, c) => a + tileCenter(c.q, c.r)[0], 0) / md.cells.length, cy = md.cells.reduce((a, c) => a + tileCenter(c.q, c.r)[1], 0) / md.cells.length;
      const mid = md.cells.filter(c => !c.river).reduce((a, c) => { const u = tileCenter(c.q, c.r), v = tileCenter(a.q, a.r); return Math.hypot(u[0] - cx, u[1] - cy) < Math.hypot(v[0] - cx, v[1] - cy) ? c : a; });
      const path = route(P[0], s => s.c === mid) || route(P[0], s => s.c === mid, true); if (path) lay(path); else fails++; stubAll(); continue;
    }
    // сквозная улица между первой парой мест, которую можно провести без острых поворотов; остальные вливаются в неё.
    // Место, которое пока не влить плавно, ждёт, пока сеть подрастёт; острый поворот — только в крайнем случае.
    const pairs = []; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) pairs.push([P[i], P[j]]);
    pairs.sort(() => rng() - 0.5);
    let path = null, used = null;
    for (const [a, b] of pairs) { path = route(a, s => s.c === b.c && ad(s.d, b.k) <= 1); if (path) { used = [a, b]; break; } }
    if (!path) { used = P.slice(0, 2); path = route(used[0], s => s.c === used[1].c, true); }
    if (path) lay(path); else fails++;
    let rest = P.filter(p => !used.includes(p)).sort(() => rng() - 0.5);
    for (let grew = true; grew && rest.length;) { grew = false;
      rest = rest.filter(p => { if (street.has(p.c)) return false; const pt = join(p, false); if (pt) { lay(pt); grew = true; return false; } return true; }); }
    for (const p of rest) { if (street.has(p.c)) continue; const pt = join(p, true); if (pt) lay(pt); else fails++; }
    stubAll();
  }
  const center = toPx(0, 0);
  const bridges = new Set(links.filter(([c]) => c.river).map(([c]) => K(c.q, c.r))).size;
  return { quarters, cells, links, riverLinks, fails, stubs, bridges, center };
}
