// Рисунки деталей квартала (минимальная библиотека: блок и крыло). Опыт, отдельно от генератора.
// Деталь задаётся в своих исходных координатах (как в parcity.js: блок T и крыло L квартала (0,0)), метры.
// Улицы — ломаные с шириной; дома — наборы прямоугольных комнат на решётке 30°·k (walls.js), стены — отрезки решётки,
// двери — точки на стенах (walls.js привязывает их к настоящим проходам между клетками 1 м).
import { hexNorm } from '../core/hex.js';
import { frame } from './walls.js';
import { pieces } from './parcity.js';
import { street, rowsFill } from './rows.js';
import { overlap, R10, tileCenter, edgeMid } from './geom.js';

const EPS = 1e-6;
export const PIECES = Object.fromEntries(pieces().filter(p => p.id === 'T' || p.id === 'L').map(p => [p.id, p]));
const hexCenters = id => PIECES[id].cells.map(([q, r]) => tileCenter(q, r));
// точка внутри детали; inside — внутри с запасом m до края (по 12 направлениям)
export const inPiece = (id, x, y) => hexCenters(id).some(([cx, cy]) => hexNorm(x - cx, y - cy, R10) <= 1 + EPS);
const RING = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)]);
const inside = (id, p, m) => inPiece(id, p[0], p[1]) && RING.every(([a, b]) => inPiece(id, p[0] + a * m, p[1] + b * m));
// места договора детали: p — середина ребра плитки, c — центр плитки
export const slotsOf = id => PIECES[id].slots.map(s => ({ ...s, p: edgeMid(s.q, s.r, s.k), c: tileCenter(s.q, s.r) }));

// ---- геометрия ----
// полоса ширины w вдоль отрезка AB
const segPoly = (A, B, w) => {
  const d = [B[0] - A[0], B[1] - A[1]], L = Math.hypot(...d), n = [-d[1] / L * w / 2, d[0] / L * w / 2];
  return [[A[0] + n[0], A[1] + n[1]], [B[0] + n[0], B[1] + n[1]], [B[0] - n[0], B[1] - n[1]], [A[0] - n[0], A[1] - n[1]]];
};
const hexPoly = ([x, y], r) => Array.from({ length: 6 }, (_, i) => [x + r * Math.cos(i * Math.PI / 3), y + r * Math.sin(i * Math.PI / 3)]);
const lerp = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
const sorted = a => [...a].sort((x, y) => x - y);

// ---- план детали: улицы, площади, дворы, дома; всё занятое копится в obstacles — новый дом не должен их задевать ----
function plan(id) {
  const P = { id, streets: [], squares: [], courts: [], buildings: [], obstacles: [], features: [], notes: [] };
  // улица: ломаная шириной w (хребет 5,2 м, переулок 3,5 м, проход 2,6 м); занимает полосы и шестиугольники на изломах
  P.street = (pts, w, kind = 'street') => {
    const s = { pts, w, kind };
    P.streets.push(s);
    for (let i = 1; i < pts.length; i++) P.obstacles.push(segPoly(pts[i - 1], pts[i], w));
    for (const p of pts) P.obstacles.push(hexPoly(p, w / 2));
    return s;
  };
  P.square = (poly, name) => { P.squares.push({ poly, name }); P.obstacles.push(poly); };
  P.court = (poly, name) => { P.courts.push({ poly, name }); P.obstacles.push(poly); };
  // комната: прямоугольник на решётке системы (k, at): u — вдоль, v — поперёк
  P.rect = (k, at, u, v) => {
    const f = frame(k, at), [u0, u1] = sorted(u), [v0, v1] = sorted(v);
    return { f, k, u: [u0, u1], v: [v0, v1], poly: [f.P(u0, v0), f.P(u1, v0), f.P(u1, v1), f.P(u0, v1)] };
  };
  // помещается: контур (точки через 0,5 м) внутри детали с запасом margin и не задевает занятое
  P.fits = (poly, margin = 0.25) => {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
      for (let j = 0; j < n; j++) if (!inside(id, lerp(a, b, j / n), margin)) return false;
    }
    return !P.obstacles.some(o => overlap(poly, o));
  };
  // дом: комнаты [{ r, type, front }], двери [{ p, len?, arch? }]
  P.house = (name, rooms, doors = [], opt = {}) => {
    const h = { name, rooms, doors, ...opt };
    P.buildings.push(h);
    for (const rm of rooms) P.obstacles.push(rm.r.poly);
    return h;
  };
  return P;
}
// точка на стороне прямоугольника: side 'u0'|'u1'|'v0'|'v1', t — доля вдоль стороны
const sideAt = (r, side, t = 0.5) => {
  const { f } = r, [u0, u1] = r.u, [v0, v1] = r.v, u = u0 + (u1 - u0) * t, v = v0 + (v1 - v0) * t;
  return { v0: f.P(u, v0), v1: f.P(u, v1), u0: f.P(u0, v), u1: f.P(u1, v) }[side];
};

