<script setup lang="ts">
import { computed } from 'vue'
import type { ScalePoint, TagScale } from '../lib/db'
import { formatHour } from '../lib/points'
import { formatNumber, scaleShare } from '../lib/scales'

/** Как шкала менялась за день. mini — только линия, для чипа в ленте. */
const props = defineProps<{ points: ScalePoint[]; scale: TagScale; color: string; mini?: boolean }>()

/** Точки в процентах: x — по часам, y — от верха. Без часа хоть у одной — просто по порядку. */
const dots = computed(() => {
  // Час после полуночи идёт за 23-м: точки уже лежат по порядку дня.
  const hours: number[] = []
  for (const { hour } of props.points) {
    if (hour === null) break
    hours.push(hour < (hours.at(-1) ?? 0) ? hour + 24 : hour)
  }
  const timed = hours.length === props.points.length
  // Одинаковый отрезок дня у всех шкал — чтобы их кривые можно было сравнить.
  const from = props.mini ? hours[0]! : Math.min(8, hours[0] ?? 0)
  const to = props.mini ? hours.at(-1)! : Math.max(22, hours.at(-1) ?? 0)
  let labelled = -Infinity
  return props.points.map((p, i) => {
    const at = timed ? (hours[i]! - from) / (to - from) : i / (props.points.length - 1)
    // Подписи соседних часов наезжали бы друг на друга.
    const label = !timed || hours[i]! - labelled >= 2
    if (label && timed) labelled = hours[i]!
    return { ...p, x: at * 100, y: 100 - scaleShare(props.scale, p.value) * 100, label }
  })
})
const line = computed(() => dots.value.map((d, i) => `${i ? 'L' : 'M'}${d.x.toFixed(2)},${d.y.toFixed(2)}`).join(' '))
</script>

<template>
  <svg v-if="mini" viewBox="0 0 100 100" preserveAspectRatio="none" class="w-7 h-3 overflow-visible" aria-hidden="true">
    <path
      :d="line"
      fill="none"
      :stroke="color"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      vector-effect="non-scaling-stroke"
    />
  </svg>
  <div v-else class="px-4 pt-5 pb-5">
    <div class="curve-reveal relative h-14">
      <span aria-hidden="true" class="absolute -inset-x-4 bottom-0 h-px bg-line" />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
        <path :d="`${line} L${dots.at(-1)!.x},100 L${dots[0]!.x},100 Z`" :fill="color" opacity=".12" />
        <path
          :d="line"
          fill="none"
          :stroke="color"
          stroke-width="2.25"
          stroke-linecap="round"
          stroke-linejoin="round"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      <template v-for="dot in dots" :key="`${dot.hour}`">
        <span
          class="absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
          :style="{ left: `${dot.x}%`, top: `${dot.y}%`, backgroundColor: color }"
        />
        <span
          class="absolute -translate-x-1/2 -translate-y-[calc(100%+6px)] text-[11px] leading-none font-semibold text-fg tabular-nums"
          :style="{ left: `${dot.x}%`, top: `${dot.y}%` }"
        >
          {{ formatNumber(dot.value) }}
        </span>
        <span
          v-if="dot.label"
          class="absolute top-full mt-1.5 -translate-x-1/2 text-[10px] leading-none text-fg-subtle whitespace-nowrap tabular-nums"
          :style="{ left: `${dot.x}%` }"
        >
          {{ formatHour(dot.hour) }}
        </span>
      </template>
    </div>
  </div>
</template>
