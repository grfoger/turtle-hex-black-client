// Геометрия города в метрах: квартал 100 м, плитки 10 м, многоугольники. Чистые функции, общие для всех чертежей.
import { toPx } from '../core/hex.js';

export const QR = 100 / Math.sqrt(3);                                   // радиус квартала (центры кварталов через 100 м)
export const R10 = 10 / Math.sqrt(3);                                   // радиус плитки 10 м
export const NB = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];    // сосед плитки через ребро k (нормаль 60k+30°)
export const tileCenter = (q, r) => toPx(q, r, R10);
// середина ребра k плитки (q, r)
export const edgeMid = (q, r, k) => { const c = tileCenter(q, r), a = Math.PI / 3 * k + Math.PI / 6; return [c[0] + 5 * Math.cos(a), c[1] + 5 * Math.sin(a)]; };
// 4 детали квартала (parcity) при повороте 60°·rk и зеркале m: [деталь, матрица SVG [a, b, c, d, e, f]] от центра квартала.
// T, B — верхний и нижний блоки (B — это T на 50 м ниже), L, R — крылья (R — зеркало L).
export function quarterPieces(rk, m) {
  const th = rk * Math.PI / 3, sx = m ? -1 : 1, a = sx * Math.cos(th), b = Math.sin(th), c = -sx * Math.sin(th), d = Math.cos(th);
  return [['T', [a, b, c, d, 0, 0]], ['B', [a, b, c, d, c * 50, d * 50]], ['L', [a, b, c, d, 0, 0]], ['R', [-a, -b, c, d, 0, 0]]];
}

// ---- векторы ----
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mul = (a, k) => [a[0] * k, a[1] * k];
export const len = a => Math.hypot(a[0], a[1]);
export const unit = a => mul(a, 1 / (len(a) || 1));
export const perp = a => [-a[1], a[0]];

// ---- многоугольники ----
// площадь со знаком (формула Гаусса; знак — направление обхода)
export const area = poly => poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
export const centroid = poly => {
  const A = area(poly);
  if (Math.abs(A) < 1e-9) return mul(poly.reduce(add, [0, 0]), 1 / poly.length);
  let x = 0, y = 0;
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], c = p[0] * q[1] - q[0] * p[1]; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; });
  return [x / (6 * A), y / (6 * A)];
};
// часть многоугольника, где p·n ≥ c (отсечение полуплоскостью)
export function clip(poly, n, c) {
  const out = [], v = p => dot(p, n) - c;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], va = v(a), vb = v(b);
    if (va >= -1e-9) out.push(a);
    if ((va >= -1e-9) !== (vb >= -1e-9)) { const t = va / (va - vb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out.filter((p, i) => out.length < 2 || len(sub(p, out[(i + 1) % out.length])) > 1e-7);
}
// выпуклые многоугольники пересекаются (касание не считается): ищем разделяющую ось среди нормалей рёбер
export function overlap(P, Q) {
  for (const poly of [P, Q]) for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length], n = [y1 - y2, x2 - x1], e = 0.02 * Math.hypot(...n);
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const p of P) { const t = dot(p, n); a = Math.min(a, t); b = Math.max(b, t); }
    for (const p of Q) { const t = dot(p, n); c = Math.min(c, t); d = Math.max(d, t); }
    if (b <= c + e || d <= a + e) return false;
  }
  return true;
}
// точка внутри выпуклого многоугольника (или на границе): со всеми рёбрами по одну сторону
export function inPoly(p, poly) {
  let sgn = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], c = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    if (Math.abs(c) < 1e-9) continue;
    const s = Math.sign(c);
    if (sgn && s !== sgn) return false;
    sgn = s;
  }
  return true;
}
// расстояние от точки p до отрезка ab
export const dSeg = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
