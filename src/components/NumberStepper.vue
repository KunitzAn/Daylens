<script setup lang="ts">
import { Minus, Plus, X } from '@lucide/vue'
import { computed } from 'vue'
import type { TagScale } from '../lib/db'
import { clampToScale, formatScaleValue, scaleStartValue } from '../lib/scales'
import RollingNumber from './RollingNumber.vue'

/**
 * Шкала-число (часы сна): «−», значение, «+». Пустая — «не отмечено»;
 * первый же тап по «+» или «−» начинает с правдоподобного значения
 * (для сна — 8 ч), а не с нуля, иначе до обычной ночи пришлось бы
 * натапать шестнадцать раз.
 */
const props = defineProps<{ scale: TagScale; label: string }>()
const model = defineModel<number | null>({ required: true })

const display = computed(() => (model.value === null ? '—' : formatScaleValue(props.scale, model.value)))

function nudge(direction: 1 | -1) {
  if (model.value === null) {
    model.value = scaleStartValue(props.scale)
    return
  }
  model.value = clampToScale(props.scale, model.value + direction * props.scale.step)
}
</script>

<template>
  <div class="flex items-center gap-2">
    <button
      type="button"
      :aria-label="`${label}: меньше`"
      :disabled="model !== null && model <= scale.min"
      @click="nudge(-1)"
      class="press w-11 h-11 rounded-full bg-muted flex items-center justify-center text-fg disabled:opacity-35"
    >
      <Minus :size="18" />
    </button>
    <div class="flex-1 text-center text-[22px] font-semibold" :class="model === null ? 'text-fg-faint' : 'text-fg'">
      <RollingNumber :text="display" />
    </div>
    <button
      type="button"
      :aria-label="`${label}: больше`"
      :disabled="model !== null && model >= scale.max"
      @click="nudge(1)"
      class="press w-11 h-11 rounded-full bg-muted flex items-center justify-center text-fg disabled:opacity-35"
    >
      <Plus :size="18" />
    </button>
    <button
      v-if="model !== null"
      type="button"
      :aria-label="`${label}: очистить`"
      @click="model = null"
      class="w-8 h-11 flex items-center justify-center text-fg-faint hover:text-fg-muted"
    >
      <X :size="16" />
    </button>
    <span v-else class="w-8" aria-hidden="true" />
  </div>
</template>
