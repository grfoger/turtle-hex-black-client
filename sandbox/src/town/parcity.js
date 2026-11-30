// Опыт: город из кварталов с одной раскладкой (паркет пользователя): центральная полоса из двух блоков по 35 гексов
// и два крыла по 15. Договор квартала — 3 места выхода улицы на каждом ребре (слоты −1/0/1, как в генераторе мира).
// Оба блока-прямоугольника — одна деталь с одним договором (BLOCK_SLOTS): 3 места по каждой длинной стороне
// (на одной линии с выходами ребра квартала), 2 по каждой короткой — на 3-м изломе сверху и 4-м снизу.
// У верхнего блока верхнее место короткой стороны выходит на косое ребро квартала (стык напрямую с соседом).
// Крыло — вторая деталь: остальные места косых рёбер и ответные места блоков.
// Квартал поворачивается (120° и зеркало — точно; 60° — зубцы на рёбрах передаются соседнему модулю).
// Улицы внутри модуля соединяют его занятые места прямыми и поворотами на 60°.
import { CHILD_OFFSETS, childRound, toPx } from '../core/hex.js';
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
const blockCell = (A, c, row) => { const q = c - 3, col = CHILD_OFFSETS.filter(([a, r]) => a === q && baseMap.get(K(a, r)) === A).sort((x, y) => x[1] - y[1]); return col[row]; };
// места в исходной ориентации: { клетка, ребро наружу из модуля A, сосед B } — только между модулями квартала
// (места блока на краю квартала совпадают с выходами рёбер квартала и берутся оттуда)
function baseSlots() {
  const slots = [], seen = new Set();
  for (const A of ['T', 'B']) for (const s of BLOCK_SLOTS) { const [q, r] = blockCell(A, s.c, s.row), n = [q + NB[s.k][0], r + NB[s.k][1]], B = baseMap.get(K(n[0], n[1]));
    if (!B || B === A) continue; const e1 = K(q, r) + '|' + s.k, e2 = K(n[0], n[1]) + '|' + (s.k + 3) % 6; if (seen.has(e2)) continue; seen.add(e1);
    slots.push({ q, r, k: s.k, A, B }); }
  return slots;
}
const SLOTS = baseSlots();
// места на рёбрах квартала в исходной ориентации: клетка внутри квартала и ребро наружу
const basePorts = () => { const out = []; for (let e = 0; e < 6; e++) { const k = KE[e]; for (const s of [-1, 0, 1]) { const p = portXY(0, 0, e, s, QR); let [q, r] = childRound(p[0] / R10, p[1] / R10); if (!owned.has(K(q, r))) { q -= NB[k][0]; r -= NB[k][1]; } out.push({ q, r, k }); } } return out; };
// две детали квартала (блок и крыло; второе крыло — зеркальное) со всеми своими местами
export function pieces() {
  const ports = basePorts();
  return ['T', 'L'].map(id => ({ id, name: id === 'T' ? 'Блок (прямоугольник), 35' : 'Крыло (треугольник), 15',
    cells: CHILD_OFFSETS.filter(([q, r]) => baseMap.get(K(q, r)) === id),
    slots: [...ports.filter(p => baseMap.get(K(p.q, p.r)) === id).map(p => ({ ...p, outer: true })),
      ...SLOTS.filter(s => s.A === id).map(s => ({ q: s.q, r: s.r, k: s.k, outer: false })),
      ...SLOTS.filter(s => s.B === id).map(s => ({ q: s.q + NB[s.k][0], r: s.r + NB[s.k][1], k: (s.k + 3) % 6, outer: false }))] }));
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
  const slots = SLOTS.map(s => { const t = T([s.q, s.r]); return { q: t[0], r: t[1], k: TD(s.k), A: s.A, B: s.B }; });
  const res = { g, slots, fixed }; layoutCache.set(id, res); return res;
}

