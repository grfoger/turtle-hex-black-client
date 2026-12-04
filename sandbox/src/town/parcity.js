// Опыт: город из кварталов с одной раскладкой (паркет пользователя): центральная полоса из двух блоков по 35 гексов
// и два крыла по 15. Договор квартала — 3 места выхода улицы на каждом ребре (слоты −1/0/1, как в генераторе мира).
// Оба блока-прямоугольника — одна деталь с одним договором (BLOCK_SLOTS): 3 места по каждой длинной стороне
// (на одной линии с выходами ребра квартала), 2 по каждой короткой — на 3-м изломе сверху и 4-м снизу.
// У верхнего блока верхнее место короткой стороны выходит на косое ребро квартала (стык напрямую с соседом).
// Крыло — вторая деталь: остальные места косых рёбер и ответные места блоков.
// Квартал поворачивается (120° и зеркало — точно; 60° — зубцы на рёбрах передаются соседнему модулю).
// Улицы внутри модуля соединяют его занятые места прямыми и поворотами на 60°.
import { CHILD_OFFSETS, childRound, toPx, DIRS, portXY, canonEdge } from '../core/hex.js';
import { rngFrom, strHash, hash } from '../core/random.js';
import { edgeStreets, inTown } from './town.js';
import { QR, R10, NB, tileCenter } from './geom.js';

const K = (q, r) => q + ',' + r, NS = strHash('parcity');
const KE = [0, 5, 4, 3, 2, 1];                                          // ребро квартала e (DIRS) → ребро плитки k (NB)
const ad = (a, b) => Math.min(Math.abs(a - b), 6 - Math.abs(a - b));   // угол между направлениями, шагов по 60°
// раскладка пользователя (parquet.json) в порядке CHILD_OFFSETS: T — верхний блок, B — нижний, L/R — крылья.
// Угловые клетки верхнего блока у верхних косых рёбер остаются блоку: место выхода там — стык блока напрямую
// с соседом (улица по перпендикуляру к ребру идёт прямо в блок).
const BASE = 'TTTTTTTTTTTTTTLTTTRTTTTLTTTRLTTTTRLTTTRLTTTTRLLBBBRRLBBBBRLLBBBRRLBBBBRLBBBRLBBBBRLBBBRBBBBLBBBRBBBB';
export const MODS = ['T', 'B', 'L', 'R'];
const baseMap = new Map(CHILD_OFFSETS.map(([q, r], i) => [K(q, r), BASE[i]]));
const owned = new Set(CHILD_OFFSETS.map(([q, r]) => K(q, r)));
const rot = ([q, r]) => [-r, q + r], mir = ([q, r]) => [-q, r + q];   // поворот на 60°: ребро k → k+1; зеркало: k → 2−k

