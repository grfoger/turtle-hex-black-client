// Просмотр рисунка детали: улицы, дворы, дома с комнатами и обстановкой, стены/двери/окна на клетках 1 м, проверки.
import { hexPts } from '../core/hex.js';
import { rngFrom, strHash } from '../core/random.js';
import { S, buildMap, cellAt } from './walls.js';
import { inPoly } from './quarter.js';
import { patterns, cobbles, dSeg, barrel, crate, furnish } from './paint.js';
import { ROOM } from './flower.js';
import { R10, tileCenter } from './tiles.js';
import { PIECES, PLANS, inPiece, slotsOf } from './drawings.js';
import { renderDrawing } from './drawing-svg.js';

const $ = id => document.getElementById(id), svg = $('svg');
const f2 = v => v.toFixed(3), P2 = p => f2(p[0]) + ',' + f2(p[1]), pts = poly => poly.map(P2).join(' ');
const PID = { block: 'T', wing: 'L', block2: 'T', wing2: 'L', block3: 'T', wing3: 'L' };
let plan, map, walls, reach = null, box;

// стены дома: рёбра комнат без повторов; дверь ставится на все стены, через которые проходит её точка
function houseWalls(h) {
  const segs = [], key = (a, b) => [P2(a), P2(b)].sort().join('|');
  const seen = new Set();
  for (const rm of h.rooms) rm.r.poly.forEach((a, i, arr) => { const b = arr[(i + 1) % arr.length], k = key(a, b); if (!seen.has(k)) { seen.add(k); segs.push({ A: a, B: b, doors: [] }); } });
  for (const d of h.doors) for (const s of segs) if (dSeg(d.p, s.A, s.B) < 0.05) s.doors.push({ p: d.p, len: d.len || 1, arch: !!d.arch });
  return segs.map(s => ({ line: [s.A, s.B], doors: s.doors, house: h }));
}
function load() {
  plan = PLANS[$('piece').value](); const id = PID[$('piece').value];
  const cs = PIECES[id].cells.map(([q, r]) => tileCenter(q, r));
  box = [Math.min(...cs.map(c => c[0])) - R10 - 1, Math.min(...cs.map(c => c[1])) - R10 - 1, Math.max(...cs.map(c => c[0])) + R10 + 1, Math.max(...cs.map(c => c[1])) + R10 + 1];
  walls = plan.walls || plan.buildings.flatMap(houseWalls);
  map = buildMap(walls, box, $('open').checked, (x, y) => inPiece(id, x, y));
  reach = null; draw();
}
const inAnyRoom = p => plan.buildings.some(h => h.rooms.some(rm => (rm.polys || [rm.r.poly]).some(q => inPoly(p, q))));

