<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import InfluenceMark from '../components/InfluenceMark.vue'
import PageHeader from '../components/PageHeader.vue'
import RollingNumber from '../components/RollingNumber.vue'
import Segmented from '../components/Segmented.vue'
import { db, type Category, type Entry, type Tag } from '../lib/db'
import { formatDayShort, todayLocalDate } from '../lib/date'
import { resolveIcon } from '../lib/icons'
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
import {
  effectTagsOf,
  formatNumber,
  formatScaleValue,
  influenceColor,
  influenceKey,
  influenceLabel,
  influencesOnDate,
  isEventTag,
  scaleShare,
  scaleTint,
} from '../lib/scales'
import {
  correlation,
  correlationStrength,
  scaleAverage,
  scaleTagComparison,
  scaleValues,
  type SeriesSource,
} from '../lib/stats'
import { useLiveQuery } from '../lib/useLiveQuery'

const props = defineProps<{ id: string }>()
const router = useRouter()
const today = todayLocalDate()

const entries = useLiveQuery<Entry[]>(() => db.entries.filter((e) => e.deletedAt === null).toArray(), [])
const tags = useLiveQuery<Tag[]>(() => db.tags.toArray(), [])
const categories = useLiveQuery<Category[]>(() => db.categories.toArray(), [])

const entryByDate = computed(() => new Map(entries.value.map((e) => [e.date, e])))
const tagsById = computed(() => new Map(tags.value.map((t) => [t.id, t])))
const categoryById = computed(() => new Map(categories.value.map((c) => [c.id, c])))

const tag = computed(() => tagsById.value.get(props.id) ?? null)
const scale = computed(() => tag.value?.scale ?? null)
const color = computed(() => (tag.value ? (categoryById.value.get(tag.value.categoryId)?.color ?? '#78716c') : '#78716c'))
const fmt = (v: number) => (scale.value ? formatScaleValue(scale.value, Math.round(v * 10) / 10) : formatNumber(v))

// --- Период: та же модель, что у разбора настроения — Месяц/Год/Всё время
// с перелистыванием. Вопрос тот же: «какой у меня был ноябрь».
const SCALES: { value: StatsScale; label: string }[] = [
  { value: 'month', label: 'Месяц' },
  { value: 'year', label: 'Год' },
  { value: 'all', label: 'Всё время' },
]
const period = ref<StatsScale>('month')
const monthAnchor = ref<MonthAnchor>(currentMonthAnchor(today))
const yearAnchor = ref(Number(today.slice(0, 4)))

const statsWindow = computed<StatsWindow>(() => {
  if (period.value === 'month') return buildMonthWindow(monthAnchor.value, today)
  if (period.value === 'year') return buildYearWindow(yearAnchor.value, today)
  return buildAllTimeWindow(entries.value.map((e) => e.date), today)
})
const previousWindow = computed<StatsWindow | null>(() => {
  if (period.value === 'month') return buildMonthWindow(shiftMonthAnchor(monthAnchor.value, -1), today)
  if (period.value === 'year') return buildYearWindow(yearAnchor.value - 1, today)
  return null
})
function goPrev() {
  if (period.value === 'month') monthAnchor.value = shiftMonthAnchor(monthAnchor.value, -1)
  else if (period.value === 'year') yearAnchor.value -= 1
}
function goNext() {
  if (!statsWindow.value.canGoNext) return
  if (period.value === 'month') monthAnchor.value = shiftMonthAnchor(monthAnchor.value, 1)
  else if (period.value === 'year') yearAnchor.value += 1
}

const dates = computed(() => statsWindow.value.dates)

// --- Среднее и тренд ---
const current = computed(() => scaleAverage(entryByDate.value, dates.value, props.id))
const previous = computed(() =>
  previousWindow.value ? scaleAverage(entryByDate.value, previousWindow.value.dates, props.id) : null,
)
const trend = computed(() => {
  if (current.value.average === null || previous.value?.average == null) return null
  const diff = current.value.average - previous.value.average
  if (Math.abs(diff) < 0.05) return { text: 'как в прошлый период', tone: 'flat' as const }
  const up = diff > 0
  const polarity = scale.value?.polarity ?? 'neutral'
  const tone = polarity === 'neutral' ? 'flat' : (up === (polarity === 'high_is_good')) ? 'better' : 'worse'
  const prev = period.value === 'month' ? 'прошлому месяцу' : 'прошлому году'
  return { text: `${up ? '+' : '−'}${formatNumber(Math.abs(Math.round(diff * 10) / 10))} к ${prev}`, tone }
})

