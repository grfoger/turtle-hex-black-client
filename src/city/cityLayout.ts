// Раскладка города: кварталы (с поворотом и зеркалом) из песочницы → по 4 детали на квартал с рисунками.
// Координаты — метры, как в песочнице. Матрица детали: сдвиг в центр квартала · зеркало · поворот · место детали.
import { setSeed } from '@sandbox/core/random.js'
import { town } from '@sandbox/town/town.js'
import { buildParCity } from '@sandbox/town/parcity.js'
import { tileCenter } from '@sandbox/town/tiles.js'
import type { DrawingKey } from './cityTextures'

export interface PiecePlacement { key: DrawingKey; matrix: [number, number, number, number, number, number]; quarter: [number, number] }
export interface CityLayout { pieces: PiecePlacement[]; quarters: { Q: number; R: number; center: [number, number] }[] }

interface Quarter { Q: number; R: number; rk: number; m: number }

// какой из двух рисунков у детали — по хэшу квартала, детали и сида (как на странице parcity)
function pickArt(q: Quarter, piece: string, seed: number): DrawingKey {
  const h = Math.imul(q.Q * 73856093 ^ q.R * 19349663 ^ piece.charCodeAt(0) * 83492791 ^ seed * 2654435761, 1) >>> 0
  const pair: DrawingKey[] = piece === 'T' || piece === 'B' ? ['block', 'block2'] : ['wing', 'wing2']
  return pair[(h >>> 7) % 2]!
}

export function buildCityLayout(radius: number, seed: number, rotMode: 'none' | '120' | '60' = '120'): CityLayout {
  setSeed(1); town.R = radius
  const X = buildParCity({ R: radius, seed, rotMode, contract: 'all' })
  const pieces: PiecePlacement[] = [], quarters: CityLayout['quarters'] = []
  for (const q of X.quarters as Quarter[]) {
    const [cx, cy] = tileCenter(10 * q.Q, 10 * q.R) as [number, number]
    quarters.push({ Q: q.Q, R: q.R, center: [cx, cy] })
    const th = q.rk * Math.PI / 3, sx = q.m ? -1 : 1, cos = Math.cos(th), sin = Math.sin(th)
    const a = sx * cos, c = -sx * sin, b = sin, d = cos
    pieces.push({ key: pickArt(q, 'T', seed), matrix: [a, b, c, d, cx, cy], quarter: [q.Q, q.R] })
    pieces.push({ key: pickArt(q, 'B', seed), matrix: [a, b, c, d, cx + c * 50, cy + d * 50], quarter: [q.Q, q.R] })   // нижний блок = верхний на 50 м ниже
    pieces.push({ key: pickArt(q, 'L', seed), matrix: [a, b, c, d, cx, cy], quarter: [q.Q, q.R] })
    pieces.push({ key: pickArt(q, 'R', seed), matrix: [-a, -b, c, d, cx, cy], quarter: [q.Q, q.R] })                  // правое крыло = зеркало левого
  }
  return { pieces, quarters }
}
