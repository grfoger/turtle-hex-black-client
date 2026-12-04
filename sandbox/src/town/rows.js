// Застройка рядами вдоль улиц (рисунки 3 блока и крыла). Внутри детали геометрия свободная: улицы идут
// под любым углом, от гексов остаются только контур детали и места договора. Улицы — ломаные (straight) или сплайны.
// Дома ставятся от улицы: участок — фасад по улице, боковые стены по нормалям к ней (на прямой — прямоугольник,
// на изгибе — чуть трапеция), вглубь на 6–11 м. Чем важнее улица, тем раньше ставятся её дома; следующие подрезаются
// уже стоящими домами, улицами и площадями по их стенам (общие стены), так угловой дом идёт фасадом по одной улице,
// а боком вдоль другой. Острые углы домов срезаются, всё неправильное остаётся во дворах; дворы отгорожены от улиц
// стенами с воротами. Стены, которые не легли на тактическую сетку, остаются как есть — решает мастер.
import { overlap, inPoly, dot, add, sub, mul, len, unit, perp, area, centroid, clip } from './geom.js';

const DEFAULT_TYPES = ['dwelling', 'kitchen', 'bedroom'];   // комнаты дома от улицы вглубь
const SHARP = 62 * Math.PI / 180;                           // угол дома острее — срезается
const polyArea = polys => polys.reduce((t, q) => t + Math.abs(area(q)), 0);
const pathLen = pts => pts.reduce((t, p, i) => i ? t + len(sub(p, pts[i - 1])) : 0, 0);

// ---- улицы: сплайн Катмулла–Рома через опорные точки (или ломаная), шаг 0,5 м ----
function spline(c, step = 0.5) {
  const P = [c[0], ...c, c[c.length - 1]], out = [c[0]];
  for (let i = 1; i + 2 < P.length; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]], n = Math.max(1, Math.ceil(len(sub(p2, p1)) / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  return out;
}
function densify(c, step = 0.5) {
  const out = [c[0]];
  for (let i = 1; i < c.length; i++) {
    const n = Math.max(1, Math.ceil(len(sub(c[i], c[i - 1])) / step));
    for (let k = 1; k <= n; k++) out.push(add(c[i - 1], mul(sub(c[i], c[i - 1]), k / n)));
  }
  return out;
}
// улица: def = { pts, w (ширина), rank (кто раньше застраивается), straight?, depth?, lots?… } → + ось pts и длины cum
export function street(def) {
  const pts = def.straight ? densify(def.pts) : spline(def.pts), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + len(sub(pts[i], pts[i - 1])));
  return { rank: 1, depth: 8, kind: 'street', ...def, ctrl: def.pts, pts, cum, L: cum[cum.length - 1] };
}
// точка оси и касательная на расстоянии s от начала улицы
function at(S, s) {
  s = Math.max(0, Math.min(S.L, s));
  let lo = 0, hi = S.cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S.cum[m] <= s) lo = m; else hi = m; }
  const a = S.pts[lo], b = S.pts[hi], t = (s - S.cum[lo]) / ((S.cum[hi] - S.cum[lo]) || 1);
  return { p: add(a, mul(sub(b, a), t)), t: unit(sub(b, a)) };
}
// ближайшая к p точка оси улицы: { d — расстояние, q — точка, t — касательная }
function nearest(S, p) {
  let best = { d: Infinity };
  for (let i = 1; i < S.pts.length; i++) {
    const a = S.pts[i - 1], b = S.pts[i], ab = sub(b, a), L2 = dot(ab, ab) || 1e-12;
    const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2)), q = add(a, mul(ab, t)), d = len(sub(p, q));
    if (d < best.d) best = { d, q, t: unit(ab) };
  }
  return best;
}

