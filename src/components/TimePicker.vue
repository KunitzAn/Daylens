<script setup lang="ts">
import { Moon, Sun } from '@lucide/vue'
import type { DayTime } from '../lib/db'
import { DAY_TIMES } from '../lib/scales'

/** Время приёма: днём, вечером или оба раза — поэтому кнопки, а не сегменты. */
defineProps<{ label: string }>()
const times = defineModel<DayTime[]>({ required: true })

const ICONS = { day: Sun, evening: Moon }

function toggle(time: DayTime) {
  times.value = times.value.includes(time) ? times.value.filter((t) => t !== time) : [...times.value, time]
}
</script>

<template>
  <div role="group" :aria-label="`${label}: время приёма`" class="flex gap-1.5">
    <button
      v-for="time in DAY_TIMES"
      :key="time.value"
      type="button"
      :aria-pressed="times.includes(time.value)"
      @click="toggle(time.value)"
      class="press h-9 rounded-full px-3 flex items-center gap-1.5 text-xs font-semibold transition-colors"
      :class="times.includes(time.value) ? 'bg-ink text-on-ink' : 'bg-muted text-fg-muted'"
    >
      <component :is="ICONS[time.value]" :size="14" :stroke-width="2.2" />
      {{ time.label }}
    </button>
  </div>
</template>