// ряд сплошной застройки вдоль фасадной линии v = v0 системы (k, at): участки идут по u от uFrom до uTo, вглубь в сторону s (±1).
// specs берутся по кругу; последний участок добирает остаток фасада; не влез — сужается, мельчает по глубине, иначе шаг дальше.
// spec: { w, d, prog: [[тип, доля глубины], …], door?: ширина входа, doorAt?, back?: false — без двери во двор, wing?: { w, d, type, at } }
function row(P, name, k, at, v0, s, uFrom, uTo, specs, opt = {}) {
  const f = frame(k, at), line = { P, name, k, at, v0, s, f };
  const minW = Math.round((opt.minW || 4) / f.du), minD = Math.round((opt.minD || 3.5) / f.dv), out = [];
  let u = uFrom, i = 0, guard = 0;
  while (uTo - u >= minW && guard++ < 400) {
    const sp = specs[i % specs.length], rest = uTo - u;
    let W0 = Math.min(Math.round(sp.w / f.du), rest);
    if (rest - W0 < minW) W0 = rest; // остаток не вместит ещё участок — отдаём его этому
    let house = null;
    for (let W = W0; W >= minW && !house; W--)
      for (let D = Math.round(sp.d / f.dv); D >= minD && !house; D--) house = build(line, sp, u, W, D);
    if (house) { out.push(house); u += house.W; i++; } else u += 1;
  }
  return out;
}
// комнаты участка одна за другой вглубь по долям prog; null — какая-то вышла мельче 2,5 м
function stackRooms({ P, k, at, v0, s, f }, sp, u, W, D) {
  const rooms = [], front = s > 0 ? 'v0' : 'v1';
  let v = v0, acc = 0;
  for (const [j, [type, frac]] of sp.prog.entries()) {
    const dd = j === sp.prog.length - 1 ? D - acc : Math.max(Math.round(3 / f.dv), Math.round(D * frac));
    if (dd < Math.round(2.5 / f.dv)) return null;
    acc += dd;
    rooms.push({ r: P.rect(k, at, [u, u + W], [v, v + s * dd]), type, front });
    v += s * dd;
  }
  return rooms;
}
// крыло во двор за последней комнатой (с начала или с конца участка): самое глубокое, какое помещается
function wingOf({ P, k, at, v0, s, f }, sp, u, W, D) {
  const ww = Math.round(sp.wing.w / f.du), wu = sp.wing.at === 'end' ? [u + W - ww, u + W] : [u, u + ww], v = v0 + s * D;
  for (let d = Math.round(sp.wing.d / f.dv); d >= Math.round(3 / f.dv); d--) {
    const r = P.rect(k, at, wu, [v, v + s * d]);
    if (P.fits(r.poly)) return { r, type: sp.wing.type, front: s > 0 ? 'v0' : 'v1' };
  }
  return null;
}
// участок W×D шагов решётки у u: комнаты, вход с улицы, двери между комнатами, крыло и выход во двор
function build(line, sp, u, W, D) {
  const rooms = stackRooms(line, sp, u, W, D);
  if (!rooms || !rooms.every(rm => line.P.fits(rm.r.poly))) return null;
  const fs = line.s > 0 ? 'v0' : 'v1', bs = line.s > 0 ? 'v1' : 'v0', lastR = rooms[rooms.length - 1].r;
  const doors = [{ p: sideAt(rooms[0].r, fs, sp.doorAt ?? 0.5), len: sp.door || 1 }];
  for (const rm of rooms.slice(1)) doors.push({ p: sideAt(rm.r, fs, 0.25) });
  const wing = sp.wing ? wingOf(line, sp, u, W, D) : null;
  if (wing) {
    rooms.push(wing);
    doors.push({ p: sideAt(wing.r, fs, 0.5) }, { p: sideAt(lastR, bs, wing.r.u[0] === u ? 0.82 : 0.18) }); // в крыло и во двор мимо крыла
  } else if (sp.back !== false) doors.push({ p: sideAt(lastR, bs, 0.5) });
  const h = line.P.house(sp.name || line.name, rooms, doors, { street: line.name });
  h.W = W;
  return h;
}
// половина блока: левая как задана, правая — зеркально по x (угол 30°·k → 30°·(18 − k), сторона v — наоборот)
function half(P, left) {
  const pt = ([x, y]) => [left ? x : -x, y], V = v => left ? v : -v;
  const R = (name, k, at, v0, s, u0, u1, specs, opt) => row(P, name, left ? k : (18 - k) % 12, pt(at), V(v0), V(s), u0, u1, specs, opt);
  return { pt, R };
}