// Кратчайший путь по состояниям «клетка + направление» (Дейкстра). steps(cur, dist) → [[сосед, полная цена]];
// goal(state, isStart) — цель. Острые повороты и прочие запреты решает steps. Возвращает [start … цель] или null.
function turnPath(start, key, goal, steps) {
  const dist = new Map([[key(start), 0]]), prev = new Map(), open = [start];
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (dist.get(key(open[i])) < dist.get(key(open[bi]))) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (goal(cur, cur === start)) {
      const path = [cur];
      for (let s = cur; prev.has(key(s)); s = prev.get(key(s))) path.unshift(prev.get(key(s)));
      return path;
    }
    for (const [n, cost] of steps(cur, dist.get(key(cur)))) {
      const nk = key(n);
      if (cost < (dist.has(nk) ? dist.get(nk) : Infinity)) { dist.set(nk, cost); prev.set(nk, cur); open.push(n); }
    }
  }
  return null;
}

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
const blockCell = (A, c, row) => CHILD_OFFSETS.filter(([q, r]) => q === c - 3 && baseMap.get(K(q, r)) === A).sort((x, y) => x[1] - y[1])[row];
// места в исходной ориентации: { клетка, ребро наружу из модуля A, сосед B } — только между модулями квартала
// (места блока на краю квартала совпадают с выходами рёбер квартала и берутся оттуда)
function baseSlots() {
  const slots = [], seen = new Set();
  for (const A of ['T', 'B']) BLOCK_SLOTS.forEach((s, i) => {
    const [q, r] = blockCell(A, s.c, s.row), n = [q + NB[s.k][0], r + NB[s.k][1]], B = baseMap.get(K(n[0], n[1]));
    if (!B || B === A) return;
    const e1 = K(q, r) + '|' + s.k, e2 = K(n[0], n[1]) + '|' + (s.k + 3) % 6;
    if (seen.has(e2)) return;
    seen.add(e1);
    slots.push({ q, r, k: s.k, A, B, bi: i, spine: SPINE.includes(i) });
  });
  return slots;
}
const SLOTS = baseSlots();
// места на рёбрах квартала в исходной ориентации: клетка внутри квартала и ребро наружу (3 на ребро, по слотам)
function basePorts() {
  const out = [];
  for (let e = 0; e < 6; e++) {
    const k = KE[e];
    for (const s of [-1, 0, 1]) {
      const p = portXY(0, 0, e, s, QR);
      let [q, r] = childRound(p[0] / R10, p[1] / R10);
      if (!owned.has(K(q, r))) { q -= NB[k][0]; r -= NB[k][1]; }
      out.push({ q, r, k, s, spine: s === 0 });
    }
  }
  return out;
}
// русло внутри детали: от места A до места B без острых поворотов → куски [q, r, ребро]
function pathIn(has, A, B) {
  const path = turnPath({ q: A.q, r: A.r, d: (A.k + 3) % 6 }, s => K(s.q, s.r) + '|' + s.d,
    cur => cur.q === B.q && cur.r === B.r && ad(cur.d, B.k) <= 1,
    (cur, cd) => {
      const out = [];
      for (let d = 0; d < 6; d++) {
        const n = { q: cur.q + NB[d][0], r: cur.r + NB[d][1], d };
        if (has.has(K(n.q, n.r)) && ad(d, cur.d) < 2) out.push([n, cd + 1 + (d !== cur.d ? 2 : 0)]);
      }
      return out;
    }) || [];
  const rl = [[A.q, A.r, A.k], [B.q, B.r, B.k]];
  for (let i = 1; i < path.length; i++) rl.push([path[i - 1].q, path[i - 1].r, path[i].d], [path[i].q, path[i].r, (path[i].d + 3) % 6]);
  return rl;
}
// две детали квартала (блок и крыло; второе крыло — зеркальное) со всеми своими местами + варианты с рекой
export function pieces() {
  const ports = basePorts();
  const list = ['T', 'L'].map(id => ({ id, name: id === 'T' ? 'Блок (прямоугольник), 35' : 'Крыло (треугольник), 15',
    cells: CHILD_OFFSETS.filter(([q, r]) => baseMap.get(K(q, r)) === id), river: [],
    slots: [...ports.filter(p => baseMap.get(K(p.q, p.r)) === id).map(p => ({ ...p, outer: true })),
      ...SLOTS.filter(s => s.A === id).map(s => ({ q: s.q, r: s.r, k: s.k, outer: false, spine: s.spine, bi: s.bi })),
      ...SLOTS.filter(s => s.B === id).map(s => ({ q: s.q + NB[s.k][0], r: s.r + NB[s.k][1], k: (s.k + 3) % 6, outer: false, spine: s.spine, bi: s.bi }))] }));
  // река в деталях: 'TR' — блок, река прямо (середины длинных сторон); 'TT' — блок, река поворачивает из середины
  // длинной стороны в верхнее место короткой (3-й излом сверху); 'LR' — крыло, река поперёк: от места на основании
  // (напротив того верхнего места блока) к тупому углу — к месту косого ребра у вершины квартала
  const [B, W] = list, cellSet = P => new Set(P.cells.map(([q, r]) => K(q, r)));
  const bTop = B.slots.find(sl => sl.outer && sl.s === 0), bBot = B.slots.find(sl => !sl.outer && sl.bi === 4), bL1 = B.slots.find(sl => sl.outer && sl.q === -3 && sl.r === -2);
  const wBase = W.slots.find(sl => !sl.outer && sl.bi === 6), wApex = W.slots.find(sl => sl.outer && sl.s === 1 && sl.k === 2);
  const mark = (P, used) => P.slots.map(sl => used.includes(sl) ? { ...sl, river: true, spine: false } : sl);
  list.splice(1, 0, { id: 'TR', name: 'Блок, река прямо', cells: B.cells, river: pathIn(cellSet(B), bTop, bBot), slots: mark(B, [bTop, bBot]) },
    { id: 'TT', name: 'Блок, река с поворотом', cells: B.cells, river: pathIn(cellSet(B), bBot, bL1), slots: mark(B, [bBot, bL1]) });
  list.push({ id: 'LR', name: 'Крыло, река поперёк', cells: W.cells, river: pathIn(cellSet(W), wBase, wApex), slots: mark(W, [wBase, wApex]) });
  return list;
}

