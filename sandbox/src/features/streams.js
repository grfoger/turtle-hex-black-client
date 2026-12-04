// Ручьи через границы гексов.
// Решение «через ребро P–B течёт ручей» — чистая функция ребра и клеток уровня родителя → обе стороны получают одно и то же.
// Направление — по «потенциалу» φ (вода < река < суша по высоте и шуму); у каждой клетки не больше одного выхода (к самому низкому соседу).
// Мир видится только через ctx черновика: ctx.cellAbove (клетки уровня выше), ctx.topCell (верхний уровень), ctx.memo (память мира).
import { DIRS, toPx, parentOf, canonEdge } from '../core/hex.js';
import { hash } from '../core/random.js';
import { TOP } from '../world/config.js';
import { wrap, pnoise } from '../world/topology.js';
import { BIOMES } from '../world/biomes.js';
import { NS_KH, edgeSlot, isLakeOrSea, isBand, hasLine } from './linear.js';

const KH = NS_KH.rivers;
// высота предка клетки на верхнем уровне
function topElev(ctx, L, q, r) {
  for (let l = L; l < TOP; l++) [q, r] = parentOf(q, r);
  const t = ctx.topCell(q, r);
  return t && t.data['top.base'] ? t.data['top.base'].высота : 0;
}
// потенциал: вода −1, река 0, суша 0.1..1 (выше и по шуму — больше); ручей течёт вниз по потенциалу
function phi(ctx, L, c) {
  if (isLakeOrSea(c)) return -1;
  if (hasLine(c, 'rivers')) return 0;
  return 0.1 + 0.6 * topElev(ctx, L, c.q, c.r) + 0.3 * pnoise(L, ...toPx(c.q, c.r), 4, KH, L, 77);
}
// сосед B через ребро e клетки A, если через это ребро может течь ручей (по хэшу ребра и влажности), иначе null
function streamCandidate(ctx, L, A, e, rate) {
  const back = (e + 3) % 6, B = ctx.cellAbove(A.q + DIRS[e][0], A.r + DIRS[e][1]);
  if (!B) return null;
  if (isLakeOrSea(A) && isLakeOrSea(B)) return null;
  if (isBand(A, 'rivers') || isBand(B, 'rivers')) return null;
  const ra = A.data.rivers, rb = B.data.rivers;
  if (ra && ra.ports && rb && rb.ports) return null;                                        // обе клетки уже с рекой
  if ((ra && ra.ports && ra.ports.some(p => p.e === e)) || (rb && rb.ports && rb.ports.some(p => p.e === back))) return null;   // ребро занято рекой
  const wet = c => isLakeOrSea(c) ? 1 : (BIOMES[c.b].wetness || 0);
  const [q0, r0, ce] = canonEdge(A.q, A.r, e), [cq, cr] = wrap(L, q0, r0);
  return hash(KH, L, cq, cr, ce, 555) < rate / 100 * (wet(A) + wet(B)) / 2 ? B : null;
}
// ребро единственного выхода ручья из U (к соседу с самым низким потенциалом) или −1
function streamOut(ctx, L, U, rate) {
  const key = 'so' + L + ':' + wrap(L, U.q, U.r).join(':');
  if (ctx.memo.has(key)) return ctx.memo.get(key);
  let best = -1;
  const riverLeaves = U.data.rivers && U.data.rivers.ports && U.data.rivers.ports.some(p => p.io === 'out');
  if (!isLakeOrSea(U) && !riverLeaves) {
    let bf = phi(ctx, L, U);
    for (let e = 0; e < 6; e++) {
      const B = streamCandidate(ctx, L, U, e, rate);
      if (!B) continue;
      const f = phi(ctx, L, B);
      if (f < bf) { bf = f; best = e; }
    }
  }
  ctx.memo.set(key, best);
  return best;
}
// точки стыковки ручьёв для клетки (q, r) уровня L = ctx.L (уровень над пачкой)
export function streamPorts(ctx, L, q, r, rate, size) {
  const P = ctx.cellAbove(q, r), out = [];
  if (!P) return out;
  for (let e = 0; e < 6; e++) {
    const B = streamCandidate(ctx, L, P, e, rate);
    if (!B) continue;
    const io = streamOut(ctx, L, P, rate) === e ? 'out' : streamOut(ctx, L, B, rate) === (e + 3) % 6 ? 'in' : null;
    if (io) out.push({ e, s: edgeSlot(L, q, r, e, KH), size, io, ручей: true });
  }
  return out;
}
