// Отрисовка рисунка детали в SVG (в исходных координатах детали): земля, дворы, улицы, полы, обстановка, стены,
// двери и окна на клетках 1 м, крыши (по желанию). Общая для страницы модулей и для города.
import { hexPts } from '../core/hex.js';
import { rngFrom, strHash } from '../core/random.js';
import { buildMap } from './walls.js';
import { inPoly } from './quarter.js';
import { cobbles, dSeg, barrel, crate, furnish } from './paint.js';
import { ROOM } from './flower.js';
import { R10, tileCenter } from './tiles.js';
import { PIECES, PLANS, inPiece } from './drawings.js';

const f2 = v => v.toFixed(3), P2 = p => f2(p[0]) + ',' + f2(p[1]), pts = poly => poly.map(P2).join(' ');
export const PID = { block: 'T', wing: 'L', block2: 'T', wing2: 'L', block3: 'T', wing3: 'L' };
const polysOf = rm => rm.polys || [rm.r.poly];
// стены дома: рёбра комнат без повторов; дверь ставится на все стены, через которые проходит её точка
function houseWalls(h) {
  const segs = [], key = (a, b) => [P2(a), P2(b)].sort().join('|');
  const seen = new Set();
  for (const rm of h.rooms) rm.r.poly.forEach((a, i, arr) => { const b = arr[(i + 1) % arr.length], k = key(a, b); if (!seen.has(k)) { seen.add(k); segs.push({ A: a, B: b, doors: [] }); } });
  for (const d of h.doors) for (const s of segs) if (dSeg(d.p, s.A, s.B) < 0.05) s.doors.push({ p: d.p, len: d.len || 1, arch: !!d.arch });
  return segs.map(s => ({ line: [s.A, s.B], doors: s.doors, house: h }));
}
// key — какой рисунок; opts: { open, roofs }. Возвращает план, карту клеток, рамку и SVG-содержимое (без обрезки)
export function renderDrawing(key, opts = {}) {
  const plan = PLANS[key](), id = PID[key], cs = PIECES[id].cells.map(([q, r]) => tileCenter(q, r));
  const box = [Math.min(...cs.map(c => c[0])) - R10 - 1, Math.min(...cs.map(c => c[1])) - R10 - 1, Math.max(...cs.map(c => c[0])) + R10 + 1, Math.max(...cs.map(c => c[1])) + R10 + 1];
  const map = buildMap(plan.walls || plan.buildings.flatMap(houseWalls), box, opts.open !== false, (x, y) => inPiece(id, x, y)), [x0, y0, x1, y1] = box;
  const inAnyRoom = p => plan.buildings.some(h => h.rooms.some(rm => polysOf(rm).some(q => inPoly(p, q))));
  const solids = plan.solids || [], inSolid = p => solids.some(q => inPoly(p, q));
  const inBuilt = p => inAnyRoom(p) || inSolid(p) || plan.courts.some(c => inPoly(p, c.poly));
  const clip = (cid) => `<clipPath id="${cid}">${cs.map(([x, y]) => `<polygon points="${hexPts(x, y, R10 + 0.02)}"/>`).join('')}</clipPath>`;
  let g = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${plan.paved ? '#8f8573' : plan.yards ? 'url(#yard)' : '#a7b27a'}"/>`;
  // огороды и трава — пятнами по свободной земле
  const rng = rngFrom(strHash('garden'), 7);
  for (let i = 0; i < (plan.paved || plan.yards ? 0 : 260); i++) { const x = x0 + rng() * (x1 - x0), y = y0 + rng() * (y1 - y0); g += `<ellipse cx="${f2(x)}" cy="${f2(y)}" rx="${f2(0.6 + rng() * 1.4)}" ry="${f2(0.4 + rng())}" fill="${rng() < 0.5 ? '#97a86a' : '#b6bd88'}" opacity="0.7"/>`; }
  // дворы
  for (const c of plan.courts) g += `<polygon points="${pts(c.poly)}" fill="url(#yard)"/>`;
  // улицы и площади: подложка + брусчатка
  const onStreet = plan.paved ? (x, y) => inPiece(id, x, y) && !inBuilt([x, y]) : (x, y) => plan.streets.some(st => st.pts.some((p, i) => i && dSeg([x, y], st.pts[i - 1], p) <= st.w / 2)) || plan.squares.some(q => inPoly([x, y], q.poly));
  for (const st of plan.streets) g += `<path d="M${st.pts.map(P2).join('L')}" stroke="#8f8573" stroke-width="${st.w + 0.5}" stroke-linejoin="round" stroke-linecap="butt" fill="none"/>`;
  for (const q of plan.squares) g += `<polygon points="${pts(q.poly)}" fill="#8f8573" stroke="#8f8573" stroke-width="0.5"/>`;
  g += cobbles((x, y) => inPiece(id, x, y) && onStreet(x, y), 'main', box);
  // полы комнат
  for (const h of plan.buildings) for (const rm of h.rooms) for (const q of polysOf(rm)) {
    // пол в системе фасада (доски вдоль улицы под любым углом) или узором с поворотом, кратным 30°
    if (rm.frame) { const { O, ex, ey } = rm.frame, loc = q.map(p => [(p[0] - O[0]) * ex[0] + (p[1] - O[1]) * ex[1], (p[0] - O[0]) * ey[0] + (p[1] - O[1]) * ey[1]]);
      g += `<g transform="matrix(${f2(ex[0])},${f2(ex[1])},${f2(ey[0])},${f2(ey[1])},${f2(O[0])},${f2(O[1])})"><polygon points="${pts(loc)}" fill="url(#${ROOM[rm.type].floor}0)" stroke="url(#${ROOM[rm.type].floor}0)" stroke-width="0.02"/></g>`; }
    else g += `<polygon points="${pts(q)}" fill="url(#${ROOM[rm.type].floor}${rm.r.k})" stroke="url(#${ROOM[rm.type].floor}${rm.r.k})" stroke-width="0.02"/>`; }
  // глухая кладка (обрезки участков на стыках, без входа)
  for (const q of solids) g += `<polygon points="${pts(q)}" fill="#6d6052" stroke="#6d6052" stroke-width="0.02"/>`;
  // обстановка: система комнаты — x вдоль фасада, y вглубь от фасада
  let fur = '';
  for (const h of plan.buildings) for (const rm of h.rooms) { if (rm.furn) { const { O, ex, ey, W, D } = rm.furn, rr = rngFrom(strHash('fur'), Math.round(O[0] * 10), Math.round(O[1] * 10));
      fur += `<g transform="matrix(${f2(ex[0])},${f2(ex[1])},${f2(ey[0])},${f2(ey[1])},${f2(O[0])},${f2(O[1])})">${furnish(rm.type, W, D, rr)}</g>`; continue; }
    if (!rm.r.f) continue; const { f, u, v } = rm.r, front0 = rm.front !== 'v1';
    const O = f.P(u[0], front0 ? v[0] : v[1]), ex = f.eu, ey = front0 ? f.ev : f.ev.map(a => -a), W = (u[1] - u[0]) * f.du, D = (v[1] - v[0]) * f.dv, rr = rngFrom(strHash('fur'), Math.round(O[0] * 10), Math.round(O[1] * 10));
    fur += `<g transform="matrix(${f2(ex[0])},${f2(ex[1])},${f2(ey[0])},${f2(ey[1])},${f2(O[0])},${f2(O[1])})">${furnish(rm.type, W, D, rr)}</g>`; }
  g += `<g filter="url(#sh)">${fur}</g>`;
  // колодец и мелочи
  for (const ft of plan.features) if (ft.type === 'well') { const [x, y] = ft.p; g += `<g filter="url(#sh)"><circle cx="${f2(x)}" cy="${f2(y)}" r="1.05" fill="#8a8a85" stroke="#55554f" stroke-width="0.14"/><circle cx="${f2(x)}" cy="${f2(y)}" r="0.65" fill="#3f78ad"/>${barrel(x + 1.9, y - 0.4, 0.3)}${crate(x - 2.6, y + 0.8, 0.55)}</g>`; }
  // стены, двери, окна
  let wd = '', corners = new Set(), wins = '', drs = '', windows = 0;
  const nearEdge = p => !inPiece(id, p[0], p[1]) || [[1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3], [0.9, 0.9], [-0.9, 0.9], [0.9, -0.9], [-0.9, -0.9]].some(([a, b]) => !inPiece(id, p[0] + a, p[1] + b));
  for (const w of map.walls) {
    let t = 0; const segs = [], Pq = q => [w.A[0] + w.dir[0] * q, w.A[1] + w.dir[1] * q];
    for (const [a, b] of [...w.doors].sort((p, q) => p[0] - q[0])) { segs.push([t, a]); t = b; } segs.push([t, w.len]);
    for (const [a, b] of segs) if (b > a) wd += `M${P2(Pq(a))}L${P2(Pq(b))}`;
    corners.add(P2(w.A)); corners.add(P2(w.B));
    for (const [a, b, isArch] of w.doors) { if (isArch) continue; const hh = Pq(a), e = Pq(b), L = b - a;
      // створка открывается внутрь дома: в сторону, где комната
      const m = Pq((a + b) / 2), n = inAnyRoom([m[0] + w.n[0] * 0.6, m[1] + w.n[1] * 0.6]) ? w.n : w.n.map(x => -x), tip = [hh[0] + n[0] * L, hh[1] + n[1] * L];
      drs += `<line x1="${f2(hh[0])}" y1="${f2(hh[1])}" x2="${f2(tip[0])}" y2="${f2(tip[1])}" stroke="#6e4520" stroke-width="0.12" stroke-linecap="round"/><path d="M${P2(tip)}A${f2(L)},${f2(L)} 0 0 ${n[0] * w.dir[1] - n[1] * w.dir[0] > 0 ? 0 : 1} ${P2(e)}" fill="none" stroke="#6e4520" stroke-width="0.04" stroke-dasharray="0.15 0.1"/>`; }
    // окна: в проходах клеток, по одной стороне комната, по другой — улица или двор (не соседний дом), не у края детали
    if (w.pass) { let last = -9; for (const q of w.pass) { if (q < 0.9 || q > w.len - 0.9 || w.doors.some(([a, b]) => q > a - 0.9 && q < b + 0.9) || q - last < 1.7) continue;
      const m = Pq(q), A = [m[0] + w.n[0] * 0.6, m[1] + w.n[1] * 0.6], B = [m[0] - w.n[0] * 0.6, m[1] - w.n[1] * 0.6];
      const ra = inAnyRoom(A), out = ra ? B : A; if (ra === inAnyRoom(B) || inSolid(out) || nearEdge(out)) continue; last = q; windows++;
      const a = Pq(q - 0.4), b = Pq(q + 0.4); wins += `<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#e8eef2" stroke-width="0.36"/><line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#7fb3d8" stroke-width="0.16"/>`; } }
  }
  const cornerSq = [...corners].map(c => { const [x, y] = c.split(',').map(Number); return `<rect x="${f2(x - 0.25)}" y="${f2(y - 0.25)}" width="0.5" height="0.5" fill="#3e3328"/>`; }).join('');
  g += `<g filter="url(#wsh)" opacity="0.5" transform="translate(0.22,0.28)"><path d="${wd}" stroke="#000" stroke-width="0.5" fill="none"/></g>`;
  g += `<path d="${wd}" stroke="#3e3328" stroke-width="0.5" fill="none"/>${cornerSq}<path d="${wd}" stroke="#8b7b66" stroke-width="0.3" stroke-dasharray="0.5 0.07" fill="none"/>` + wins + drs;
  // крыши — отдельный слой
  if (opts.roofs) for (const h of plan.buildings) { const [c1, c2] = [['#d9775a', '#b0533c'], ['#8e97a6', '#6a7382'], ['#c08a57', '#946638']][h.name.length % 3];
    if (h.rooms.some(rm => rm.polys)) { for (const rm of h.rooms) for (const q of rm.polys) g += `<polygon points="${pts(q)}" fill="${rm.type === h.rooms[0].type ? c1 : c2}" stroke="#3a2a1c" stroke-width="0.12" filter="url(#sh)"/>`; continue; }
    for (const rm of h.rooms) { const { f, u, v } = rm.r, W = (u[1] - u[0]) * f.du, D = (v[1] - v[0]) * f.dv, O = f.P(u[0], v[0]), ridgeU = W >= D;
      const inner = ridgeU ? `<rect width="${f2(W)}" height="${f2(D / 2)}" fill="${c1}"/><rect y="${f2(D / 2)}" width="${f2(W)}" height="${f2(D / 2)}" fill="${c2}"/>` : `<rect width="${f2(W / 2)}" height="${f2(D)}" fill="${c1}"/><rect x="${f2(W / 2)}" width="${f2(W / 2)}" height="${f2(D)}" fill="${c2}"/>`;
      g += `<g filter="url(#sh)" transform="matrix(${f2(f.eu[0] * f.du / f.du)},${f2(f.eu[1])},${f2(f.ev[0])},${f2(f.ev[1])},${f2(O[0])},${f2(O[1])})">${inner}<rect width="${f2(W)}" height="${f2(D)}" fill="none" stroke="#3a2a1c" stroke-width="0.12"/></g>`; } }
  return { plan, map, box, id, cs, g, clip, windows, onStreet };
}