// ---- деталь: объединение гексов 10 м, каждый — 6 полуплоскостей p·n ≥ c ----
function pieceOf(centers) {
  const hexes = centers.map(C => Array.from({ length: 6 }, (_, k) => {
    const a = (30 + 60 * k) * Math.PI / 180, no = [Math.cos(a), Math.sin(a)];
    return [mul(no, -1), -(dot(C, no) + 5)];
  }));
  return {
    contains: p => hexes.some(Hs => Hs.every(([n, c]) => dot(p, n) >= c - 1e-9)),
    // части многоугольника внутри детали — по одной на гекс (каждая выпуклая)
    parts(poly) {
      const out = [];
      for (const Hs of hexes) {
        let q = poly;
        for (const [n, c] of Hs) { q = clip(q, n, c); if (q.length < 3) break; }
        if (q.length >= 3 && Math.abs(area(q)) > 0.05) out.push(q);
      }
      return out;
    },
  };
}

// ---- один дом ----
// отрезать от poly выпуклое препятствие Q по той его стороне, что оставляет точку keep и больше площади (общая стена)
function cutBy(poly, Q, keep) {
  let best = null;
  const ccw = area(Q) > 0;
  Q.forEach((a, i) => {
    const b = Q[(i + 1) % Q.length], n = unit(ccw ? [b[1] - a[1], a[0] - b[0]] : [a[1] - b[1], b[0] - a[0]]);   // наружу от Q
    const r = clip(poly, n, dot(a, n));
    if (r.length >= 3 && dot(keep, n) >= dot(a, n) - 1e-6) { const A = Math.abs(area(r)); if (!best || A > best.A) best = { r, A }; }
  });
  return best ? best.r : null;
}
// срезать участок по улицам: по касательной к ближайшему краю, пока ни одна точка участка не на улице (не больше 8 срезов).
// Проверяются точки по краям через 0,4 м и точки осей внутри участка — узкий проулок не проскочит между ними. null — не вышло
function clipByStreets(poly, keep, streets) {
  for (let it = 0; it < 8; it++) {
    const samples = [];
    poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(len(sub(q, p)) / 0.4)); for (let j = 0; j < n; j++) samples.push(add(p, mul(sub(q, p), j / n))); });
    samples.push(centroid(poly));
    let worst = null;   // самое глубокое вхождение участка в улицу
    for (const T of streets) {
      for (const p of samples) { const nr = nearest(T, p), dd = nr.d - T.w / 2; if (dd < -0.02 && (!worst || dd < worst.dd)) worst = { dd, nr, T }; }
      for (const p of T.pts) if (inPoly(p, poly)) { const nr = nearest(T, p), dd = -T.w / 2 - 1; if (!worst || dd < worst.dd) worst = { dd, nr, T }; }
    }
    if (!worst) break;
    const { nr, T } = worst;
    let n = perp(nr.t);
    if (dot(sub(keep, nr.q), n) < 0) n = mul(n, -1);
    poly = clip(poly, n, dot(nr.q, n) + T.w / 2);
    if (poly.length < 3 || !inPoly(keep, poly)) return null;
  }
  return poly;
}
// срезать острые углы (остаток уходит во двор), не больше 6 срезов. null — дом не сохранился
function cutSharpCorners(poly, keep) {
  for (let it = 0; it < 6; it++) {
    let cut = null;
    poly.forEach((v, i) => {
      const a = poly[(i + poly.length - 1) % poly.length], b = poly[(i + 1) % poly.length], u1 = unit(sub(a, v)), u2 = unit(sub(b, v));
      if (!cut && Math.acos(Math.max(-1, Math.min(1, dot(u1, u2)))) < SHARP) cut = { v, u: unit(add(u1, u2)) };
    });
    if (!cut) break;
    poly = clip(poly, cut.u, dot(cut.v, cut.u) + 1.2);
    if (poly.length < 3 || !inPoly(keep, poly)) return null;
  }
  return poly;
}
// полосы комнат вглубь: передняя 4,5 м, вторая 3,8 м, остаток; мелкий участок — одна-две комнаты
function bands(D) {
  if (D < 5.5) return [[0, Infinity]];
  if (D < 8.5) return [[0, D / 2], [D / 2, Infinity]];
  return [[0, 4.5], [4.5, 8.3], [8.3, Infinity]].filter(([a]) => D - a > 2.2);
}
// толщина выпуклого многоугольника — наименьшая ширина по нормалям рёбер
const thickness = q => Math.min(...q.map((a, i) => {
  const b = q[(i + 1) % q.length], n = unit(perp(sub(b, a))), ds = q.map(p => dot(sub(p, a), n));
  return Math.max(...ds) - Math.min(...ds);
}));
// комнаты дома полосами вглубь от фасада; мелкие (< 4 м²) и щели (тоньше 2 м) присоединяются к предыдущей
function splitRooms(poly, F0, ey, types, piece) {
  const depth = Math.max(...poly.map(p => dot(sub(p, F0), ey))), rooms = [];
  bands(depth).forEach(([a, b], j) => {
    let q = clip(poly, ey, dot(F0, ey) + a);
    if (isFinite(b)) q = clip(q, mul(ey, -1), -(dot(F0, ey) + b));
    if (q.length < 3) return;
    const ps = piece.parts(q);
    if (!ps.length) return;
    rooms.push({ type: types[Math.min(j, types.length - 1)], polys: ps.sort((x, y) => Math.abs(area(y)) - Math.abs(area(x))), d0: a, d1: b });
  });
  // сливаем в последнюю оставшуюся комнату (а не в соседнюю по списку: та могла уже слиться сама)
  const kept = [];
  for (const rm of rooms) {
    const last = kept[kept.length - 1];
    if (last && (polyArea(rm.polys) < 4 || thickness(rm.polys[0]) < 2)) { last.polys.push(...rm.polys); last.d1 = rm.d1; }
    else kept.push(rm);
  }
  return kept;
}
// Дом на участке улицы S: сторона side (±1), от s вдоль улицы, фасад W, глубина D, sp — описание участка. null — не встал
function placeHouse(site, S, side, s, W, D, sp) {
  const A0 = at(S, s), A1 = at(S, s + W), n0 = mul(perp(A0.t), side), n1 = mul(perp(A1.t), side);
  // ex — вдоль фасада, ey — вглубь участка; keep — точка сразу за фасадом, которая обязана остаться в доме
  const F0 = add(A0.p, mul(n0, S.w / 2)), F1 = add(A1.p, mul(n1, S.w / 2)), ex = unit(sub(F1, F0)), ey = mul(perp(ex), side);
  const keep = add(mul(add(F0, F1), 0.5), mul(ey, 0.4));
  if (site.onStreet(keep, -0.05) || !site.piece.contains(keep) || site.inHouse(keep)) return null;
  let poly = clipByStreets([F0, F1, add(F1, mul(n1, D)), add(F0, mul(n0, D))], keep, site.streets);
  for (const Q of [...site.squares.map(q => q.poly), ...site.blockers.map(b => b.poly)]) {
    if (!poly || !overlap(poly, Q)) continue;
    const r = cutBy(poly, Q, keep);
    poly = r && inPoly(keep, r) ? r : null;
  }
  if (poly) poly = cutSharpCorners(poly, keep);
  if (!poly) return null;
  // не меньше 9 м² и фасад не уже 2,5 м
  const parts = site.piece.parts(poly);
  const front = poly.map(p => dot(sub(p, F0), ex)).filter((x, i) => dot(sub(poly[i], F0), ey) < 0.6);
  if (polyArea(parts) < 9 || front.length < 2 || Math.max(...front) - Math.min(...front) < 2.5) return null;
  const rooms = splitRooms(poly, F0, ey, sp.types || DEFAULT_TYPES, site.piece);
  if (!rooms.length || thickness(rooms[0].polys[0]) < 2) return null;
  return { name: sp.name || 'Дом', street: S.name, S, side, F0, F1, ex, ey, poly, parts, W, door: sp.door || 1, rooms };
}

