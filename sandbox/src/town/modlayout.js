// Квартал из модулей с договором по портам: у каждой стороны модуля (6 направлений) один порт — среднее ребро стороны.
// Улица может пересечь границу только там, где порты двух соседей совпадают на одном ребре.
// Правила форм: заполнители — без улицы или прямая насквозь; ромб/параллелограмм — 1–3 выхода не на соседних сторонах;
// цветок — 0–2 выхода не на соседних сторонах. Подбор: отжиг по набору включённых связей между модулями.
import { rngFrom, strHash } from '../core/random.js';
import { buildMosaic } from './mosaic.js';
import { NB, tileCenter, edgeMid } from './tiles.js';

const K = (q, r) => q + ',' + r, ek = (c, d) => K(c.q, c.r) + '|' + d;
const adjDir = (a, b) => Math.min(Math.abs(a - b), 6 - Math.abs(a - b)) === 1;

export function buildModLayout(Q, R, seed = 1) {
  const base = buildMosaic(Q, R, seed), { cells, mods, entries } = base, rng = rngFrom(strHash('modlayout'), Q, R, seed);
  const nbr = (c, d) => cells.get(K(c.q + NB[d][0], c.r + NB[d][1]));
  // ---- порты: среднее ребро каждой стороны ----
  for (const m of mods) {
    m.ports = {}; m.kind = m.shape === 'one' || m.shape === 'pair' ? 'filler' : m.shape === 'flower' ? 'flower' : 'main';
    for (let d = 0; d < 6; d++) {
      const list = m.cells.filter(c => { const n = nbr(c, d); return !n || n.mod !== m.id; }).map(c => ({ c, d, p: edgeMid(c.q, c.r, d) }));
      if (!list.length) continue; const a = Math.PI / 3 * d + Math.PI / 6, nx = -Math.sin(a), ny = Math.cos(a);
      list.sort((u, v) => (u.p[0] * nx + u.p[1] * ny) - (v.p[0] * nx + v.p[1] * ny)); m.ports[d] = list[Math.floor((list.length - 1) / 2)];
    }
  }
  // выход квартала занимает порт своей стороны у модуля, в котором он оказался
  const exits = [];
  for (const en of entries) { const m = mods[en.c.mod]; m.ports[en.k] = { c: en.c, d: en.k, p: edgeMid(en.c.q, en.c.r, en.k) }; exits.push({ m: m.id, d: en.k }); }
  // ---- возможные связи: порты двух соседей совпадают на одном ребре ----
  const links = [];
  for (const m of mods) for (const [d, pt] of Object.entries(m.ports)) { const n = nbr(pt.c, +d); if (!n) continue; const m2 = mods[n.mod], q = m2.ports[(+d + 3) % 6];
    if (q && q.c === n && m.id < m2.id) links.push({ a: m.id, da: +d, b: m2.id, db: (+d + 3) % 6, p: pt.p }); }
  // ---- отжиг: какие связи включить ----
  const on = links.map(() => rng() < 0.4);
  const patternOk = (m, P) => { const adj = P.some(a => P.some(b => adjDir(a, b)));
    if (m.kind === 'filler') return P.length === 0 || (P.length === 2 && Math.abs(P[0] - P[1]) === 3);
    if (m.kind === 'flower') return P.length <= 2 && !adj; return P.length >= 1 && P.length <= 3 && !adj; };
  function energy() {
    const P = mods.map(() => []); exits.forEach(x => P[x.m].push(x.d)); links.forEach((l, i) => { if (on[i]) { P[l.a].push(l.da); P[l.b].push(l.db); } });
    let E = 0, bad = 0; mods.forEach((m, i) => { if (!patternOk(m, P[i])) { E += 10; bad++; } });
    // связность: все модули с улицами — одна сеть с выходами
    const par = mods.map((_, i) => i), find = x => par[x] === x ? x : (par[x] = find(par[x]));
    links.forEach((l, i) => { if (on[i]) par[find(l.a)] = find(l.b); });
    const roots = new Set(mods.map((m, i) => P[i].length ? find(i) : null).filter(x => x !== null)); E += 10 * Math.max(0, roots.size - 1);
    E += 0.3 * on.filter(Boolean).length; return { E, bad, comps: roots.size, P };
  }
  let cur = energy();
  for (let it = 0; it < 20000 && cur.E > 0; it++) { const i = Math.floor(rng() * links.length); on[i] = !on[i]; const e = energy(), T = 2 * (1 - it / 20000) + 0.05;
    if (e.E <= cur.E || rng() < Math.exp((cur.E - e.E) / T)) cur = e; else on[i] = !on[i]; }
  return { ...base, links, on, exits, P: cur.P, bad: cur.bad, comps: cur.comps };
}
