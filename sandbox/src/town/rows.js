// Застройка рядами вдоль улиц (рисунки 3 блока и крыла). Внутри детали геометрия свободная: улицы идут
// под любым углом, от гексов остаются только контур детали и места договора. Улицы — ломаные (straight) или сплайны.
// Дома ставятся от улицы: участок —
// фасад по улице, боковые стены по нормалям к ней (на прямой — прямоугольник, на изгибе — чуть трапеция), вглубь
// на 6–11 м. Чем важнее улица, тем раньше ставятся её дома; следующие подрезаются уже стоящими домами, улицами
// и площадями по их стенам (общие стены), так угловой дом идёт фасадом по одной улице, а боком вдоль другой.
// Острые углы домов срезаются, всё неправильное остаётся во дворах; дворы отгорожены от улиц стенами с воротами.
// Стены, которые не легли на тактическую сетку, остаются как есть — решает мастер.
import { overlap, inPoly } from './quarter.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k], len = a => Math.hypot(a[0], a[1]), unit = a => mul(a, 1 / (len(a) || 1)), perp = a => [-a[1], a[0]];
export const area = poly => poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const centroid = poly => { const A = area(poly); if (Math.abs(A) < 1e-9) return mul(poly.reduce(add, [0, 0]), 1 / poly.length);
  let x = 0, y = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], c = p[0] * q[1] - q[0] * p[1]; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; }); return [x / (6 * A), y / (6 * A)]; };
// оставить часть многоугольника, где p·n ≥ c
function clip(poly, n, c) {
  const out = [], v = p => dot(p, n) - c;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], va = v(a), vb = v(b);
    if (va >= -1e-9) out.push(a);
    if ((va >= -1e-9) !== (vb >= -1e-9)) { const t = va / (va - vb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }
  return out.filter((p, i) => out.length < 2 || len(sub(p, out[(i + 1) % out.length])) > 1e-7);
}

// ---- улицы: сплайн Катмулла–Рома через опорные точки (или ломаная), шаг 0,5 м ----
function spline(c, step = 0.5) {
  const P = [c[0], ...c, c[c.length - 1]], out = [c[0]];
  for (let i = 1; i + 2 < P.length; i++) { const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]], n = Math.max(1, Math.ceil(len(sub(p2, p1)) / step));
    for (let k = 1; k <= n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3))); } }
  return out;
}
const densify = (c, step = 0.5) => { const out = [c[0]]; for (let i = 1; i < c.length; i++) { const n = Math.max(1, Math.ceil(len(sub(c[i], c[i - 1])) / step)); for (let k = 1; k <= n; k++) out.push(add(c[i - 1], mul(sub(c[i], c[i - 1]), k / n))); } return out; };
export function street(def) {
  const pts = def.straight ? densify(def.pts) : spline(def.pts), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + len(sub(pts[i], pts[i - 1])));
  return { rank: 1, depth: 8, kind: 'street', ...def, ctrl: def.pts, pts, cum, L: cum[cum.length - 1] };
}
// точка и касательная на расстоянии s от начала
function at(S, s) {
  s = Math.max(0, Math.min(S.L, s)); let lo = 0, hi = S.cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S.cum[m] <= s) lo = m; else hi = m; }
  const a = S.pts[lo], b = S.pts[hi], t = (s - S.cum[lo]) / ((S.cum[hi] - S.cum[lo]) || 1);
  return { p: add(a, mul(sub(b, a), t)), t: unit(sub(b, a)) };
}
// ближайшая точка оси улицы
function nearest(S, p) {
  let best = { d: Infinity };
  for (let i = 1; i < S.pts.length; i++) { const a = S.pts[i - 1], b = S.pts[i], ab = sub(b, a), L2 = dot(ab, ab) || 1e-12, t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2)), q = add(a, mul(ab, t)), d = len(sub(p, q));
    if (d < best.d) best = { d, q, t: unit(ab) }; }
  return best;
}
export const onStreetOf = (streets, squares) => (x, y) => streets.some(S => nearest(S, [x, y]).d <= S.w / 2) || squares.some(q => inPoly([x, y], q.poly));

// ---- участки ----
const ROOMS = { types: ['dwelling', 'kitchen', 'bedroom'] };
// полосы вглубь: передняя 4,5 м, вторая 3,8 м, остаток; мелкий участок — одна-две комнаты
function bands(D) {
  if (D < 5.5) return [[0, Infinity]];
  if (D < 8.5) return [[0, D / 2], [D / 2, Infinity]];
  return [[0, 4.5], [4.5, 8.3], [8.3, Infinity]].filter(([a]) => D - a > 2.2);
}

