// Геометрия города в метрах: квартал 100 м, плитки 10 м, многоугольники. Чистые функции, общие для всех чертежей.
import { toPx } from '../core/hex.js';

export const QR = 100 / Math.sqrt(3);                                   // радиус квартала (центры кварталов через 100 м)
export const R10 = 10 / Math.sqrt(3);                                   // радиус плитки 10 м
export const NB = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];    // сосед плитки через ребро k (нормаль 60k+30°)
export const tileCenter = (q, r) => toPx(q, r, R10);
// середина ребра k плитки (q, r)
export const edgeMid = (q, r, k) => { const c = tileCenter(q, r), a = Math.PI / 3 * k + Math.PI / 6; return [c[0] + 5 * Math.cos(a), c[1] + 5 * Math.sin(a)]; };

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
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
