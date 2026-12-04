<template>
  <div ref="host" class="city-map"></div>
</template>

<script setup lang="ts">
// Город на PixiJS: каждая деталь квартала — спрайт с текстурой своего рисунка (поворот и зеркало — матрицей).
// Камера в метрах; при приближении спрайты переключаются на подробные текстуры.
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as PIXI from 'pixi.js'
import { Viewport } from 'pixi-viewport'
import { QR } from '@sandbox/town/geom.js'
import { S } from '@sandbox/town/walls.js'
import { buildCityLayout, type CityLayout, type CityStyle } from '@/city/cityLayout'
import { drawingTexture, LOD_PPM, type DrawingKey, type DrawingTexture, type Lod } from '@/city/cityTextures'

const props = defineProps<{ radius: number; seed: number; rotMode: 'none' | '120' | '60'; grid: boolean; fabric: CityStyle }>()
const emit = defineEmits<{ (e: 'status', s: string): void }>()
const host = ref<HTMLDivElement>()
let app: PIXI.Application | null = null
let viewport: Viewport
let world: PIXI.Container
let grid: PIXI.Graphics | null = null
let sprites: { sprite: PIXI.Sprite; key: DrawingKey }[] = []
let used: DrawingKey[] = []          // рисунки, которые есть в городе: текстуры грузим только для них
let lod: Lod = 'low'

onMounted(async () => {
  const el = host.value!
  app = new PIXI.Application()
  await app.init({ resizeTo: el, background: 0xe9e4d8, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true })
  el.appendChild(app.canvas)
  viewport = new Viewport({ screenWidth: el.clientWidth, screenHeight: el.clientHeight, events: app.renderer.events, passiveWheel: false })
  viewport.drag().pinch().wheel().decelerate().clampZoom({ minScale: 0.2, maxScale: 60 })
  app.stage.addChild(viewport)
  world = new PIXI.Container(); viewport.addChild(world)
  grid = new PIXI.Graphics(); viewport.addChild(grid)
  viewport.on('zoomed', updateLod)
  viewport.on('moved', drawGrid); viewport.on('zoomed', drawGrid)
  window.addEventListener('resize', onResize)
  await build()
})
onBeforeUnmount(() => { window.removeEventListener('resize', onResize); app?.destroy(true, { children: true }); app = null })
watch(() => [props.radius, props.seed, props.rotMode, props.fabric], () => { void build() })
watch(() => props.grid, drawGrid)

function onResize() { if (host.value) viewport.resize(host.value.clientWidth, host.value.clientHeight) }
const loadTextures = async (want: Lod): Promise<Record<string, DrawingTexture>> =>
  Object.fromEntries(await Promise.all(used.map(async k => [k, await drawingTexture(k, want)])))
// спрайт рисунка в рамке box (метры) при плотности текстуры ppm
const fitSprite = (sprite: PIXI.Sprite, t: DrawingTexture) => { sprite.texture = t.texture; sprite.position.set(t.box[0], t.box[1]); sprite.scale.set(1 / t.ppm) }

async function build() {
  const t0 = performance.now()
  emit('status', 'раскладка города…')
  const layout = buildCityLayout(props.radius, props.seed, props.rotMode, props.fabric)
  emit('status', 'рисунки деталей…')
  used = [...new Set(layout.pieces.map(p => p.key))]
  const tex = await loadTextures(lod)
  world.removeChildren().forEach(c => c.destroy())
  placePieces(layout, tex)
  world.addChild(quarterOutlines(layout))
  fitCamera()
  emit('status', `кварталов ${layout.quarters.length}, деталей ${layout.pieces.length}, ${Math.round(performance.now() - t0)} мс`)
  void updateLod(); drawGrid()
}
// каждая деталь — контейнер с матрицей детали и спрайтом рисунка внутри
function placePieces(layout: CityLayout, tex: Record<string, DrawingTexture>) {
  sprites = []
  for (const p of layout.pieces) {
    const holder = new PIXI.Container(), sprite = new PIXI.Sprite()
    holder.setFromMatrix(new PIXI.Matrix(...p.matrix))
    fitSprite(sprite, tex[p.key]!)
    holder.addChild(sprite); world.addChild(holder); sprites.push({ sprite, key: p.key })
  }
}
// контуры кварталов — тонко, для ориентации
function quarterOutlines(layout: CityLayout) {
  const g = new PIXI.Graphics()
  for (const { center: [x, y] } of layout.quarters) g.poly(Array.from({ length: 6 }, (_, i) => [x + QR * Math.cos(i * Math.PI / 3), y + QR * Math.sin(i * Math.PI / 3)]).flat())
  return g.stroke({ width: 0.4, color: 0x2c2c2a, alpha: 0.25 })
}
function fitCamera() {
  const ext = (props.radius + 1) * 100 * 1.2
  viewport.worldWidth = ext * 2; viewport.worldHeight = ext * 2
  viewport.fit(true, ext * 1.6, ext * 1.6); viewport.moveCenter(0, 25)
}

// уровень детализации: сколько экранных пикселей приходится на метр
async function updateLod() {
  const pxPerM = viewport.scale.x * (window.devicePixelRatio || 1)
  const want: Lod = pxPerM > LOD_PPM.high * 1.5 ? 'tactical' : pxPerM > LOD_PPM.low * 1.5 ? 'high' : 'low'
  if (want === lod) return
  lod = want
  const tex = await loadTextures(want)
  if (lod !== want) return
  for (const s of sprites) fitSprite(s.sprite, tex[s.key]!)
}

// Тактическая сетка: гексы 1 м (плоский верх, центры toPx(q,r,S)) — те же, на которых стоят стены, двери и окна.
// Рисуется только видимая часть; появляется при приближении, толщина линий — в экранных пикселях.
const SQ3 = Math.sqrt(3)
// у каждой клетки рисуем три ребра (вершины 0→1→2→3): соседи дорисуют остальные
const VX = [0, 1, 2, 3].map(k => S * Math.cos(k * Math.PI / 3)), VY = [0, 1, 2, 3].map(k => S * Math.sin(k * Math.PI / 3))
function drawGrid() {
  if (!grid) return
  const css = viewport.scale.x                       // CSS-пикселей на метр
  const alpha = props.grid ? Math.min(1, Math.max(0, (css - 10) / 15)) * 0.35 : 0
  grid.clear(); grid.visible = alpha > 0
  if (!grid.visible) return
  const b = viewport.getVisibleBounds()
  const q0 = Math.floor(b.x / (1.5 * S)) - 1, q1 = Math.ceil((b.x + b.width) / (1.5 * S)) + 1
  for (let q = q0; q <= q1; q++) {
    const x = 1.5 * S * q
    const r0 = Math.floor(b.y - q / 2) - 1, r1 = Math.ceil(b.y + b.height - q / 2) + 1
    for (let r = r0; r <= r1; r++) {
      const y = SQ3 * S * (r + q / 2)
      grid.moveTo(x + VX[0]!, y + VY[0]!).lineTo(x + VX[1]!, y + VY[1]!).lineTo(x + VX[2]!, y + VY[2]!).lineTo(x + VX[3]!, y + VY[3]!)
    }
  }
  grid.stroke({ width: 1 / css, color: 0x1e1b16, alpha })
}
</script>

<style scoped>
.city-map { width: 100%; height: 100%; overflow: hidden; position: relative; }
</style>
