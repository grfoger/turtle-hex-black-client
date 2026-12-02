<template>
  <div class="city">
    <city-map :radius="radius" :seed="seed" :rot-mode="rotMode" :grid="grid" :fabric="fabric" @status="s => status = s" />
    <div class="panel">
      <b>Город</b>
      <label>Радиус <input v-model.number="radius" type="number" min="1" max="6" /></label>
      <label>Сид <input v-model.number="seed" type="number" /></label>
      <label>Повороты
        <select v-model="rotMode"><option value="none">без поворотов</option><option value="120">120° и зеркало</option><option value="60">любые 60°</option></select>
      </label>
      <label>Застройка
        <select v-model="fabric"><option value="mixed">вперемешку</option><option value="dense">плотная</option><option value="open">просторная</option></select>
      </label>
      <label><input v-model="grid" type="checkbox" /> тактическая сетка</label>
      <button @click="seed++">другой вариант</button>
      <span class="status">{{ status }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import CityMap from '@/components/CityMap.vue'
import type { CityStyle } from '@/city/cityLayout'
const radius = ref(2), seed = ref(1), rotMode = ref<'none' | '120' | '60'>('120'), status = ref(''), grid = ref(true), fabric = ref<CityStyle>('dense')
</script>

<style scoped>
.city { width: 100vw; height: 100vh; position: relative; font: 14px system-ui, sans-serif; }
.panel { position: absolute; top: 8px; left: 8px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; background: #fffd; padding: 6px 10px; border-radius: 6px; box-shadow: 0 1px 4px #0003; }
.panel input { width: 56px; }
.status { color: #555; font-size: 12px; }
</style>