// P — план, opts: { streets, squares, centers (центры гексов 10 м детали) }
export function rowsFill(P, { streets, squares = [], centers }) {
  const hexHP = centers.map(C => Array.from({ length: 6 }, (_, k) => { const a = (30 + 60 * k) * Math.PI / 180, no = [Math.cos(a), Math.sin(a)]; return [mul(no, -1), -(dot(C, no) + 5)]; }));
  const toPiece = poly => { const out = []; for (const Hs of hexHP) { let q = poly; for (const [n, c] of Hs) { q = clip(q, n, c); if (q.length < 3) break; } if (q.length >= 3 && Math.abs(area(q)) > 0.05) out.push(q); } return out; };
  const inPieceP = p => hexHP.some(Hs => Hs.every(([n, c]) => dot(p, n) >= c - 1e-9));
  const onAnyStreet = (p, pad = 0) => streets.some(S => nearest(S, p).d < S.w / 2 - pad) || squares.some(q => inPoly(p, q.poly));
  const houses = [], blockers = [];             // blockers — выпуклые части уже стоящих домов
  const inHouse = p => blockers.some(b => inPoly(p, b.poly));
  // отрезать от poly выпуклое препятствие Q: по той его стороне, что оставляет точку keep и больше площади
  const cutBy = (poly, Q, keep) => { let best = null;
    Q.forEach((a, i) => { const b = Q[(i + 1) % Q.length], ccw = area(Q) > 0, n = unit(ccw ? [b[1] - a[1], a[0] - b[0]] : [a[1] - b[1], b[0] - a[0]]); // наружу от Q
      const r = clip(poly, n, dot(a, n)); if (r.length >= 3 && dot(keep, n) >= dot(a, n) - 1e-6) { const A = Math.abs(area(r)); if (!best || A > best.A) best = { r, A }; } });
    return best ? best.r : null; };
  const order = [...streets].sort((a, b) => a.rank - b.rank);
  for (const S of order) for (const side of [1, -1]) {
    const specs = (side > 0 ? S.lotsL : S.lotsR) || S.lots || [{ w: 5.5, types: ROOMS.types, name: 'Дом' }];
    if (specs === 'none') continue;
    let s = 0.3, k = 0;
    while (s < S.L - 1.5) {
      const sp = specs[k % specs.length], D = sp.d || (side > 0 ? S.depthL : S.depthR) || S.depth;
      // участок не влез — пробуем уже (до 3,5 м), и только потом пропускаем полметра
      let house = null;
      for (let W = Math.min(sp.w, S.L - s); W >= Math.min(3.5, sp.w) && !house; W -= 1) house = place(S, side, s, W, D, sp);
      if (!house) { s += 0.5; continue; }
      house.s = s; house.D = D; house.sp = sp;
      houses.push(house); for (const q of house.parts) blockers.push({ poly: q, house });
      s += house.W; k++;
    }
  }
  // досыпка: дом удлиняется назад, если за ним до соседа, улицы или края детали меньше 9 м (щель — не двор)
  const depthOf = (h, polys) => Math.max(...polys.flatMap(q => q.map(p => dot(sub(p, h.F0), h.ey))));
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i], mine = blockers.filter(b => b.house === h);
    for (const b of mine) blockers.splice(blockers.indexOf(b), 1);
    const x = place(h.S, h.side, h.s, h.W, h.D + 9, h.sp), d0 = depthOf(h, h.parts);
    if (x && depthOf(x, x.parts) < h.D + 8.7 && depthOf(x, x.parts) > d0 + 0.5) { Object.assign(x, { s: h.s, D: h.D, sp: h.sp }); houses[i] = x; }
    for (const q of houses[i].parts) blockers.push({ poly: q, house: houses[i] });
  }
  function place(S, side, s, W, D, sp) {
    {
      const A0 = at(S, s), A1 = at(S, s + W), n0 = mul(perp(A0.t), side), n1 = mul(perp(A1.t), side);
      // ex — вдоль фасада, ey — вглубь участка
      const F0 = add(A0.p, mul(n0, S.w / 2)), F1 = add(A1.p, mul(n1, S.w / 2)), ex = unit(sub(F1, F0)), ey = mul(perp(ex), side);
      const keep = add(mul(add(F0, F1), 0.5), mul(ey, 0.4));
      let poly = [F0, F1, add(F1, mul(n1, D)), add(F0, mul(n0, D))], ok = !onAnyStreet(keep, -0.05) && inPieceP(keep) && !inHouse(keep);
      // улицы: срезаем по касательной к ближайшему краю, пока ни одна точка участка не на улице
      for (let it = 0; ok && it < 8; it++) {
        // точки по краям через 0,4 м и точки осей улиц внутри участка (узкий проулок не проскочит между точками)
        const samp = []; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(len(sub(q, p)) / 0.4)); for (let j = 0; j < n; j++) samp.push(add(p, mul(sub(q, p), j / n))); }); samp.push(centroid(poly));
        let worst = null;
        for (const T of streets) { for (const p of samp) { const nr = nearest(T, p), dd = nr.d - T.w / 2; if (dd < -0.02 && (!worst || dd < worst.dd)) worst = { dd, nr, T }; }
          for (const p of T.pts) if (inPoly(p, poly)) { const nr = nearest(T, p), dd = -T.w / 2 - 1; if (!worst || dd < worst.dd) worst = { dd, nr, T }; } }
        if (!worst) break;
        const { nr, T } = worst; let n = perp(nr.t); if (dot(sub(keep, nr.q), n) < 0) n = mul(n, -1);
        poly = clip(poly, n, dot(nr.q, n) + T.w / 2); if (poly.length < 3 || !inPoly(keep, poly)) ok = false;
      }
      for (const Q of squares) if (ok && overlap(poly, Q.poly)) { const r = cutBy(poly, Q.poly, keep); if (r && inPoly(keep, r)) poly = r; else ok = false; }
      for (const b of blockers) if (ok && overlap(poly, b.poly)) { const r = cutBy(poly, b.poly, keep); if (r && inPoly(keep, r)) poly = r; else ok = false; }
      // острые углы — срезать (остаток уходит во двор)
      for (let it = 0; ok && it < 6; it++) {
        let cut = null; poly.forEach((v, i) => { const a = poly[(i + poly.length - 1) % poly.length], b = poly[(i + 1) % poly.length], u1 = unit(sub(a, v)), u2 = unit(sub(b, v));
          if (!cut && Math.acos(Math.max(-1, Math.min(1, dot(u1, u2)))) < 62 * Math.PI / 180) cut = { v, u: unit(add(u1, u2)) }; });
        if (!cut) break; poly = clip(poly, cut.u, dot(cut.v, cut.u) + 1.2); if (poly.length < 3 || !inPoly(keep, poly)) ok = false;
      }
      const parts = ok ? toPiece(poly) : [], built = parts.reduce((t, q) => t + Math.abs(area(q)), 0);
      // фасад не уже 2,5 м
      const fr = ok ? poly.map(p => dot(sub(p, F0), ex)).filter((x, i) => dot(sub(poly[i], F0), ey) < 0.6) : [];
      if (!ok || built < 9 || fr.length < 2 || Math.max(...fr) - Math.min(...fr) < 2.5) return null;
      const house = { name: sp.name || 'Дом', street: S.name, S, side, F0, F1, ex, ey, poly, parts, W, door: sp.door || 1, rooms: [] };
      const Dm = Math.max(...poly.map(p => dot(sub(p, F0), ey))), types = sp.types || ROOMS.types;
      bands(Dm).forEach(([a, b], j) => {
        let q = clip(poly, ey, dot(F0, ey) + a); if (isFinite(b)) q = clip(q, mul(ey, -1), -(dot(F0, ey) + b)); if (q.length < 3) return;
        const ps = toPiece(q); if (!ps.length) return;
        house.rooms.push({ type: types[Math.min(j, types.length - 1)], polys: ps.sort((x, y) => Math.abs(area(y)) - Math.abs(area(x))), d0: a, d1: b });
      });
      // слишком маленькие комнаты присоединяем к предыдущей
      // ширина комнаты — наименьшая толщина её главной части (по нормалям рёбер); щели уже 2 м не комнаты
      const thick = q => Math.min(...q.map((a, i) => { const b = q[(i + 1) % q.length], n = unit(perp(sub(b, a))), ds = q.map(p => dot(sub(p, a), n)); return Math.max(...ds) - Math.min(...ds); }));
      house.rooms = house.rooms.filter((rm, j, A) => { const a = rm.polys.reduce((t, q) => t + Math.abs(area(q)), 0); if (j && (a < 4 || thick(rm.polys[0]) < 2)) { A[j - 1].polys.push(...rm.polys); A[j - 1].d1 = rm.d1; return false; } return true; });
      if (house.rooms.length && thick(house.rooms[0].polys[0]) < 2) return null;
      return house.rooms.length ? house : null;
    }
  }
  // двери: вход с улицы в переднюю комнату, между полосами, из задней комнаты во двор
  const doors = [], isYard = p => inPieceP(p) && !onAnyStreet(p) && !inHouse(p);
  const edgesOf = rm => rm.polys.flatMap(q => q.map((a, i) => { const b = q[(i + 1) % q.length], m = mul(add(a, b), 0.5), o = unit(perp(sub(b, a))), c = centroid(q), out = dot(sub(m, c), o) > 0 ? o : mul(o, -1);
    return { a, b, m, out, L: len(sub(b, a)) }; }));
  for (const h of houses) {
    const front = edgesOf(h.rooms[0]).filter(e => e.L >= 1.4 && nearest(h.S, add(e.m, mul(e.out, 0.3))).d < h.S.w / 2).sort((x, y) => y.L - x.L)[0]
      || edgesOf(h.rooms[0]).filter(e => e.L >= 1.4 && onAnyStreet(add(e.m, mul(e.out, 0.3)))).sort((x, y) => y.L - x.L)[0];
    if (front) doors.push({ p: front.m, len: Math.min(h.door, front.L - 0.6) }); else P.notes.push('без входа: ' + h.name);
    for (let j = 1; j < h.rooms.length; j++) {
      const d = h.rooms[j].d0, ch = h.rooms[j].polys.flatMap(q => q).filter(p => Math.abs(dot(sub(p, h.F0), h.ey) - d) < 1e-6).map(p => dot(sub(p, h.F0), h.ex));
      if (ch.length >= 2) { const lo = Math.min(...ch), hi = Math.max(...ch); if (hi - lo >= 1.2) doors.push({ p: add(add(h.F0, mul(h.ex, (lo + hi) / 2)), mul(h.ey, d)), len: 1 }); }
    }
    for (let j = h.rooms.length - 1; j >= 0; j--) { const e = edgesOf(h.rooms[j]).filter(e => e.L >= 1.4 && isYard(add(e.m, mul(e.out, 0.3)))).sort((x, y) => y.L - x.L)[0];
      if (e) { doors.push({ p: e.m, len: 1 }); break; } }
  }
  // ограды дворов вдоль улиц и площадей (с воротами), там где нет домов
  const fences = [], free = p => isYard(p);
  const fenceAlong = (pt, L, step = 0.25) => {   // pt(s) — точка на краю, вход — длина
    let run = null; const flush = () => { if (run && run.length >= 2) { const pts = run, Lr = pts.reduce((t, p, i) => i ? t + len(sub(p, pts[i - 1])) : 0, 0); if (Lr >= 0.8) fences.push(pts); } run = null; };
    for (let s = 0; s <= L + 1e-9; s += step) { const { p, probe } = pt(s); if (free(probe)) (run = run || []).push(p); else flush(); } flush(); };
  for (const S of streets) for (const side of [1, -1]) fenceAlong(s => { const A = at(S, s), n = mul(perp(A.t), side); return { p: add(A.p, mul(n, S.w / 2)), probe: add(A.p, mul(n, S.w / 2 + 0.15)) }; }, S.L);
  for (const Q of squares) Q.poly.forEach((a, i) => { const b = Q.poly[(i + 1) % Q.poly.length], L = len(sub(b, a)), c = centroid(Q.poly), o = unit(perp(sub(b, a))), out = dot(sub(a, c), o) > 0 ? o : mul(o, -1);
    fenceAlong(s => { const p = add(a, mul(sub(b, a), s / L)); return { p, probe: add(p, mul(out, 0.15)) }; }, L); });
  // стены: наложение комнат (у разных комнат — стена), плюс ограды отрезками; ворота — посреди длинных оград
  const items = []; houses.forEach((h, hi) => h.rooms.forEach((rm, j) => rm.polys.forEach(q => items.push({ pts: q, id: hi + '/' + j }))));
  const segs = overlay(items), onSeg = (p, s) => { const t = dot(sub(p, s.A), s.T); return t > -1e-6 && t < s.len + 1e-6 && Math.abs(dot(sub(p, s.A), s.N)) < 0.03; };
  P.walls = segs.filter(s => s.plus !== s.minus).map(s => ({ line: [s.A, s.B], doors: doors.filter(d => onSeg(d.p, s)) }));
  for (const run of fences) {
    const simp = [run[0]]; for (let i = 1; i < run.length - 1; i++) { const a = simp[simp.length - 1], b = run[i], c = run[i + 1]; if (Math.abs(dot(unit(sub(b, a)), perp(unit(sub(c, b))))) > 0.03) simp.push(b); } simp.push(run[run.length - 1]);
    const Ltot = simp.reduce((t, p, i) => i ? t + len(sub(p, simp[i - 1])) : 0, 0); let gate = Ltot >= 3.2 ? Ltot / 2 : -1, acc = 0;
    for (let i = 1; i < simp.length; i++) { const A = simp[i - 1], B = simp[i], L = len(sub(B, A)), ds = [];
      if (gate >= acc && gate < acc + L && L >= 1.8) { ds.push({ p: add(A, mul(sub(B, A), Math.max(0.9, Math.min(L - 0.9, gate - acc)) / L)), len: 1.6, arch: true }); gate = -1; }
      acc += L; P.walls.push({ line: [A, B], doors: ds }); }
  }
  // в план
  for (const h of houses) P.buildings.push({ name: h.name, street: h.street, doors: [], rooms: h.rooms.map(rm => ({ type: rm.type, polys: rm.polys, frame: { O: h.F0, ex: h.ex, ey: h.ey },
    r: { poly: rm.polys[0], k: 0 }, furn: furnRect(rm.polys[0], h.F0, h.ex, h.ey) })) });
  P.solids = []; P.yards = true;
  P.notes.unshift(`домов ${houses.length}, оград ${fences.length}`);
  return P;
}
// прямоугольник для обстановки в системе фасада (x — вдоль, y — вглубь), вписан в выпуклую часть
function furnRect(poly, O, ex, ey) {
  const loc = poly.map(p => [dot(sub(p, O), ex), dot(sub(p, O), ey)]), ys = loc.map(p => p[1]), y0 = Math.min(...ys) + 0.02, y1 = Math.max(...ys) - 0.02;
  const ext = y => { let lo = Infinity, hi = -Infinity; loc.forEach((a, i) => { const b = loc[(i + 1) % loc.length];
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) { const x = a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); lo = Math.min(lo, x); hi = Math.max(hi, x); } }); return [lo, hi]; };
  const [a0, b0] = ext(y0), [a1, b1] = ext(y1), lo = Math.max(a0, a1), hi = Math.min(b0, b1), W = hi - lo, D = y1 - y0;
  if (!(W > 1.6 && D > 1.6)) return null;
  return { O: add(add(O, mul(ex, lo)), mul(ey, y0)), ex, ey, W, D };
}

