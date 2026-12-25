<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { streakUnit } from '../lib/streaks'
import { useStreaks } from '../lib/useStreaks'
import StreakBadge from './StreakBadge.vue'

/** Строка стриков в ленте: значок и число. Пока стриков нет, её нет совсем. */
const { items } = useStreaks()
</script>

<template>
  <RouterLink
    v-if="items?.length"
    to="/streaks"
    aria-label="Стрики"
    class="card flex gap-2.5 px-3 py-3 overflow-x-auto no-scrollbar"
  >
    <span
      v-for="item in items"
      :key="item.streak.id"
      class="flex-1 shrink-0 flex items-center gap-2"
      :aria-label="`${item.title}: ${item.result.current} ${streakUnit(item.streak.per, item.result.current)}`"
    >
      <StreakBadge :icon="item.icon" :color="item.color" :avoid="item.streak.mode === 'avoid'" :size="32" />
      <span class="flex flex-col">
        <span class="text-[17px] leading-5 font-semibold text-fg tabular-nums">{{ item.result.current }}</span>
        <span class="text-[11px] leading-[13px] text-fg-subtle">
          {{ streakUnit(item.streak.per, item.result.current) }}
        </span>
      </span>
    </span>
  </RouterLink>
</template>