function draw() {
  const id = PID[$('piece').value], cs = PIECES[id].cells.map(([q, r]) => tileCenter(q, r)), [x0, y0, x1, y1] = box;
  let s = patterns(`<clipPath id="pc">${cs.map(([x, y]) => `<polygon points="${hexPts(x, y, R10 + 0.02)}"/>`).join('')}</clipPath>`);
  const D = renderDrawing($('piece').value, { open: $('open').checked, roofs: $('roofs').checked }), g = D.g, windows = D.windows, onStreet = D.onStreet;
  s += `<g clip-path="url(#pc)">${g}</g>`;
  // клетки 1 м / достижимость
  if ($('cells').checked || reach) { let c = '';
    for (const cl of map.cells.values()) { const fill = reach ? (reach.has(cl.q + ',' + cl.r) ? '#ffd54f88' : 'none') : cl.wall ? '#55555577' : cl.door ? '#ff980099' : cl.arch ? '#43a04799' : 'none';
      if (fill !== 'none' || $('cells').checked) c += `<polygon points="${hexPts(cl.x, cl.y, S)}" fill="${fill}" stroke="#0004" stroke-width="0.025"/>`; }
    s += `<g pointer-events="none">${c}</g>`; }
  // контур детали и сетка 10 м
  s += `<g fill="none" stroke="#5c4a33" stroke-width="0.12" opacity="0.35">${cs.map(([x, y]) => `<polygon points="${hexPts(x, y, R10)}"/>`).join('')}</g>`;
  if ($('slots').checked) for (const sl of slotsOf(id)) { const col = sl.outer ? '#c62828' : '#185FA5';
    s += sl.spine ? `<circle cx="${f2(sl.p[0])}" cy="${f2(sl.p[1])}" r="1.2" fill="${col}" stroke="#111" stroke-width="0.4"/>` : `<circle cx="${f2(sl.p[0])}" cy="${f2(sl.p[1])}" r="0.8" fill="#fff" stroke="${col}" stroke-width="0.3"/>`; }
  if ($('labels').checked) for (const h of plan.buildings) { const c = h.rooms[0].r.poly.reduce((a, p, _, A) => [a[0] + p[0] / A.length, a[1] + p[1] / A.length], [0, 0]);
    s += `<text x="${f2(c[0])}" y="${f2(c[1])}" font-size="1.1" text-anchor="middle" fill="#222" stroke="#fff" stroke-width="0.25" paint-order="stroke">${h.name}</text>`; }
  svg.innerHTML = s;
  // проверки: каждая комната достижима с улицы
  const sp = plan.streets[0].pts[1], start = [...map.cells.values()].filter(c => c.pass && onStreet(c.x, c.y)).sort((a, b) => Math.hypot(a.x - sp[0], a.y - sp[1]) - Math.hypot(b.x - sp[0], b.y - sp[1]))[0], reg = start ? map.region(start) : new Set();
  let lost = 0, nrooms = 0; for (const h of plan.buildings) for (const rm of h.rooms) { nrooms++; const c = rm.r.poly.reduce((a, p, _, A) => [a[0] + p[0] / A.length, a[1] + p[1] / A.length], [0, 0]), [q, r] = cellAt(...c);
    if (!reg.has(q + ',' + r)) { lost++; plan.notes.push('недоступна: ' + h.name + ' / ' + ROOM[rm.type].name); } }
  const cells = [...map.cells.values()];
  $('info').textContent = `домов ${plan.buildings.length}, помещений ${nrooms}\nокон ${windows}, дверей ${cells.filter(c => c.door).length} клеток\nнедоступных помещений: ${lost}\n` + plan.notes.slice(0, 8).join('\n');
}

// ---------- управление ----------
let vb = null;
const setVB = () => svg.setAttribute('viewBox', vb.map(f2).join(' '));
const toMap = ev => { const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
svg.addEventListener('wheel', ev => { ev.preventDefault(); const p = toMap(ev), k = Math.exp(ev.deltaY * 0.0015); vb = [p.x + (vb[0] - p.x) * k, p.y + (vb[1] - p.y) * k, vb[2] * k, vb[3] * k]; setVB(); }, { passive: false });
let drag = null;
svg.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, y: ev.clientY, vb: [...vb], moved: false }; svg.setPointerCapture(ev.pointerId); });
svg.addEventListener('pointermove', ev => { if (!drag) return; const r = svg.getBoundingClientRect(), dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true; if (drag.moved) { vb[0] = drag.vb[0] - dx / r.width * vb[2]; vb[1] = drag.vb[1] - dy / r.height * vb[3]; setVB(); } });
svg.addEventListener('pointerup', ev => { if (drag && !drag.moved) { const p = toMap(ev), [q, r] = cellAt(p.x, p.y), c = map.cells.get(q + ',' + r); reach = c && !reach ? map.region(c) : null; draw(); } drag = null; });
for (const id of ['cells', 'slots', 'roofs', 'labels']) $(id).addEventListener('change', draw);
for (const id of ['open', 'piece']) $(id).addEventListener('change', () => { load(); vb = [box[0], box[1], box[2] - box[0], box[3] - box[1]]; setVB(); });
load(); vb = [box[0], box[1], box[2] - box[0], box[3] - box[1]]; setVB();
