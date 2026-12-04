// Городские кварталы на карте: поверх квартала 100 м (биом «город») — 4 детали parcity (2 блока + 2 крыла)
// с рисунками деталей. На уровне 10 м рисунки — картинки (растеризуются один раз, как текстуры в /city), иначе SVG
// карты не тянет тысячи элементов при каждом сдвиге. На уровне 1 м виден кусок одного-двух кварталов — там рисунок
// векторный (один раз кладётся в скрытые <defs>, на карте — <use>), чтобы стены и двери были чёткими над сеткой 1 м.
// Поворот квартала — 0/120/240° и зеркало: только так 100 детей квартала ложатся точно на свои места.
// Временное наполнение — пока не придумана сборка цельного гекса из блоков произвольной формы.
import { renderDrawing } from '../town/drawing-svg.js';
import { patterns } from '../town/paint.js';
import { hash } from '../core/random.js';
import { quarterPieces } from '../town/geom.js';

const KEYS = { block: ['block', 'block2', 'block3'], wing: ['wing', 'wing2', 'wing3'] }, ALL = [...KEYS.block, ...KEYS.wing];
const PPM = 8; // пикселей на метр в картинке рисунка
const drawings = new Map(), art = new Map();
let loading = null, vectorReady = false, vectorLoading = false;
const drawing = key => {
  if (!drawings.has(key)) drawings.set(key, renderDrawing(key));
  return drawings.get(key);
};

// рисунок детали → картинка PNG (data-URL) размера рамки рисунка
async function rasterize(key) {
  const D = drawing(key), [x0, y0, x1, y1] = D.box, w = Math.ceil((x1 - x0) * PPM), h = Math.ceil((y1 - y0) * PPM);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}">${patterns(D.clip('pc'))}<g clip-path="url(#pc)">${D.g}</g></svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(img, 0, 0, w, h);
    art.set(key, { url: cv.toDataURL('image/png'), box: D.box });
  } finally { URL.revokeObjectURL(url); }
}
// картинки рисунков для уровня 10 м (один раз); onReady — перерисовать карту. true — готово
export function ensureTownArt(onReady) {
  if (!loading) loading = Promise.all(ALL.map(rasterize)).then(onReady, e => console.error('рисунки города:', e));
  return art.size === ALL.length;
}
// векторные рисунки для уровня 1 м: скрытый SVG с узорами и рисунками (один раз). true — готово
export function ensureTownVector(onReady) {
  if (vectorReady || vectorLoading) return vectorReady;
  vectorLoading = true;
  setTimeout(() => {                    // рисунки считаются ~1 с — не в кадре отрисовки
    const defs = ALL.map(k => { const D = drawing(k); return D.clip('tclip-' + k) + `<g id="tdraw-${k}"><g clip-path="url(#tclip-${k})">${D.g}</g></g>`; }).join('');
    const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    host.setAttribute('width', '0'); host.setAttribute('height', '0'); host.style.position = 'absolute';
    host.innerHTML = patterns(defs);
    document.body.appendChild(host);
    vectorReady = true; onReady();
  }, 0);
  return false;
}

// 4 детали квартала: [рисунок, матрица]; поворот 0/120/240°, зеркало и рисунок каждой детали — по хэшу квартала
function placedPieces(Q, R) {
  const h = hash(91, Q, R), rk = 2 * Math.floor(h * 3) % 6, m = Math.floor(h * 6) % 2;
  return quarterPieces(rk, m).map(([piece, M], i) => {
    const set = piece === 'T' || piece === 'B' ? KEYS.block : KEYS.wing;
    return [set[Math.floor(hash(92, Q, R, i + 1) * set.length) % set.length], M];
  });
}
// SVG квартала (Q, R) уровня 100 м: (px, py) — центр квартала в единицах показанного уровня, (ox, oy) — центр окна,
// unit — метров в единице уровня (размер гекса уровня = 1), vector — векторный рисунок вместо картинки
export function townQuarterSvg(Q, R, px, py, ox, oy, unit, vector = false) {
  const tr = M => `translate(${(px - ox).toFixed(3)},${(py - oy).toFixed(3)}) scale(${(1 / unit).toFixed(6)}) matrix(${M.map(v => v.toFixed(6)).join(',')})`;
  return placedPieces(Q, R).map(([key, M]) => {
    if (vector) return `<use href="#tdraw-${key}" transform="${tr(M)}" pointer-events="none"/>`;
    const A = art.get(key);
    if (!A) return '';
    const [x0, y0, x1, y1] = A.box;
    return `<g transform="${tr(M)}" pointer-events="none"><image href="${A.url}" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" preserveAspectRatio="none"/></g>`;
  }).join('');
}
