<script setup lang="ts">
import { computed, ref } from 'vue'
import type { TagScale } from '../lib/db'

/**
 * Ряд 0–10. Тап — выбрать, повторный тап по выбранному — снять (пустая
 * шкала — «не отмечено», и это не ноль). Можно вести пальцем вдоль ряда:
 * значение едет за ним, как ползунок.
 *
 * Ряд закрашивается до выбранного значения нарастающей заливкой цвета
 * раздела — видно не только «какое число», но и «сколько это от шкалы».
 */
const props = defineProps<{ scale: TagScale; color: string; label: string }>()
const model = defineModel<number | null>({ required: true })

const values = computed(() => {
  const list: number[] = []
  for (let v = props.scale.min; v <= props.scale.max; v += props.scale.step) list.push(v)
  return list
})

const row = ref<HTMLElement | null>(null)
let dragging = false
let moved = false
let startCell = 0
let startValue: number | null = null

function valueAt(clientX: number): number {
  const rect = row.value!.getBoundingClientRect()
  const share = Math.min(0.999, Math.max(0, (clientX - rect.left) / rect.width))
  return values.value[Math.floor(share * values.value.length)]!
}

function onPointerDown(event: PointerEvent) {
  dragging = true
  moved = false
  startCell = valueAt(event.clientX)
  startValue = model.value
  row.value?.setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  if (!dragging) return
  const v = valueAt(event.clientX)
  // Протяжкой считаем только уход с той клетки, где палец опустился:
  // дрожание пальца внутри одной клетки — это всё ещё тап.
  if (v !== startCell) moved = true
  if (moved) model.value = v
}

function onPointerUp() {
  if (!dragging) return
  dragging = false
  // Тап по уже выбранному — снять значение.
  if (!moved) model.value = startValue === startCell ? null : startCell
}

function onPointerCancel() {
  // Браузер забрал жест себе (вертикальная прокрутка) — возвращаем как было.
  if (dragging) model.value = startValue
  dragging = false
}

function onKey(event: KeyboardEvent) {
  const current = model.value ?? props.scale.min - props.scale.step
  if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
    model.value = Math.min(props.scale.max, current + props.scale.step)
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
    model.value = Math.max(props.scale.min, current - props.scale.step)
  } else if (event.key === 'Backspace' || event.key === 'Delete') {
    model.value = null
  } else return
  event.preventDefault()
}

function cellStyle(v: number): Record<string, string> {
  if (model.value === null || v > model.value) return {}
  if (v === model.value) return { backgroundColor: props.color, color: '#fff' }
  // Ниже выбранного — нарастающая заливка: от едва заметной у нуля до
  // половинной у соседа выбранного.
  const share = model.value === props.scale.min ? 0 : (v - props.scale.min) / (model.value - props.scale.min)
  return { backgroundColor: `color-mix(in oklab, ${props.color} ${Math.round(14 + share * 40)}%, var(--muted))` }
}
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <!-- touch-action: pan-y — вертикальную прокрутку оставляем браузеру,
         горизонтальное движение пальца забираем под ползунок. swipe-ignore —
         для шторки: иначе она перехватывала бы его, решая, не закрывают ли её. -->
    <div
      ref="row"
      data-reka-swipe-ignore
      role="slider"
      tabindex="0"
      :aria-label="label"
      :aria-valuemin="scale.min"
      :aria-valuemax="scale.max"
      :aria-valuenow="model ?? undefined"
      :aria-valuetext="model === null ? 'не отмечено' : String(model)"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @keydown="onKey"
      class="grid gap-[3px] touch-pan-y select-none outline-none rounded-[10px] focus-visible:ring-2 focus-visible:ring-fg"
      :style="{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }"
    >
      <span
        v-for="v in values"
        :key="v"
        class="h-10 rounded-[8px] flex items-center justify-center text-[13px] tabular-nums transition-[background-color,color,scale] duration-200"
        :class="[
          model === v ? 'font-bold scale-105' : 'font-medium',
          model === null || v > model ? 'bg-muted text-fg-subtle' : model === v ? '' : 'text-fg',
        ]"
        :style="cellStyle(v)"
      >
        {{ v }}
      </span>
    </div>
    <div v-if="scale.lowLabel || scale.highLabel" class="flex justify-between gap-3 text-[11px] text-fg-subtle">
      <span class="truncate">{{ scale.lowLabel }}</span>
      <span class="truncate text-right">{{ scale.highLabel }}</span>
    </div>
  </div>
</template>