// Наложение многоугольников (прямые любого направления): на каждой прямой — отрезки с владельцами по обе стороны.
function overlay(items) {
  const lines = new Map();
  for (const it of items) {
    const pts = area(it.pts) < 0 ? [...it.pts].reverse() : it.pts;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], d = sub(b, a), L = len(d); if (L < 1e-5) continue;
      // левая нормаль (−dy, dx) смотрит внутрь; прямую храним с нормалью в [0°, 180°), сторона — знак
      const nu = [-d[1] / L, d[0] / L]; let th = Math.atan2(nu[1], nu[0]), side = 1; if (th < 0 || th >= Math.PI - 1e-7) { th = th < 0 ? th + Math.PI : th - Math.PI; side = -1; }
      const thr = Math.round(th * 1e6) / 1e6, N = [Math.cos(thr), Math.sin(thr)], T = [-N[1], N[0]], off = Math.round(dot(a, N) * 1e3) / 1e3, key = thr + '|' + off;
      if (!lines.has(key)) lines.set(key, { N, T, off, es: [] });
      const sa = dot(a, T), sb = dot(b, T); lines.get(key).es.push({ lo: Math.min(sa, sb), hi: Math.max(sa, sb), side, id: it.id });
    }
  }
  const out = [];
  for (const ln of lines.values()) {
    const xs = [...new Set(ln.es.flatMap(e => [Math.round(e.lo * 1e3) / 1e3, Math.round(e.hi * 1e3) / 1e3]))].sort((a, b) => a - b); let last = null;
    for (let k = 0; k + 1 < xs.length; k++) {
      const x0 = xs[k], x1 = xs[k + 1], m = (x0 + x1) / 2; if (x1 - x0 < 1e-3) continue;
      const pe = ln.es.find(e => e.side > 0 && e.lo < m && e.hi > m), me = ln.es.find(e => e.side < 0 && e.lo < m && e.hi > m);
      if (!pe && !me) { last = null; continue; }
      const plus = pe ? pe.id : null, minus = me ? me.id : null;
      if (last && Math.abs(last.s1 - x0) < 1e-6 && last.plus === plus && last.minus === minus) { last.s1 = x1; continue; }
      last = { N: ln.N, T: ln.T, off: ln.off, s0: x0, s1: x1, plus, minus }; out.push(last);
    }
  }
  for (const s of out) { const P = t => [s.off * s.N[0] + t * s.T[0], s.off * s.N[1] + t * s.T[1]]; s.A = P(s.s0); s.B = P(s.s1); s.len = s.s1 - s.s0; }
  return out;
}
