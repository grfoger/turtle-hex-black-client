// Стены на тактической сетке 1 м (вариант «Б»): стена — вектор, клетка — пол, закрытое ребро — пара соседей, между которыми стена.
// Дома повёрнуты на угол, кратный 30°, стены лежат на «удобных» прямых сетки:
//   вершина–вершина (0°, 60°, 120°): по рёбрам гексов и через противоположные вершины, шаг прямых 0,5 м;
//   грань–грань (30°, 90°, 150°): через центры гексов от середины ребра к середине ребра, шаг прямых √3/2 ≈ 0,87 м.
// У прямоугольника перпендикулярные стороны всегда из разных семейств.
import { DIRS, toPx, childRound } from '../core/hex.js';
import { dot, sub, mul } from './geom.js';

export const S = 1 / Math.sqrt(3);                   // радиус гекса, при котором центры соседей в 1 м
export const px = (q, r) => toPx(q, r, S);
export const cellAt = (x, y) => childRound(x / S, y / S);
const STEP_V = 0.5, STEP_E = Math.sqrt(3) / 2, EPS = 1e-6;
const VV = 'вершина–вершина', FF = 'грань–грань';
// кому достаётся клетка, рассечённая стеной пополам: 'wall' — самой стене (непроходима, ничья),
// 'in' — стороне нормали (внутрь дома), 'out' — наружу,
// 'dir' — по общему направлению на карте: у прямоугольника две стены отдают клетки внутрь, две — наружу (площадь ≈ честная)
export const wallOpts = { tie: 'wall' };
const G = [Math.cos(Math.PI / 12), Math.sin(Math.PI / 12)]; // 15°: не перпендикулярно ни одной нормали (они кратны 30°)

// ---- дома и их стены ----

// дом: k — угол 30°·k; at — точка привязки (снапится к центру гекса); u, v — отрезки сетки вдоль и поперёк угла;
// cuts — внутренние стены { axis: 'u'|'v', at, door }; doors — двери во внешних стенах { wall: 0..3, at: 0..1, len?, arch? }
// дверь: at — доля длины стены; len — ширина проёма, м (по умолчанию 1); arch — арка без створки, проходима всегда
// система координат дома: P(u, v) — точка решётки (u шагов вдоль угла 30°·k, v шагов поперёк) от центра гекса привязки
export function frame(k, at) {
  const th = k * Math.PI / 6, eu = [Math.cos(th), Math.sin(th)], ev = [-Math.sin(th), Math.cos(th)];
  const du = k % 2 ? STEP_V : STEP_E, dv = k % 2 ? STEP_E : STEP_V; // стены вдоль θ: при чётном k — вершина–вершина
  const [aq, ar] = cellAt(...at), [ox, oy] = px(aq, ar);
  return { eu, ev, du, dv, o: [ox, oy], P: (u, v) => [ox + u * du * eu[0] + v * dv * ev[0], oy + u * du * eu[1] + v * dv * ev[1]] };
}
export const rectPoly = b => { const { P } = frame(b.k, b.at); return [P(b.u[0], b.v[0]), P(b.u[1], b.v[0]), P(b.u[1], b.v[1]), P(b.u[0], b.v[1])]; };

// отдельная стена (ограда): line — [A, B]; лежит на прямой решётки, если A и B на ней
function fenceWalls(b) {
  const [A, B] = b.line, d = sub(B, A), L = Math.hypot(...d);
  const odd = Math.abs(Math.round(Math.atan2(d[1], d[0]) / (Math.PI / 6))) % 2; // направление 30°·k: нечётное k — грань–грань
  return { walls: [wall(A, B, [-d[1] / L, d[0] / L], b.doors || [], odd ? FF : VV, 0)], size: [L, 0] };
}
// дверь во внутренней стене: доля длины или объект двери
const cutDoors = c => c.door == null ? [] : [typeof c.door === 'number' ? { at: c.door } : c.door];

