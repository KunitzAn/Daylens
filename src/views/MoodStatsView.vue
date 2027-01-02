<script setup lang="ts">
import { ChevronDown, ChevronLeft, ChevronRight } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import MoodPickSheet from '../components/MoodPickSheet.vue'
import MoodTile from '../components/MoodTile.vue'
import PageHeader from '../components/PageHeader.vue'
import Segmented from '../components/Segmented.vue'
import { db, type Category, type Entry, type Tag } from '../lib/db'
import { capitalizeFirst, formatDateHuman, formatDayShort, todayLocalDate } from '../lib/date'
import { resolveIcon } from '../lib/icons'
import { moodLevel } from '../lib/mood'
import { moodColor } from '../lib/moodColors'
import {
  buildAllTimeWindow,
  buildMonthWindow,
  buildYearWindow,
  currentMonthAnchor,
  shiftMonthAnchor,
  type MonthAnchor,
  type StatsScale,
  type StatsWindow,
} from '../lib/periods'
import { countedByDate } from '../lib/prevDay'
import { countMoodDays, longestMoodRuns, moodDays, tagMoodAffinity, type MoodRun } from '../lib/stats'
import { isEventTag } from '../lib/scales'
import { useLiveQuery } from '../lib/useLiveQuery'

const props = defineProps<{ level: string }>()
const router = useRouter()
const today = todayLocalDate()

const activeLevel = computed(() => {
  const n = Number(props.level)
  return n >= 1 && n <= 7 ? n : 4
})

function pickMood(level: number) {
  pickerOpen.value = false
  // replace, не push: смена настроения на этом экране — не новый экран,
  // а другой взгляд на тот же. «Назад» должно вернуть на /stats, а не
  // листать историю смен настроения.
  router.replace(`/stats/mood/${level}`)
}

const pickerOpen = ref(false)

const entries = useLiveQuery<Entry[]>(() => db.entries.filter((e) => e.deletedAt === null).toArray(), [])
const tags = useLiveQuery<Tag[]>(() => db.tags.toArray(), [])
const categories = useLiveQuery<Category[]>(() => db.categories.toArray(), [])

const entryByDate = computed(() => new Map(entries.value.map((e) => [e.date, e])))
const tagsById = computed(() => new Map(tags.value.map((t) => [t.id, t])))
const categoriesById = computed(() => new Map(categories.value.map((c) => [c.id, c])))

const SCALES: { value: StatsScale; label: string }[] = [
  { value: 'month', label: 'Месяц' },
  { value: 'year', label: 'Год' },
  { value: 'all', label: 'Всё время' },
]
const scale = ref<StatsScale>('month')
const monthAnchor = ref<MonthAnchor>(currentMonthAnchor(today))
const yearAnchor = ref(Number(today.slice(0, 4)))

const statsWindow = computed<StatsWindow>(() => {
  if (scale.value === 'month') return buildMonthWindow(monthAnchor.value, today)
  if (scale.value === 'year') return buildYearWindow(yearAnchor.value, today)
  return buildAllTimeWindow(entries.value.map((e) => e.date), today)
})

// Для тренда частоты; на «Всё время» предыдущего окна нет — сравнивать не с чем.
const previousWindow = computed<StatsWindow | null>(() => {
  if (scale.value === 'month') return buildMonthWindow(shiftMonthAnchor(monthAnchor.value, -1), today)
  if (scale.value === 'year') return buildYearWindow(yearAnchor.value - 1, today)
  return null
})

function goPrev() {
  if (scale.value === 'month') monthAnchor.value = shiftMonthAnchor(monthAnchor.value, -1)
  else if (scale.value === 'year') yearAnchor.value -= 1
}
function goNext() {
  if (!statsWindow.value.canGoNext) return
  if (scale.value === 'month') monthAnchor.value = shiftMonthAnchor(monthAnchor.value, 1)
  else if (scale.value === 'year') yearAnchor.value += 1
}

function pluralDays(n: number): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 14) return 'дней'
  if (mod10 === 1) return 'день'
  if (mod10 >= 2 && mod10 <= 4) return 'дня'
  return 'дней'
}

// --- Частота ---
const thisCount = computed(() => countMoodDays(entryByDate.value, statsWindow.value.dates, activeLevel.value))
const prevCount = computed(() =>
  previousWindow.value ? countMoodDays(entryByDate.value, previousWindow.value.dates, activeLevel.value) : null,
)
type Trend = { kind: 'percent'; percent: number } | { kind: 'new' } | { kind: 'flat' }
const trend = computed<Trend | null>(() => {
  if (prevCount.value === null) return null
  if (prevCount.value === 0) return thisCount.value > 0 ? { kind: 'new' } : { kind: 'flat' }
  return { kind: 'percent', percent: Math.round(((thisCount.value - prevCount.value) / prevCount.value) * 100) }
})
const frequencyUnitLabel = computed(() =>
  scale.value === 'month' ? 'в этом месяце' : scale.value === 'year' ? 'в этом году' : 'за всё время',
)