// ---- ряды и досыпка ----
// дома вдоль улиц по старшинству: слева и справа участки по списку (lots/lotsL/lotsR), не влезший — уже (до 3,5 м),
// иначе сдвиг на полметра
function lineStreets(site) {
  const houses = [], order = [...site.streets].sort((a, b) => a.rank - b.rank);
  for (const S of order) for (const side of [1, -1]) {
    const specs = (side > 0 ? S.lotsL : S.lotsR) || S.lots || [{ w: 5.5, types: DEFAULT_TYPES, name: 'Дом' }];
    if (specs === 'none') continue;
    let s = 0.3, k = 0;
    while (s < S.L - 1.5) {
      const sp = specs[k % specs.length], D = sp.d || (side > 0 ? S.depthL : S.depthR) || S.depth;
      let house = null;
      for (let W = Math.min(sp.w, S.L - s); W >= Math.min(3.5, sp.w) && !house; W -= 1) house = placeHouse(site, S, side, s, W, D, sp);
      if (!house) { s += 0.5; continue; }
      Object.assign(house, { s, D, sp });
      houses.push(house);
      site.addBlockers(house);
      s += house.W; k++;
    }
  }
  return houses;
}
// досыпка: дом удлиняется назад, если за ним до соседа, улицы или края детали меньше 9 м (щель — не двор)
function deepenShallowYards(site, houses) {
  const depthOf = h => Math.max(...h.parts.flatMap(q => q.map(p => dot(sub(p, h.F0), h.ey))));
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    site.removeBlockers(h);
    const x = placeHouse(site, h.S, h.side, h.s, h.W, h.D + 9, h.sp);
    if (x && depthOf(x) < h.D + 8.7 && depthOf(x) > depthOf(h) + 0.5) houses[i] = Object.assign(x, { s: h.s, D: h.D, sp: h.sp });
    site.addBlockers(houses[i]);
  }
}