// ======================= БЛОК (прямоугольник 35 гексов, ~60×50 м) =======================
// Договор: 3 места на длинных сторонах (x = −17,3 / 0 / +17,3), по 2 на коротких (y = −37,5 и −17,5).
// Хребет: главная улица север–юг и две косые от нижних боковых мест, сходятся у маленькой площади с колодцем.
// Остальные места — переулки: закоулок с двором и домиками (с проходом сбоку), ворота постоялого двора (с задними
// воротами), переулки снизу насквозь к косым улицам. Застройка — участки «бург»: узкий фасад, лавка или мастерская
// спереди, кухня и спальня вглубь, крыло во двор; во дворах — домики бедноты, конюшни, кузница.
function blockPlan() {
  const P = plan('T');
  P.street([[0, -55], [0, -5]], 5.2);
  P.square(hexPoly([0, -31], 4.5), 'Площадь у колодца');
  P.features.push({ type: 'well', p: [0, -31] });
  for (const L of [true, false]) {               // левая половина и её зеркало (правая) с другой «программой»
    const { pt, R } = half(P, L);
    // косая улица (хребет) и переулки
    P.street([pt([-30.31, -17.5]), pt([-25.98, -15]), pt([0, -30])], 5.2);
    P.street([pt([-17.32, -55]), pt([-17.32, -44.5])], 3.46, 'lane');
    P.street([pt([-17.32, -5]), pt([-17.32, -17.5])], 3.46, 'lane');
    const court = [[-21.65, -44.5], [-12.99, -44.5], [-12.99, -35], [-21.65, -35]].map(pt);
    P.court(court, L ? 'Двор закоулка' : 'Двор постоялого двора');
    // главная улица — север и юг
    R('Главная улица', 3, [0, -55], 3, 1, 10, 40, L
      ? [{ w: 7.5, d: 9.5, prog: [['shop', 0.5], ['kitchen', 0.5]], door: 2, name: 'Лавка суконщика' }, { w: 7.5, d: 9.5, prog: [['dwelling', 0.55], ['bedroom', 0.45]], name: 'Дом писаря' }]
      : [{ w: 6.5, d: 9.5, prog: [['shop', 0.55], ['kitchen', 0.45]], door: 2, name: 'Лавка пряностей' }, { w: 8.5, d: 9.5, prog: [['tavern', 1]], door: 1.5, name: 'Постоялый двор «У колодца»' }]);
    R('Главная улица', 3, [0, -55], 3, 1, 69, 100, L
      ? [{ w: 8, d: 9.5, prog: [['workshop', 0.55], ['kitchen', 0.45]], name: 'Мастерская бондаря' }, { w: 7.5, d: 9.5, prog: [['shop', 0.5], ['bedroom', 0.5]], door: 2, name: 'Лавка свечника' }]
      : [{ w: 8, d: 9.5, prog: [['shop', 0.5], ['kitchen', 0.5]], door: 2, name: 'Лавка шорника' }, { w: 7.5, d: 9.5, prog: [['dwelling', 0.55], ['bedroom', 0.45]], name: 'Дом вдовы' }]);
    // косая улица: север и юг
    R('Косая улица', 11, [-25.98, -15], -3, -1, 3, 58, L
      ? [{ w: 6, d: 8, prog: [['dwelling', 0.6], ['kitchen', 0.4]], name: 'Дом ткача' }, { w: 7, d: 8, prog: [['workshop', 0.55], ['bedroom', 0.45]], door: 1.5, name: 'Мастерская ткача' }, { w: 6, d: 7, prog: [['dwelling', 1]], name: 'Дом' }]
      : [{ w: 6, d: 8, prog: [['dwelling', 0.6], ['kitchen', 0.4]], name: 'Дом конюха' }, { w: 8, d: 8, prog: [['store', 1]], door: 2, name: 'Амбар' }, { w: 6, d: 7, prog: [['shop', 0.5], ['bedroom', 0.5]], door: 1.5, name: 'Лавка' }]);
    R('Косая улица', 11, [-25.98, -15], 3, 1, 1, 50, L
      ? [{ w: 6, d: 6.5, prog: [['dwelling', 1]], name: 'Дом' }, { w: 6.5, d: 7, prog: [['dwelling', 0.55], ['kitchen', 0.45]], name: 'Дом кузнеца' }]
      : [{ w: 6, d: 6.5, prog: [['dwelling', 1]], name: 'Дом' }, { w: 6.5, d: 7, prog: [['shop', 0.55], ['bedroom', 0.45]], door: 1.5, name: 'Лавка гончара' }]);
    // переулок снизу: дома фасадом на переулок
    R('Нижний переулок', 3, [-19.05, -55], 0, 1, 76, 99, L
      ? [{ w: 8, d: 8, prog: [['workshop', 1]], door: 2, back: false, name: 'Кузница' }, { w: 5, d: 8, prog: [['store', 1]], name: 'Угольный сарай' }]
      : [{ w: 7, d: 8, prog: [['workshop', 0.6], ['kitchen', 0.4]], door: 1.5, name: 'Гончарня' }, { w: 5, d: 8, prog: [['dwelling', 1]], name: 'Дом' }]);
    R('Нижний переулок', 3, [-15.59, -55], 0, -1, 76, 99, [{ w: 5, d: 4.5, prog: [['store', 1]], name: 'Сарай' }]);
    // двор наверху: домики закоулка / конюшни постоялого двора — по краям двора, фасадом во двор
    R('Двор', 3, [-21.65, -55], 0, 1, 11, 41, L
      ? [{ w: 4.5, d: 6.5, prog: [['dwelling', 1]], back: false, name: 'Домик' }, { w: 5, d: 6.5, prog: [['dwelling', 0.55], ['kitchen', 0.45]], back: false, name: 'Домик' }]
      : [{ w: 7, d: 6.5, prog: [['stable', 1]], door: 2, back: false, name: 'Конюшня' }, { w: 6, d: 6.5, prog: [['stable', 1]], door: 2, back: false, name: 'Конюшня' }], { minD: 3 });
  }
  return P;
}


