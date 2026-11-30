// Отрисовка модуля-цветка в стиле «настольная игра», без крыш (крыши — отдельный слой).
// Стены, двери и окна берутся из walls.js: всё стоит на клетках 1 м.
import { DIRS, hexPts } from '../core/hex.js';
import { rngFrom, strHash } from '../core/random.js';
import { S, buildMap, cellAt, frame } from './walls.js';
import { inPoly } from './quarter.js';
import { patterns, cobbles, dSeg, barrel, crate, furnish } from './paint.js';
import { CELLS10, R10, EDGES, BAND, ROOM, VARIANTS, inFlower, buildFlowerPlan } from './flower.js';

const $ = id => document.getElementById(id), svg = $('svg');
const f2 = v => v.toFixed(3), P2 = p => f2(p[0]) + ',' + f2(p[1]), pts = poly => poly.map(P2).join(' ');
let plan, map, reach = null;

// ---------- сборка ----------
function load() {
  plan = buildFlowerPlan(+$('seed').value || 1, $('variant').value);
  map = buildMap([...plan.buildings, ...plan.fences], [-16, -16, 16, 16], $('open').checked, inFlower);
  reach = null; draw();
}
function draw() {
  let s = patterns(`<clipPath id="fl">${CELLS10.map(([x, y]) => `<polygon points="${hexPts(x, y, R10 + 0.02)}"/>`).join('')}</clipPath>`);
  s += `<rect x="-17" y="-17" width="34" height="34" fill="#dcd6c8"/>`;
  let g = `<rect x="-17" y="-17" width="34" height="34" fill="url(#yard)"/>`;
  // пятна травы и клумбы в нейтральной полосе (дворы)
  const rng = rngFrom(strHash('grass'), plan.seed);
  for (let i = 0; i < 18; i++) { const e = EDGES[Math.floor(rng() * EDGES.length)], t = rng(), p = [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t], c = [p[0] * 0.92, p[1] * 0.92];
    g += `<ellipse cx="${f2(c[0])}" cy="${f2(c[1])}" rx="${f2(0.8 + rng())}" ry="${f2(0.5 + rng() * 0.6)}" fill="#8fae62" opacity="0.85"/>`; }
  // улицы: подложка + камни
  const isMain = (x, y) => Math.abs(x) <= 2, isHalf = (x, y) => plan.half.some(e => dSeg([x, y], e.a, e.b) <= 2);
  g += `<rect x="-2" y="-17" width="4" height="34" fill="#8f8573"/>`;
  g += `<path d="${plan.half.map(e => `M${P2(e.a)}L${P2(e.b)}`).join('')}" stroke="#8f8573" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" fill="none"/>`;
  g += cobbles((x, y) => inFlower(x, y) && (isMain(x, y) || isHalf(x, y)), 'main');
  g += `<line x1="0" y1="-17" x2="0" y2="17" stroke="#6f6656" stroke-width="0.12" stroke-dasharray="0.4 0.15" opacity="0.7"/>`;
  // дома: полы комнат
  for (const b of plan.buildings) for (const rm of b.rooms) {
    const P = (u, v) => b.f.P(u, v), poly = [P(b.u[0], rm.v[0]), P(b.u[1], rm.v[0]), P(b.u[1], rm.v[1]), P(b.u[0], rm.v[1])];
    g += `<polygon points="${pts(poly)}" fill="url(#${ROOM[rm.type].floor}${b.k})"/>`;
  }
  // обстановка
  let fur = '';
  for (const b of plan.buildings) for (const rm of b.rooms) {
    const f = b.f, s1 = b.side, vS = s1 > 0 ? rm.v[0] : rm.v[1], O = f.P(b.u[0], vS), ex = f.eu, ey = [f.ev[0] * s1, f.ev[1] * s1];
    const W = (b.u[1] - b.u[0]) * f.du, D = Math.abs(rm.v[1] - rm.v[0]) * f.dv, rr = rngFrom(strHash('fur'), b.u[0], rm.v[0]);
    fur += `<g transform="matrix(${f2(ex[0])},${f2(ex[1])},${f2(ey[0])},${f2(ey[1])},${f2(O[0])},${f2(O[1])})">${furnish(rm.type, W, D, rr)}</g>`;
  }
  g += `<g filter="url(#sh)">${fur}</g>`;
  // двор: колодец, бочки, поленница — в свободных местах
  const free = (x, y, r) => inFlower(x, y) && Math.abs(x) > 2 + r && !plan.half.some(e => dSeg([x, y], e.a, e.b) < 2 + r) && !plan.buildings.some(b => inPoly([x, y], b.poly) || b.poly.some((q, i, a) => dSeg([x, y], q, a[(i + 1) % a.length]) < r)) && EDGES.every(e => dSeg([x, y], e.a, e.b) > r + 0.3);
  let well = null; for (let y = -6; y <= 9 && !well; y += 0.5) for (const x of [7, 8.5, 6, 10, -7, -8.5, -6, -10]) if (free(x, y, 1.6)) { well = [x, y]; break; }
  if (well) g += `<g filter="url(#sh)"><circle cx="8.4" cy="7.2" r="0.85" fill="#8a8a85" stroke="#55554f" stroke-width="0.12"/><circle cx="8.4" cy="7.2" r="0.52" fill="#3f78ad"/><circle cx="8.25" cy="7.05" r="0.12" fill="#9cc6ea"/>${barrel(10.3, 6.6)}${barrel(10.9, 7.2, 0.28)}${crate(6.4, 8.1)}</g>`.replace(/8.4/g, f2(well[0])).replace(/7.2/g, f2(well[1])).replace(/10.3/g, f2(well[0] + 1.6)).replace(/6.6/g, f2(well[1] - 0.5)).replace(/10.9/g, f2(well[0] + 1.6)).replace(/6.4/g, f2(well[0] - 1.9)).replace(/8.1/g, f2(well[1] + 0.6)).replace(/8.25/g, f2(well[0] - 0.15)).replace(/7.05/g, f2(well[1] - 0.15));
  // стены: тень, кладка, проёмы
  let wd = '', corners = new Set(), windows = '', doorsSvg = '';
  for (const w of map.walls) {
    let t = 0; const segs = [], P = q => [w.A[0] + w.dir[0] * q, w.A[1] + w.dir[1] * q];
    for (const [a, b] of [...w.doors].sort((p, q) => p[0] - q[0])) { segs.push([t, a]); t = b; } segs.push([t, w.len]);
    for (const [a, b] of segs) if (b > a) wd += `M${P2(P(a))}L${P2(P(b))}`;
    corners.add(P2(w.A)); corners.add(P2(w.B));
    // двери: створка внутрь дома и дуга
    for (const [a, b, isArch] of w.doors) { if (isArch) continue; const h = P(a), e = P(b), n = w.n, L = b - a, tip = [h[0] + n[0] * L, h[1] + n[1] * L];
      doorsSvg += `<line x1="${f2(h[0])}" y1="${f2(h[1])}" x2="${f2(tip[0])}" y2="${f2(tip[1])}" stroke="#6e4520" stroke-width="0.12" stroke-linecap="round"/><path d="M${P2(tip)}A${f2(L)},${f2(L)} 0 0 ${w.n[0] * w.dir[1] - w.n[1] * w.dir[0] > 0 ? 0 : 1} ${P2(e)}" fill="none" stroke="#6e4520" stroke-width="0.04" stroke-dasharray="0.15 0.1"/>`; }
    // окна: в проходах клеток наружных стен, не у дверей и углов
    if (!w.inner && w.pass) { let last = -9; for (const q of w.pass) { if (q < 0.9 || q > w.len - 0.9 || w.doors.some(([a, b]) => q > a - 0.9 && q < b + 0.9) || q - last < 1.6) continue; last = q;
      const a = P(q - 0.4), b = P(q + 0.4); windows += `<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#e8eef2" stroke-width="0.36"/><line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#7fb3d8" stroke-width="0.16"/>`; } }
  }
  const cornerSq = [...corners].map(c => { const [x, y] = c.split(',').map(Number); return `<rect x="${f2(x - 0.25)}" y="${f2(y - 0.25)}" width="0.5" height="0.5" fill="#3e3328"/>`; }).join('');
  g += `<g filter="url(#wsh)" opacity="0.5" transform="translate(0.22,0.28)"><path d="${wd}" stroke="#000" stroke-width="0.5" fill="none"/></g>`;
  g += `<path d="${wd}" stroke="#3e3328" stroke-width="0.5" fill="none"/>${cornerSq}<path d="${wd}" stroke="#8b7b66" stroke-width="0.3" stroke-dasharray="0.5 0.07" fill="none"/>`;
  g += windows + doorsSvg;
  // крыши (отдельный слой)
  if ($('roofs').checked) for (const b of plan.buildings) {
    const f = b.f, W = (b.u[1] - b.u[0]) * f.du, D = (b.v[1] - b.v[0]) * f.dv, O = f.P(b.u[0], b.v[0]);
    const [c1, c2] = [['#d9775a', '#b0533c'], ['#8e97a6', '#6a7382'], ['#c08a57', '#946638']][Math.abs(b.u[0]) % 3];
    const ridgeU = W >= D, m = ridgeU ? D / 2 : W / 2;
    const inner = ridgeU ? `<rect width="${f2(W)}" height="${f2(D / 2)}" fill="${c1}"/><rect y="${f2(D / 2)}" width="${f2(W)}" height="${f2(D / 2)}" fill="${c2}"/><line x1="0" y1="${f2(m)}" x2="${f2(W)}" y2="${f2(m)}" stroke="#3a2a1c" stroke-width="0.12"/>` : `<rect width="${f2(W / 2)}" height="${f2(D)}" fill="${c1}"/><rect x="${f2(W / 2)}" width="${f2(W / 2)}" height="${f2(D)}" fill="${c2}"/><line x1="${f2(m)}" y1="0" x2="${f2(m)}" y2="${f2(D)}" stroke="#3a2a1c" stroke-width="0.12"/>`;
    g += `<g filter="url(#sh)" transform="matrix(${f2(f.eu[0])},${f2(f.eu[1])},${f2(f.ev[0])},${f2(f.ev[1])},${f2(O[0])},${f2(O[1])})">${inner}<rect width="${f2(W)}" height="${f2(D)}" fill="none" stroke="#3a2a1c" stroke-width="0.12"/></g>`;
  }
  s += `<g clip-path="url(#fl)">${g}</g>`;
  // наложения: клетки 1 м, договор границы, достижимость
  if ($('cells').checked || reach) {
    let c = '';
    for (const cl of map.cells.values()) { const fill = reach ? (reach.has(cl.q + ',' + cl.r) ? '#ffd54f88' : 'none') : cl.wall ? '#55555577' : cl.door ? '#ff980099' : cl.arch ? '#43a04799' : 'none';
      c += `<polygon points="${hexPts(cl.x, cl.y, S)}" fill="${fill}" stroke="#0004" stroke-width="0.025"/>`; }
    s += `<g clip-path="url(#fl)" pointer-events="none">${c}</g>`;
  }
  if ($('contract').checked) {
    s += `<g clip-path="url(#fl)" pointer-events="none"><path d="${EDGES.map(e => `M${P2(e.a)}L${P2(e.b)}`).join('')}" stroke="#fff" stroke-opacity="0.55" stroke-width="${BAND * 2}" stroke-linecap="round" fill="none"/></g>`;
    s += plan.exits.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="0.7" fill="#e53935"/>`).join('') + `<path d="${plan.half.map(e => `M${P2(e.a)}L${P2(e.b)}`).join('')}" stroke="#378add" stroke-width="0.4" fill="none"/>` + `<path d="${EDGES.filter(e => e.code === 'wall').map(e => `M${P2(e.a)}L${P2(e.b)}`).join('')}" stroke="#9b59b6" stroke-width="1.3" stroke-opacity="0.6" fill="none"/>`;
  }
  s += `<path d="${EDGES.filter(e => e.code !== 'wall').map(e => `M${P2(e.a)}L${P2(e.b)}`).join('')}" stroke="#5c4a33" stroke-width="0.25" fill="none" stroke-linecap="round"/>`;
  const party = EDGES.filter(e => e.code === 'wall').map(e => `M${P2(e.a)}L${P2(e.b)}`).join('');
  s += `<g filter="url(#wsh)" opacity="0.45" transform="translate(0.25,0.3)"><path d="${party}" stroke="#000" stroke-width="0.9" fill="none"/></g><path d="${party}" stroke="#3e3328" stroke-width="0.9" stroke-linecap="square" fill="none"/><path d="${party}" stroke="#8b7b66" stroke-width="0.68" stroke-dasharray="0.6 0.08" fill="none"/>`;
  svg.innerHTML = s;
  const cells = [...map.cells.values()];
  $('info').textContent = `зданий ${plan.buildings.length}, помещений ${plan.buildings.reduce((a, b) => a + b.rooms.length, 0)}\nклеток 1 м: ${cells.length}, стен ${cells.filter(c => c.wall).length}, дверей ${cells.filter(c => c.door).length}`;
}

// ---------- управление ----------
let vb = [-16, -16, 32, 32];
const setVB = () => svg.setAttribute('viewBox', vb.map(f2).join(' '));
const toMap = ev => { const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
svg.addEventListener('wheel', ev => { ev.preventDefault(); const p = toMap(ev), f = Math.min(1.3, Math.max(0.12, vb[2] * Math.exp(ev.deltaY * 0.0015) / 32)) * 32 / vb[2];
  vb = [p.x + (vb[0] - p.x) * f, p.y + (vb[1] - p.y) * f, vb[2] * f, vb[3] * f]; setVB(); }, { passive: false });
let drag = null;
svg.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, y: ev.clientY, vb: [...vb], moved: false }; svg.setPointerCapture(ev.pointerId); });
svg.addEventListener('pointermove', ev => { if (!drag) return; const r = svg.getBoundingClientRect(), dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true; if (drag.moved) { vb[0] = drag.vb[0] - dx / r.width * vb[2]; vb[1] = drag.vb[1] - dy / r.height * vb[3]; setVB(); } });
svg.addEventListener('pointerup', ev => { if (drag && !drag.moved) { const p = toMap(ev), [q, r] = cellAt(p.x, p.y), c = map.cells.get(q + ',' + r); reach = c && !reach ? map.region(c) : null; draw(); } drag = null; });
for (const id of ['roofs', 'cells', 'contract']) $(id).addEventListener('change', draw);
$('variant').innerHTML = VARIANTS.map(v => `<option value="${v.id}">${v.name}</option>`).join('');
$('open').addEventListener('change', load); $('seed').addEventListener('change', load); $('variant').addEventListener('change', load);
setVB(); load();