// ---- двери, ограды, стены ----
// рёбра комнаты: концы, середина, внешняя нормаль, длина
const edgesOf = rm => rm.polys.flatMap(q => q.map((a, i) => {
  const b = q[(i + 1) % q.length], m = mul(add(a, b), 0.5), o = unit(perp(sub(b, a))), c = centroid(q), out = dot(sub(m, c), o) > 0 ? o : mul(o, -1);
  return { a, b, m, out, L: len(sub(b, a)) };
}));
const longest = edges => edges.sort((x, y) => y.L - x.L)[0];
// двери дома: с улицы в переднюю комнату (с «своей» улицы, иначе с любой), между полосами, из задней комнаты во двор
function houseDoors(site, h, notes) {
  const doors = [], outside = e => add(e.m, mul(e.out, 0.3)), wide = e => e.L >= 1.4;
  const front = longest(edgesOf(h.rooms[0]).filter(e => wide(e) && nearest(h.S, outside(e)).d < h.S.w / 2))
    || longest(edgesOf(h.rooms[0]).filter(e => wide(e) && site.onStreet(outside(e))));
  if (front) doors.push({ p: front.m, len: Math.min(h.door, front.L - 0.6) }); else notes.push('без входа: ' + h.name);
  for (let j = 1; j < h.rooms.length; j++) {   // проход посреди общей границы полос
    const d = h.rooms[j].d0, xs = h.rooms[j].polys.flatMap(q => q).filter(p => Math.abs(dot(sub(p, h.F0), h.ey) - d) < 1e-6).map(p => dot(sub(p, h.F0), h.ex));
    if (xs.length < 2) continue;
    const lo = Math.min(...xs), hi = Math.max(...xs);
    if (hi - lo >= 1.2) doors.push({ p: add(add(h.F0, mul(h.ex, (lo + hi) / 2)), mul(h.ey, d)), len: 1 });
  }
  for (let j = h.rooms.length - 1; j >= 0; j--) {
    const e = longest(edgesOf(h.rooms[j]).filter(e => wide(e) && site.isYard(outside(e))));
    if (e) { doors.push({ p: e.m, len: 1 }); break; }
  }
  return doors;
}
// ограды дворов вдоль улиц и площадей — непрерывные куски края, за которыми двор (не короче 0,8 м)
function yardFences(site) {
  const fences = [];
  // pt(s) → { p — точка края, probe — точка чуть снаружи }, s от 0 до L
  const fenceAlong = (pt, L, step = 0.25) => {
    let run = null;
    const flush = () => { if (run && run.length >= 2 && pathLen(run) >= 0.8) fences.push(run); run = null; };
    for (let s = 0; s <= L + 1e-9; s += step) { const { p, probe } = pt(s); if (site.isYard(probe)) (run = run || []).push(p); else flush(); }
    flush();
  };
  for (const S of site.streets) for (const side of [1, -1]) fenceAlong(s => {
    const A = at(S, s), n = mul(perp(A.t), side);
    return { p: add(A.p, mul(n, S.w / 2)), probe: add(A.p, mul(n, S.w / 2 + 0.15)) };
  }, S.L);
  for (const Q of site.squares) Q.poly.forEach((a, i) => {
    const b = Q.poly[(i + 1) % Q.poly.length], L = len(sub(b, a)), c = centroid(Q.poly), o = unit(perp(sub(b, a))), out = dot(sub(a, c), o) > 0 ? o : mul(o, -1);
    fenceAlong(s => { const p = add(a, mul(sub(b, a), s / L)); return { p, probe: add(p, mul(out, 0.15)) }; }, L);
  });
  return fences;
}
// ограда: ломаная без лишних точек на прямых; ворота-арка посреди ограды длиннее 3,2 м
function fenceWalls(run) {
  const simp = [run[0]];
  for (let i = 1; i < run.length - 1; i++) { const a = simp[simp.length - 1], b = run[i], c = run[i + 1]; if (Math.abs(dot(unit(sub(b, a)), perp(unit(sub(c, b))))) > 0.03) simp.push(b); }
  simp.push(run[run.length - 1]);
  const walls = [];
  let gate = pathLen(simp) >= 3.2 ? pathLen(simp) / 2 : -1, acc = 0;
  for (let i = 1; i < simp.length; i++) {
    const A = simp[i - 1], B = simp[i], L = len(sub(B, A)), doors = [];
    if (gate >= acc && gate < acc + L && L >= 1.8) { doors.push({ p: add(A, mul(sub(B, A), Math.max(0.9, Math.min(L - 0.9, gate - acc)) / L)), len: 1.6, arch: true }); gate = -1; }
    acc += L;
    walls.push({ line: [A, B], doors });
  }
  return walls;
}
// стены: границы между разными комнатами (и комнатой и улицей/двором) + ограды. Дверь — на стене, через которую проходит
function wallsOf(houses, doors, fences) {
  const items = [];
  houses.forEach((h, hi) => h.rooms.forEach((rm, j) => rm.polys.forEach(q => items.push({ pts: q, id: hi + '/' + j }))));
  const onSeg = (p, s) => { const t = dot(sub(p, s.A), s.T); return t > -1e-6 && t < s.len + 1e-6 && Math.abs(dot(sub(p, s.A), s.N)) < 0.03; };
  const walls = overlay(items).filter(s => s.plus !== s.minus).map(s => ({ line: [s.A, s.B], doors: doors.filter(d => onSeg(d.p, s)) }));
  for (const run of fences) walls.push(...fenceWalls(run));
  return walls;
}

