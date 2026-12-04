// Общая отрисовка в стиле «настольная игра»: узоры полов, брусчатка, обстановка комнат. Чистые функции → SVG-строки.
import { rngFrom, strHash } from '../core/random.js';

// типы помещений: название и узор пола
export const ROOM = {
  shop: { name: 'Лавка', floor: 'plank' }, dwelling: { name: 'Горница', floor: 'plank' }, kitchen: { name: 'Кухня', floor: 'tile' },
  workshop: { name: 'Мастерская', floor: 'stone' }, bakery: { name: 'Пекарня', floor: 'tile' }, bedroom: { name: 'Спальня', floor: 'plank' },
  tavern: { name: 'Зал таверны', floor: 'plank' }, store: { name: 'Кладовая', floor: 'stone' }, hall: { name: 'Зал гильдии', floor: 'tile' },
  stable: { name: 'Конюшня', floor: 'stone' }, market: { name: 'Крытый рынок', floor: 'stone' },
};
const f2 = v => v.toFixed(3);

// ---------- узоры полов (поворачиваются вместе с домом) ----------
const pattern = (id, w, h, rot, body) => `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse"${rot ? ' ' + rot : ''}>${body}</pattern>`;
const slabs = (list, rx) => list.map(([x, y, w, h, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${c}"/>`).join('');

// доски: 4 полосы по 0,3 м разного тона, стыки вразбежку, пара сучков
const planks = (id, rot) => pattern(id, 2.4, 1.2, rot,
  ['#d6b48b', '#cfab80', '#dbbb94', '#c9a378'].map((c, i) => {
    const y = i * 0.3, joint = [0.7, 1.9, 1.2, 0.3][i];
    return `<rect y="${y}" width="2.4" height="0.3" fill="${c}"/>` +
      `<line x1="0" y1="${y + 0.295}" x2="2.4" y2="${y + 0.295}" stroke="#a9845a" stroke-width="0.025"/>` +
      `<line x1="${joint}" y1="${y}" x2="${joint}" y2="${y + 0.3}" stroke="#a9845a" stroke-width="0.03"/>`;
  }).join('') +
  `<circle cx="0.4" cy="0.15" r="0.03" fill="#8f6c45"/><circle cx="1.6" cy="0.75" r="0.03" fill="#8f6c45"/>`);
// плитка 0,6 м в шахматку
const tiles = (id, rot) => pattern(id, 1.2, 1.2, rot, `<rect width="1.2" height="1.2" fill="#bfb09a"/>` +
  [[0, 0, '#e6d9c4'], [0.6, 0, '#d4c3a8'], [0, 0.6, '#d4c3a8'], [0.6, 0.6, '#e6d9c4']]
    .map(([x, y, c]) => `<rect x="${x + 0.03}" y="${y + 0.03}" width="0.54" height="0.54" fill="${c}"/>`).join(''));
// каменные плиты
const stones = (id, rot) => pattern(id, 2, 1.6, rot, `<rect width="2" height="1.6" fill="#8e877b"/>` + slabs([
  [0.04, 0.04, 0.9, 0.72, '#b4ada1'], [0.98, 0.04, 0.98, 0.72, '#a9a296'], [0.04, 0.8, 0.62, 0.76, '#a39c90'],
  [0.7, 0.8, 0.8, 0.76, '#b8b1a5'], [1.54, 0.8, 0.42, 0.76, '#aca599']], 0.06));
// двор: крупные плиты, без поворота
const YARD = pattern('yard', 3, 2.4, '', `<rect width="3" height="2.4" fill="#a49880"/>` + slabs([
  [0.05, 0.05, 1.4, 1.1, '#c9bda2'], [1.5, 0.05, 1.45, 1.1, '#c2b69b'], [0.05, 1.2, 0.9, 1.15, '#bfb397'],
  [1, 1.2, 1.2, 1.15, '#cbbfa5'], [2.25, 1.2, 0.7, 1.15, '#c5b99e']], 0.1));
// тень предметов (sh), размытая тень стен (wsh), отсвет огня (glow)
const EFFECTS =
  `<filter id="sh" x="-100000" y="-100000" width="200000" height="200000" filterUnits="userSpaceOnUse"><feGaussianBlur in="SourceAlpha" stdDeviation="0.12"/><feOffset dx="0.12" dy="0.16"/><feComponentTransfer><feFuncA type="linear" slope="0.45"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
  `<filter id="wsh" x="-100000" y="-100000" width="200000" height="200000" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="0.22"/></filter>` +
  `<radialGradient id="glow"><stop offset="0" stop-color="#ffd36a"/><stop offset="0.5" stop-color="#f08a3a"/><stop offset="1" stop-color="#b8402a"/></radialGradient>`;

// узоры для 12 углов поворота (id = plank0..11, tile0..11, stone0..11), двор, эффекты и clip
export function patterns(clip = '') {
  let d = '';
  for (let k = 0; k < 12; k++) {
    const rot = `patternTransform="rotate(${k * 30})"`;
    d += planks(`plank${k}`, rot) + tiles(`tile${k}`, rot) + stones(`stone${k}`, rot);
  }
  return `<defs>${d}${YARD}${EFFECTS}${clip}</defs>`;
}

// ---------- брусчатка: отдельные камни в клетках улиц ----------
export function cobbles(isStreet, tone, [x0, y0, x1, y1] = [-16, -16, 16, 16]) {
  const rng = rngFrom(strHash('cobble'), tone.length);
  const pal = tone === 'lane' ? ['#cfc4ad', '#d8cdb6', '#c6bba3', '#ddd3bd'] : ['#b9ad96', '#c4b8a0', '#ab9f88', '#cfc3ab', '#b3a790'];
  let s = '';
  for (let x = x0; x <= x1; x += 0.5) for (let y = y0; y <= y1; y += 0.45) {
    const jx = x + (Math.floor(y / 0.45) % 2 ? 0.25 : 0) + (rng() - 0.5) * 0.08, jy = y + (rng() - 0.5) * 0.06;
    if (!isStreet(jx, jy)) continue;
    const fill = pal[Math.floor(rng() * pal.length)], turn = f2((rng() - 0.5) * 14);
    s += `<rect x="${f2(jx - 0.21)}" y="${f2(jy - 0.17)}" width="0.42" height="0.34" rx="0.1" fill="${fill}" transform="rotate(${turn} ${f2(jx)} ${f2(jy)})"/>`;
  }
  return s;
}

// ---------- предметы: рисуем в системе комнаты (x — вдоль фасада, y — вглубь от улицы) ----------
const R = (x, y, w, h, fill, ex = '') => `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" fill="${fill}" ${ex}/>`;
const line = (x1, y1, x2, y2, stroke, width, ex = '') => `<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" stroke="${stroke}" stroke-width="${width}"${ex}/>`;
const wood = (x, y, w, h, c = '#a8743f') => R(x, y, w, h, c, 'rx="0.06" stroke="#5c3d1f" stroke-width="0.05"') + line(x + 0.08, y + h * 0.35, x + w - 0.08, y + h * 0.35, '#8a5a2e', 0.025, ' opacity="0.6"');
const chair = (x, y) => R(x - 0.2, y - 0.2, 0.4, 0.4, '#8a5a2e', 'rx="0.07" stroke="#5c3d1f" stroke-width="0.04"') + R(x - 0.2, y - 0.2, 0.4, 0.08, '#6e4520');
export const barrel = (x, y, r = 0.32) =>
  `<circle cx="${f2(x)}" cy="${f2(y)}" r="${r}" fill="#9c6b3c" stroke="#4f3418" stroke-width="0.06"/>` +
  `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(r * 0.72)}" fill="none" stroke="#6e4a26" stroke-width="0.04"/>` +
  `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(r * 0.3)}" fill="#7d5530"/>`;
export const crate = (x, y, s = 0.6) => R(x, y, s, s, '#b88a52', 'stroke="#6b4a26" stroke-width="0.05"') +
  R(x + 0.06, y + 0.06, s - 0.12, s - 0.12, 'none', 'stroke="#8a6438" stroke-width="0.03"') +
  `<path d="M${f2(x + 0.06)},${f2(y + 0.06)}L${f2(x + s - 0.06)},${f2(y + s - 0.06)}" stroke="#8a6438" stroke-width="0.04"/>`;
export const sack = (x, y) => `<ellipse cx="${f2(x)}" cy="${f2(y)}" rx="0.28" ry="0.22" fill="#d9c79b" stroke="#a8935f" stroke-width="0.04"/>` +
  `<path d="M${f2(x - 0.08)},${f2(y - 0.2)}q0.08,-0.1 0.16,0" stroke="#a8935f" stroke-width="0.04" fill="none"/>`;
const rug = (x, y, w, h, c) => R(x, y, w, h, c, 'rx="0.08"') + R(x + 0.12, y + 0.12, w - 0.24, h - 0.24, 'none', 'stroke="#e8d7a8" stroke-width="0.05" stroke-dasharray="0.12 0.06"');
const hearth = (x, y, w, h) => R(x, y, w, h, '#8f8a80', 'rx="0.05" stroke="#5e5a53" stroke-width="0.06"') + R(x + 0.15, y + 0.15, w - 0.3, h - 0.3, '#3e3a36', 'rx="0.05"') +
  `<ellipse cx="${f2(x + w / 2)}" cy="${f2(y + h / 2)}" rx="${f2((w - 0.3) * 0.38)}" ry="${f2((h - 0.3) * 0.38)}" fill="url(#glow)"/>`;
// лестница: 8 ступеней и стрелка вверх
const stairs = (x, y, w, h) => {
  let s = R(x, y, w, h, '#b5926a', 'stroke="#5c3d1f" stroke-width="0.05"');
  for (let i = 1; i < 8; i++) s += line(x, y + i * h / 8, x + w, y + i * h / 8, '#6e4a26', 0.04);
  return s + `<path d="M${f2(x + w / 2)},${f2(y + h - 0.3)}V${f2(y + 0.35)}m-0.15,0.2l0.15,-0.2l0.15,0.2" stroke="#3e2a14" stroke-width="0.05" fill="none"/>`;
};
// полка с разноцветным товаром вдоль длинной стороны
const shelf = (x, y, w, h) => {
  let s = R(x, y, w, h, '#7a5230', 'stroke="#4f3418" stroke-width="0.04"');
  const n = Math.floor((w > h ? w : h) / 0.28);
  for (let i = 0; i < n; i++) {
    const c = ['#c94f3d', '#e3b23c', '#5c8fc4', '#8fb85a', '#d9d0bd'][i % 5];
    s += w > h ? R(x + 0.06 + i * 0.28, y + 0.06, 0.2, h - 0.12, c, 'rx="0.04"') : R(x + 0.06, y + 0.06 + i * 0.28, w - 0.12, 0.2, c, 'rx="0.04"');
  }
  return s;
};
const bed = (x, y, w, h, c) => R(x, y, w, h, '#7a5230', 'rx="0.08"') + R(x + 0.08, y + h * 0.3, w - 0.16, h * 0.66, c, 'rx="0.08"') +
  `<path d="M${f2(x + 0.15)},${f2(y + h * 0.55)}q${f2(w * 0.3)},0.15 ${f2(w - 0.3)},0" stroke="#0003" stroke-width="0.04" fill="none"/>` + R(x + 0.15, y + 0.1, w - 0.3, h * 0.2, '#f3efe4', 'rx="0.1"');
const bench = (x, y, w, h) => R(x, y, w, h, '#7d5530', 'rx="0.05"');

// ---------- обстановка комнат: { W, D — размер; x0..x1, y0..y1 — пол без отступа 0,3 м; cx, cy — центр } ----------
const FURNISH = {
  shop: ({ W, D, x0, y0, x1, y1 }) =>
    shelf(x0, y1 - 0.35, x1 - x0, 0.35) + shelf(x0, y0 + 0.9, 0.35, Math.max(0.6, D * 0.4)) +
    wood(x0 + 0.6, D * 0.48, Math.max(0.6, W - 2.2), 0.55, '#9c6a38') +
    crate(x1 - 0.8, y0 + 0.2) + sack(x1 - 1.3, y0 + 0.55) + barrel(x0 + 1.2, y1 - 0.9, 0.28),

  dwelling: ({ x0, y0, x1, y1, cx, cy }) =>
    rug(cx - 1.2, cy - 0.8, 2.4, 1.6, '#8c3b3b') + wood(cx - 0.6, cy - 0.35, 1.2, 0.7) +
    chair(cx - 0.85, cy) + chair(cx + 0.85, cy) + chair(cx, cy - 0.65) + chair(cx, cy + 0.65) +
    hearth(x1 - 0.65, y0 + 0.6, 0.65, 1.3) + wood(x0, y1 - 0.55, 1, 0.5, '#7d5530') + R(x0 + 0.3, y0, 1.4, 0.35, '#8a5a2e', 'rx="0.05"'),

  kitchen: ({ D, x0, y0, x1, y1, cx, cy }) =>
    hearth(x1 - 1.1, y1 - 1, 1.1, 1) + wood(cx - 0.7, cy - 0.3, 1.4, 0.6, '#b98b55') +
    barrel(x0 + 0.35, y1 - 0.35) + barrel(x0 + 1.05, y1 - 0.35, 0.28) + shelf(x1 - 0.3, y0 + 0.2, 0.3, Math.max(0.6, D - 1.8)) +
    (D > 2.4 ? stairs(x0, y0, 0.85, Math.min(2.2, D - 1.2)) : ''),

  workshop: ({ D, x0, y0, x1, y1, cx }) => {
    let s = wood(x0, y0 + 0.4, 0.7, Math.max(0.8, D - 1.2), '#a77a48') + R(x1 - 0.4, y0 + 0.4, 0.3, Math.max(0.6, D * 0.5), '#6e4a26') +
      crate(cx, y1 - 0.8) + crate(cx + 0.65, y1 - 0.75, 0.5);
    for (let i = 0; i < 4; i++) s += R(cx - 1.2, y0 + 0.6 + i * 0.22, 1.6, 0.16, '#c9a06a', 'rx="0.05" stroke="#8a6438" stroke-width="0.02"'); // доски на верстаке
    return s;
  },

  bakery: ({ W, x0, y0, x1, y1, cy }) =>
    `<rect x="${f2(x1 - 1.6)}" y="${f2(y0)}" width="1.6" height="1.4" rx="0.5" fill="#a3523a" stroke="#6b3020" stroke-width="0.06"/>` + // печь
    `<ellipse cx="${f2(x1 - 0.8)}" cy="${f2(y0 + 1.1)}" rx="0.45" ry="0.25" fill="url(#glow)"/>` +
    wood(x0 + 0.2, cy - 0.35, Math.max(0.8, W - 2.6), 0.7, '#c49a63') + sack(x0 + 0.4, y1 - 0.35) + sack(x0 + 0.95, y1 - 0.3) + shelf(x0, y0, 1.6, 0.3),

  bedroom: ({ W, D, x0, y0, x1, y1 }) =>
    bed(x0, y0 + 0.2, 1, 1.9, '#5b7fa6') + (W > 3 ? bed(x0 + 1.2, y0 + 0.2, 1, 1.9, '#8a6aa6') : '') +
    wood(x1 - 0.9, y1 - 0.5, 0.9, 0.45, '#7d5530') + R(x1 - 0.5, y0 + 0.2, 0.5, 1.1, '#6e4520', 'stroke="#4f3418" stroke-width="0.04"') +
    (D > 3.2 ? stairs(x1 - 0.9, y1 - 2.5, 0.85, 1.9) : ''),

  // таверна: до трёх столов с лавками, стойка у стены, бочки, камин
  tavern: ({ W, D, x0, y0, x1, y1 }) => {
    let s = '';
    for (const [tx, ty] of [[1.4, 1.4], [3.6, 1.4], [1.4, 3.6]]) {
      if (tx + 0.7 < W && ty + 0.6 < D) s += wood(tx - 0.6, ty - 0.4, 1.2, 0.8, '#9c6a38') + bench(tx - 0.6, ty - 0.75, 1.2, 0.25) + bench(tx - 0.6, ty + 0.5, 1.2, 0.25);
    }
    return s + wood(x1 - 0.7, y0 + 0.8, 0.55, Math.max(1, D - 2), '#8a5a2e') + barrel(x1 - 0.25, y0 + 0.4, 0.26) + barrel(x1 - 0.25, y1 - 0.3, 0.26) + hearth(x0, y1 - 1.2, 1.2, 0.9);
  },

  // зал гильдии: два длинных стола с лавками вдоль, стол старшин у дальней стены, камин
  hall: ({ W, D, y0, x1, y1, cx, cy }) => {
    let s = '';
    for (const tx of [W * 0.3, W * 0.62]) {
      if (D > 2.6) s += bench(tx - 0.95, y0 + 0.9, 0.3, D - 2.2) + wood(tx - 0.6, y0 + 0.9, 0.8, D - 2.2, '#9c6a38') + bench(tx + 0.25, y0 + 0.9, 0.3, D - 2.2);
    }
    return s + wood(cx - 1.4, y1 - 0.75, 2.8, 0.6, '#6e4520') + chair(cx - 0.8, y1 - 0.1) + chair(cx, y1 - 0.1) + chair(cx + 0.8, y1 - 0.1) +
      hearth(x1 - 0.7, cy - 0.7, 0.7, 1.4) + rug(cx - 0.8, y0 + 0.1, 1.6, 0.6, '#3c5f8c');
  },

  // крытый рынок: два ряда прилавков со случайным товаром, проход посередине
  market: ({ x0, y0, x1, y1 }, rng) => {
    const goods = [
      (tx, ty) => sack(tx + 0.45, ty + 0.35) + sack(tx + 1.1, ty + 0.35),
      (tx, ty) => crate(tx + 0.25, ty + 0.1, 0.5) + crate(tx + 0.9, ty + 0.12, 0.45),
      (tx, ty) => barrel(tx + 0.5, ty + 0.35, 0.25) + barrel(tx + 1.1, ty + 0.35, 0.25),
    ];
    let s = '';
    for (const ty of [y0 + 0.6, y1 - 1.3]) for (let tx = x0 + 0.4; tx + 1.6 < x1; tx += 2.1) {
      s += wood(tx, ty, 1.6, 0.7, '#a77a48') + goods[Math.floor(rng() * 3)](tx, ty);
    }
    return s;
  },

  // конюшня: стойла вдоль дальней стены (перегородки, ясли, солома), проход у входа
  stable: ({ W, D, x0, y0, x1, y1 }) => {
    const n = Math.max(1, Math.floor((W - 0.6) / 1.6)), sw = (W - 0.6) / n, sd = Math.min(2.6, D - 1.4);
    let s = '';
    for (let i = 0; i <= n; i++) s += R(x0 + i * sw - 0.05, y1 - sd, 0.1, sd, '#6e4520');
    for (let i = 0; i < n; i++) {
      s += R(x0 + i * sw + 0.1, y1 - 0.45, sw - 0.2, 0.35, '#8a5a2e', 'rx="0.05"') +
        `<ellipse cx="${f2(x0 + i * sw + sw / 2)}" cy="${f2(y1 - sd / 2)}" rx="${f2(sw * 0.35)}" ry="${f2(sd * 0.3)}" fill="#d9c27a" opacity="0.8"/>`;
    }
    return s + sack(x0 + 0.4, y0 + 0.4) + barrel(x1 - 0.4, y0 + 0.45, 0.28);
  },

  store: ({ D, x0, y0, x1, y1, cx }) =>
    crate(x0, y0) + crate(x0 + 0.65, y0) + crate(x0, y0 + 0.65, 0.55) + barrel(x1 - 0.35, y0 + 0.35) + barrel(x1 - 0.35, y0 + 1.05) +
    sack(cx, y1 - 0.3) + sack(cx + 0.55, y1 - 0.35) + (D > 2.4 ? stairs(x1 - 0.9, y1 - 2.2, 0.85, 1.9) : ''),
};

// обстановка комнаты W×D м типа type (SVG); rng — только для рынка
export function furnish(type, W, D, rng) {
  const draw = FURNISH[type];
  return draw ? draw({ W, D, x0: 0.3, y0: 0.3, x1: W - 0.3, y1: D - 0.3, cx: W / 2, cy: D / 2 }, rng) : '';
}