function tickHeight(share: number | null): string {
  if (share === null) return '25%'
  return share > 0 ? '100%' : '35%'
}
function tickColor(share: number | null): string {
  return share !== null && share > 0 ? moodColor(activeLevel.value) : 'var(--muted)'
}
function tickOpacity(share: number | null): number {
  return share !== null && share > 0 ? 0.35 + share * 0.65 : 1
}
const unitShares = computed(() =>
  statsWindow.value.units.map((unit) => {
    let filled = 0
    let matched = 0
    for (const date of unit.dates) {
      const entry = entryByDate.value.get(date)
      if (!entry || entry.mood === null) continue
      filled++
      if (entry.mood === activeLevel.value) matched++
    }
    return { key: unit.key, share: filled ? matched / filled : null }
  }),
)

// --- Самый длинный период ---
const runs = computed(() => longestMoodRuns(entryByDate.value, statsWindow.value.dates, activeLevel.value))
function formatRange(run: MoodRun): string {
  if (!run.startDate || !run.endDate) return '—'
  if (run.startDate === run.endDate) return capitalizeFirst(formatDateHuman(run.startDate))
  const sameYear = run.startDate.slice(0, 4) === run.endDate.slice(0, 4)
  if (sameYear) return `${capitalizeFirst(formatDateHuman(run.startDate))} – ${formatDateHuman(run.endDate)}`
  return `${formatDateHuman(run.startDate)} ${run.startDate.slice(0, 4)} – ${formatDateHuman(run.endDate)} ${run.endDate.slice(0, 4)}`
}

// --- Соответствующие действия ---
const TOP_AFFINITY_TAGS = 8
const showAllAffinityTags = ref(false)
const affinityRows = computed(() => {
  const raw = tagMoodAffinity(countedByDate(entries.value, tags.value), statsWindow.value.dates, activeLevel.value)
  return raw
    .map((row) => {
      const tag = tagsById.value.get(row.tagId)
      // Шкалы здесь не к месту: «встречалась в N днях» про них ничего не говорит.
      if (!tag || !isEventTag(tag)) return null
      const share = row.matchingTotal ? row.matchingDays / row.matchingTotal : 0
      const baselineShare = row.baselineTotal ? row.baselineDays / row.baselineTotal : 0
      return { tag, matchingDays: row.matchingDays, ratio: baselineShare > 0 ? share / baselineShare : null }
    })
    .filter((row): row is { tag: Tag; matchingDays: number; ratio: number | null } => row !== null)
    .sort((a, b) => b.matchingDays - a.matchingDays || a.tag.name.localeCompare(b.tag.name))
})
const visibleAffinityRows = computed(() =>
  showAllAffinityTags.value ? affinityRows.value : affinityRows.value.slice(0, TOP_AFFINITY_TAGS),
)