export function buildingWalls(b) {
  if (b.line) return fenceWalls(b);
  const { eu, ev, du, dv, P } = frame(b.k, b.at);
  const [u0, u1] = b.u, [v0, v1] = b.v, doors = b.doors || [];
  // наружные стены по кругу; нормаль смотрит внутрь (клетка, рассечённая стеной пополам, считается внутренней)
  const outer = [[P(u0, v0), P(u1, v0), ev], [P(u1, v0), P(u1, v1), mul(eu, -1)], [P(u1, v1), P(u0, v1), mul(ev, -1)], [P(u0, v1), P(u0, v0), eu]];
  const walls = outer.map(([A, B, n], i) => wall(A, B, n, doors.filter(d => d.wall === i), i % 2 ? FF : VV, b.k));
  for (const c of b.cuts || []) {
    const [A, B, n] = c.axis === 'u' ? [P(c.at, v0), P(c.at, v1), eu] : [P(u0, c.at), P(u1, c.at), ev];
    walls.push(wall(A, B, n, cutDoors(c), c.axis === 'u' ? FF : VV, b.k, true));
  }
  return { walls, size: [(u1 - u0) * du, (v1 - v0) * dv] };
}

// положение точки p относительно стены: s — по нормали (0 — на прямой стены), tau — вдоль стены от A
const sOf = (w, p) => dot(sub(p, w.A), w.n);
const tauOf = (w, p) => dot(sub(p, w.A), w.dir);
// с какой стороны считается клетка, рассечённая стеной (см. wallOpts.tie)
const tieOf = n => wallOpts.tie === 'in' || wallOpts.tie === 'wall' ? 1 : wallOpts.tie === 'out' ? -1 : Math.sign(dot(n, G));

function wall(A, B, n, doorsAt, kind, k, inner = false) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), dir = [(B[0] - A[0]) / len, (B[1] - A[1]) / len];
  if (k % 2) kind = kind === VV ? FF : VV; // при нечётном k семейства меняются местами
  // проём: [от, до, арка?, ширина] в метрах вдоль стены; p — точка на карте вместо доли at
  const doors = doorsAt.map(d => {
    const L = d.len || 1, at = d.p ? dot(sub(d.p, A), dir) / len : d.at;
    return [at * len - L / 2, at * len + L / 2, !!d.arch, L];
  });
  return { A, B, n, len, dir, doors, kind, inner, tie: tieOf(n) };
}

// ---- стена и клетки ----

const side = (p, w) => { const s = sOf(w, p); return Math.abs(s) < EPS ? EPS * w.tie : s; };
// закрыт ли проход между соседними клетками (центры p1, p2) стеной w; open — двери открыты
function blocks(w, p1, p2, open = true) {
  if (wallOpts.tie === 'wall' && (onWall(w, p1) || onWall(w, p2))) return false; // проход решает сама клетка-стена
  const s1 = side(p1, w), s2 = side(p2, w);
  if ((s1 > 0) === (s2 > 0)) return false;
  const t = s1 / (s1 - s2), tau = tauOf(w, [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]);
  if (tau < -EPS || tau > w.len + EPS) return false;
  return !w.doors.some(([a, b, arch]) => (open || arch) && tau > a && tau < b);
}
// центр клетки лежит на стене (клетка рассечена пополам): 'wall' | 'door' | 'arch' (в проёме) | null
function onWall(w, p) {
  if (Math.abs(sOf(w, p)) >= EPS) return null;
  const tau = tauOf(w, p);
  if (tau < -EPS || tau > w.len + EPS) return null;
  const d = w.doors.find(([a, b]) => tau > a && tau < b);
  return d ? (d[2] ? 'arch' : 'door') : 'wall';
}
// рассекает ли стена гекс (для подсветки): центр ближе к прямой, чем полуширина гекса вдоль нормали
function cuts(w, p) {
  const s = sOf(w, p), tau = tauOf(w, p);
  if (tau < -0.3 || tau > w.len + 0.3) return false;
  let h = 0;
  for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k; h = Math.max(h, S * (Math.cos(a) * w.n[0] + Math.sin(a) * w.n[1])); }
  return Math.abs(s) < h - EPS;
}
// стены на одной прямой (общая стена двух частей дома)
const collinear = (o, w) => Math.abs(o.dir[0] * w.dir[1] - o.dir[1] * w.dir[0]) < 1e-6 && Math.abs(sOf(w, o.A)) < 1e-6;