// ---- раскладка квартала в повороте rk (0..5) и зеркале m ----
const layoutCache = new Map();
export function layout(rk, m) {
  const id = rk + '|' + m;
  if (layoutCache.has(id)) return layoutCache.get(id);
  const T = p => { for (let i = 0; i < rk; i++) p = rot(p); return m ? mir(p) : p; }, TD = k => { k = (k + rk) % 6; return m ? (8 - k) % 6 : k; };
  const g = new Map();
  let fixed = 0;
  for (const [q, r] of CHILD_OFFSETS) { const t = T([q, r]), kk = K(t[0], t[1]); if (owned.has(kk)) g.set(kk, baseMap.get(K(q, r))); }
  // зубцы, которых не было в исходной раскладке, — модулю-соседу по клетке (большинством соседей)
  for (let left = true; left;) {
    left = false;
    for (const kk of owned) {
      if (g.has(kk)) continue;
      const [q, r] = kk.split(',').map(Number), cnt = {};
      for (const [a, b] of NB) { const v = g.get(K(q + a, r + b)); if (v) cnt[v] = (cnt[v] || 0) + 1; }
      const best = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      if (best) { g.set(kk, best); fixed++; } else left = true;
    }
  }
  const slots = SLOTS.map(s => { const t = T([s.q, s.r]); return { q: t[0], r: t[1], k: TD(s.k), A: s.A, B: s.B, bi: s.bi, spine: s.spine }; });
  // русло реки через блоки: средний столбец обоих блоков (от середины одной длинной стороны до середины другой)
  const river = new Set(CHILD_OFFSETS.filter(([q, r]) => q === 0 && 'TB'.includes(baseMap.get(K(q, r)))).map(p => { const t = T(p); return K(t[0], t[1]); }).filter(kk => owned.has(kk)));
  const res = { g, slots, fixed, river, rdir: TD(1) };
  layoutCache.set(id, res);
  return res;
}

