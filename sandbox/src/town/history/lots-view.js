// Просмотр: квартал, разрезанный на участки вдоль улиц, и застройка по правилам стиля.
import { DIRS, hexPts } from '../../core/hex.js';
import { setSeed } from '../../core/random.js';
import { town } from '../town.js';
import { S } from '../walls.js';
import { STYLES, buildLots } from './lots.js';
import { QR } from '../geom.js';

const $ = id => document.getElementById(id), svg = $('svg');
const f = v => v.toFixed(2);
let vb = [-62, -54, 124, 108], X = null;
$('style').innerHTML = Object.entries(STYLES).map(([k, s]) => `<option value="${k}">${s.name}</option>`).join('');

function load() {
  setSeed(+$('seed').value || 1); town.R = 4;
  const t0 = performance.now(); X = buildLots(+$('q').value, +$('r').value, $('style').value); X.ms = performance.now() - t0;
  const st = X.style;
  $('styleInfo').textContent = `${st.name}: ${st.note}\nулицы ${st.streetW['=']}/${st.streetW['.']}/${st.streetW[',']} м\nучастки по фасаду ${st.lots.map(([r]) => r.join('–')).join(', ')} м, глубже ${st.maxDepth} м — ${st.interiorName}\nдом: отступ ${st.house.setback.join('–')} м, разрыв ${st.house.gap.join('–')} м, глубина ${st.house.depth.join('–')} м; во дворе — ${st.back.name}`;
  draw();
}
function draw() {
  const C = X.plan.center, L = p => [p[0] - C[0], p[1] - C[1]], P2 = p => { const q = L(p); return f(q[0]) + ',' + f(q[1]); }, st = X.style;
  svg.setAttribute('viewBox', vb.map(f).join(' '));
  let s = `<polygon points="${hexPts(0, 0, QR)}" fill="${st.interior}"/>`;
  // клетки: улицы, площадь, участки (чередование двух тонов), глубина квартала
  const groups = {};
  for (const c of X.cells.values()) {
    const col = c.kind === 'street' ? st.street : c.kind === 'plaza' ? '#e6d7b0' : c.kind === 'interior' ? st.interior : c.kind === 'lot' ? ($('showLots').checked ? st.lotColor[c.lot % 2] : st.lotColor[0]) : '#ddd';
    (groups[col] = groups[col] || []).push(c);
  }
  for (const [col, list] of Object.entries(groups)) s += `<path d="${list.map(c => { const [x, y] = L([c.x, c.y]); return 'M' + hexPts(x, y, S * 1.02).split(' ').join('L') + 'Z'; }).join('')}" fill="${col}"/>`;
  // границы участков — рёбра клеток между разными участками
  if ($('bounds').checked) { let d = '';
    for (const c of X.cells.values()) { if (c.kind !== 'lot') continue; const [x, y] = L([c.x, c.y]);
      DIRS.forEach(([a, b], j) => { if (j > 2) return; const n = X.cells.get((c.q + a) + ',' + (c.r + b)); if (!n || n.kind !== 'lot' || n.lot === c.lot) return;
        const [nx, ny] = L([n.x, n.y]), g = Math.atan2(ny - y, nx - x); d += `M${f(x + S * Math.cos(g - Math.PI / 6))},${f(y + S * Math.sin(g - Math.PI / 6))}L${f(x + S * Math.cos(g + Math.PI / 6))},${f(y + S * Math.sin(g + Math.PI / 6))}`; }); }
    s += `<path d="${d}" stroke="#6d5f47" stroke-width="0.18" stroke-opacity="0.7" fill="none"/>`; }
  // дома и постройки
  for (const b of X.buildings) {
    s += `<polygon points="${b.poly.map(P2).join(' ')}" fill="${b.color}" stroke="#3e3328" stroke-width="${b.kind === 'house' ? 0.45 : 0.3}"/>`;
    if (b.doors.length) { const [p0, p1, p2, p3] = b.poly, front = b.doors[0].wall === 0 ? [p0, p1] : [p2, p3], t = b.doors[0].at, dp = [front[0][0] + (front[1][0] - front[0][0]) * t, front[0][1] + (front[1][1] - front[0][1]) * t];
      s += `<circle cx="${f(L(dp)[0])}" cy="${f(L(dp)[1])}" r="0.55" fill="#7a5230" stroke="#fff" stroke-width="0.12"/>`; }
  }
  s += `<polygon points="${hexPts(0, 0, QR)}" fill="none" stroke="#0007" stroke-width="0.4" stroke-dasharray="2 1.5"/>`;
  svg.innerHTML = s;
  const houses = X.buildings.filter(b => b.kind === 'house').length, ws = X.lots.map(l => l.u1 - l.u0);
  const area = X.buildings.reduce((a, b) => { const [p0, p1, , p3] = b.poly; return a + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * Math.hypot(p3[0] - p0[0], p3[1] - p0[1]); }, 0);
  $('info').textContent = `схема улиц: ${X.plan.scheme.name}\nучастков ${X.lots.length} (фасад ${Math.min(...ws).toFixed(0)}–${Math.max(...ws).toFixed(0)} м)\nдомов ${houses} (на ${Math.round(houses / X.lots.length * 100)}% участков), построек во дворах ${X.buildings.length - houses}\nзастроено ${Math.round(area)} м² из ~8660 (${Math.round(area / 86.6)}%)\n${X.ms.toFixed(0)} мс`;
}
const toMap = ev => { const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
svg.addEventListener('wheel', ev => { ev.preventDefault(); const p = toMap(ev), k = Math.min(1.4, Math.max(0.1, vb[2] * Math.exp(ev.deltaY * 0.0015) / 124)) * 124 / vb[2];
  vb = [p.x + (vb[0] - p.x) * k, p.y + (vb[1] - p.y) * k, vb[2] * k, vb[3] * k]; draw(); }, { passive: false });
let drag = null;
svg.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, y: ev.clientY, vb: [...vb] }; });
svg.addEventListener('pointermove', ev => { if (!drag) return; const r = svg.getBoundingClientRect(); vb[0] = drag.vb[0] - (ev.clientX - drag.x) / r.width * vb[2]; vb[1] = drag.vb[1] - (ev.clientY - drag.y) / r.height * vb[3]; svg.setAttribute('viewBox', vb.map(f).join(' ')); });
window.addEventListener('pointerup', () => { drag = null; });
const NEXT = [[2, -1], [0, 4], [-2, 1], [1, 2], [-3, 0], [3, -3], [0, -2], [-1, -2]];
$('next').addEventListener('click', () => { const i = NEXT.findIndex(([a, b]) => a === +$('q').value && b === +$('r').value), [q, r] = NEXT[(i + 1) % NEXT.length]; $('q').value = q; $('r').value = r; load(); });
for (const id of ['style', 'seed', 'q', 'r']) $(id).addEventListener('change', load);
for (const id of ['showLots', 'bounds']) $(id).addEventListener('change', draw);
load();
