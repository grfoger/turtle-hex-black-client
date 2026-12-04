// Просмотр города из плиток 10 м: улицы-брусчатка, дома с комнатами и мебелью, дворы; стены и двери — по клеткам 1 м (walls.js).
import { hexPts, childRound } from '../../core/hex.js';
import { setSeed, rngFrom, strHash } from '../../core/random.js';
import { town } from '../town.js';
import { buildMap } from '../walls.js';
import { patterns, cobbles, barrel, crate, sack, furnish, ROOM } from '../paint.js';
import { buildTiles } from './tiles.js';
import { dSeg, R10, NB, tileCenter, edgeMid } from '../geom.js';

const $ = id => document.getElementById(id), svg = $('svg'), f2 = v => v.toFixed(3), P2 = p => f2(p[0]) + ',' + f2(p[1]);
let X = null, map = null, vb = null;
const tileOf = (x, y) => childRound(x / R10, y / R10);

function load() {
  setSeed(1); town.R = 4;
  const t0 = performance.now(); X = buildTiles(+$('q').value, +$('r').value, +$('seed').value || 1);
  const C = X.center; map = buildMap(X.houses, [C[0] - 60, C[1] - 56, C[0] + 60, C[1] + 56], true, (x, y) => X.tiles.has(tileOf(x, y).join(',')));
  X.ms = performance.now() - t0; if (!vb) vb = [C[0] - 60, C[1] - 56, 120, 112]; draw();
}
function draw() {
  const C = X.center, tiles = [...X.tiles.values()];
  svg.setAttribute('viewBox', vb.map(f2).join(' '));
  let s = patterns(`<clipPath id="q">${tiles.map(t => { const [x, y] = tileCenter(t.q, t.r); return `<polygon points="${hexPts(x, y, R10 + 0.02)}"/>`; }).join('')}</clipPath>`);
  let g = `<rect x="${C[0] - 70}" y="${C[1] - 70}" width="140" height="140" fill="url(#yard)"/>`;
  // дворы: трава, грядки, деревья, колодцы — по плиткам двора
  const tree = (x, y, r) => `<circle cx="${f2(x + 0.6)}" cy="${f2(y + 0.8)}" r="${r}" fill="#2c2416" opacity="0.22"/><circle cx="${f2(x)}" cy="${f2(y)}" r="${r}" fill="#4b8432"/><circle cx="${f2(x - r * 0.25)}" cy="${f2(y - r * 0.25)}" r="${f2(r * 0.62)}" fill="#5f9e3f"/>`;
  let props = '';
  for (const t of tiles) if (t.kind === 'yard') { const [x, y] = tileCenter(t.q, t.r), rr = rngFrom(strHash('yard'), t.q, t.r), kind = Math.floor(rr() * 6);
    g += `<ellipse cx="${f2(x + (rr() - 0.5) * 3)}" cy="${f2(y + (rr() - 0.5) * 3)}" rx="${f2(2.5 + rr() * 2)}" ry="${f2(2 + rr() * 1.5)}" fill="#8fae62" opacity="0.8"/>`;
    if (kind === 0) props += tree(x, y, 2.2 + rr());
    else if (kind === 1) props += `<circle cx="${f2(x)}" cy="${f2(y)}" r="0.85" fill="#8a8a85" stroke="#55554f" stroke-width="0.12"/><circle cx="${f2(x)}" cy="${f2(y)}" r="0.52" fill="#3f78ad"/>` + barrel(x + 1.5, y + 0.4) + barrel(x + 1.9, y - 0.3, 0.26);
    else if (kind === 2) props += `<rect x="${f2(x - 2.2)}" y="${f2(y - 1.4)}" width="4.4" height="2.8" fill="#7d5a35"/>` + [0, 1, 2, 3].map(i => `<rect x="${f2(x - 2.1)}" y="${f2(y - 1.3 + i * 0.7)}" width="4.2" height="0.4" fill="#6fa04a"/>`).join('');
    else if (kind === 3) props += crate(x - 1, y - 0.5) + crate(x - 0.3, y - 0.4, 0.5) + sack(x + 0.8, y + 0.3) + `<circle cx="${f2(x + 1.5)}" cy="${f2(y - 1.5)}" r="0.9" fill="#e7c35a" stroke="#c9a23e" stroke-width="0.1"/>`;
    else if (kind === 4) props += tree(x - 1.5, y + 1, 1.6) + tree(x + 1.8, y - 1.2, 1.4);
    else props += `<rect x="${f2(x - 1.6)}" y="${f2(y - 0.9)}" width="2.6" height="1.4" fill="#9c6b3c" stroke="#5c3d1f" stroke-width="0.08"/><circle cx="${f2(x - 1)}" cy="${f2(y + 0.6)}" r="0.45" fill="#3d3d40"/><circle cx="${f2(x + 0.4)}" cy="${f2(y + 0.6)}" r="0.45" fill="#3d3d40"/>`;
  }
  // улицы: отрезки от центра плитки к серединам рёбер с кодом S
  const segs = new Map();
  for (const t of tiles) if (t.kind === 'street') { const c = tileCenter(t.q, t.r), list = [[c, c]]; for (let k = 0; k < 6; k++) if (t.edges[k] === 'S') list.push([c, edgeMid(t.q, t.r, k), k]); segs.set(t.q + ',' + t.r, list); }
  const onStreet = (x, y) => { const [q, r] = tileOf(x, y), list = segs.get(q + ',' + r); if (!list) { return false; } return list.some(([a, b]) => dSeg([x, y], a, b) <= 2); };
  for (const [key, list] of segs) for (const [a, b] of list) g += `<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#8f8573" stroke-width="4" stroke-linecap="round"/>`;
  g += cobbles(onStreet, 'main', [C[0] - 60, C[1] - 56, C[0] + 60, C[1] + 56]);
  g += props;
  // дома: полы комнат и обстановка
  let fur = '';
  for (const b of X.houses) for (const rm of b.rooms) {
    const f = b.f, P = (u, v) => f.P(u, v), poly = [P(b.u[0], rm.v[0]), P(b.u[1], rm.v[0]), P(b.u[1], rm.v[1]), P(b.u[0], rm.v[1])];
    g += `<polygon points="${poly.map(P2).join(' ')}" fill="url(#${ROOM[rm.type].floor}${b.k})"/>`;
    const vS = b.side > 0 ? rm.v[0] : rm.v[1], O = f.P(b.u[0], vS), ey = [f.ev[0] * b.side, f.ev[1] * b.side];
    fur += `<g transform="matrix(${f2(f.eu[0])},${f2(f.eu[1])},${f2(ey[0])},${f2(ey[1])},${f2(O[0])},${f2(O[1])})">${furnish(rm.type, (b.u[1] - b.u[0]) * f.du, Math.abs(rm.v[1] - rm.v[0]) * f.dv, rngFrom(strHash('fur'), b.u[0], rm.v[0]))}</g>`;
  }
  g += `<g filter="url(#sh)">${fur}</g>`;
  // стены, двери, окна — из walls.js
  let wd = '', corners = new Set(), extra = '';
  for (const w of map.walls) {
    let t = 0; const P = q => [w.A[0] + w.dir[0] * q, w.A[1] + w.dir[1] * q];
    for (const [a, b] of [...w.doors].sort((p, q) => p[0] - q[0])) { if (a > t) wd += `M${P2(P(t))}L${P2(P(a))}`; t = b; } if (w.len > t) wd += `M${P2(P(t))}L${P2(P(w.len))}`;
    corners.add(P2(w.A)); corners.add(P2(w.B));
    for (const [a, b, arch] of w.doors) { if (arch) continue; const h = P(a), e = P(b), L = b - a, tip = [h[0] + w.n[0] * L, h[1] + w.n[1] * L];
      extra += `<line x1="${f2(h[0])}" y1="${f2(h[1])}" x2="${f2(tip[0])}" y2="${f2(tip[1])}" stroke="#6e4520" stroke-width="0.12" stroke-linecap="round"/><path d="M${P2(tip)}A${f2(L)},${f2(L)} 0 0 ${w.n[0] * w.dir[1] - w.n[1] * w.dir[0] > 0 ? 0 : 1} ${P2(e)}" fill="none" stroke="#6e4520" stroke-width="0.04" stroke-dasharray="0.15 0.1"/>`; }
    if (!w.inner && w.pass) { let last = -9; for (const q of w.pass) { if (q < 0.9 || q > w.len - 0.9 || w.doors.some(([a, b]) => q > a - 0.9 && q < b + 0.9) || q - last < 1.8) continue; last = q;
      const a = P(q - 0.4), b = P(q + 0.4); extra += `<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#e8eef2" stroke-width="0.36"/><line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="#7fb3d8" stroke-width="0.16"/>`; } }
  }
  g += `<g filter="url(#wsh)" opacity="0.5" transform="translate(0.22,0.28)"><path d="${wd}" stroke="#000" stroke-width="0.5" fill="none"/></g>`;
  g += `<path d="${wd}" stroke="#3e3328" stroke-width="0.5" fill="none"/>` + [...corners].map(c => { const [x, y] = c.split(',').map(Number); return `<rect x="${f2(x - 0.25)}" y="${f2(y - 0.25)}" width="0.5" height="0.5" fill="#3e3328"/>`; }).join('') + `<path d="${wd}" stroke="#8b7b66" stroke-width="0.3" stroke-dasharray="0.5 0.07" fill="none"/>` + extra;
  if ($('roofs').checked) for (const b of X.houses) { const [p0, p1, p2, p3] = b.poly, m01 = [(p0[0] + p3[0]) / 2, (p0[1] + p3[1]) / 2], m23 = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
    g += `<g filter="url(#sh)"><polygon points="${[p0, p1, m23, m01].map(P2).join(' ')}" fill="#d9775a"/><polygon points="${[m01, m23, p2, p3].map(P2).join(' ')}" fill="#b0533c"/><polygon points="${b.poly.map(P2).join(' ')}" fill="none" stroke="#3a2a1c" stroke-width="0.15"/></g>`; }
  s += `<g clip-path="url(#q)">${g}</g>`;
  // наложения: плитки и договоры рёбер
  if ($('grid').checked) s += `<path d="${tiles.map(t => { const [x, y] = tileCenter(t.q, t.r); return 'M' + hexPts(x, y, R10).split(' ').join('L') + 'Z'; }).join('')}" fill="none" stroke="#0005" stroke-width="0.12" stroke-dasharray="0.6 0.4"/>`;
  if ($('codes').checked) for (const t of tiles) for (let k = 0; k < 6; k++) { const c = t.edges[k]; if (c === 'O') continue; const [x, y] = tileCenter(t.q, t.r), a = Math.PI / 3 * k + Math.PI / 6, m = [x + 4.2 * Math.cos(a), y + 4.2 * Math.sin(a)];
    s += `<text x="${f2(m[0])}" y="${f2(m[1])}" font-size="1.4" text-anchor="middle" dominant-baseline="middle" fill="${c === 'S' ? '#c62828' : '#6d4c2f'}" stroke="#fff" stroke-width="0.25" paint-order="stroke" font-weight="bold">${c}</text>`; }
  // граница квартала
  let out = ''; for (const t of tiles) { const [x, y] = tileCenter(t.q, t.r); for (let k = 0; k < 6; k++) if (!X.tiles.has((t.q + NB[k][0]) + ',' + (t.r + NB[k][1]))) { const a = [x + R10 * Math.cos(Math.PI / 3 * k), y + R10 * Math.sin(Math.PI / 3 * k)], b = [x + R10 * Math.cos(Math.PI / 3 * (k + 1)), y + R10 * Math.sin(Math.PI / 3 * (k + 1))]; out += `M${P2(a)}L${P2(b)}`; } }
  s += `<path d="${out}" stroke="#5c4a33" stroke-width="0.35" fill="none"/>`;
  svg.innerHTML = s;
  const kinds = {}; tiles.forEach(t => kinds[t.kind] = (kinds[t.kind] || 0) + 1); const dep = {}; X.houses.forEach(h => dep[h.depth] = (dep[h.depth] || 0) + 1);
  $('info').textContent = `плиток: улицы ${kinds.street || 0}, дома ${kinds.house || 0}, дворы ${kinds.yard || 0}\nдомов ${X.houses.length}: в 1 плитку ${dep[1] || 0}, в 2 — ${dep[2] || 0}, в 3 — ${dep[3] || 0}\nвыходов улиц ${X.entries.length}, нарушений договоров ${X.bad}\n${X.ms.toFixed(0)} мс`;
}
const toMap = ev => { const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
svg.addEventListener('wheel', ev => { ev.preventDefault(); const p = toMap(ev), k = Math.min(1.4, Math.max(0.08, vb[2] * Math.exp(ev.deltaY * 0.0015) / 120)) * 120 / vb[2];
  vb = [p.x + (vb[0] - p.x) * k, p.y + (vb[1] - p.y) * k, vb[2] * k, vb[3] * k]; svg.setAttribute('viewBox', vb.map(f2).join(' ')); }, { passive: false });
let drag = null;
svg.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, y: ev.clientY, vb: [...vb] }; });
svg.addEventListener('pointermove', ev => { if (!drag) return; const r = svg.getBoundingClientRect(); vb[0] = drag.vb[0] - (ev.clientX - drag.x) / r.width * vb[2]; vb[1] = drag.vb[1] - (ev.clientY - drag.y) / r.height * vb[3]; svg.setAttribute('viewBox', vb.map(f2).join(' ')); });
window.addEventListener('pointerup', () => { drag = null; });
$('next').addEventListener('click', () => { $('seed').value = (+$('seed').value || 1) + 1; load(); });
for (const id of ['q', 'r']) $(id).addEventListener('change', () => { vb = null; load(); });
$('seed').addEventListener('change', load);
for (const id of ['grid', 'codes', 'roofs']) $(id).addEventListener('change', draw);
load();