// ---- город: ориентации и река ----
// допустимые ориентации [rk, m]: без поворота, 120° + зеркало (точно), 60° + зеркало
function orientations(rotMode) {
  const out = [];
  for (const a of rotMode === 'none' ? [0] : rotMode === '120' ? [0, 2, 4] : [0, 1, 2, 3, 4, 5]) for (const b of rotMode === 'none' ? [0] : [0, 1]) out.push([a, b]);
  return out;
}
// места реки квартала в ориентации o ('e:s'): середины рёбер блоков и места у тупых углов крыльев
function riverSlots(o) {
  const BP = basePorts(), g = layout(o[0], o[1]).g, mid = e => { const p = BP[e * 3 + 1]; return g.get(K(p.q, p.r)); }, out = new Set();
  const dist = (e, s, v) => { const p = portXY(0, 0, e, s, QR); return Math.hypot(p[0] - v[0], p[1] - v[1]); };
  for (let e = 0; e < 6; e++) if ('TB'.includes(mid(e))) out.add(e + ':0');
  for (let e = 0; e < 6; e++) {
    const W = mid(e);
    if (!'LR'.includes(W)) continue;
    const e2 = [(e + 1) % 6, (e + 5) % 6].find(x => mid(x) === W), v = portXY(0, 0, e2, 0, QR);   // второе ребро того же крыла
    out.add(e + ':' + [-1, 1].sort((a, b) => dist(e, a, v) - dist(e, b, v))[0]);                  // место ближе к нему — у тупого угла
  }
  return out;
}
// Путь реки по кварталам: из центра в обе стороны, пока не выйдет за город (до 120 попыток).
// fits(a, b) — ориентации квартала, где река входит в месте a и выходит в b. Возвращает квартал → { a, b }
function riverThroughTown(river, seed, fits) {
  const riverQ = new Map(), rr = rngFrom(NS, 11, seed), all = [];
  for (let e = 0; e < 6; e++) for (const s of [-1, 0, 1]) all.push({ e, s });
  // куда может уйти река, вошедшая в место x: [выход, вес]
  const exits = x => {
    if (river === 'center') return x.s === 0 ? [[{ e: (x.e + 3) % 6, s: 0 }, 1]] : [];
    if (x.s === 0) { const v = all.filter(y => y.s !== 0 && y.e !== x.e); return [[{ e: (x.e + 3) % 6, s: 0 }, 0.5], ...v.map(y => [y, 0.5 / v.length])]; }
    const m = all.filter(y => y.s === 0 && y.e !== x.e);
    return m.map(y => [y, 1 / m.length]);
  };
  const pick = list => { const t = list.reduce((x, y) => x + y[1], 0); let u = rr() * t; for (const it of list) if ((u -= it[1]) <= 0) return it[0]; return list[list.length - 1][0]; };
  for (let tr = 0; tr < 120; tr++) {
    const path = new Map(), b0 = { e: Math.floor(rr() * 6), s: 0 }, firsts = exits(b0).filter(([a]) => fits(a, b0).length);
    if (!firsts.length) continue;
    const a0 = pick(firsts);
    path.set('0,0', { a: a0, b: b0 });
    const walk = out => {   // от выхода out по соседним кварталам, пока внутри города; false — тупик или петля
      let cq = DIRS[out.e][0], cr = DIRS[out.e][1], entry = { e: (out.e + 3) % 6, s: out.s };
      while (inTown(cq, cr)) {
        if (path.has(K(cq, cr))) return false;
        const ok = exits(entry).filter(([x]) => fits(entry, x).length && !path.has(K(cq + DIRS[x.e][0], cr + DIRS[x.e][1])));
        if (!ok.length) return false;
        const x = pick(ok);
        path.set(K(cq, cr), { a: entry, b: x });
        cq += DIRS[x.e][0]; cr += DIRS[x.e][1]; entry = { e: (x.e + 3) % 6, s: x.s };
      }
      return true;
    };
    if (walk(b0) && walk(a0)) { for (const [k, v] of path) riverQ.set(k, v); break; }
  }
  return riverQ;
}