// ======================= КРЫЛО (треугольник 15 гексов) =======================
// Основание прилегает к блокам (x ≈ −29), тупой угол — вершина квартала (x ≈ −57,7, y = 0).
// Хребет: продолжение косой улицы блока (место T.l3 → середина верхнего косого ребра) и средняя улица крыла
// (x = −43,3) до середины нижнего косого ребра; от нижнего места блока (B.l3) — короткий въезд к ней.
// Остальные места: верхнее у вершины — переулок к средней улице; нижнее у вершины и нижнее у основания — тупички
// во дворики; место B.l1 со стороны блока — проход между домами во двор.
function wingPlan() {
  const P = plan('L');
  P.street([[-30.31, -17.5], [-34.64, -20], [-38.97, -22.5]], 5.2);             // T.l3 → СЗ0 (продолжение косой улицы)
  P.street([[-34.64, -20], [-43.3, -15], [-43.3, 25], [-47.63, 27.5]], 5.2);     // средняя улица → ЮЗ0
  P.street([[-30.31, 32.5], [-34.64, 30], [-43.3, 25]], 5.2);                    // въезд от B.l3
  P.street([[-47.63, -7.5], [-43.3, -5]], 3.46, 'lane');                          // от места у вершины (сверху)
  P.features.push({ type: 'well', p: [-39.84, 22.5] });
  const K = 3, AT = [-43.3, -55];                                                 // u — вниз (0,5 м), v — на запад (0,866 м)
  row(P, 'Средняя улица', K, AT, -3, -1, 88, 158, [
    { w: 7, d: 10, prog: [['workshop', 0.55], ['kitchen', 0.45]], door: 1.5, name: 'Кожевня' },
    { w: 6.5, d: 10, prog: [['shop', 0.5], ['bedroom', 0.5]], door: 2, name: 'Лавка скорняка' },
    { w: 6, d: 10, prog: [['dwelling', 0.55], ['kitchen', 0.45]], name: 'Дом' },
  ]);
  row(P, 'Средняя улица', K, AT, 3, 1, 84, 160, [
    { w: 6, d: 8, prog: [['dwelling', 0.6], ['kitchen', 0.4]], name: 'Дом' },
    { w: 5, d: 6, prog: [['workshop', 1]], door: 1.5, name: 'Мастерская' },
    { w: 4.5, d: 5, prog: [['dwelling', 1]], name: 'Домик' },
  ], { minW: 3.5, minD: 3 });
  row(P, 'У вершины', 3, [-46.77, -55], 0, 1, 118, 140, [{ w: 6, d: 7, prog: [['dwelling', 0.55], ['kitchen', 0.45]], back: false, name: 'Дом у вершины' }, { w: 5, d: 6, prog: [['store', 1]], back: false, name: 'Сарай' }], { minD: 3 });
  // вверху: дом на углу косой улицы (северная сторона) и дом между улицами
  row(P, 'Косая улица', 7, [-30.31, -17.5], 3, 1, 0, 24, [{ w: 6.5, d: 7, prog: [['dwelling', 0.55], ['kitchen', 0.45]], name: 'Дом сторожа' }]);
  row(P, 'Косая улица', 7, [-30.31, -17.5], -3, -1, 6, 24, [{ w: 5.5, d: 6, prog: [['shop', 1]], door: 1.5, name: 'Лавочка' }]);
  // внизу: домики у тупичка
  row(P, 'Тупичок', K, [-36.37, -55], 0, 1, 170, 194, [{ w: 5.5, d: 6, prog: [['dwelling', 1]], name: 'Домик' }], { minD: 3 });
  row(P, 'Тупичок', K, [-32.91, -55], 0, -1, 168, 194, [{ w: 6, d: 4, prog: [['store', 1]], name: 'Сарай' }], { minD: 3 });
  return P;
}

