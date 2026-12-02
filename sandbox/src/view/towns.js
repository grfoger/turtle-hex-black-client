// Городские кварталы на карте: поверх квартала 100 м (биом «город») — 4 детали parcity (2 блока + 2 крыла)
// с рисунками деталей. На уровне 10 м рисунки — картинки (растеризуются один раз, как текстуры в /city), иначе SVG
// карты не тянет тысячи элементов при каждом сдвиге. На уровне 1 м виден кусок одного-двух кварталов — там рисунок
// векторный (один раз кладётся в скрытые <defs>, на карте — <use>), чтобы стены и двери были чёткими над сеткой 1 м.
// Поворот квартала — 0/120/240° и зеркало: только так 100 детей квартала ложатся точно на свои места.
// Временное наполнение — пока не придумана сборка цельного гекса из блоков произвольной формы.
import { renderDrawing } from '../town/drawing-svg.js';
import { patterns } from '../town/paint.js';
import { hash } from '../core/random.js';

const KEYS = { block: ['block', 'block2', 'block3'], wing: ['wing', 'wing2', 'wing3'] }, ALL = [...KEYS.block, ...KEYS.wing], PPM = 8; // пикселей на метр
const art = new Map(); let loading = null, vectorReady = false, vectorLoading = false;
const drawings = new Map(), drawing = key => { if (!drawings.has(key)) drawings.set(key, renderDrawing(key)); return drawings.get(key); };

async function rasterize(key) {
  const D = drawing(key), [x0, y0, x1, y1] = D.box, w = Math.ceil((x1 - x0) * PPM), h = Math.ceil((y1 - y0) * PPM);
  const defs = patterns().replace('</defs>', D.clip('pc') + '</defs>');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}">${defs}<g clip-path="url(#pc)">${D.g}</g></svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try { const img = new Image(); img.src = url; await img.decode(); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(img, 0, 0, w, h); art.set(key, { url: cv.toDataURL('image/png'), box: D.box }); }
  finally { URL.revokeObjectURL(url); }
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
    let s = patterns().replace('</defs>', '');
    for (const k of ALL) { const D = drawing(k); s += D.clip('tclip-' + k) + `<g id="tdraw-${k}"><g clip-path="url(#tclip-${k})">${D.g}</g></g>`; }
    const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    host.setAttribute('width', '0'); host.setAttribute('height', '0'); host.style.position = 'absolute';
    host.innerHTML = s + '</defs>'; document.body.appendChild(host);
    vectorReady = true; onReady();
  }, 0);
  return false;
}
// SVG квартала (Q, R) уровня 100 м: (px, py) — центр квартала в единицах показанного уровня, (ox, oy) — центр окна,
// unit — метров в единице уровня (размер гекса уровня = 1), vector — векторный рисунок вместо картинки
export function townQuarterSvg(Q, R, px, py, ox, oy, unit, vector = false) {
  const h = hash(91, Q, R), rk = 2 * Math.floor(h * 3) % 6, m = Math.floor(h * 6) % 2, th = rk * Math.PI / 3, sx = m ? -1 : 1;
  const a = sx * Math.cos(th), b = Math.sin(th), c = -sx * Math.sin(th), d = Math.cos(th);
  const pick = (piece, set) => set[Math.floor(hash(92, Q, R, piece) * set.length) % set.length];
  const pieces = [[pick(1, KEYS.block), [a, b, c, d, 0, 0]], [pick(2, KEYS.block), [a, b, c, d, c * 50, d * 50]],   // нижний блок = верхний на 50 м ниже
    [pick(3, KEYS.wing), [a, b, c, d, 0, 0]], [pick(4, KEYS.wing), [-a, -b, c, d, 0, 0]]];                            // правое крыло = зеркало левого
  const tr = M => `translate(${(px - ox).toFixed(3)},${(py - oy).toFixed(3)}) scale(${(1 / unit).toFixed(6)}) matrix(${M.map(v => v.toFixed(6)).join(',')})`;
  return pieces.map(([key, M]) => {
    if (vector) return `<use href="#tdraw-${key}" transform="${tr(M)}" pointer-events="none"/>`;
    const A = art.get(key); if (!A) return ''; const [x0, y0, x1, y1] = A.box;
    return `<g transform="${tr(M)}" pointer-events="none"><image href="${A.url}" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" preserveAspectRatio="none"/></g>`; }).join('');
}