// ---- город: кварталы и клетки ----
// кварталы радиуса R в городе: случайная ориентация (у реки — подходящая под её вход и выход); клетки 10 м по деталям
function placeQuarters(R, seed, rotMode, riverQ, fits) {
  const quarters = [], cells = new Map();
  for (let Q = -R; Q <= R; Q++) for (let Rr = Math.max(-R, -Q - R); Rr <= Math.min(R, -Q + R); Rr++) {
    if (!inTown(Q, Rr)) continue;
    const rng = rngFrom(NS, Q, Rr, seed);
    let rk = rotMode === 'none' ? 0 : rotMode === '120' ? 2 * Math.floor(rng() * 3) : Math.floor(rng() * 6), m = rotMode === 'none' ? 0 : rng() < 0.5 ? 1 : 0;
    const rv = riverQ.get(K(Q, Rr));
    if (rv) { const cand = fits(rv.a, rv.b); [rk, m] = cand[Math.floor(rng() * cand.length)]; }
    const L = layout(rk, m), qt = { Q, R: Rr, rk, m, fixed: L.fixed, rng, mods: {}, ports: [], slots: [], river: rv || null };
    for (const id of MODS) qt.mods[id] = { id, cells: [], ports: [] };
    for (const [kk, id] of L.g) {
      const [dq, dr] = kk.split(',').map(Number), c = { q: 10 * Q + dq, r: 10 * Rr + dr, qt, mod: id, river: false };
      cells.set(K(c.q, c.r), c);
      qt.mods[id].cells.push(c);
    }
    quarters.push(qt);
  }
  const at = (q, r) => cells.get(K(q, r)), nbr = (c, k) => at(c.q + NB[k][0], c.r + NB[k][1]);
  // клетка квартала у места выхода (e, s) на его ребре
  const portCell = (qt, e, s) => {
    const p = portXY(qt.Q, qt.R, e, s, QR), [cq, cr] = childRound(p[0] / R10, p[1] / R10);
    let c = at(cq, cr);
    if (!c || c.qt !== qt) c = at(cq - NB[KE[e]][0], cr - NB[KE[e]][1]);
    return c && c.qt === qt ? c : null;
  };
  return { quarters, cells, at, nbr, portCell, riverLinks: [], links: [], fails: 0, stubs: 0 };
}
// русло реки проходит клетку c прямо (два противоположных направления)
const straight = c => c.rdirs && c.rdirs.size === 2 && [...c.rdirs].every(k => c.rdirs.has((k + 3) % 6));
// Русло внутри квартала: из места входа к месту выхода; между деталями — только через места реки
// (середина границы блоков, верхнее место короткой стороны нижнего блока к крылу)
function carveRiver(city, qt) {
  const { at, nbr } = city, rv = qt.river, gate = new Set();
  for (const s of layout(qt.rk, qt.m).slots) if ((s.A === 'T' && s.bi === 4) || (s.A === 'B' && (s.bi === 6 || s.bi === 8))) {
    const c = at(10 * qt.Q + s.q, 10 * qt.R + s.r), n = c && nbr(c, s.k);
    if (c && n) { gate.add(K(c.q, c.r) + '|' + s.k); gate.add(K(n.q, n.r) + '|' + (s.k + 3) % 6); }
  }
  const A = city.portCell(qt, rv.a.e, rv.a.s), B = city.portCell(qt, rv.b.e, rv.b.s), ka = KE[rv.a.e], kb = KE[rv.b.e];
  const path = turnPath({ c: A, d: (ka + 3) % 6 }, s => K(s.c.q, s.c.r) + '|' + s.d,
    cur => cur.c === B && ad(cur.d, kb) <= 1,
    (cur, cd) => {
      const out = [];
      for (let d = 0; d < 6; d++) {
        const n = nbr(cur.c, d);
        if (!n || n.qt !== qt || ad(d, cur.d) >= 2) continue;
        if (n.mod !== cur.c.mod && !gate.has(K(cur.c.q, cur.c.r) + '|' + d)) continue;
        out.push([{ c: n, d }, cd + 1 + (d !== cur.d ? 2 : 0)]);
      }
      return out;
    }) || [];
  qt.riverOk = path.length > 0;
  qt.riverCross = new Set();   // рёбра, где русло переходит из детали в деталь
  const mark = (c, k) => { c.river = true; if (!c.rdirs) c.rdirs = new Set(); c.rdirs.add(k); city.riverLinks.push([c, k]); };
  mark(A, ka); mark(B, kb);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1].c, b = path[i].c, d = path[i].d;
    mark(a, d); mark(b, (d + 3) % 6);
    if (a.mod !== b.mod) qt.riverCross.add(K(a.q, a.r) + '|' + d).add(K(b.q, b.r) + '|' + (d + 3) % 6);
  }
}
// Выходы на рёбрах квартала: как решил город (edgeStreets) + дополнительные по хэшу самого ребра (доля extra);
// all — каждый выход улица. Место реки — не улица; край города без соседа — стена
function edgePorts(city, qt, seed, extra, all) {
  for (let e = 0; e < 6; e++) {
    const st = edgeStreets(qt.Q, qt.R, e), k = KE[e], [q0, r0, ce] = canonEdge(qt.Q, qt.R, e);
    const other = inTown(qt.Q + DIRS[e][0], qt.R + DIRS[e][1]);
    for (const s of [-1, 0, 1]) {
      const c = city.portCell(qt, e, s);
      if (!c) continue;
      const isRiver = !!qt.river && [qt.river.a, qt.river.b].some(x => x.e === e && x.s === s);
      const on = !isRiver && (all || !!st[s] || (other && hash(NS, 7, seed, q0, r0, ce, s) < extra)), spine = all && s === 0;
      qt.ports.push({ c, k, on, spine, river: isRiver, main: st[s] === '=', outer: true, wall: !other });
      if (on) qt.mods[c.mod].ports.push({ c, k, spine });
    }
  }
}
// Внутренние места между деталями: улица, если по прямой от выхода квартала (или случайно 15%), хоть одно место
// между блоками и хоть одно у каждого крыла; all — все места, кроме реки
function innerSlots(city, qt, all) {
  const { at, nbr } = city, rng = qt.rng, outerOn = qt.ports.filter(p => p.on);
  const sl = layout(qt.rk, qt.m).slots.map(s => {
    const c = at(10 * qt.Q + s.q, 10 * qt.R + s.r);
    return { c, k: s.k, A: s.A, B: s.B, on: false, outer: false, spine: all && s.spine, river: !!qt.riverCross && !!c && qt.riverCross.has(K(c.q, c.r) + '|' + s.k) };
  }).filter(s => s.c && s.c.mod === s.A && nbr(s.c, s.k) && nbr(s.c, s.k).mod === s.B);
  // есть ли на линии от клетки from в направлении d (до 12 шагов) включённый выход квартала
  const inLine = (from, d) => { for (let c = from, i = 0; c && c.qt === qt && i < 12; c = nbr(c, d), i++) if (outerOn.some(p => p.c === c && p.k === d)) return true; return false; };
  const atLeastOne = list => { if (list.length && !list.some(s => s.on)) list[Math.floor(rng() * list.length)].on = true; };
  if (all) sl.forEach(s => s.on = !s.river);
  else {
    for (const s of sl) if (s.A === 'T' && !s.river) s.on = inLine(s.c, (s.k + 3) % 6) || inLine(nbr(s.c, s.k), s.k) || rng() < 0.15;
    atLeastOne(sl.filter(s => s.A === 'T' && !s.river));
    for (const W of ['L', 'R']) { const ws = sl.filter(s => s.B === W); ws.forEach(s => s.on = rng() < 0.35); atLeastOne(ws); }
  }
  for (const s of sl) {
    qt.slots.push(s);
    if (!s.on) continue;
    qt.mods[s.A].ports.push({ c: s.c, k: s.k, spine: s.spine });
    qt.mods[s.B].ports.push({ c: nbr(s.c, s.k), k: (s.k + 3) % 6, spine: s.spine });
  }
}