// ---- карта ----

const key = (q, r) => q + ',' + r;
const BK = 4; // корзина для поиска клеток рядом со стеной, м

// клетки сетки в прямоугольнике (и где keep(x, y))
function gridCells([x0, y0, x1, y1], keep) {
  const cells = new Map(), [qa] = cellAt(x0, 0), [qb] = cellAt(x1, 0);
  for (let q = qa - 1; q <= qb + 1; q++) {
    for (let r = Math.floor(y0 - q / 2) - 1; r <= Math.ceil(y1 - q / 2) + 1; r++) { // y = r + q/2 (м)
      const [x, y] = px(q, r);
      if (x < x0 || x > x1 || y < y0 || y > y1 || !keep(x, y)) continue;
      cells.set(key(q, r), { q, r, x, y, cut: false, wall: false, door: false });
    }
  }
  return cells;
}
// клетки в рамке стены с запасом 1,2 м; клетки разложены по корзинам, стена смотрит только корзины рядом с собой
function cellsNearWall(cells) {
  const bucket = new Map();
  for (const c of cells.values()) {
    const k = key(Math.floor(c.x / BK), Math.floor(c.y / BK));
    if (!bucket.has(k)) bucket.set(k, []);
    bucket.get(k).push(c);
  }
  return w => {
    const xa = Math.min(w.A[0], w.B[0]) - 1.2, xb = Math.max(w.A[0], w.B[0]) + 1.2;
    const ya = Math.min(w.A[1], w.B[1]) - 1.2, yb = Math.max(w.A[1], w.B[1]) + 1.2;
    const res = [];
    for (let i = Math.floor(xa / BK); i <= Math.floor(xb / BK); i++)
      for (let j = Math.floor(ya / BK); j <= Math.floor(yb / BK); j++)
        for (const c of bucket.get(key(i, j)) || []) if (c.x >= xa && c.x <= xb && c.y >= ya && c.y <= yb) res.push(c);
    return res;
  };
}
// пары соседей [c, n, j] по трём направлениям из шести (каждая пара один раз): от c вперёд и от n назад
const pairsFrom = (cells, c) => DIRS.slice(0, 3).map(([a, b], j) => [c, cells.get(key(c.q + a, c.r + b)), j]).filter(([, n]) => n);
const pairsTo = (cells, n) => DIRS.slice(0, 3).map(([a, b], j) => [cells.get(key(n.q - a, n.r - b)), n, j]).filter(([c]) => c);

