// Раскладка города: кварталы (с поворотом и зеркалом) из песочницы → по 4 детали на квартал с рисунками.
// Координаты — метры, как в песочнице. Матрица детали: сдвиг в центр квартала · зеркало · поворот · место детали.
import { setSeed } from '@sandbox/core/random.js'
import { town } from '@sandbox/town/town.js'
import { buildParCity } from '@sandbox/town/parcity.js'
import { tileCenter, quarterPieces } from '@sandbox/town/geom.js'
import type { DrawingKey } from './cityTextures'

type Matrix = [number, number, number, number, number, number]
export interface PiecePlacement { key: DrawingKey; matrix: Matrix; quarter: [number, number] }
export interface CityLayout { pieces: PiecePlacement[]; quarters: { Q: number; R: number; center: [number, number] }[] }

interface Quarter { Q: number; R: number; rk: number; m: number }

// застройка: просторная (рисунки 1–2), плотная (рисунок 3) или вперемешку
export type CityStyle = 'mixed' | 'dense' | 'open'
const ART: Record<CityStyle, { block: DrawingKey[]; wing: DrawingKey[] }> = {
  mixed: { block: ['block', 'block2', 'block3'], wing: ['wing', 'wing2', 'wing3'] },
  dense: { block: ['block3'], wing: ['wing3'] },
  open: { block: ['block', 'block2'], wing: ['wing', 'wing2'] },
}
// какой рисунок у детали (T, B — блоки, L, R — крылья) — по хэшу квартала, детали и сида (как на странице parcity)
function pickArt(q: Quarter, piece: string, seed: number, style: CityStyle): DrawingKey {
  const h = Math.imul(q.Q * 73856093 ^ q.R * 19349663 ^ piece.charCodeAt(0) * 83492791 ^ seed * 2654435761, 1) >>> 0
  const set = piece === 'T' || piece === 'B' ? ART[style].block : ART[style].wing
  return set[(h >>> 7) % set.length]!
}

export function buildCityLayout(radius: number, seed: number, rotMode: 'none' | '120' | '60' = '120', style: CityStyle = 'mixed'): CityLayout {
  setSeed(1); town.R = radius
  const X = buildParCity({ R: radius, seed, rotMode, contract: 'all' })
  const pieces: PiecePlacement[] = [], quarters: CityLayout['quarters'] = []
  for (const q of X.quarters as Quarter[]) {
    const [cx, cy] = tileCenter(10 * q.Q, 10 * q.R) as [number, number]
    quarters.push({ Q: q.Q, R: q.R, center: [cx, cy] })
    for (const [piece, [a, b, c, d, e, f]] of quarterPieces(q.rk, q.m) as [string, Matrix][]) {
      pieces.push({ key: pickArt(q, piece, seed, style), matrix: [a, b, c, d, cx + e, cy + f], quarter: [q.Q, q.R] })
    }
  }
  return { pieces, quarters }
}