// ---- город: улицы внутри детали ----
// Сквозная улица между первой парой мест, которую можно провести без острых поворотов; остальные вливаются в неё.
// Место, которое пока не влить плавно, ждёт, пока сеть подрастёт; острый поворот — только в крайнем случае.
// all: хребет + доля thru мест насквозь; остальные — тупики внутри детали. У реки: место на изгибе русла — набережная
// (улица упирается в реку); в крыле с рекой все остальные места — хребет (полоса за рекой связана с соседями)
function moduleStreets(city, qt, id, all, thru) {
  const md = qt.mods[id], nbr = city.nbr, inMod = c => c && c.qt === qt && c.mod === id, street = new Set(), pieces = new Map(), rng = qt.rng;
  const add = (c, k) => { city.links.push([c, k]); const kk = K(c.q, c.r); if (!pieces.has(kk)) pieces.set(kk, new Set()); pieces.get(kk).add(k); };
  // влиться в клетку c с направлением arrive можно, если там не одиночный отрезок под острым углом
  const okJoin = (c, arrive) => { const ps = pieces.get(K(c.q, c.r)); return !ps || ps.size !== 1 || ad([...ps][0], arrive) >= 2; };
  // путь от места p по детали; sharp — разрешить острые повороты (дорого); через русло — только мостом поперёк
  const route = (p, goal, sharp) => turnPath({ c: p.c, d: (p.k + 3) % 6 }, s => K(s.c.q, s.c.r) + '|' + s.d, goal, (cur, cd) => {
    const out = [];
    for (let d = 0; d < 6; d++) {
      const n = nbr(cur.c, d);
      if (!inMod(n)) continue;
      const t = ad(d, cur.d);
      if (t >= 2 && !sharp) continue;
      if (cur.c.river && d !== cur.d) continue;
      if (n.river && (!straight(n) || n.rdirs.has(d))) continue;
      out.push([{ c: n, d }, cd + 1 + (t === 1 ? 4 : t >= 2 ? 30 : 0) + (n.river ? 6 : 0) + rng() * 0.3]);
    }
    return out;
  });
  const lay = path => { for (let i = 1; i < path.length; i++) { add(path[i - 1].c, path[i].d); add(path[i].c, (path[i].d + 3) % 6); } path.forEach(s => street.add(s.c)); };
  const join = (p, sharp) => route(p, (s, first) => !first && !s.c.river && street.has(s.c) && (sharp || okJoin(s.c, (s.d + 3) % 6)), sharp);
  const quay = md.ports.filter(p => p.c.river && !straight(p.c)), ports = md.ports.filter(p => !quay.includes(p));
  const riverMod = md.cells.some(c => c.river), wingRiver = riverMod && 'LR'.includes(id);
  const dead = all ? ports.filter(p => !p.spine && !wingRiver && rng() >= thru) : [];
  const P = ports.filter(p => !dead.includes(p));
  for (const p of P) add(p.c, p.k);
  // тупики: от места внутрь на 1–2 клетки (или до улицы)
  const stubAll = () => {
    const used = new Set();
    for (const p of dead) {
      add(p.c, p.k); city.stubs++;
      if (street.has(p.c)) continue;
      used.add(p.c);
      const d = (p.k + 3) % 6, len = 1 + Math.floor(rng() * 2);
      for (let c = p.c, i = 0; i < len; i++) {
        const n = nbr(c, d);
        if (!inMod(n) || used.has(n) || n.river) break;
        add(c, d); add(n, (d + 3) % 6);
        if (street.has(n)) break;
        used.add(n); c = n;
      }
    }
  };
  if (!P.length) return stubAll();
  if (riverMod) {   // деталь с рекой: полоса за рекой бывает разрезана изгибами русла на карманы — связываем, что связывается
    let left = [...P];
    while (left.length) {
      let done = false;
      for (let i = 0; i < left.length && !done; i++) for (let j = i + 1; j < left.length && !done; j++) {
        const a = left[i], b = left[j];
        if (street.has(a.c) || street.has(b.c)) continue;
        const pt = route(a, s => s.c === b.c && ad(s.d, b.k) <= 1);
        if (pt) { lay(pt); done = true; }
      }
      left = left.filter(p => { if (street.has(p.c)) return false; const pt = join(p, false); if (pt) { lay(pt); return false; } return true; });
      if (!done) { dead.push(...left); break; }
    }
    return stubAll();
  }
  if (P.length === 1) {   // тупик: улица заходит к середине модуля
    const cx = md.cells.reduce((a, c) => a + tileCenter(c.q, c.r)[0], 0) / md.cells.length, cy = md.cells.reduce((a, c) => a + tileCenter(c.q, c.r)[1], 0) / md.cells.length;
    const toMid = c => { const u = tileCenter(c.q, c.r); return Math.hypot(u[0] - cx, u[1] - cy); };
    const mid = md.cells.filter(c => !c.river).reduce((a, c) => toMid(c) < toMid(a) ? c : a);
    const path = route(P[0], s => s.c === mid) || route(P[0], s => s.c === mid, true);
    if (path) lay(path); else city.fails++;
    return stubAll();
  }
  const pairs = [];
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) pairs.push([P[i], P[j]]);
  pairs.sort(() => rng() - 0.5);
  let path = null, used = null;
  for (const [a, b] of pairs) { path = route(a, s => s.c === b.c && ad(s.d, b.k) <= 1); if (path) { used = [a, b]; break; } }
  if (!path) { used = P.slice(0, 2); path = route(used[0], s => s.c === used[1].c, true); }
  if (path) lay(path); else city.fails++;
  let rest = P.filter(p => !used.includes(p)).sort(() => rng() - 0.5);
  for (let grew = true; grew && rest.length;) {
    grew = false;
    rest = rest.filter(p => { if (street.has(p.c)) return false; const pt = join(p, false); if (pt) { lay(pt); grew = true; return false; } return true; });
  }
  for (const p of rest) { if (street.has(p.c)) continue; const pt = join(p, true); if (pt) lay(pt); else city.fails++; }
  stubAll();
}

