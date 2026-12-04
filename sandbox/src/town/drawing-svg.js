// Отрисовка рисунка детали в SVG (в исходных координатах детали): земля, дворы, улицы, полы, обстановка, стены,
// двери и окна на клетках 1 м, крыши (по желанию). Общая для страницы модулей, карты и города в клиенте.
import { hexPts } from '../core/hex.js';
import { rngFrom, strHash } from '../core/random.js';
import { buildMap } from './walls.js';
import { cobbles, barrel, crate, furnish, ROOM } from './paint.js';
import { PIECES, PLANS, inPiece } from './drawings.js';
import { inPoly, dSeg, R10, tileCenter } from './geom.js';

const f2 = v => v.toFixed(3), P2 = p => f2(p[0]) + ',' + f2(p[1]), pts = poly => poly.map(P2).join(' ');
export const PID = { block: 'T', wing: 'L', block2: 'T', wing2: 'L', block3: 'T', wing3: 'L' };   // рисунок → деталь
const polysOf = rm => rm.polys || [rm.r.poly];
// SVG-преобразование в систему (O, ex, ey): x — вдоль ex, y — вдоль ey
const frameTf = (O, ex, ey) => `matrix(${f2(ex[0])},${f2(ex[1])},${f2(ey[0])},${f2(ey[1])},${f2(O[0])},${f2(O[1])})`;

// стены дома: рёбра комнат без повторов; дверь ставится на все стены, через которые проходит её точка
function houseWalls(h) {
  const segs = [], seen = new Set(), key = (a, b) => [P2(a), P2(b)].sort().join('|');
  for (const rm of h.rooms) rm.r.poly.forEach((a, i, arr) => {
    const b = arr[(i + 1) % arr.length], k = key(a, b);
    if (!seen.has(k)) { seen.add(k); segs.push({ A: a, B: b, doors: [] }); }
  });
  for (const d of h.doors) for (const s of segs) if (dSeg(d.p, s.A, s.B) < 0.05) s.doors.push({ p: d.p, len: d.len || 1, arch: !!d.arch });
  return segs.map(s => ({ line: [s.A, s.B], doors: s.doors, house: h }));
}

