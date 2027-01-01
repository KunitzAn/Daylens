<script setup lang="ts">
import { Pencil, X } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import StreakBadge from '../components/StreakBadge.vue'
import StreakDots from '../components/StreakDots.vue'
import StreakSheet from '../components/StreakSheet.vue'
import StreakStats from '../components/StreakStats.vue'
import { formatDateHuman, formatDateRange, formatDayMonth, shiftDate, weekStart, WEEKDAY_LABELS } from '../lib/date'
import { streakDay, streakUnit, type StreakWeek } from '../lib/streaks'
import { recordDate, useStreaks } from '../lib/useStreaks'

/** Один стрик: счёт, все недели с начала и самые длинные серии. */
const props = defineProps<{ id: string }>()
const router = useRouter()
const { items } = useStreaks()
const item = computed(() => items.value?.find((i) => i.streak.id === props.id) ?? null)
const editing = ref(false)

const PAGE = 8
const shownWeeks = ref(PAGE)

interface WeekRow {
  monday: string
  label: string
  week: StreakWeek | undefined
  /** Неделя внутри серии — на цветной полосе; полосы соседних недель срастаются. */
  inRun: boolean
}

const rows = computed<WeekRow[]>(() => {
  const i = item.value
  if (!i) return []
  const weekly = i.streak.per === 'week'
  const byMonday = new Map(i.result.weeks.map((w) => [w.monday, w]))
  const first = weekStart(i.result.start)
  const out: WeekRow[] = []
  for (let monday = weekStart(i.today); monday >= first; monday = shiftDate(monday, -7)) {
    out.push({
      monday,
      label: formatDateRange(monday, shiftDate(monday, 6)),
      week: byMonday.get(monday),
      inRun: weekly && i.result.runs.some((r) => r.start <= monday && monday <= r.end),
    })
  }
  return out
})
const visibleRows = computed(() => rows.value.slice(0, shownWeeks.value))

const summary = computed(() => {
  const i = item.value
  if (!i) return ''
  const { result, streak } = i
  const run = result.runs.at(-1)
  const length = (n: number) => `${n} ${streakUnit(streak.per, n)}`
  if (result.current === 0) {
    if (result.lastBreak) return `Прошлый: ${length(result.lastBreak.length)}. Рекорд: ${length(result.best)}.`
    return streak.per === 'week' && streak.mode === 'avoid'
      ? 'Первая неделя засчитается, когда закончится.'
      : 'Начнётся с первого засчитанного дня.'
  }
  const from = `С ${formatDateHuman(run!.start)}.`
  if (result.goal !== null) {
    const left = result.goal - result.current
    return left > 0 ? `${from} До цели ${length(left)}.` : `${from} Цель достигнута.`
  }
  return result.current === result.best ? `${from} Это рекорд.` : `${from} Рекорд: ${length(result.best)}.`
})

const progress = computed(() => {
  const result = item.value?.result
  return result && result.goal !== null ? result.current / result.goal : null
})

const longest = computed(() => {
  const i = item.value
  if (!i || i.result.runs.length < 2) return []
  return [...i.result.runs]
    .sort((a, b) => b.length - a.length || (a.start < b.start ? 1 : -1))
    .slice(0, 3)
    .map((r) => ({
      key: r.start,
      label: `${r.length} ${streakUnit(i.streak.per, r.length)}`,
      share: (r.length / i.result.best) * 100,
      dates: r.ongoing ? `с ${formatDayMonth(r.start)}` : formatDateRange(r.start, r.end),
    }))
})