// ---- город ----
export function buildParCity({ R = 2, seed = 1, rotMode = '120', extra = 0.3 } = {}) {
  const quarters = [], cells = new Map();
  for (let Q = -R; Q <= R; Q++) for (let Rr = Math.max(-R, -Q - R); Rr <= Math.min(R, -Q + R); Rr++) {
    if (!inTown(Q, Rr)) continue;
    const rng = rngFrom(NS, Q, Rr, seed);
    const rk = rotMode === 'none' ? 0 : rotMode === '120' ? 2 * Math.floor(rng() * 3) : Math.floor(rng() * 6), m = rotMode === 'none' ? 0 : rng() < 0.5 ? 1 : 0;
    const L = layout(rk, m), qt = { Q, R: Rr, rk, m, fixed: L.fixed, rng, mods: {}, ports: [], slots: [] };
    for (const id of MODS) qt.mods[id] = { id, cells: [], ports: [] };
    for (const [kk, id] of L.g) { const [dq, dr] = kk.split(',').map(Number), c = { q: 10 * Q + dq, r: 10 * Rr + dr, qt, mod: id }; cells.set(K(c.q, c.r), c); qt.mods[id].cells.push(c); }
    quarters.push(qt);
  }
  const at = (q, r) => cells.get(K(q, r)), nbr = (c, k) => at(c.q + NB[k][0], c.r + NB[k][1]);
  // ---- выходы на рёбрах квартала: как решил город (edgeStreets) + дополнительные слоты по хэшу самого ребра ----
  for (const qt of quarters) for (let e = 0; e < 6; e++) {
    const st = edgeStreets(qt.Q, qt.R, e), k = KE[e], [q0, r0, ce] = canonEdge(qt.Q, qt.R, e);
    for (const s of [-1, 0, 1]) {
      const p = portXY(qt.Q, qt.R, e, s, QR), [cq, cr] = childRound(p[0] / R10, p[1] / R10);
      let c = at(cq, cr); if (!c || c.qt !== qt) c = at(cq - NB[k][0], cr - NB[k][1]); if (!c || c.qt !== qt) continue;
      const other = inTown(qt.Q + [1, 1, 0, -1, -1, 0][e], qt.R + [0, -1, -1, 0, 1, 1][e]);
      const on = !!st[s] || (other && hash(NS, 7, seed, q0, r0, ce, s) < extra);
      qt.ports.push({ c, k, on, main: st[s] === '=', outer: true }); if (on) qt.mods[c.mod].ports.push({ c, k });
    }
  }
  // ---- внутренние места: включаем по правилам ----
  for (const qt of quarters) {
    const L = layout(qt.rk, qt.m), rng = qt.rng, outerOn = qt.ports.filter(p => p.on);
    const sl = L.slots.map(s => { const c = at(10 * qt.Q + s.q, 10 * qt.R + s.r); return { c, k: s.k, A: s.A, B: s.B, on: false, outer: false }; }).filter(s => s.c && s.c.mod === s.A && nbr(s.c, s.k) && nbr(s.c, s.k).mod === s.B);
    // границу блоков пересекают улицы, которые идут по прямой от выхода квартала
    const inLine = (s, from, d) => { for (let c = from, i = 0; c && c.qt === qt && i < 12; c = nbr(c, d), i++) if (outerOn.some(p => p.c === c && p.k === d)) return true; return false; };
    for (const s of sl) if (s.A === 'T') s.on = inLine(s, s.c, (s.k + 3) % 6) || inLine(s, nbr(s.c, s.k), s.k) || rng() < 0.15;
    const tb = sl.filter(s => s.A === 'T'); if (tb.length && !tb.some(s => s.on)) tb[Math.floor(rng() * tb.length)].on = true;
    // крыло связано хотя бы с одним блоком
    for (const W of ['L', 'R']) { const ws = sl.filter(s => s.B === W); ws.forEach(s => s.on = rng() < 0.35); if (ws.length && !ws.some(s => s.on)) ws[Math.floor(rng() * ws.length)].on = true; }
    for (const s of sl) { qt.slots.push(s); if (s.on) { qt.mods[s.A].ports.push({ c: s.c, k: s.k }); const n = nbr(s.c, s.k); qt.mods[s.B].ports.push({ c: n, k: (s.k + 3) % 6 }); } }
  }
  // ---- улицы внутри модулей ----
  const links = []; let fails = 0;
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
          const cost = cd + 1 + (t === 1 ? 4 : t >= 2 ? 30 : 0) + rng() * 0.3, nk = key({ c: n, d });
          if (cost < (dist.has(nk) ? dist.get(nk) : Infinity)) { dist.set(nk, cost); prev.set(nk, cur); open.push({ c: n, d }); } } }
      return null;
    };
    const lay = path => { for (let i = 1; i < path.length; i++) { add(path[i - 1].c, path[i].d); add(path[i].c, (path[i].d + 3) % 6); } path.forEach(s => street.add(s.c)); };
    const P = md.ports; if (!P.length) continue;
    for (const p of P) add(p.c, p.k);
    if (P.length === 1) {   // тупик: улица заходит к середине модуля
      const cx = md.cells.reduce((a, c) => a + tileCenter(c.q, c.r)[0], 0) / md.cells.length, cy = md.cells.reduce((a, c) => a + tileCenter(c.q, c.r)[1], 0) / md.cells.length;
      const mid = md.cells.reduce((a, c) => { const u = tileCenter(c.q, c.r), v = tileCenter(a.q, a.r); return Math.hypot(u[0] - cx, u[1] - cy) < Math.hypot(v[0] - cx, v[1] - cy) ? c : a; });
      const path = route(P[0], s => s.c === mid) || route(P[0], s => s.c === mid, true); if (path) lay(path); else fails++; continue;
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
    const join = (p, sharp) => route(p, (s, first) => !first && street.has(s.c) && (sharp || okJoin(s.c, (s.d + 3) % 6)), sharp);
    for (let grew = true; grew && rest.length;) { grew = false;
      rest = rest.filter(p => { if (street.has(p.c)) return false; const pt = join(p, false); if (pt) { lay(pt); grew = true; return false; } return true; }); }
    for (const p of rest) { if (street.has(p.c)) continue; const pt = join(p, true); if (pt) lay(pt); else fails++; }
  }
  const center = toPx(0, 0);
  return { quarters, cells, links, fails, center };
}