// занята ли клетка c другой стеной поперёк w (стык, перегородка); стена на той же прямой не мешает
function crossedElsewhere(walls) {
  const through = new Map();
  for (const w of walls) for (const c of w.near) if (onWall(w, [c.x, c.y])) {
    if (!through.has(c)) through.set(c, []);
    through.get(c).push(w);
  }
  return (c, w) => (through.get(c) || []).some(o => o !== w && !collinear(o, w));
}
// места вдоль стены (tau, по возрастанию), где через неё проходят по клеткам: рассечённая клетка или пара соседей по разные стороны
function passesThrough(w, cells, busy) {
  const pass = [];
  for (const c of w.near) {
    const s = sOf(w, [c.x, c.y]);
    if (Math.abs(s) > 1.2 || busy(c, w)) continue;
    if (Math.abs(s) < EPS) { pass.push(tauOf(w, [c.x, c.y])); continue; }
    for (const [, n] of pairsFrom(cells, c)) {
      if (busy(n, w)) continue;
      const s2 = sOf(w, [n.x, n.y]);
      if (Math.abs(s2) < EPS || (s > 0) === (s2 > 0)) continue;
      const t = s / (s - s2);
      pass.push(tauOf(w, [c.x + (n.x - c.x) * t, c.y + (n.y - c.y) * t]));
    }
  }
  return pass.filter(t => t > 0.3 && t < w.len - 0.3).sort((a, b) => a - b);
}
// дверь встаёт на ближайший проход
function snapDoors(w, pass) {
  const nearest = m => pass.reduce((x, y) => Math.abs(y - m) < Math.abs(x - m) ? y : x, pass[0] ?? m);
  w.doors = w.doors.map(([a, b, arch, L]) => {
    const t = nearest((a + b) / 2), h = L > 1.2 ? L / 2 - 0.1 : 0.4;
    return [Math.max(0.3, t - h), Math.min(w.len - 0.3, t + h), arch, L];
  });
}
// закрытые рёбра: пары соседей, между которыми стена
function closedEdges(walls, cells, open) {
  const closed = [], shut = new Set(), pk = (c, n) => key(c.q, c.r) + '|' + key(n.q, n.r);
  const tryClose = (w, [c, n, j]) => {
    if (shut.has(pk(c, n)) || !blocks(w, [c.x, c.y], [n.x, n.y], open)) return;
    shut.add(pk(c, n));
    closed.push([c, n, j]);
  };
  for (const w of walls) for (const c of w.near) for (const p of pairsFrom(cells, c)) tryClose(w, p);
  // сосед «сзади» тоже может быть рядом со стеной, когда клетка c — нет
  for (const w of walls) for (const n of w.near) for (const p of pairsTo(cells, n)) tryClose(w, p);
  return { closed, isShut: (c, n) => shut.has(pk(c, n)) || shut.has(pk(n, c)) };
}
// метки клеток; правило 'wall': рассечённая клетка принадлежит стене — непроходима; в проёме двери — проходима, если дверь открыта
function markCells(walls, cells, open) {
  const doorCells = new Set();
  for (const w of walls) for (const c of w.near) {
    if (cuts(w, [c.x, c.y])) c.cut = true;
    const on = wallOpts.tie === 'wall' ? onWall(w, [c.x, c.y]) : null;
    if (on === 'wall') c.wall = true;
    else if (on === 'door') doorCells.add(c);
    else if (on === 'arch') c.arch = true;
  }
  for (const c of cells.values()) {
    c.door = !c.wall && doorCells.has(c);
    c.pass = !c.wall && (!c.door || open);
  }
}
// связная область проходимых клеток от start: множество ключей «q,r»
const regionOf = (cells, isShut) => start => {
  const seen = new Set([key(start.q, start.r)]), stack = start.pass ? [start] : [];
  while (stack.length) {
    const c = stack.pop();
    for (const [a, b] of DIRS) {
      const k = key(c.q + a, c.r + b), n = cells.get(k);
      if (n && n.pass && !seen.has(k) && !isShut(c, n)) { seen.add(k); stack.push(n); }
    }
  }
  return seen;
};

// карта: клетки в прямоугольнике (и где keep(x, y)), закрытые рёбра, комнаты (связные области)
export function buildMap(buildings, box, open, keep = () => true) {
  const walls = buildings.flatMap(b => buildingWalls(b).walls), cells = gridCells(box, keep), near = cellsNearWall(cells);
  for (const w of walls) w.near = near(w);
  const busy = crossedElsewhere(walls);
  for (const w of walls) {
    const pass = passesThrough(w, cells, busy);
    w.pass = pass.filter((t, i) => !i || t - pass[i - 1] > 0.05); // все места прохода — для дверей и окон
    snapDoors(w, pass);
  }
  const { closed, isShut } = closedEdges(walls, cells, open);
  markCells(walls, cells, open);
  return { walls, cells, closed, region: regionOf(cells, isShut) };
}
