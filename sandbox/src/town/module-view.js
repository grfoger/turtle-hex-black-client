// Просмотр рисунка детали: улицы, дворы, дома с комнатами и обстановкой, стены/двери/окна на клетках 1 м, проверки.
import { hexPts } from '../core/hex.js';
import { S, cellAt } from './walls.js';
import { patterns, ROOM } from './paint.js';
import { slotsOf } from './drawings.js';
import { renderDrawing } from './drawing-svg.js';
import { R10 } from './geom.js';

const $ = id => document.getElementById(id), svg = $('svg');
const f2 = v => v.toFixed(3);
const mean = poly => poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]);
let D, reach = null; // D — текущий рисунок (renderDrawing): план, клетки 1 м, рамка; reach — клетки, достижимые от щелчка

const render = () => { D = renderDrawing($('piece').value, { open: $('open').checked, roofs: $('roofs').checked }); };

// клетки 1 м: стены, двери, арки — или достижимость от выбранной клетки
function cellsSvg() {
  if (!$('cells').checked && !reach) return '';
  let s = '';
  for (const c of D.map.cells.values()) {
    const fill = reach ? (reach.has(c.q + ',' + c.r) ? '#ffd54f88' : 'none')
      : c.wall ? '#55555577' : c.door ? '#ff980099' : c.arch ? '#43a04799' : 'none';
    if (fill !== 'none' || $('cells').checked) s += `<polygon points="${hexPts(c.x, c.y, S)}" fill="${fill}" stroke="#0004" stroke-width="0.025"/>`;
  }
  return `<g pointer-events="none">${s}</g>`;
}
// контур детали по плиткам 10 м
const outlineSvg = () => `<g fill="none" stroke="#5c4a33" stroke-width="0.12" opacity="0.35">${D.cs.map(([x, y]) => `<polygon points="${hexPts(x, y, R10)}"/>`).join('')}</g>`;
// места договора: хребтовые — крупные тёмные, остальные — белые; красные — на внешнем краю квартала
const slotsSvg = () => !$('slots').checked ? '' : slotsOf(D.id).map(sl => {
  const col = sl.outer ? '#c62828' : '#185FA5', [x, y] = sl.p.map(f2);
  return sl.spine ? `<circle cx="${x}" cy="${y}" r="1.2" fill="${col}" stroke="#111" stroke-width="0.4"/>` : `<circle cx="${x}" cy="${y}" r="0.8" fill="#fff" stroke="${col}" stroke-width="0.3"/>`;
}).join('');
const labelsSvg = () => !$('labels').checked ? '' : D.plan.buildings.map(h => {
  const [x, y] = mean(h.rooms[0].r.poly).map(f2);
  return `<text x="${x}" y="${y}" font-size="1.1" text-anchor="middle" fill="#222" stroke="#fff" stroke-width="0.25" paint-order="stroke">${h.name}</text>`;
}).join('');

// проверка: каждое помещение достижимо с улицы (от клетки улицы у второй точки первой улицы)
function unreachableRooms() {
  const sp = D.plan.streets[0].pts[1], dist = c => Math.hypot(c.x - sp[0], c.y - sp[1]);
  const start = [...D.map.cells.values()].filter(c => c.pass && D.onStreet(c.x, c.y)).sort((a, b) => dist(a) - dist(b))[0];
  const reg = start ? D.map.region(start) : new Set(), lost = [];
  for (const h of D.plan.buildings) for (const rm of h.rooms) {
    const [q, r] = cellAt(...mean(rm.r.poly));
    if (!reg.has(q + ',' + r)) lost.push('недоступна: ' + h.name + ' / ' + ROOM[rm.type].name);
  }
  return lost;
}

function draw() {
  svg.innerHTML = patterns(D.clip('pc')) + `<g clip-path="url(#pc)">${D.g}</g>` + cellsSvg() + outlineSvg() + slotsSvg() + labelsSvg();
  const lost = unreachableRooms(), rooms = D.plan.buildings.reduce((n, h) => n + h.rooms.length, 0);
  const doors = [...D.map.cells.values()].filter(c => c.door).length;
  $('info').textContent = `домов ${D.plan.buildings.length}, помещений ${rooms}\nокон ${D.windows}, дверей ${doors} клеток\nнедоступных помещений: ${lost.length}\n` +
    [...D.plan.notes, ...lost].slice(0, 8).join('\n');
}

// ---------- управление: колесо — масштаб, перетаскивание — сдвиг, щелчок — достижимость от клетки ----------
let vb = null, drag = null;
const setVB = () => svg.setAttribute('viewBox', vb.map(f2).join(' '));
const fitView = () => { const [x0, y0, x1, y1] = D.box; vb = [x0, y0, x1 - x0, y1 - y0]; setVB(); };
const toMap = ev => { const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
svg.addEventListener('wheel', ev => {
  ev.preventDefault();
  const p = toMap(ev), k = Math.exp(ev.deltaY * 0.0015);
  vb = [p.x + (vb[0] - p.x) * k, p.y + (vb[1] - p.y) * k, vb[2] * k, vb[3] * k]; setVB();
}, { passive: false });
svg.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, y: ev.clientY, vb: [...vb], moved: false }; svg.setPointerCapture(ev.pointerId); });
svg.addEventListener('pointermove', ev => {
  if (!drag) return;
  const r = svg.getBoundingClientRect(), dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  if (drag.moved) { vb[0] = drag.vb[0] - dx / r.width * vb[2]; vb[1] = drag.vb[1] - dy / r.height * vb[3]; setVB(); }
});
svg.addEventListener('pointerup', ev => {
  if (drag && !drag.moved) {
    const p = toMap(ev), [q, r] = cellAt(p.x, p.y), c = D.map.cells.get(q + ',' + r);
    reach = c && !reach ? D.map.region(c) : null;
    draw();
  }
  drag = null;
});
for (const id of ['cells', 'slots', 'labels']) $(id).addEventListener('change', draw);
$('roofs').addEventListener('change', () => { render(); draw(); });
for (const id of ['open', 'piece']) $(id).addEventListener('change', () => { render(); reach = null; draw(); fitView(); });
render(); draw(); fitView();