// Застроить план P рядами: opts = { streets, squares, centers (центры гексов 10 м детали) }.
// Пишет в P: buildings, walls, solids, yards, notes.
export function rowsFill(P, { streets, squares = [], centers }) {
  const piece = pieceOf(centers), blockers = [];   // blockers — выпуклые части уже стоящих домов
  const site = {
    streets, squares, piece, blockers,
    onStreet: (p, pad = 0) => streets.some(S => nearest(S, p).d < S.w / 2 - pad) || squares.some(q => inPoly(p, q.poly)),
    inHouse: p => blockers.some(b => inPoly(p, b.poly)),
    isYard: p => piece.contains(p) && !site.onStreet(p) && !site.inHouse(p),
    addBlockers: h => { for (const q of h.parts) blockers.push({ poly: q, house: h }); },
    removeBlockers: h => { for (const b of blockers.filter(b => b.house === h)) blockers.splice(blockers.indexOf(b), 1); },
  };
  const houses = lineStreets(site);
  deepenShallowYards(site, houses);
  const doors = houses.flatMap(h => houseDoors(site, h, P.notes));
  const fences = yardFences(site);
  P.walls = wallsOf(houses, doors, fences);
  for (const h of houses) P.buildings.push({ name: h.name, street: h.street, doors: [], rooms: h.rooms.map(rm => ({
    type: rm.type, polys: rm.polys, frame: { O: h.F0, ex: h.ex, ey: h.ey }, r: { poly: rm.polys[0], k: 0 }, furn: furnRect(rm.polys[0], h.F0, h.ex, h.ey) })) });
  P.solids = []; P.yards = true;
  P.notes.unshift(`домов ${houses.length}, оград ${fences.length}`);
  return P;
}
// прямоугольник для обстановки в системе фасада (x — вдоль, y — вглубь), вписан в выпуклую часть комнаты; null — тесно
function furnRect(poly, O, ex, ey) {
  const loc = poly.map(p => [dot(sub(p, O), ex), dot(sub(p, O), ey)]), ys = loc.map(p => p[1]), y0 = Math.min(...ys) + 0.02, y1 = Math.max(...ys) - 0.02;
  const span = y => {   // пересечение горизонтали y с многоугольником
    let lo = Infinity, hi = -Infinity;
    loc.forEach((a, i) => { const b = loc[(i + 1) % loc.length]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) { const x = a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); lo = Math.min(lo, x); hi = Math.max(hi, x); } });
    return [lo, hi];
  };
  const [a0, b0] = span(y0), [a1, b1] = span(y1), lo = Math.max(a0, a1), hi = Math.min(b0, b1), W = hi - lo, D = y1 - y0;
  if (!(W > 1.6 && D > 1.6)) return null;
  return { O: add(add(O, mul(ex, lo)), mul(ey, y0)), ex, ey, W, D };
}

