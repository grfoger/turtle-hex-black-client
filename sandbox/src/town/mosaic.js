// Квартал из модулей разных форм: ромб 2×2, параллелограмм 2×3, цветок 7 + заполнители 1–2 гекса.
// Улицы живут ВНУТРИ модулей (как дороги на плитках Каркассона): идут прямо через центры гексов 10 м,
// а где улица пересекает границу двух модулей — на этом единичном ребре договор S.
// Договор на каждом единичном ребре границы модуля: S — улица поперёк, H — полуулица вдоль (необязательная), W — глухо, O — открыто.
import { CHILD_OFFSETS, childRound } from '../core/hex.js';
import { rngFrom, strHash } from '../core/random.js';
import { portXY } from '../features/linear.js';
import { edgeStreets } from './town.js';
import { QR } from './quarter.js';
import { R10, NB, tileCenter } from './tiles.js';

const K = (q, r) => q + ',' + r, KE = [0, 5, 4, 3, 2, 1];
const rot = ([q, r]) => [-r, q + r], mir = ([q, r]) => [-q, r + q];
const norm = s => { const a = [...s].sort((x, y) => x[0] - y[0] || x[1] - y[1])[0]; return s.map(([q, r]) => [q - a[0], r - a[1]]); };
function vars(s) { const out = new Map(); for (const m of [0, 1]) { let t = s.map(p => m ? mir(p) : p); for (let k = 0; k < 6; k++) { const n = norm(t), key = n.map(p => p.join(',')).sort().join(';'); out.set(key, n); t = t.map(rot); } } return [...out.values()]; }
const par = (m, n) => { const s = []; for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) s.push([i, j]); return s; };
export const SHAPES = [
  { id: 'flower', name: 'Цветок 7', cells: [[0, 0], ...NB], color: '#AFA9EC' },
  { id: 'par23', name: 'Параллелограмм 2×3', cells: par(2, 3), color: '#9FE1CB' },
  { id: 'rhomb', name: 'Ромб 2×2', cells: par(2, 2), color: '#FAC775' },
  { id: 'pair', name: 'Заполнитель 2', cells: [[0, 0], [1, 0]], color: '#D3D1C7', filler: true },
  { id: 'one', name: 'Заполнитель 1', cells: [[0, 0]], color: '#E4E1D8', filler: true },
];