/** Дневник, где отметки «за предыдущий день» стоят в своём дне, — для сравнения «с отметкой и без». */
const markedByDate = computed(() => countedByDate(entries.value, tags.value))
const effectTags = computed(() => effectTagsOf(tags.value))

/** Отметки, повлиявшие на эту шкалу в дату (таблетка в тот день или накануне). */
function influencesAt(date: string) {
  return influencesOnDate(props.id, effectTags.value, entryByDate.value, date)
}

// --- Динамика по единицам окна (дни месяца, месяцы года) ---
const units = computed(() =>
  statsWindow.value.units.map((u) => {
    const hit = u.dates.find((d) => influencesAt(d).length > 0)
    const first = hit ? influencesAt(hit)[0]! : null
    return {
      key: u.key,
      value: scaleAverage(entryByDate.value, u.dates, props.id).average,
      // Точка над столбиком: в этот день (на масштабе «год» — хоть раз за
      // месяц) на шкалу повлияла связанная отметка.
      mark: first
        ? { color: influenceColor(first, categoryById.value), direction: first.direction }
        : null,
    }
  }),
)

// --- Распределение ---
const histogram = computed(() => {
  const s = scale.value
  if (!s) return []
  const values = scaleValues(entryByDate.value, dates.value, props.id).map((v) => v.value)
  // Для 0–10 — по каждому значению. Для числа — по целым (часы сна: «7 ч»
  // собирает и 7, и 7,5), иначе с шагом 0,5 столбиков слишком много.
  // Среднее за день бывает дробным — его к ближайшему целому.
  const bin = (v: number) => (s.kind === 'rating' ? Math.round(v) : Math.floor(v))
  const counts = new Map<number, number>()
  for (const v of values) counts.set(bin(v), (counts.get(bin(v)) ?? 0) + 1)
  if (counts.size === 0) return []
  const keys = s.kind === 'rating' ? Array.from({ length: s.max - s.min + 1 }, (_, i) => s.min + i) : (() => {
    const lo = Math.min(...counts.keys())
    const hi = Math.max(...counts.keys())
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
  })()
  const max = Math.max(...counts.values())
  return keys.map((k) => ({ key: k, count: counts.get(k) ?? 0, share: (counts.get(k) ?? 0) / max }))
})

// --- Связь с настроением и другими шкалами ---
const relations = computed(() => {
  const self: SeriesSource = { kind: 'scale', tagId: props.id }
  const others: { label: string; icon: string | null; color: string; source: SeriesSource }[] = [
    { label: 'Настроение', icon: null, color: 'var(--fg-muted)', source: { kind: 'mood' } },
    ...tags.value
      .filter((t) => t.scale && !isEventTag(t) && t.id !== props.id && t.archivedAt === null)
      .map((t) => ({
        label: t.name,
        icon: t.icon,
        color: categoryById.value.get(t.categoryId)?.color ?? 'var(--fg-faint)',
        source: { kind: 'scale' as const, tagId: t.id },
      })),
  ]
  return others
    .map((o) => ({ ...o, corr: correlation(entryByDate.value, dates.value, self, o.source) }))
    .filter((o) => o.corr !== null)
    .sort((a, b) => Math.abs(b.corr!.r) - Math.abs(a.corr!.r))
})

/** «+0,4», «−0,4», «0» — с настоящим минусом, а не дефисом. */
function signed(r: number): string {
  const v = Math.round(r * 100) / 100
  if (v === 0) return '0'
  return `${v > 0 ? '+' : '−'}${formatNumber(Math.abs(v))}`
}

function relationText(r: number): string {
  if (Math.abs(r) < 0.2) return correlationStrength(r)
  return `${correlationStrength(r)}: ${r > 0 ? 'растут вместе' : 'одно выше — другое ниже'}`
}

// --- Отметки: значение шкалы в дни с отметкой и без ---
const MIN_SIDE_DAYS = 3
const tagEffects = computed(() =>
  tags.value
    .filter((t) => isEventTag(t))
    .map((t) => {
      const cmp = scaleTagComparison(markedByDate.value, dates.value, props.id, t.id)
      return { tag: t, ...cmp }
    })
    // Меньше трёх дней с какой-либо стороны — «разница» была бы шумом.
    .filter((r) => r.withTag.days >= MIN_SIDE_DAYS && r.withoutTag.days >= MIN_SIDE_DAYS)
    .map((r) => ({ ...r, diff: r.withTag.average! - r.withoutTag.average! }))
    .filter((r) => Math.abs(r.diff) >= 0.3)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 8),
)