// ======================= БЛОК, рисунок 2: квартал в кольце =======================
// Внутри — свободно по тактической сетке. Посередине плотный квартал (дома спина к спине вокруг маленького
// светового двора), вокруг него кольцо переулков 3,5 м. Улицы хребта главной ширины только подходят к кольцу:
// сверху и снизу (середины длинных сторон) и сбоку (нижние места коротких сторон). Верхние боковые места —
// переулки к кольцу; остальные места — по желанию, здесь там дома.
function block2Plan() {
  const P = plan('T'), RX = 12.12, RT = -43.5, RB = -13.5, W = 3.46;
  P.street([[-RX, RT], [RX, RT], [RX, RB], [-RX, RB], [-RX, RT]], W, 'lane');        // кольцо
  P.street([[0, -55], [0, RT]], 5.2); P.street([[0, RB], [0, -5]], 5.2);              // хребет сверху и снизу
  P.court([[-4.33, -35], [4.33, -35], [4.33, -24], [-4.33, -24]], 'Световой двор');
  P.features.push({ type: 'well', p: [0, -29.5] });
  // центральный квартал: ряды фасадом наружу, на кольцо
  row(P, 'Квартал, север', 0, [0, -44], 5, 1, -12, 12, [
    { w: 7, d: 7.5, prog: [['shop', 0.55], ['kitchen', 0.45]], door: 2, name: 'Лавка ювелира' }, { w: 6.9, d: 7.5, prog: [['hall', 1]], door: 1.5, name: 'Палата цеха' }, { w: 7, d: 7.5, prog: [['shop', 0.55], ['bedroom', 0.45]], door: 2, name: 'Лавка' }]);
  row(P, 'Квартал, юг', 0, [0, -13], -5, -1, -12, 12, [
    { w: 7, d: 7.5, prog: [['bakery', 0.6], ['store', 0.4]], door: 1.5, name: 'Пекарня' }, { w: 6.9, d: 7.5, prog: [['dwelling', 0.55], ['bedroom', 0.45]], name: 'Дом' }, { w: 7, d: 7.5, prog: [['shop', 0.55], ['kitchen', 0.45]], door: 2, name: 'Лавка' }]);
  for (const L of [true, false]) {
    const { pt, R } = half(P, L);
    // боковая улица хребта: от места к кольцу (у кольца уже)
    P.street([pt([-30.31, -17.5]), pt([-25.98, -15]), pt([-17.32, -20])], 5.2); P.street([pt([-17.32, -20]), pt([-RX, -20])], 3.46);
    P.street([pt([-30.31, -37.5]), pt([-25.98, -35]), pt([-RX, -35])], 2.6, 'passage');      // переулок от верхнего бокового места
    // центральный квартал, бока: фасадом на кольцо
    R('Квартал, бок', 3, [-10.39, -55], 0, -1, 23, 64, L
      ? [{ w: 7, d: 6, prog: [['dwelling', 0.55], ['kitchen', 0.45]], name: 'Дом' }, { w: 6.5, d: 6, prog: [['workshop', 1]], door: 1.5, name: 'Мастерская переплётчика' }]
      : [{ w: 7, d: 6, prog: [['tavern', 1]], door: 1.5, name: 'Погребок' }, { w: 6.5, d: 6, prog: [['dwelling', 0.55], ['bedroom', 0.45]], name: 'Дом' }], { minD: 3 });
    // снаружи кольца: ряд вдоль бока кольца (глубокие участки с крылом)
    R('Кольцо, снаружи', 3, [-13.86, -55], 0, 1, 12, 37, L
      ? [{ w: 6.5, d: 11, prog: [['shop', 0.45], ['kitchen', 0.3], ['bedroom', 0.25]], door: 2, name: 'Лавка суконщика' }, { w: 6, d: 10, prog: [['dwelling', 0.55], ['kitchen', 0.45]], name: 'Дом' }]
      : [{ w: 6.5, d: 11, prog: [['shop', 0.45], ['kitchen', 0.3], ['bedroom', 0.25]], door: 2, name: 'Лавка пряностей' }, { w: 6, d: 10, prog: [['dwelling', 0.55], ['kitchen', 0.45]], name: 'Дом' }]);
    R('Кольцо, снаружи', 3, [-13.86, -55], 0, 1, 44, 64, L
      ? [{ w: 5, d: 10, prog: [['workshop', 0.55], ['kitchen', 0.45]], name: 'Мастерская бондаря' }, { w: 5, d: 8, prog: [['dwelling', 1]], name: 'Дом' }]
      : [{ w: 5, d: 10, prog: [['workshop', 0.55], ['kitchen', 0.45]], name: 'Мастерская шорника' }, { w: 5, d: 8, prog: [['dwelling', 1]], name: 'Дом' }], { minD: 3 });
    R('Кольцо, снаружи', 3, [-13.86, -55], 0, 1, 76, 99, L
      ? [{ w: 6, d: 10, prog: [['workshop', 0.6], ['store', 0.4]], door: 2, name: 'Кузница' }, { w: 5.5, d: 8, prog: [['dwelling', 0.55], ['bedroom', 0.45]], name: 'Дом кузнеца' }]
      : [{ w: 6, d: 10, prog: [['workshop', 0.6], ['store', 0.4]], door: 2, name: 'Гончарня' }, { w: 5.5, d: 8, prog: [['dwelling', 0.55], ['bedroom', 0.45]], name: 'Дом' }], { minD: 3 });
    // снаружи кольца сверху и снизу
    R('Кольцо, сверху', 0, [0, -44], -3, -1, -14, -3, [{ w: 5, d: 4.5, prog: [['dwelling', 1]], name: 'Домик' }], { minD: 3 });
    R('Кольцо, снизу', 0, [0, -13], 3, 1, -14, -3, [{ w: 5, d: 6, prog: [['shop', 0.55], ['bedroom', 0.45]], door: 1.5, name: 'Лавочка' }, { w: 5, d: 6, prog: [['dwelling', 1]], name: 'Домик' }], { minD: 3 });
    // боковая улица: дома с севера и юга косого отрезка
    R('Боковая улица', 11, [-25.98, -15], -3, -1, 1, 18, [{ w: 6.5, d: 7, prog: [['dwelling', 0.55], ['kitchen', 0.45]], name: 'Дом' }], { minD: 3 });
    R('Боковая улица', 11, [-25.98, -15], 3, 1, 1, 18, [{ w: 6, d: 6, prog: [['dwelling', 1]], name: 'Домик' }], { minD: 3 });
    // переулок от верхнего бокового места: дома с севера
    R('Переулок', 0, [-25.98, -35], -3, -1, 2, 14, [{ w: 6, d: 6, prog: [['dwelling', 0.6], ['kitchen', 0.4]], name: 'Дом' }], { minD: 3 });
  }
  return P;
}

