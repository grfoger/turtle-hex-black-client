// Город из кварталов 100 м: размер, районы (по координатам) и улицы на рёбрах кварталов (каждое ребро решает само).
// Чистые функции: всё зависит только от сида, радиуса города и координат.
import { DIRS, hexDist, dirIndex, canonEdge } from '../core/hex.js';
import { hash, strHash } from '../core/random.js';

const NS = strHash('town');
export const town = { R: 4 }; // радиус города в кварталах

export const inTown = (Q, R) => hexDist([Q, R], [0, 0]) <= town.R;
// квартал на одной из 6 главных осей (или центр)
const onAxis = (Q, R, j) => { const [a, b] = DIRS[j]; const t = a ? Q / a : R / b; return t >= 0 && Number.isInteger(t) && t * a === Q && t * b === R; };

export function districtOf(Q, R) {
  if (!inTown(Q, R)) return null;
  const d = hexDist([Q, R], [0, 0]);
  if (d === 0) return town.R >= 1 ? 'market' : 'tavern';
  if (d === 1) {
    const i = dirIndex([0, 0], [Q, R]), th = Math.floor(hash(NS, 1) * 6), tp = (th + 2 + Math.floor(hash(NS, 2) * 3)) % 6;
    if (i === th) return 'townhall'; if (i === tp) return 'temple';
  }
  if (d >= 2 && DIRS.some((_, j) => onAxis(Q, R, j)) && hash(NS, 3, Q, R) < 0.3) return 'tavern';
  const x = d / town.R + (hash(NS, 4, Q, R) - 0.5) * 0.35;
  return x < 0.4 ? 'rich' : x < 0.75 ? 'middle' : 'poor';
}

// ребро «к центру» квартала: гарантированная улица → весь город связан
function toward(Q, R) {
  const d = hexDist([Q, R], [0, 0]); if (!d) return -1;
  const c = DIRS.map((v, j) => j).filter(j => hexDist([Q + DIRS[j][0], R + DIRS[j][1]], [0, 0]) < d);
  return c[Math.floor(hash(NS, 5, Q, R) * c.length)];
}

// улицы на ребре: { слот: '=' главная | '.' обычная }. Решает само ребро по своей каноничной записи → одинаково с обеих сторон.
export function edgeStreets(Q, R, e) {
  const [q0, r0, ce] = canonEdge(Q, R, e), q1 = q0 + DIRS[ce][0], r1 = r0 + DIRS[ce][1];
  const A = districtOf(q0, r0), B = districtOf(q1, r1), res = {};
  if (!A && !B) return res;
  // главные улицы — по 6 осям от центра, выходят из города воротами
  if (onAxis(q0, r0, ce) || onAxis(q0, r0, (ce + 3) % 6)) { res[0] = '='; return res; }
  if (!A || !B) return res; // граница города без ворот → стена
  const h = (...n) => hash(NS, 10, q0, r0, ce, ...n);
  const p = (toward(q0, r0) === ce || toward(q1, r1) === (ce + 3) % 6) ? 1 : (DISTRICTS[A].density + DISTRICTS[B].density) / 2;
  if (h(1) < p) {
    const s = Math.floor(h(2) * 3) - 1; res[s] = '.';
    if (h(3) < 0.15) res[s === 0 ? (h(4) < 0.5 ? -1 : 1) : -s] = '.';
  }
  return res;
}

// ---- районы: особые берут ручные модули, обычные строятся по шаблону ----
// density — шанс улицы на ребре; jitter — извилистость улиц; alleys — число переулков;
// front/back — что стоит вдоль улицы и в глубине квартала: [тип, вероятность, иначе тип]
export const DISTRICTS = {
  market: { name: 'Рынок', color: '#e3a64a', modules: ['market'], density: 1 },
  townhall: { name: 'Ратуша', color: '#8e3b46', modules: ['townhall'], density: 0.7 },
  temple: { name: 'Храм', color: '#6d63a8', modules: ['temple'], density: 0.6 },
  tavern: { name: 'Таверна', color: '#c0662b', modules: ['tavern'], density: 0.6 },
  rich: { name: 'Богатые дома', color: '#9c5a3c', density: 0.4, jitter: 0.4, alleys: 1, front: ['H', 0.85, 'g'], back: ['g', 1, 'g'], fill: 'H' },
  middle: { name: 'Средний достаток', color: '#b89270', density: 0.5, jitter: 1, alleys: 1, front: ['h', 0.92, 'S'], back: ['h', 0.45, 'g'], fill: 'h' },
  poor: { name: 'Бедняки', color: '#958b7e', density: 0.55, jitter: 2.2, alleys: 3, front: ['p', 1, 'p'], back: ['p', 0.75, 'g'], fill: 'p' },
};