// Город из кварталов parcity.
// contract: 'edge' — какие места заняты, решает ребро (edgeStreets + доп. выходы с долей extra);
//           'all'  — каждое место гарантированно улица; деталь обязана соединить свой хребет, остальные места
//                    с долей thru ведёт насквозь, иначе делает у себя тупик.
// river: 'none' — без реки; 'center' — прямая река через центр (блоки: середины длинных сторон);
//        'meander' — река петляет. Места реки у квартала: середина ребра (s=0) — вход в блок; место у вершины квартала
//        (s=±1 у тупого угла крыла) — вход в крыло. Внутри: прямо через блоки, или поворот в блоке в верхнее место
//        короткой стороны → крыло поперёк → место у вершины. Кварталы на пути реки поворачиваются под неё.
export function buildParCity({ R = 2, seed = 1, rotMode = '120', extra = 0.3, contract = 'edge', thru = 0.4, river = 'none' } = {}) {
  const all = contract === 'all';
  // ориентации, в которых река входит в место a и выходит в b (у реки — только точные повороты)
  const RS = new Map(orientations(rotMode).filter(o => o[0] % 2 === 0).map(o => [o, riverSlots(o)]));
  const fits = (a, b) => [...RS].filter(([, set]) => {
    if (!set.has(a.e + ':' + a.s) || !set.has(b.e + ':' + b.s) || a.e === b.e) return false;
    if (a.s === 0 && b.s === 0) return b.e === (a.e + 3) % 6;
    return a.s === 0 || b.s === 0;
  }).map(([o]) => o);
  const riverQ = river !== 'none' ? riverThroughTown(river, seed, fits) : new Map();
  const city = placeQuarters(R, seed, rotMode, riverQ, fits);
  for (const qt of city.quarters) if (qt.river) carveRiver(city, qt);
  for (const qt of city.quarters) edgePorts(city, qt, seed, extra, all);
  for (const qt of city.quarters) innerSlots(city, qt, all);
  for (const qt of city.quarters) for (const id of MODS) moduleStreets(city, qt, id, all, thru);
  const bridges = new Set(city.links.filter(([c]) => c.river).map(([c]) => K(c.q, c.r))).size;
  const { quarters, cells, links, riverLinks, fails, stubs } = city;
  return { quarters, cells, links, riverLinks, fails, stubs, bridges, center: toPx(0, 0) };
}
