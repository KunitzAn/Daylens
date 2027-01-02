<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { weekStart } from '../lib/date'
import { streakUnit } from '../lib/streaks'
import { streakStatus, type StreakItem } from '../lib/useStreaks'
import { useMilestone } from '../lib/useMilestone'
import RollingNumber from './RollingNumber.vue'
import Sparks from './Sparks.vue'
import StreakBadge from './StreakBadge.vue'
import StreakDots from './StreakDots.vue'
import StreakStats from './StreakStats.vue'

const props = defineProps<{
  item: StreakItem
  /** Сегодня без отметки стрик прервётся — голографический край. Он на экране один. */
  urgent: boolean
}>()
const emit = defineEmits<{ today: [] }>()
const router = useRouter()
const bursts = useMilestone(() => props.item)

const path = computed(() => `/streaks/${props.item.streak.id}`)
const goal = computed(() => props.item.result.goal)
const progress = computed(() => (goal.value === null ? null : props.item.result.current / goal.value))
// Без цели рекорд — рядом с правилом: ради одного числа отдельная строка ни к чему.
const subtitle = computed(() => {
  const { best } = props.item.result
  if (goal.value !== null || best === 0) return props.item.rule
  return `${props.item.rule} · рекорд ${best} ${streakUnit(props.item.streak.per, best)}`
})
const status = computed(() => streakStatus(props.item))
const week = computed(() => (props.item.streak.per === 'week' ? props.item.result.weeks.at(-1) : undefined))
</script>

<template>
  <section
    class="px-4 py-3.5 flex flex-col gap-[11px]"
    :class="urgent ? 'holo rounded-card shadow-card' : 'card'"
    @click="router.push(path)"
  >
    <RouterLink :to="path" @click.stop class="flex items-center gap-3">
      <span class="relative">
        <StreakBadge :icon="item.icon" :color="item.color" :avoid="item.streak.mode === 'avoid'" :progress="progress" />
        <Sparks v-if="bursts" :key="bursts" :reach="42" :delay="250" />
      </span>
      <span class="flex-1 min-w-0">
        <span class="block truncate text-[15px] leading-5 font-semibold text-fg">{{ item.title }}</span>
        <span class="block text-xs leading-snug text-fg-subtle">{{ subtitle }}</span>
      </span>
      <span class="shrink-0 flex flex-col items-end">
        <span class="text-[28px] leading-7 font-semibold tracking-tight text-fg tabular-nums">
          <RollingNumber :text="String(item.result.current)" />
        </span>
        <span class="text-xs leading-[14px] text-fg-subtle">{{ streakUnit(item.streak.per, item.result.current) }}</span>
      </span>
    </RouterLink>

    <StreakStats v-if="goal !== null" :result="item.result" :goal="goal" :per="item.streak.per" />

    <StreakDots
      labels
      :rule="item.streak"
      :result="item.result"
      :entry-by-date="item.entryByDate"
      :monday="weekStart(item.today)"
      :today="item.today"
      :color="item.color"
      :quick="item.quickTagId !== null"
      @pick="emit('today')"
    />

    <div class="flex items-center justify-between gap-3 text-xs text-fg-muted">
      <p>{{ status }}</p>
      <span v-if="week" aria-hidden="true" class="shrink-0 flex gap-1">
        <span
          v-for="i in week.target"
          :key="i"
          class="w-[18px] h-[5px] rounded-full transition-colors duration-300"
          :style="{ backgroundColor: i <= week.count ? item.color : 'var(--muted)' }"
        />
      </span>
    </div>
  </section>
</template>