// ======================= КРЫЛО, рисунок 2: звезда улиц к площадке =======================
// Все места крыла сходятся лучами к маленькой площадке с колодцем посреди крыла; дома стоят клиньями между лучами.
function wing2Plan() {
  const P = plan('L'), C = [-41.57, 8];
  P.square(hexPoly(C, 5), 'Площадка у колодца'); P.features.push({ type: 'well', p: C });
  P.street([[-30.31, -17.5], [-34.64, -20], [-38.97, -22.5]], 5.2);                 // хребет: косая улица блока насквозь
  P.street([[-34.64, -20], [-34.64, 2], [-40.7, 5.5]], 3.46);                         // от неё к площадке (внутри уже)
  P.street([[-30.31, 32.5], [-34.64, 30]], 5.2); P.street([[-34.64, 30], [-38.97, 27.5], [-38.97, 12]], 3.46);   // от нижнего места блока
  P.street([[-47.63, 27.5], [-43.3, 25]], 5.2); P.street([[-43.3, 25], [-38.97, 22.5]], 3.46);                    // от середины нижнего ребра
  P.street([[-56.29, 12.5], [-51.96, 10], [-46.5, 10]], 2.6, 'passage');              // проход у вершины к площадке
  row(P, 'Улица к площадке', 3, [-34.64, -55], 2, 1, 70, 112, [{ w: 6.5, d: 8, prog: [['dwelling', 0.55], ['kitchen', 0.45]], name: 'Дом' }, { w: 6, d: 7, prog: [['shop', 0.55], ['bedroom', 0.45]], door: 1.5, name: 'Лавка' }], { minD: 3 });
  row(P, 'Улица к площадке', 3, [-34.64, -55], -2, -1, 70, 112, [{ w: 6, d: 5, prog: [['shop', 1]], door: 1.5, name: 'Лавочка' }, { w: 5, d: 5, prog: [['store', 1]], name: 'Кладовая' }], { minD: 3, minW: 3.5 });
  row(P, 'Улица от блока', 3, [-38.97, -55], -2, -1, 128, 152, [{ w: 7, d: 8, prog: [['workshop', 0.55], ['kitchen', 0.45]], door: 1.5, name: 'Мастерская свечника' }, { w: 5, d: 7, prog: [['dwelling', 1]], name: 'Домик' }], { minD: 3 });
  row(P, 'Улица от блока', 3, [-38.97, -55], 2, 1, 128, 150, [{ w: 5, d: 5, prog: [['dwelling', 1]], name: 'Домик' }], { minD: 3, minW: 3.5 });
  row(P, 'Косая улица', 7, [-30.31, -17.5], 3, 1, 0, 24, [{ w: 6.5, d: 7, prog: [['dwelling', 0.55], ['kitchen', 0.45]], name: 'Дом' }]);
  row(P, 'Косая улица', 7, [-30.31, -17.5], -3, -1, 6, 24, [{ w: 6, d: 7, prog: [['workshop', 1]], door: 1.5, name: 'Мастерская' }], { minD: 3 });
  row(P, 'Проход у вершины', 0, [-51.96, 10], -3, -1, 0, 7, [{ w: 5.5, d: 6, prog: [['dwelling', 1]], name: 'Домик' }], { minD: 3 });
  row(P, 'Проход у вершины', 0, [-51.96, 10], 3, 1, 0, 7, [{ w: 5.5, d: 5, prog: [['store', 1]], name: 'Сарай' }], { minD: 3 });
  row(P, 'Нижний тупичок', 11, [-38.97, 42.5], -2, -1, 2, 14, [{ w: 6, d: 6, prog: [['dwelling', 1]], name: 'Домик' }], { minD: 3 });
  row(P, 'Нижний тупичок', 11, [-38.97, 42.5], 2, 1, 2, 14, [{ w: 6, d: 5, prog: [['workshop', 1]], name: 'Мастерская' }], { minD: 3 });
  row(P, 'Косая с нижнего ребра', 11, [-47.63, 27.5], -3, -1, 2, 16, [{ w: 6, d: 6, prog: [['dwelling', 1]], name: 'Дом' }], { minD: 3 });
  row(P, 'Косая с нижнего ребра', 11, [-47.63, 27.5], 3, 1, 2, 16, [{ w: 5, d: 5, prog: [['store', 1]], name: 'Сарай' }], { minD: 3 });
  return P;
}

