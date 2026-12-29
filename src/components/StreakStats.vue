<script setup lang="ts">
import { Check } from '@lucide/vue'
import { computed } from 'vue'
import type { Streak } from '../lib/db'
import { streakUnit, type StreakResult } from '../lib/streaks'

/** Цель, попытки и рекорд — у стрика с целью. */
const props = defineProps<{ result: StreakResult; goal: number; per: Streak['per'] }>()

const stats = computed(() => [
  { label: 'Цель', value: props.goal, unit: streakUnit(props.per, props.goal), done: props.result.current >= props.goal },
  { label: 'Попытки', value: props.result.attempts, unit: '', done: false },
  { label: 'Рекорд', value: props.result.best, unit: streakUnit(props.per, props.result.best), done: false },
])
</script>

<template>
  <dl class="grid grid-cols-3 gap-2">
    <div v-for="stat in stats" :key="stat.label" class="min-w-0 flex flex-col">
      <dt class="text-xs text-fg-subtle">{{ stat.label }}</dt>
      <dd class="flex items-baseline gap-1 whitespace-nowrap">
        <span class="text-[17px] font-semibold text-fg tabular-nums">{{ stat.value }}</span>
        <span class="text-xs text-fg-subtle">{{ stat.unit }}</span>
        <Check v-if="stat.done" :size="14" :stroke-width="3" class="self-center text-fg" role="img" aria-label="достигнута" />
      </dd>
    </div>
  </dl>
</template>