const hasMissed = computed(() => {
  const i = item.value
  if (!i) return false
  return visibleRows.value.some((row) =>
    Array.from({ length: 7 }, (_, d) => shiftDate(row.monday, d)).some(
      (date) => streakDay(i.streak, i.result.start, i.entryByDate, date, i.today) === 'unknown',
    ),
  )
})
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-24 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-3">
      <PageHeader :title="item?.title ?? 'Стрик'" back="/streaks">
        <button
          v-if="item"
          type="button"
          aria-label="Изменить стрик"
          @click="editing = true"
          class="press -mr-2 w-10 h-10 rounded-full flex items-center justify-center text-fg-muted shrink-0 hover:bg-muted"
        >
          <Pencil :size="18" />
        </button>
      </PageHeader>

      <p v-if="items && !item" class="py-10 text-center text-sm text-fg-subtle">Такого стрика больше нет.</p>

      <template v-else-if="item">
        <section class="card px-4 py-5 flex flex-col gap-4">
          <div class="flex items-center gap-2.5">
            <StreakBadge :icon="item.icon" :color="item.color" :avoid="item.streak.mode === 'avoid'" :size="32" :progress="progress" />
            <p class="text-sm text-fg-muted">{{ item.rule }}</p>
          </div>
          <p class="flex items-baseline gap-2.5 text-fg">
            <span class="text-[72px] leading-[64px] font-semibold tracking-[-0.04em] tabular-nums">{{ item.result.current }}</span>
            <span class="text-xl font-semibold">{{ streakUnit(item.streak.per, item.result.current) }} подряд</span>
          </p>
          <p class="text-[13px] text-fg-subtle">{{ summary }}</p>
          <StreakStats
            v-if="item.result.goal !== null"
            class="border-t border-line pt-4"
            :result="item.result"
            :goal="item.result.goal"
            :per="item.streak.per"
          />
        </section>

        <section class="card px-2 py-4 flex flex-col">
          <h2 class="px-2 pb-3 text-sm font-semibold text-fg">По неделям</h2>
          <div class="flex items-center gap-1.5 px-2 pb-1" aria-hidden="true">
            <span class="w-[82px] shrink-0" />
            <span class="flex-1 flex">
              <span
                v-for="(day, i) in WEEKDAY_LABELS"
                :key="day"
                class="flex-1 text-center text-[11px]"
                :class="shiftDate(weekStart(item.today), i) === item.today ? 'text-fg font-semibold' : 'text-fg-subtle'"
              >
                {{ day }}
              </span>
            </span>
            <span v-if="item.streak.per === 'week'" class="w-8 shrink-0" />
          </div>
          <div
            v-for="(row, i) in visibleRows"
            :key="row.monday"
            class="flex items-center gap-1.5 px-2 py-1.5"
            :style="
              row.inRun
                ? {
                    backgroundColor: `color-mix(in oklab, ${item.color} 16%, var(--surface))`,
                    borderRadius: `${visibleRows[i - 1]?.inRun ? '0 0' : '12px 12px'} ${visibleRows[i + 1]?.inRun ? '0 0' : '12px 12px'}`,
                  }
                : undefined
            "
          >
            <span class="w-[82px] shrink-0 text-xs text-fg-muted whitespace-nowrap tabular-nums">{{ row.label }}</span>
            <StreakDots
              class="flex-1"
              all-days
              :size="22"
              :rule="item.streak"
              :result="item.result"
              :entry-by-date="item.entryByDate"
              :monday="row.monday"
              :today="item.today"
              :color="item.color"
              :on-tint="row.inRun"
              @pick="router.push(`/day/${recordDate(item, $event)}`)"
            />
            <span
              v-if="row.week"
              class="w-8 shrink-0 text-right text-[13px] font-semibold tabular-nums"
              :class="row.inRun ? 'text-fg' : 'text-fg-subtle'"
            >
              {{ row.week.count }}/{{ row.week.target }}
            </span>
          </div>
          <button
            v-if="rows.length > shownWeeks"
            type="button"
            @click="shownWeeks += PAGE * 2"
            class="mx-2 mt-3 py-2.5 rounded-control bg-muted text-sm font-medium text-fg-muted"
          >
            Показать ещё
          </button>
          <p v-if="hasMissed || (item.streak.mode === 'avoid' && item.streak.per === 'day')" class="px-2 pt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-subtle">
            <span v-if="hasMissed" class="inline-flex items-center gap-1.5">
              <span class="w-3 h-3 rounded-full border-[1.5px] border-dashed border-fg-faint" /> пропущен, нет настроения
            </span>
            <span v-if="item.streak.mode === 'avoid' && item.streak.per === 'day'" class="inline-flex items-center gap-1">
              <X :size="12" :stroke-width="2.4" /> была отметка
            </span>
          </p>
          <p class="px-2 pt-2 text-xs text-fg-subtle">
            Нажмите на любой день, чтобы поправить запись. Стрик пересчитается.
            <template v-if="item.recordShift">Откроется запись следующего дня: отметка в ней — за предыдущий.</template>
          </p>
        </section>

        <section v-if="longest.length" class="card p-4 flex flex-col gap-3">
          <h2 class="text-sm font-semibold text-fg">Самые длинные</h2>
          <div v-for="run in longest" :key="run.key" class="flex items-center gap-3 text-[13px]">
            <span class="w-[76px] shrink-0 font-semibold text-fg">{{ run.label }}</span>
            <span class="flex-1">
              <span class="block h-1.5 rounded-full" :style="{ width: `${run.share}%`, backgroundColor: item.color }" />
            </span>
            <span class="shrink-0 min-w-24 text-right text-fg-subtle">{{ run.dates }}</span>
          </div>
        </section>
      </template>
    </div>

    <StreakSheet v-model:open="editing" :streak="item?.streak ?? null" @removed="router.replace('/streaks')" />
  </main>
</template>