// ---- слои ----
// земля: мостовая, дворы или трава с пятнами огородов; дворы-«корты»
function groundSvg(D) {
  const { plan, box: [x0, y0, x1, y1] } = D;
  let g = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${plan.paved ? '#8f8573' : plan.yards ? 'url(#yard)' : '#a7b27a'}"/>`;
  if (!plan.paved && !plan.yards) {
    const rng = rngFrom(strHash('garden'), 7);
    for (let i = 0; i < 260; i++) {
      const x = x0 + rng() * (x1 - x0), y = y0 + rng() * (y1 - y0);
      g += `<ellipse cx="${f2(x)}" cy="${f2(y)}" rx="${f2(0.6 + rng() * 1.4)}" ry="${f2(0.4 + rng())}" fill="${rng() < 0.5 ? '#97a86a' : '#b6bd88'}" opacity="0.7"/>`;
    }
  }
  for (const c of plan.courts) g += `<polygon points="${pts(c.poly)}" fill="url(#yard)"/>`;
  return g;
}
// улицы и площади: подложка + брусчатка
function streetsSvg(D) {
  const { plan } = D;
  let g = '';
  for (const st of plan.streets) g += `<path d="M${st.pts.map(P2).join('L')}" stroke="#8f8573" stroke-width="${st.w + 0.5}" stroke-linejoin="round" stroke-linecap="butt" fill="none"/>`;
  for (const q of plan.squares) g += `<polygon points="${pts(q.poly)}" fill="#8f8573" stroke="#8f8573" stroke-width="0.5"/>`;
  return g + cobbles((x, y) => inPiece(D.id, x, y) && D.onStreet(x, y), 'main', D.box);
}
// полы: в системе фасада (доски вдоль улицы под любым углом) или узором с поворотом, кратным 30°; глухая кладка
function floorsSvg(D) {
  let g = '';
  for (const h of D.plan.buildings) for (const rm of h.rooms) for (const q of polysOf(rm)) {
    const floor = ROOM[rm.type].floor;
    if (rm.frame) {
      const { O, ex, ey } = rm.frame, loc = q.map(p => [(p[0] - O[0]) * ex[0] + (p[1] - O[1]) * ex[1], (p[0] - O[0]) * ey[0] + (p[1] - O[1]) * ey[1]]);
      g += `<g transform="${frameTf(O, ex, ey)}"><polygon points="${pts(loc)}" fill="url(#${floor}0)" stroke="url(#${floor}0)" stroke-width="0.02"/></g>`;
    } else g += `<polygon points="${pts(q)}" fill="url(#${floor}${rm.r.k})" stroke="url(#${floor}${rm.r.k})" stroke-width="0.02"/>`;
  }
  for (const q of D.solids) g += `<polygon points="${pts(q)}" fill="#6d6052" stroke="#6d6052" stroke-width="0.02"/>`;   // обрезки участков без входа
  return g;
}
// обстановка комнат (система комнаты: x вдоль фасада, y вглубь) и колодцы
function furnitureSvg(D) {
  const place = (O, ex, ey, W, D2, type) => `<g transform="${frameTf(O, ex, ey)}">${furnish(type, W, D2, rngFrom(strHash('fur'), Math.round(O[0] * 10), Math.round(O[1] * 10)))}</g>`;
  let fur = '';
  for (const h of D.plan.buildings) for (const rm of h.rooms) {
    if (rm.furn) { const { O, ex, ey, W, D: depth } = rm.furn; fur += place(O, ex, ey, W, depth, rm.type); continue; }
    if (!rm.r.f) continue;
    // комната-прямоугольник на решётке: фасад — сторона v0 (или v1)
    const { f, u, v } = rm.r, front0 = rm.front !== 'v1';
    fur += place(f.P(u[0], front0 ? v[0] : v[1]), f.eu, front0 ? f.ev : f.ev.map(a => -a), (u[1] - u[0]) * f.du, (v[1] - v[0]) * f.dv, rm.type);
  }
  let g = `<g filter="url(#sh)">${fur}</g>`;
  for (const ft of D.plan.features) if (ft.type === 'well') {
    const [x, y] = ft.p;
    g += `<g filter="url(#sh)"><circle cx="${f2(x)}" cy="${f2(y)}" r="1.05" fill="#8a8a85" stroke="#55554f" stroke-width="0.14"/><circle cx="${f2(x)}" cy="${f2(y)}" r="0.65" fill="#3f78ad"/>${barrel(x + 1.9, y - 0.4, 0.3)}${crate(x - 2.6, y + 0.8, 0.55)}</g>`;
  }
  return g;
}
// окна стены w: в проходах клеток, по одной стороне комната, по другой — улица или двор (не соседний дом), не у края детали
function windowSpots(D, w, Pq) {
  const nearEdge = p => !inPiece(D.id, p[0], p[1]) || [[1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3], [0.9, 0.9], [-0.9, 0.9], [0.9, -0.9], [-0.9, -0.9]].some(([a, b]) => !inPiece(D.id, p[0] + a, p[1] + b));
  const spots = [];
  let last = -9;
  for (const q of w.pass || []) {
    if (q < 0.9 || q > w.len - 0.9 || w.doors.some(([a, b]) => q > a - 0.9 && q < b + 0.9) || q - last < 1.7) continue;
    const m = Pq(q), A = [m[0] + w.n[0] * 0.6, m[1] + w.n[1] * 0.6], B = [m[0] - w.n[0] * 0.6, m[1] - w.n[1] * 0.6];
    const ra = D.inAnyRoom(A), out = ra ? B : A;
    if (ra === D.inAnyRoom(B) || D.inSolid(out) || nearEdge(out)) continue;
    last = q;
    spots.push(q);
  }
  return spots;
}
// стены (с тенью и кладкой), углы, двери со створкой внутрь дома, окна. Возвращает { g, windows }
function wallsSvg(D) {
  let wd = '', wins = '', drs = '', windows = 0;
  const corners = new Set();
  for (const w of D.map.walls) {
    const Pq = q => [w.A[0] + w.dir[0] * q, w.A[1] + w.dir[1] * q];
    // кладка — между проёмами
    let t = 0;
    for (const [a, b] of [...w.doors].sort((p, q) => p[0] - q[0])) { if (a > t) wd += `M${P2(Pq(t))}L${P2(Pq(a))}`; t = b; }
    if (w.len > t) wd += `M${P2(Pq(t))}L${P2(Pq(w.len))}`;
    corners.add(P2(w.A)); corners.add(P2(w.B));
    for (const [a, b, isArch] of w.doors) {
      if (isArch) continue;
      const hinge = Pq(a), end = Pq(b), L = b - a, m = Pq((a + b) / 2);
      const n = D.inAnyRoom([m[0] + w.n[0] * 0.6, m[1] + w.n[1] * 0.6]) ? w.n : w.n.map(x => -x), tip = [hinge[0] + n[0] * L, hinge[1] + n[1] * L];
      drs += `<line x1="${f2(hinge[0])}" y1="${f2(hinge[1])}" x2="${f2(tip[0])}" y2="${f2(tip[1])}" stroke="#6e4520" stroke-width="0.12" stroke-linecap="round"/><path d="M${P2(tip)}A${f2(L)},${f2(L)} 0 0 ${n[0] * w.dir[1] - n[1] * w.dir[0] > 0 ? 0 : 1} ${P2(end)}" fill="none" stroke="#6e4520" stroke-width="0.04" stroke-dasharray="0.15 0.1"/>`;
    }
    for (const q of windowSpots(D, w, Pq)) {
      const a = Pq(q - 0.4), b = Pq(q + 0.4);
      wins += `<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#e8eef2" stroke-width="0.36"/><line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#7fb3d8" stroke-width="0.16"/>`;
      windows++;
    }
  }
  const cornerSq = [...corners].map(c => { const [x, y] = c.split(',').map(Number); return `<rect x="${f2(x - 0.25)}" y="${f2(y - 0.25)}" width="0.5" height="0.5" fill="#3e3328"/>`; }).join('');
  const g = `<g filter="url(#wsh)" opacity="0.5" transform="translate(0.22,0.28)"><path d="${wd}" stroke="#000" stroke-width="0.5" fill="none"/></g>`
    + `<path d="${wd}" stroke="#3e3328" stroke-width="0.5" fill="none"/>${cornerSq}<path d="${wd}" stroke="#8b7b66" stroke-width="0.3" stroke-dasharray="0.5 0.07" fill="none"/>` + wins + drs;
  return { g, windows };
}
// крыши: у домов из многоугольников — скаты по комнатам, у домов-прямоугольников — двускатная по длинной стороне
function roofsSvg(D) {
  let g = '';
  for (const h of D.plan.buildings) {
    const [c1, c2] = [['#d9775a', '#b0533c'], ['#8e97a6', '#6a7382'], ['#c08a57', '#946638']][h.name.length % 3];
    if (h.rooms.some(rm => rm.polys)) {
      for (const rm of h.rooms) for (const q of rm.polys) g += `<polygon points="${pts(q)}" fill="${rm.type === h.rooms[0].type ? c1 : c2}" stroke="#3a2a1c" stroke-width="0.12" filter="url(#sh)"/>`;
      continue;
    }
    for (const rm of h.rooms) {
      const { f, u, v } = rm.r, W = (u[1] - u[0]) * f.du, Dp = (v[1] - v[0]) * f.dv, O = f.P(u[0], v[0]);
      const halves = W >= Dp
        ? `<rect width="${f2(W)}" height="${f2(Dp / 2)}" fill="${c1}"/><rect y="${f2(Dp / 2)}" width="${f2(W)}" height="${f2(Dp / 2)}" fill="${c2}"/>`
        : `<rect width="${f2(W / 2)}" height="${f2(Dp)}" fill="${c1}"/><rect x="${f2(W / 2)}" width="${f2(W / 2)}" height="${f2(Dp)}" fill="${c2}"/>`;
      g += `<g filter="url(#sh)" transform="${frameTf(O, f.eu, f.ev)}">${halves}<rect width="${f2(W)}" height="${f2(Dp)}" fill="none" stroke="#3a2a1c" stroke-width="0.12"/></g>`;
    }
  }
  return g;
}

