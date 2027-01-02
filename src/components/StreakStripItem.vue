<script setup lang="ts">
import { streakUnit } from '../lib/streaks'
import { useMilestone } from '../lib/useMilestone'
import type { StreakItem } from '../lib/useStreaks'
import RollingNumber from './RollingNumber.vue'
import Sparks from './Sparks.vue'
import StreakBadge from './StreakBadge.vue'

const props = defineProps<{ item: StreakItem }>()
const bursts = useMilestone(() => props.item)
</script>

<template>
  <span
    class="flex-1 shrink-0 flex items-center gap-2"
    :aria-label="`${item.title}: ${item.result.current} ${streakUnit(item.streak.per, item.result.current)}`"
  >
    <span class="relative">
      <StreakBadge :icon="item.icon" :color="item.color" :avoid="item.streak.mode === 'avoid'" :size="32" />
      <!-- Ждём, пока доедет переход с формы дня. -->
      <Sparks v-if="bursts" :key="bursts" :reach="25" :delay="350" />
    </span>
    <span class="flex flex-col">
      <span class="text-[17px] leading-5 font-semibold text-fg tabular-nums">
        <RollingNumber :text="String(item.result.current)" />
      </span>
      <span class="text-[11px] leading-[13px] text-fg-subtle">
        {{ streakUnit(item.streak.per, item.result.current) }}
      </span>
    </span>
  </span>
</template>