// ======================= РИСУНКИ 3: свободные улицы, дома рядами от улицы, дворы внутри =======================
// От гексов — только контур детали и места договора (на хребтовых местах улица выходит перпендикулярно краю).
// Внутри — прямые улицы с редкими изломами под любым углом (как в старых городах); дома ставит rows.js. Ширины: хребет 5,2 м, переулок 3 м, проулок 2,2 м.
const L = (w, types, name, door) => ({ w, types, name, door });
const SHOPS = [L(5.5, ['shop', 'kitchen', 'bedroom'], 'Лавка', 1.5), L(6.5, ['shop', 'dwelling', 'store'], 'Лавка', 2), L(5, ['dwelling', 'kitchen', 'bedroom'], 'Дом'), L(7, ['tavern', 'kitchen', 'store'], 'Харчевня', 1.5)];
const SHOPS2 = [L(6, ['shop', 'kitchen', 'bedroom'], 'Лавка', 2), L(5.5, ['bakery', 'store', 'bedroom'], 'Пекарня', 1.5), L(7.5, ['hall', 'kitchen', 'store'], 'Палата цеха', 1.5), L(5.5, ['shop', 'dwelling', 'kitchen'], 'Лавка', 1.5)];
const LANE = [L(5, ['dwelling', 'kitchen', 'bedroom'], 'Дом'), L(6, ['workshop', 'kitchen', 'store'], 'Мастерская', 1.5), L(4.5, ['dwelling', 'bedroom'], 'Дом')];
const CRAFT = [L(6, ['workshop', 'store', 'kitchen'], 'Мастерская', 1.5), L(5, ['dwelling', 'kitchen', 'bedroom'], 'Дом'), L(7, ['workshop', 'workshop', 'store'], 'Мастерская', 2)];
const ALLEY = [L(4.5, ['dwelling', 'bedroom'], 'Домишко'), L(5.5, ['dwelling', 'kitchen'], 'Дом'), L(4.5, ['store', 'store'], 'Сарай')];

