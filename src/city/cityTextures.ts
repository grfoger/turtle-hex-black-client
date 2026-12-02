// Текстуры рисунков деталей: SVG-рисунок из песочницы растеризуется один раз в картинку заданной плотности
// (пикселей на метр). Два уровня детализации — грубый и подробный; дальше рисуем только спрайты.
import * as PIXI from 'pixi.js'
import { renderDrawing } from '@sandbox/town/drawing-svg.js'
import { patterns } from '@sandbox/town/paint.js'

export type DrawingKey = 'block' | 'block2' | 'block3' | 'wing' | 'wing2' | 'wing3'
export const DRAWINGS: DrawingKey[] = ['block', 'block2', 'block3', 'wing', 'wing2', 'wing3']
export const LOD_PPM = { low: 3, high: 12, tactical: 36 } as const   // пикселей на метр
export type Lod = keyof typeof LOD_PPM

export interface DrawingTexture { texture: PIXI.Texture; box: [number, number, number, number]; ppm: number }

// SVG-строки рисунков считаются один раз (план, стены, двери, окна) и переиспользуются для всех плотностей
const svgCache = new Map<DrawingKey, { svg: string; box: [number, number, number, number] }>()
function drawingSVG(key: DrawingKey) {
  let c = svgCache.get(key)
  if (!c) {
    const D = renderDrawing(key)
    const [x0, y0, x1, y1] = D.box as [number, number, number, number]
    const defs = (patterns() as string).replace('</defs>', D.clip('pc') + '</defs>')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}">${defs}<g clip-path="url(#pc)">${D.g}</g></svg>`
    c = { svg, box: [x0, y0, x1, y1] }
    svgCache.set(key, c)
  }
  return c
}

async function rasterize(svg: string, w: number, h: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([svg.replace('<svg ', `<svg width="${w}" height="${h}" `)], { type: 'image/svg+xml' }))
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
      const { svg, box } = drawingSVG(key), ppm = LOD_PPM[lod]
      const cv = await rasterize(svg, Math.ceil((box[2] - box[0]) * ppm), Math.ceil((box[3] - box[1]) * ppm))
      const texture = PIXI.Texture.from(cv)
      texture.source.scaleMode = 'linear'
      return { texture, box, ppm }
    })()
    texCache.set(id, p)
  }
  return p
}