// --- Дни ---
const TOP_DAYS = 14
const showAllDays = ref(false)
const daysWithMood = computed(() => moodDays(entryByDate.value, statsWindow.value.dates, activeLevel.value))
const visibleDays = computed(() => (showAllDays.value ? daysWithMood.value : daysWithMood.value.slice(0, TOP_DAYS)))
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-12 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-3">
      <PageHeader back="/stats?view=mood">
        <template #title>
          <button
            type="button"
            @click="pickerOpen = true"
            class="press inline-flex items-center gap-2 rounded-full border border-line bg-surface pl-1.5 pr-3 py-1.5"
          >
            <MoodTile :level="activeLevel" :size="28" />
            <span class="text-[15px] font-semibold text-fg">{{ moodLevel(activeLevel)?.label }}</span>
            <ChevronDown :size="16" class="text-fg-subtle" />
          </button>
        </template>
      </PageHeader>

      <Segmented v-model="scale" :options="SCALES" />

      <div v-if="scale !== 'all'" class="flex items-center justify-between">
        <button
          type="button"
          aria-label="Предыдущий период"
          @click="goPrev"
          class="press w-9 h-9 rounded-full flex items-center justify-center text-fg-subtle hover:bg-muted"
        >
          <ChevronLeft :size="20" />
        </button>
        <p class="text-[15px] font-semibold text-fg">{{ statsWindow.title }}</p>
        <button
          type="button"
          aria-label="Следующий период"
          :disabled="!statsWindow.canGoNext"
          @click="goNext"
          class="press w-9 h-9 rounded-full flex items-center justify-center text-fg-subtle hover:bg-muted disabled:opacity-30"
        >
          <ChevronRight :size="20" />
        </button>
      </div>

      <section class="card p-4 flex flex-col gap-3">
        <h2 class="text-sm font-semibold text-fg">Частота</h2>
        <p v-if="statsWindow.dates.length === 0" class="text-sm text-fg-subtle">Данных за этот период нет.</p>
        <template v-else>
          <div class="flex items-end gap-[2px] h-10">
            <span
              v-for="u in unitShares"
              :key="u.key"
              class="flex-1 min-w-0 rounded-full transition-[height] duration-500"
              :style="{ height: tickHeight(u.share), backgroundColor: tickColor(u.share), opacity: tickOpacity(u.share) }"
            />
          </div>
          <div class="flex items-center gap-6">
            <div class="flex flex-col">
              <span class="text-[22px] leading-tight font-semibold text-fg tabular-nums">×{{ thisCount }}</span>
              <span class="text-xs text-fg-subtle">{{ frequencyUnitLabel }}</span>
            </div>
            <div v-if="trend" class="flex flex-col">
              <span class="text-[15px] font-semibold text-fg tabular-nums">
                <template v-if="trend.kind === 'percent'">{{ trend.percent > 0 ? '+' : '' }}{{ trend.percent }}%</template>
                <template v-else-if="trend.kind === 'new'">новое</template>
                <template v-else>0%</template>
              </span>
              <span class="text-xs text-fg-subtle">к {{ previousWindow?.title }}</span>
            </div>
          </div>
        </template>
      </section>

      <section class="card p-4 flex flex-col gap-3">
        <h2 class="text-sm font-semibold text-fg">Самый длинный период</h2>
        <p v-if="runs.withLevel.days === 0 && runs.withoutLevel.days === 0" class="text-sm text-fg-subtle">
          Данных за этот период нет.
        </p>
        <div v-else class="grid grid-cols-2 gap-3">
          <div class="flex flex-col gap-1">
            <p class="text-xs text-fg-subtle">С этим настроением</p>
            <p class="text-lg font-semibold text-fg tabular-nums">
              {{ runs.withLevel.days }} {{ pluralDays(runs.withLevel.days) }}
            </p>
            <p class="text-xs text-fg-muted">{{ formatRange(runs.withLevel) }}</p>
          </div>
          <div class="flex flex-col gap-1">
            <p class="text-xs text-fg-subtle">Без него</p>
            <p class="text-lg font-semibold text-fg tabular-nums">
              {{ runs.withoutLevel.days }} {{ pluralDays(runs.withoutLevel.days) }}
            </p>
            <p class="text-xs text-fg-muted">{{ formatRange(runs.withoutLevel) }}</p>
          </div>
        </div>
      </section>

      <section class="card p-4 flex flex-col gap-3">
        <h2 class="text-sm font-semibold text-fg">Подходящие отметки</h2>
        <p v-if="affinityRows.length === 0" class="text-sm text-fg-subtle">
          За этот период с этим настроением ничего не отмечено.
        </p>

        <div v-for="row in visibleAffinityRows" :key="row.tag.id" class="flex items-center gap-3">
          <component
            :is="resolveIcon(row.tag.icon)"
            :size="16"
            class="shrink-0"
            :style="{ color: categoriesById.get(row.tag.categoryId)?.color ?? 'var(--fg-faint)' }"
          />
          <span class="text-sm text-fg flex-1 truncate">{{ row.tag.name }}</span>
          <!-- Меньше 3 дней — данных мало, «во сколько раз чаще» было бы враньём точности. -->
          <span v-if="row.matchingDays >= 3 && row.ratio !== null" class="text-xs font-medium text-fg-subtle tabular-nums">
            ×{{ row.ratio.toFixed(1) }}
          </span>
          <span class="text-sm font-medium text-fg-muted tabular-nums w-6 text-right shrink-0">{{ row.matchingDays }}</span>
        </div>

        <button
          v-if="affinityRows.length > TOP_AFFINITY_TAGS"
          type="button"
          @click="showAllAffinityTags = !showAllAffinityTags"
          class="text-xs font-medium text-fg-muted self-start underline underline-offset-2"
        >
          {{ showAllAffinityTags ? 'Свернуть' : `Показать все (${affinityRows.length})` }}
        </button>
      </section>

      <section class="card p-4 flex flex-col gap-3">
        <h2 class="text-sm font-semibold text-fg">Дни</h2>
        <p v-if="daysWithMood.length === 0" class="text-sm text-fg-subtle">За этот период такого настроения не было.</p>
        <div v-else class="flex flex-wrap gap-1.5">
          <button
            v-for="date in visibleDays"
            :key="date"
            type="button"
            @click="router.push(`/day/${date}`)"
            class="press rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-fg-muted"
          >
            {{ formatDayShort(date) }}
          </button>
        </div>
        <button
          v-if="daysWithMood.length > TOP_DAYS"
          type="button"
          @click="showAllDays = !showAllDays"
          class="text-xs font-medium text-fg-muted self-start underline underline-offset-2"
        >
          {{ showAllDays ? 'Свернуть' : `Показать все (${daysWithMood.length})` }}
        </button>
      </section>
    </div>

    <MoodPickSheet v-model:open="pickerOpen" :active-level="activeLevel" @pick="pickMood" />
  </main>
</template>
