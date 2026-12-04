// Текстуры рисунков деталей: SVG-рисунок из песочницы растеризуется один раз в картинку заданной плотности
// (пикселей на метр). Уровни детализации — грубый, подробный и тактический; дальше рисуем только спрайты.
import * as PIXI from 'pixi.js'
import { renderDrawing } from '@sandbox/town/drawing-svg.js'
import { patterns } from '@sandbox/town/paint.js'

export type DrawingKey = 'block' | 'block2' | 'block3' | 'wing' | 'wing2' | 'wing3'
export const LOD_PPM = { low: 3, high: 12, tactical: 36 } as const   // пикселей на метр
export type Lod = keyof typeof LOD_PPM
type Box = [number, number, number, number]

export interface DrawingTexture { texture: PIXI.Texture; box: Box; ppm: number }

// содержимое SVG рисунка считается один раз (план, стены, двери, окна) и переиспользуется для всех плотностей
const svgCache = new Map<DrawingKey, { body: string; box: Box }>()
function drawingSvg(key: DrawingKey) {
  let c = svgCache.get(key)
  if (!c) {
    const D = renderDrawing(key)
    c = { body: patterns(D.clip('pc')) + `<g clip-path="url(#pc)">${D.g}</g>`, box: D.box as Box }
    svgCache.set(key, c)
  }
  return c
}

// рисунок → холст: рамка box в метрах, ppm пикселей на метр
async function rasterize({ body, box }: { body: string; box: Box }, ppm: number): Promise<HTMLCanvasElement> {
  const [x0, y0, x1, y1] = box, w = Math.ceil((x1 - x0) * ppm), h = Math.ceil((y1 - y0) * ppm)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}">${body}</svg>`
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image(); img.src = url; await img.decode()
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h
    cv.getContext('2d')!.drawImage(img, 0, 0, w, h)
    return cv
  } finally { URL.revokeObjectURL(url) }
}

const texCache = new Map<string, Promise<DrawingTexture>>()
export function drawingTexture(key: DrawingKey, lod: Lod): Promise<DrawingTexture> {
  const id = key + '|' + lod
  let p = texCache.get(id)
  if (!p) {
    p = (async () => {
      const art = drawingSvg(key), ppm = LOD_PPM[lod]
      const texture = PIXI.Texture.from(await rasterize(art, ppm))
      texture.source.scaleMode = 'linear'
      return { texture, box: art.box, ppm }
    })()
    texCache.set(id, p)
  }
  return p
}