// --- Дни: самые высокие значения ---
const TOP_DAYS = 12
const topDays = computed(() =>
  scaleValues(entryByDate.value, dates.value, props.id)
    .sort((a, b) => b.value - a.value || b.date.localeCompare(a.date))
    .slice(0, TOP_DAYS),
)
const topDaysTitle = computed(() => {
  if (scale.value?.kind === 'number') return 'Дни с наибольшим значением'
  return scale.value?.polarity === 'high_is_good' ? 'Лучшие дни' : 'Самые тяжёлые дни'
})
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-12 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-3">
      <PageHeader back="/stats">
        <template #title>
          <span v-if="tag" class="flex items-center gap-2">
            <component :is="resolveIcon(tag.icon)" :size="18" :stroke-width="2.2" :style="{ color }" />
            <span class="text-lg font-semibold text-fg truncate">{{ tag.name }}</span>
          </span>
        </template>
      </PageHeader>

      <p v-if="!tag || !scale" class="card p-6 text-sm text-fg-subtle text-center">
        Такой шкалы нет — возможно, её удалили на другом устройстве.
      </p>

      <template v-else>
        <Segmented v-model="period" :options="SCALES" />

        <div v-if="period !== 'all'" class="flex items-center justify-between">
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

        <!-- Среднее + динамика по дням/месяцам. -->
        <section class="card p-4 flex flex-col gap-3">
          <div class="flex items-end justify-between gap-3">
            <div class="flex flex-col gap-1">
              <p class="text-xs font-medium text-fg-subtle">В среднем</p>
              <p class="text-[34px] leading-none font-semibold text-fg">
                <RollingNumber v-if="current.average !== null" :text="fmt(current.average)" />
                <span v-else class="text-fg-faint">—</span>
              </p>
            </div>
            <div class="flex flex-col items-end gap-0.5 text-right">
              <p class="text-xs text-fg-subtle tabular-nums">заполнено {{ current.days }} из {{ dates.length }} дн.</p>
              <p
                v-if="trend"
                class="text-xs font-semibold tabular-nums"
                :class="trend.tone === 'better' ? 'text-emerald-600 dark:text-emerald-400' : trend.tone === 'worse' ? 'text-red-600 dark:text-red-400' : 'text-fg-muted'"
              >
                {{ trend.text }}
              </p>
            </div>
          </div>

          <div v-if="units.some((u) => u.value !== null)" class="flex items-end gap-[2px] h-16">
            <span v-for="(u, i) in units" :key="u.key" :style="{ '--i': Math.min(i, 30) }" class="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-[2px]">
              <InfluenceMark v-if="u.mark && u.value !== null" :direction="u.mark.direction" :color="u.mark.color" :size="9" />
              <span
                class="bar-grow w-full rounded-[3px] transition-[height] duration-500"
                :style="
                  u.value === null
                    ? { height: '6%', backgroundColor: 'var(--muted)' }
                    : {
                        height: `${Math.max(6, scaleShare(scale, u.value) * 85)}%`,
                        backgroundColor: scaleTint(color, scale, u.value),
                      }
                "
              />
            </span>
          </div>
        </section>

        <!-- Распределение значений. -->
        <section v-if="histogram.length" class="card p-4 flex flex-col gap-3">
          <h2 class="text-sm font-semibold text-fg">Как часто какое значение</h2>
          <div class="flex items-end gap-1 h-20">
            <span v-for="(b, i) in histogram" :key="b.key" :style="{ '--i': i }" class="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1">
              <span v-if="b.count" class="text-[10px] font-semibold text-fg-muted tabular-nums">{{ b.count }}</span>
              <span
                class="bar-grow w-full rounded-[4px] transition-[height] duration-500"
                :style="{
                  height: b.count ? `${Math.max(6, b.share * 70)}%` : '3px',
                  backgroundColor: b.count ? scaleTint(color, scale, Math.min(scale.max, b.key)) : 'var(--muted)',
                }"
              />
            </span>
          </div>
          <div class="flex gap-1 -mt-1">
            <span v-for="b in histogram" :key="b.key" class="flex-1 min-w-0 text-[10px] text-center text-fg-subtle tabular-nums">
              {{ b.key }}
            </span>
          </div>
        </section>

        <!-- Связь с настроением и другими шкалами. -->
        <section class="card p-4 flex flex-col gap-3">
          <div class="flex flex-col gap-0.5">
            <h2 class="text-sm font-semibold text-fg">Связь с настроением и шкалами</h2>
            <p class="text-xs text-fg-subtle">По дням, где заполнено и то и другое. Связь — не причина.</p>
          </div>
          <p v-if="relations.length === 0" class="text-sm text-fg-subtle">
            Пока мало данных: нужно хотя бы 7 дней, где заполнено и это, и другое.
          </p>
          <div v-for="rel in relations" :key="rel.label" class="flex items-center gap-3">
            <component
              v-if="rel.icon"
              :is="resolveIcon(rel.icon)"
              :size="16"
              :stroke-width="2.2"
              :style="{ color: rel.color }"
              class="shrink-0"
            />
            <span v-else class="w-4 text-center text-sm shrink-0">🙂</span>
            <span class="flex-1 min-w-0">
              <span class="block text-sm text-fg truncate">{{ rel.label }}</span>
              <span class="block text-xs text-fg-subtle">{{ relationText(rel.corr!.r) }} · {{ rel.corr!.days }} дн.</span>
            </span>
            <!-- Полоска от центра: вправо — растут вместе, влево — наоборот. -->
            <span class="relative w-16 h-1.5 rounded-full bg-muted shrink-0" aria-hidden="true">
              <span class="absolute top-0 bottom-0 left-1/2 w-px bg-fg-faint" />
              <span
                class="absolute top-0 bottom-0 rounded-full"
                :style="{
                  left: rel.corr!.r >= 0 ? '50%' : `${50 - Math.abs(rel.corr!.r) * 50}%`,
                  width: `${Math.abs(rel.corr!.r) * 50}%`,
                  backgroundColor: color,
                }"
              />
            </span>
            <span class="w-10 text-right text-xs font-semibold text-fg-muted tabular-nums shrink-0">
              {{ signed(rel.corr!.r) }}
            </span>
          </div>
        </section>

        <!-- Отметки, с которыми шкала заметно выше или ниже. -->
        <section class="card p-4 flex flex-col gap-3">
          <div class="flex flex-col gap-0.5">
            <h2 class="text-sm font-semibold text-fg">Отметки</h2>
            <p class="text-xs text-fg-subtle">В дни с отметкой — в среднем выше или ниже, чем без неё.</p>
          </div>
          <p v-if="tagEffects.length === 0" class="text-sm text-fg-subtle">
            Заметной разницы пока нет — или мало дней с каждой стороны.
          </p>
          <div v-for="row in tagEffects" :key="row.tag.id" class="flex items-center gap-3">
            <component
              :is="resolveIcon(row.tag.icon)"
              :size="16"
              class="shrink-0"
              :style="{ color: categoryById.get(row.tag.categoryId)?.color ?? 'var(--fg-faint)' }"
            />
            <span class="flex-1 min-w-0">
              <span class="block text-sm text-fg truncate">{{ row.tag.name }}</span>
              <span class="block text-xs text-fg-subtle tabular-nums">
                {{ fmt(row.withTag.average!) }} с ней · {{ fmt(row.withoutTag.average!) }} без
              </span>
            </span>
            <span class="text-sm font-semibold tabular-nums text-fg">
              {{ row.diff > 0 ? '+' : '−' }}{{ formatNumber(Math.abs(Math.round(row.diff * 10) / 10)) }}
            </span>
          </div>
        </section>

        <section v-if="topDays.length" class="card p-4 flex flex-col gap-3">
          <h2 class="text-sm font-semibold text-fg">{{ topDaysTitle }}</h2>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="day in topDays"
              :key="day.date"
              type="button"
              @click="router.push(`/day/${day.date}`)"
              class="press inline-flex items-center gap-1.5 rounded-full bg-muted pl-3 pr-1.5 py-1 text-xs font-medium text-fg-muted"
            >
              {{ formatDayShort(day.date) }}
              <InfluenceMark
                v-for="inf in influencesAt(day.date)"
                :key="influenceKey(inf)"
                :direction="inf.direction"
                :color="influenceColor(inf, categoryById)"
                :size="11"
                :label="influenceLabel(inf)"
              />
              <span
                class="min-w-6 rounded-full px-1.5 py-0.5 text-center font-bold tabular-nums"
                :style="{
                  backgroundColor: scaleTint(color, scale, day.value),
                  color: scaleShare(scale, day.value) > 0.55 ? '#fff' : 'var(--fg)',
                }"
              >
                {{ formatNumber(day.value) }}
              </span>
            </button>
          </div>
        </section>
      </template>
    </div>
  </main>
</template>