// Наложение многоугольников (прямые любого направления): на каждой прямой — отрезки с владельцами по обе стороны
// (plus — по нормали, minus — против; null — никого). Соседние отрезки с теми же владельцами сливаются.
function overlay(items) {
  const lines = new Map();
  for (const it of items) {
    const pts = area(it.pts) < 0 ? [...it.pts].reverse() : it.pts;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], d = sub(b, a), L = len(d);
      if (L < 1e-5) continue;
      // левая нормаль (−dy, dx) смотрит внутрь; прямую храним с нормалью в [0°, 180°), сторона — знак
      const nu = [-d[1] / L, d[0] / L];
      let th = Math.atan2(nu[1], nu[0]), side = 1;
      if (th < 0 || th >= Math.PI - 1e-7) { th = th < 0 ? th + Math.PI : th - Math.PI; side = -1; }
      const thr = Math.round(th * 1e6) / 1e6, N = [Math.cos(thr), Math.sin(thr)], T = [-N[1], N[0]], off = Math.round(dot(a, N) * 1e3) / 1e3, key = thr + '|' + off;
      if (!lines.has(key)) lines.set(key, { N, T, off, es: [] });
      const sa = dot(a, T), sb = dot(b, T);
      lines.get(key).es.push({ lo: Math.min(sa, sb), hi: Math.max(sa, sb), side, id: it.id });
    }
  }
  const out = [];
  for (const ln of lines.values()) {
    const xs = [...new Set(ln.es.flatMap(e => [Math.round(e.lo * 1e3) / 1e3, Math.round(e.hi * 1e3) / 1e3]))].sort((a, b) => a - b);
    let last = null;
    for (let k = 0; k + 1 < xs.length; k++) {
      const x0 = xs[k], x1 = xs[k + 1], m = (x0 + x1) / 2;
      if (x1 - x0 < 1e-3) continue;
      const pe = ln.es.find(e => e.side > 0 && e.lo < m && e.hi > m), me = ln.es.find(e => e.side < 0 && e.lo < m && e.hi > m);
      if (!pe && !me) { last = null; continue; }
      const plus = pe ? pe.id : null, minus = me ? me.id : null;
      if (last && Math.abs(last.s1 - x0) < 1e-6 && last.plus === plus && last.minus === minus) { last.s1 = x1; continue; }
      last = { N: ln.N, T: ln.T, off: ln.off, s0: x0, s1: x1, plus, minus };
      out.push(last);
    }
  }
  for (const s of out) { const P = t => [s.off * s.N[0] + t * s.T[0], s.off * s.N[1] + t * s.T[1]]; s.A = P(s.s0); s.B = P(s.s1); s.len = s.s1 - s.s0; }
  return out;
}
