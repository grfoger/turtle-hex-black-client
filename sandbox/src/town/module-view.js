// Просмотр рисунка детали: улицы, дворы, дома с комнатами и обстановкой, стены/двери/окна на клетках 1 м, проверки.
import { hexPts } from '../core/hex.js';
import { rngFrom, strHash } from '../core/random.js';
import { S, buildMap, cellAt } from './walls.js';
import { inPoly } from './quarter.js';
import { patterns, cobbles, dSeg, barrel, crate, furnish } from './paint.js';
import { ROOM } from './flower.js';
import { R10, tileCenter } from './tiles.js';
import { PIECES, PLANS, inPiece, slotsOf } from './drawings.js';

const $ = id => document.getElementById(id), svg = $('svg');
const f2 = v => v.toFixed(3), P2 = p => f2(p[0]) + ',' + f2(p[1]), pts = poly => poly.map(P2).join(' ');
const PID = { block: 'T', wing: 'L', block2: 'T', wing2: 'L' };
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
  walls = plan.buildings.flatMap(houseWalls);
  map = buildMap(walls, box, $('open').checked, (x, y) => inPiece(id, x, y));
  reach = null; draw();
}
const inAnyRoom = p => plan.buildings.some(h => h.rooms.some(rm => inPoly(p, rm.r.poly)));

function draw() {
  const id = PID[$('piece').value], cs = PIECES[id].cells.map(([q, r]) => tileCenter(q, r)), [x0, y0, x1, y1] = box;
  let s = patterns(`<clipPath id="pc">${cs.map(([x, y]) => `<polygon points="${hexPts(x, y, R10 + 0.02)}"/>`).join('')}</clipPath>`);
  let g = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="#a7b27a"/>`;
  // огороды и трава — пятнами по свободной земле
  const rng = rngFrom(strHash('garden'), 7);
  for (let i = 0; i < 260; i++) { const x = x0 + rng() * (x1 - x0), y = y0 + rng() * (y1 - y0); g += `<ellipse cx="${f2(x)}" cy="${f2(y)}" rx="${f2(0.6 + rng() * 1.4)}" ry="${f2(0.4 + rng())}" fill="${rng() < 0.5 ? '#97a86a' : '#b6bd88'}" opacity="0.7"/>`; }
  // дворы
  for (const c of plan.courts) g += `<polygon points="${pts(c.poly)}" fill="url(#yard)"/>`;
  // улицы и площади: подложка + брусчатка
  const onStreet = (x, y) => plan.streets.some(st => st.pts.some((p, i) => i && dSeg([x, y], st.pts[i - 1], p) <= st.w / 2)) || plan.squares.some(q => inPoly([x, y], q.poly));
  for (const st of plan.streets) g += `<path d="M${st.pts.map(P2).join('L')}" stroke="#8f8573" stroke-width="${st.w + 0.5}" stroke-linejoin="round" stroke-linecap="butt" fill="none"/>`;
  for (const q of plan.squares) g += `<polygon points="${pts(q.poly)}" fill="#8f8573" stroke="#8f8573" stroke-width="0.5"/>`;
  g += cobbles((x, y) => inPiece(id, x, y) && onStreet(x, y), 'main', box);
  // полы комнат
  for (const h of plan.buildings) for (const rm of h.rooms) g += `<polygon points="${pts(rm.r.poly)}" fill="url(#${ROOM[rm.type].floor}${rm.r.k})"/>`;
  // обстановка: система комнаты — x вдоль фасада, y вглубь от фасада
  let fur = '';
  for (const h of plan.buildings) for (const rm of h.rooms) { const { f, u, v } = rm.r, front0 = rm.front !== 'v1';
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
      if (inAnyRoom(A) === inAnyRoom(B) || nearEdge(inAnyRoom(A) ? B : A)) continue; last = q; windows++;
      const a = Pq(q - 0.4), b = Pq(q + 0.4); wins += `<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#e8eef2" stroke-width="0.36"/><line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#7fb3d8" stroke-width="0.16"/>`; } }
  }
  const cornerSq = [...corners].map(c => { const [x, y] = c.split(',').map(Number); return `<rect x="${f2(x - 0.25)}" y="${f2(y - 0.25)}" width="0.5" height="0.5" fill="#3e3328"/>`; }).join('');
  g += `<g filter="url(#wsh)" opacity="0.5" transform="translate(0.22,0.28)"><path d="${wd}" stroke="#000" stroke-width="0.5" fill="none"/></g>`;
  g += `<path d="${wd}" stroke="#3e3328" stroke-width="0.5" fill="none"/>${cornerSq}<path d="${wd}" stroke="#8b7b66" stroke-width="0.3" stroke-dasharray="0.5 0.07" fill="none"/>` + wins + drs;
  // крыши — отдельный слой
  if ($('roofs').checked) for (const h of plan.buildings) { const [c1, c2] = [['#d9775a', '#b0533c'], ['#8e97a6', '#6a7382'], ['#c08a57', '#946638']][h.name.length % 3];
    for (const rm of h.rooms) { const { f, u, v } = rm.r, W = (u[1] - u[0]) * f.du, D = (v[1] - v[0]) * f.dv, O = f.P(u[0], v[0]), ridgeU = W >= D;
      const inner = ridgeU ? `<rect width="${f2(W)}" height="${f2(D / 2)}" fill="${c1}"/><rect y="${f2(D / 2)}" width="${f2(W)}" height="${f2(D / 2)}" fill="${c2}"/>` : `<rect width="${f2(W / 2)}" height="${f2(D)}" fill="${c1}"/><rect x="${f2(W / 2)}" width="${f2(W / 2)}" height="${f2(D)}" fill="${c2}"/>`;
      g += `<g filter="url(#sh)" transform="matrix(${f2(f.eu[0] * f.du / f.du)},${f2(f.eu[1])},${f2(f.ev[0])},${f2(f.ev[1])},${f2(O[0])},${f2(O[1])})">${inner}<rect width="${f2(W)}" height="${f2(D)}" fill="none" stroke="#3a2a1c" stroke-width="0.12"/></g>`; } }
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
  if ($('labels').checked) for (const h of plan.buildings) { const c = h.rooms[0].r.poly.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]);
    s += `<text x="${f2(c[0])}" y="${f2(c[1])}" font-size="1.1" text-anchor="middle" fill="#222" stroke="#fff" stroke-width="0.25" paint-order="stroke">${h.name}</text>`; }
  svg.innerHTML = s;
  // проверки: каждая комната достижима с улицы
  const sp = plan.streets[0].pts[1], start = [...map.cells.values()].filter(c => c.pass && onStreet(c.x, c.y)).sort((a, b) => Math.hypot(a.x - sp[0], a.y - sp[1]) - Math.hypot(b.x - sp[0], b.y - sp[1]))[0], reg = start ? map.region(start) : new Set();
  let lost = 0, nrooms = 0; for (const h of plan.buildings) for (const rm of h.rooms) { nrooms++; const c = rm.r.poly.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]), [q, r] = cellAt(...c);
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