export function buildMosaic(Q, R, seed = 1) {
  const rng = rngFrom(strHash('mosaic'), Q, R, seed);
  const cells = new Map(CHILD_OFFSETS.map(([dq, dr]) => { const q = 10 * Q + dq, r = 10 * R + dr; return [K(q, r), { q, r, mod: -1 }]; }));
  const at = (q, r) => cells.get(K(q, r)), nbr = (c, k) => at(c.q + NB[k][0], c.r + NB[k][1]);
  // ---- 1) раскладка форм: случайный жадный от края к центру, лучшая из нескольких попыток ----
  const ring = c => Math.max(Math.abs(c.q - 10 * Q), Math.abs(c.r - 10 * R), Math.abs(c.q + c.r - 10 * Q - 10 * R));
  const pls = []; SHAPES.forEach((sh, si) => { if (sh.filler) return; for (const v of vars(sh.cells)) for (const c of cells.values()) { const [aq, ar] = v[0], list = v.map(([q, r]) => at(c.q + q - aq, c.r + r - ar)); if (list.every(Boolean)) pls.push({ si, list }); } });
  let best = null;
  for (let t = 0; t < 120; t++) {
    const used = new Set(), sol = [], nz = pls.map(() => rng());
    const order = pls.map((_, i) => i).sort((a, b) => (Math.max(...pls[b].list.map(ring)) - Math.max(...pls[a].list.map(ring))) * 2 + (pls[b].list.length - pls[a].list.length) * (0.3 + rng() * 0.6) + (nz[a] - nz[b]) * 3);
    for (const i of order) if (pls[i].list.every(c => !used.has(c))) { pls[i].list.forEach(c => used.add(c)); sol.push(pls[i]); }
    const cov = sol.reduce((a, p) => a + p.list.length, 0); if (!best || cov > best.cov) best = { cov, sol };
  }
  const mods = [];
  for (const p of best.sol) { const id = mods.length; mods.push({ id, shape: SHAPES[p.si].id, cells: p.list }); p.list.forEach(c => c.mod = id); }
  for (const c of cells.values()) if (c.mod < 0) { const n = NB.map((_, k) => nbr(c, k)).find(x => x && x.mod < 0 && x !== c);
    const id = mods.length; if (n) { mods.push({ id, shape: 'pair', cells: [c, n] }); c.mod = n.mod = id; } else { mods.push({ id, shape: 'one', cells: [c] }); c.mod = id; } }
  // ---- 2) улицы: от выходов квартала прямо через центры гексов к центру или к уже проложенной улице ----
  const entries = [];
  for (let e = 0; e < 6; e++) { const st = edgeStreets(Q, R, e), k = KE[e];
    for (const s of [-1, 0, 1]) if (st[s]) { const p = portXY(Q, R, e, s, QR), [cq, cr] = childRound(p[0] / R10, p[1] / R10), c = at(cq, cr) || at(cq - NB[k][0], cr - NB[k][1]); if (c) entries.push({ c, k }); } }
  const street = new Set(), links = [], pieces = new Map(); // pieces: куски улицы в гексе (номера рёбер)
  const addLink = (c, k) => { links.push([c, k]); const kk = K(c.q, c.r); if (!pieces.has(kk)) pieces.set(kk, new Set()); pieces.get(kk).add(k); };
  // влиться в улицу можно, если не получится острой «галочки»: к одиночному концу улицы — только прямо или под 120°
  const okJoin = (c, arrive) => { const ps = pieces.get(K(c.q, c.r)); if (!ps || ps.size !== 1) return true; const e = [...ps][0], d = Math.min(Math.abs(e - arrive), 6 - Math.abs(e - arrive)); return d >= 2; };   // links: [клетка, ребро] — отрезки улицы от центра гекса к середине ребра
  const hub = at(10 * Q, 10 * R); street.add(hub);
  for (const en of entries) {
    addLink(en.c, en.k);
    const start = { c: en.c, d: (en.k + 3) % 6 }, key = s => K(s.c.q, s.c.r) + '|' + s.d, dist = new Map([[key(start), 0]]), prev = new Map(), open = [start]; let goal = street.has(en.c) ? start : null;
    while (open.length && !goal) { let bi = 0; for (let i = 1; i < open.length; i++) if (dist.get(key(open[i])) < dist.get(key(open[bi]))) bi = i;
      const cur = open.splice(bi, 1)[0], cd = dist.get(key(cur)); if (street.has(cur.c) && cur !== start && okJoin(cur.c, (cur.d + 3) % 6)) { goal = cur; break; }
      for (let d = 0; d < 6; d++) { const n = nbr(cur.c, d); if (!n) continue; const turn = Math.min(Math.abs(d - cur.d), 6 - Math.abs(d - cur.d)); if (turn >= 2) continue;   // острые повороты (на 120° и больше) запрещены
        // поворот на 120° дорог; пересечь границу модулей дёшево; цветок (место для особого объекта) улица обходит
        const cost = cd + 1 + (turn === 1 ? 4 : 0) + (mods[n.mod].shape === 'flower' ? 6 : 0) + rng() * 0.3, nk = key({ c: n, d });
        if (cost < (dist.has(nk) ? dist.get(nk) : Infinity)) { dist.set(nk, cost); prev.set(nk, cur); open.push({ c: n, d }); } } }
    street.add(en.c);
    for (let s = goal; s && prev.has(key(s)); s = prev.get(key(s))) { const p = prev.get(key(s)); street.add(p.c); street.add(s.c); addLink(p.c, s.d); addLink(s.c, (s.d + 3) % 6); }
  }
  // ---- 2б) доступ: модуль без улицы внутри и рядом получает ответвление до ближайшей улицы ----
  const touches = m => m.cells.some(c => street.has(c) || NB.some((_, k) => { const n = nbr(c, k); return n && street.has(n); }));
  for (const m of [...mods].sort(() => rng() - 0.5)) {
    if (touches(m) || m.shape === 'one') continue;
    const key = s => K(s.c.q, s.c.r) + '|' + s.d, dist = new Map(), prev = new Map(), open = [];
    for (const c of m.cells) for (let d = 0; d < 6; d++) { const s = { c, d }; dist.set(key(s), 0); open.push(s); }
    let goal = null;
    while (open.length) { let bi = 0; for (let i = 1; i < open.length; i++) if (dist.get(key(open[i])) < dist.get(key(open[bi]))) bi = i;
      const cur = open.splice(bi, 1)[0], cd = dist.get(key(cur)); if (street.has(cur.c) && okJoin(cur.c, (cur.d + 3) % 6)) { goal = cur; break; }
      for (let d = 0; d < 6; d++) { const n = nbr(cur.c, d); if (!n) continue; const turn = Math.min(Math.abs(d - cur.d), 6 - Math.abs(d - cur.d)); if (turn >= 2) continue;   // острые повороты (на 120° и больше) запрещены
        const cost = cd + 1 + (turn === 1 ? 4 : 0) + (mods[n.mod].shape === 'flower' ? 6 : 0), nk = key({ c: n, d });
        if (cost < (dist.has(nk) ? dist.get(nk) : Infinity)) { dist.set(nk, cost); prev.set(nk, cur); open.push({ c: n, d }); } } }
    for (let s = goal; s && prev.has(key(s)); s = prev.get(key(s))) { const p = prev.get(key(s)); street.add(p.c); street.add(s.c); addLink(p.c, s.d); addLink(s.c, (s.d + 3) % 6); }
  }
  // ---- 3) договоры на единичных рёбрах границ модулей ----
  const code = new Map(); // 'q,r,k' → S/W/O (обе стороны ребра)
  for (const c of cells.values()) for (let k = 0; k < 6; k++) { const n = nbr(c, k); if (!n || n.mod === c.mod) continue; code.set(K(c.q, c.r) + ',' + k, 'O'); }
  for (const [c, k] of links) { const n = nbr(c, k); if (!n || n.mod !== c.mod) { code.set(K(c.q, c.r) + ',' + k, 'S'); if (n) code.set(K(n.q, n.r) + ',' + ((k + 3) % 6), 'S'); } }
  for (const m of mods) { m.S = [...code].filter(([key, v]) => v === 'S' && m.cells.some(c => key.startsWith(K(c.q, c.r) + ','))).length; m.streetInside = m.cells.filter(c => street.has(c)).length; }
  const noAccess = mods.filter(m => !m.S && !m.streetInside && !m.cells.some(c => NB.some((_, k) => { const n = nbr(c, k); return n && street.has(n); }))).length;
  return { Q, R, cells, mods, links, street, code, entries, noAccess, center: tileCenter(10 * Q, 10 * R) };
}