// key — какой рисунок; opts: { open (двери открыты для карты клеток), roofs }.
// Возвращает план, карту клеток, рамку, SVG-содержимое g (без обрезки), clip(id) — обрезка по контуру детали
export function renderDrawing(key, opts = {}) {
  const plan = PLANS[key](), id = PID[key], cs = PIECES[id].cells.map(([q, r]) => tileCenter(q, r));
  const xs = cs.map(c => c[0]), ys = cs.map(c => c[1]);
  const box = [Math.min(...xs) - R10 - 1, Math.min(...ys) - R10 - 1, Math.max(...xs) + R10 + 1, Math.max(...ys) + R10 + 1];   // контур + 1 м
  const map = buildMap(plan.walls || plan.buildings.flatMap(houseWalls), box, opts.open !== false, (x, y) => inPiece(id, x, y));
  const solids = plan.solids || [];
  const inAnyRoom = p => plan.buildings.some(h => h.rooms.some(rm => polysOf(rm).some(q => inPoly(p, q))));
  const inSolid = p => solids.some(q => inPoly(p, q));
  const inBuilt = p => inAnyRoom(p) || inSolid(p) || plan.courts.some(c => inPoly(p, c.poly));
  const onStreet = plan.paved
    ? (x, y) => inPiece(id, x, y) && !inBuilt([x, y])
    : (x, y) => plan.streets.some(st => st.pts.some((p, i) => i && dSeg([x, y], st.pts[i - 1], p) <= st.w / 2)) || plan.squares.some(q => inPoly([x, y], q.poly));
  const D = { plan, id, box, map, solids, inAnyRoom, inSolid, onStreet };
  const walls = wallsSvg(D);
  const g = groundSvg(D) + streetsSvg(D) + floorsSvg(D) + furnitureSvg(D) + walls.g + (opts.roofs ? roofsSvg(D) : '');
  const clip = cid => `<clipPath id="${cid}">${cs.map(([x, y]) => `<polygon points="${hexPts(x, y, R10 + 0.02)}"/>`).join('')}</clipPath>`;
  return { plan, map, box, id, cs, g, clip, windows: walls.windows, onStreet };
}