// Блок 3: главная улица север–юг с лёгким изломом; поперечная улица идёт прямо от левого бокового места к правому
// и пересекает главную на рыночной площади. Проулок от верхнего левого места спускается к поперечной, в него
// упирается переулок от левого бокового места; от правого бокового — переулок к главной, в него выходит проулок
// от верхнего правого места; от нижнего левого — проулок к поперечной. Нижнее правое место закрыто домами.
function block3Plan() {
  const P = plan('T');
  const streets = [
    { name: 'Главная улица', rank: 0, w: 5.2, depth: 10.5, lotsL: SHOPS, lotsR: SHOPS2, pts: [[0, -55], [0, -38], [1.2, -18], [0, -9], [0, -5]] },
    { name: 'Поперечная улица', rank: 1, w: 5.2, depth: 9, depthL: 13, lotsL: LANE, lotsR: CRAFT, pts: [[-30.31, -17.5], [-27.7, -16], [27.7, -16], [30.31, -17.5]] },
    { name: 'Переулок к главной', rank: 2, w: 3, depth: 8.5, lots: CRAFT, pts: [[30.31, -37.5], [27.7, -36], [17.32, -36], [0, -37.5]] },
    { name: 'Переулок', rank: 2, w: 3, depth: 8.5, lots: LANE, pts: [[-30.31, -37.5], [-27.7, -36], [-17.32, -34]] },
    { name: 'Верхний проулок', rank: 3, w: 2.2, depth: 7.5, lots: ALLEY, pts: [[-17.32, -55], [-17.32, -34], [-15.5, -16]] },
    { name: 'Правый проулок', rank: 3, w: 2.2, depth: 7.5, lots: ALLEY, pts: [[17.32, -55], [17.32, -36]] },
    { name: 'Нижний проулок', rank: 3, w: 2.2, depth: 7.5, lots: ALLEY, pts: [[-17.32, -5], [-17.32, -9], [-15.5, -16]] },
  ].map(s => street({ ...s, straight: true }));
  const squares = [{ name: 'Рыночная площадь', poly: [[-6.5, -21], [7.5, -21], [7.5, -11.5], [-6.5, -11.5]] }];
  P.streets.push(...streets); P.squares.push(...squares);
  P.features.push({ type: 'well', p: [4.6, -19] });
  return rowsFill(P, { streets, squares, centers: hexCenters('T') });
}

// Крыло 3: косая улица блока проходит верхний угол насквозь; нижняя улица с изломом идёт от нижнего места основания
// к середине нижнего ребра; их связывает средняя улица вдоль крыла. К площадке с колодцем на ней сходятся
// проулки от вершины и от среднего места основания; от верхнего ребра — проулок к ней же выше. Нижнее место закрыто.
function wing3Plan() {
  const P = plan('L');
  const streets = [
    { name: 'Косая улица', rank: 0, w: 5.2, depth: 10, lots: SHOPS, pts: [[-30.31, -17.5], [-38.97, -22.5]] },
    { name: 'Нижняя улица', rank: 0, w: 5.2, depth: 9, depthR: 13, lotsL: SHOPS2, lotsR: LANE, pts: [[-30.31, 32.5], [-32.9, 31], [-45.03, 26], [-47.63, 27.5]] },
    { name: 'Средняя улица', rank: 1, w: 4, depth: 11, lotsL: CRAFT, lotsR: LANE, pts: [[-34.64, -20], [-39.5, 8.5], [-39, 27.5]] },
    { name: 'Верхний проулок', rank: 3, w: 2.2, depth: 7.5, lots: ALLEY, pts: [[-47.63, -7.5], [-45.03, -6], [-37.5, -4]] },
    { name: 'Проулок от вершины', rank: 3, w: 2.2, depth: 7.5, lots: ALLEY, pts: [[-56.29, 12.5], [-53.69, 11], [-42.5, 8.5]] },
    { name: 'Проулок от основания', rank: 3, w: 2.2, depth: 7.5, lots: ALLEY, pts: [[-30.31, 12.5], [-32.91, 11], [-36.5, 9.5]] },
  ].map(s => street({ ...s, straight: true }));
  const squares = [{ name: 'Площадка у колодца', poly: [[-43, 5.5], [-36, 5.5], [-36, 11.5], [-43, 11.5]] }];
  P.streets.push(...streets); P.squares.push(...squares);
  P.features.push({ type: 'well', p: [-41.2, 7.4] });
  return rowsFill(P, { streets, squares, centers: hexCenters('L') });
}

export const PLANS = { block: blockPlan, wing: wingPlan, block2: block2Plan, wing2: wing2Plan, block3: block3Plan, wing3: wing3Plan };