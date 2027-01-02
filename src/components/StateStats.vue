<script setup lang="ts">
import { ChevronRight, X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import DayCurve from './DayCurve.vue'
import InfluenceChips from './InfluenceChips.vue'
import InfluenceMark from './InfluenceMark.vue'
import Segmented from './Segmented.vue'
import TagCounts from './TagCounts.vue'
import { db, type Category, type Entry, type Tag } from '../lib/db'
import { EVENT_KINDS } from '../lib/events'
import { resolveIcon } from '../lib/icons'
import { buildBuckets, BUCKET_COUNT, GRANULARITIES, type Granularity } from '../lib/periods'
import { pointsOf, pointsRange } from '../lib/points'
import { countedByDate } from '../lib/prevDay'
import { capitalizeFirst, formatDateWithWeekday } from '../lib/date'
import {
  effectTagsOf,
  formatNumber,
  formatScaleValue,
  influenceColor,
  influencesOnDate,
  isEventTag,
  type Influence,
} from '../lib/scales'
import { scaleAverage, scaleTagComparison } from '../lib/stats'
import { useLiveQuery } from '../lib/useLiveQuery'

/**
 * «Состояние» — интерактивный mood chart. Три дорожки на одной оси времени:
 *
 * 1. Зеркало: подъём вверх от середины, депрессия вниз. Две независимые
 *    шкалы, а не одна ось «−/+», ровно ради дней, где высоки обе
 *    (смешанные) — на зеркале они видны встречными столбиками.
 * 2. Линии остальных шкал 0–10 (тревожность, раздражительность…).
 *    На дневном масштабе у обеих дорожек столбик и линия — среднее дня, а
 *    тонкая черта поверх — размах: одно среднее прятало бы скачки.
 * 3. Полоска сна. Связь «сон сократился → через пару дней подъём» видна
 *    только когда сон и состояние на одной оси.
 */
const router = useRouter()

const granularity = ref<Granularity>('day')
const selectedKey = ref<string | null>(null)
const selectedTagId = ref<string | null>(null)
watch(granularity, () => {
  selectedKey.value = null
  selectedTagId.value = null
})

const entries = useLiveQuery<Entry[]>(() => db.entries.filter((e) => e.deletedAt === null).toArray(), [])
const allTags = useLiveQuery<Tag[]>(() => db.tags.orderBy('sortOrder').toArray(), [])
// Шкалы-состояния; препараты с дозой — не они, они на них влияют.
const tags = computed(() => allTags.value.filter((t) => !!t.scale && !isEventTag(t)))
const effectTags = computed(() => effectTagsOf(allTags.value))
const categories = useLiveQuery<Category[]>(() => db.categories.toArray(), [])
const categoryById = computed(() => new Map(categories.value.map((c) => [c.id, c])))
const entryByDate = computed(() => new Map(entries.value.map((e) => [e.date, e])))

// Скрытые шкалы в графиках не нужны, но если у них есть история, её не
// прячем от разбора — скрыть отметку не значит стереть прошлое.
// Порядок — как в форме дня: по разделам, внутри раздела — как отметки.
const categoryOrder = computed(() => new Map([...categories.value].sort((a, b) => a.sortOrder - b.sortOrder).map((c, i) => [c.id, i])))
const liveScales = computed(() =>
  tags.value
    .filter((t) => t.archivedAt === null)
    .sort(
      (a, b) =>
        (categoryOrder.value.get(a.categoryId) ?? 99) - (categoryOrder.value.get(b.categoryId) ?? 99) ||
        a.sortOrder - b.sortOrder,
    ),
)
const byKey = (key: string) => liveScales.value.find((t) => t.scale?.key === key) ?? null
const depression = computed(() => byKey('depression'))
const elevation = computed(() => byKey('elevation'))
const sleep = computed(() => byKey('sleep'))
const lineScales = computed(() =>
  liveScales.value.filter(
    (t) => t.scale!.kind === 'rating' && t.id !== depression.value?.id && t.id !== elevation.value?.id,
  ),
)

// У линий свои цвета, а не цвет раздела: тревожность и раздражительность
// живут в одном разделе, и одним цветом их на графике не различить.
const LINE_COLORS = ['#8b6fc9', '#d0795c', '#4f9a8a', '#c9a227', '#5b8bd0', '#c879a6']
const DEPRESSION_COLOR = '#6f86b8'
const ELEVATION_COLOR = '#d9944a'
const lineColor = (i: number) => LINE_COLORS[i % LINE_COLORS.length]!

const hiddenLines = ref<Set<string>>(new Set())
function toggleLine(id: string) {
  const next = new Set(hiddenLines.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  hiddenLines.value = next
}

const buckets = computed(() => buildBuckets(granularity.value))
const labelEvery = computed(() => (buckets.value.length > 8 ? Math.ceil(buckets.value.length / 6) : 1))

/**
 * Пометка «здесь повлияла отметка» для шкалы в колонке: доля дней колонки,
 * где связанная со шкалой отметка стояла (в тот же день или накануне — для
 * сна), и цвет первой из них. На дневном масштабе доля 0 или 1.
 */
interface Mark {
  share: number
  color: string
  direction: 'down' | 'up'
}
function markFor(tag: Tag | null, dates: string[]): Mark | null {
  if (!tag) return null
  let hit = 0
  let first: Influence | undefined
  for (const date of dates) {
    const list = influencesOnDate(tag.id, effectTags.value, entryByDate.value, date)
    if (list.length) {
      hit++
      first ??= list[0]
    }
  }
  if (!hit || !first) return null
  return {
    share: hit / dates.length,
    color: influenceColor(first, categoryById.value),
    direction: first.direction,
  }
}

function avg(tag: Tag | null, dates: string[]): number | null {
  return tag ? scaleAverage(entryByDate.value, dates, tag.id).average : null
}

/**
 * От и до за день, если точек несколько. Только для дней: у недели размах был
 * бы почти всегда «от 1 до 9» и ничего не говорил.
 */
function rangeFor(tag: Tag | null, dates: string[]): { min: number; max: number } | null {
  if (!tag || granularity.value !== 'day') return null
  return pointsRange(pointsOf(entryByDate.value.get(dates[0]!), tag.id))
}

const columns = computed(() =>
  buckets.value.map((b) => {
    const up = avg(elevation.value, b.dates)
    const down = avg(depression.value, b.dates)
    return {
      key: b.key,
      label: b.label,
      title: b.title,
      up,
      down,
      upRange: rangeFor(elevation.value, b.dates),
      downRange: rangeFor(depression.value, b.dates),
      lineRanges: lineScales.value.map((t) => rangeFor(t, b.dates)),
      // Смешанное: обе стороны заметны одновременно. Порог 4 из 10 — «уже
      // мешает», а не фон.
      mixed: up !== null && down !== null && up >= 4 && down >= 4,
      sleep: avg(sleep.value, b.dates),
      lines: lineScales.value.map((t) => avg(t, b.dates)),
      upMark: markFor(elevation.value, b.dates),
      downMark: markFor(depression.value, b.dates),
      sleepMark: markFor(sleep.value, b.dates),
      lineMarks: lineScales.value.map((t) => markFor(t, b.dates)),
    }
  }),
)

const hasMirror = computed(() => !!(depression.value || elevation.value))
// Полоска сна — про провалы, а не про абсолютные часы: от нуля 7 и 9 часов
// выглядят одинаково. Берём диапазон чуть шире фактического.
const sleepRange = computed(() => {
  const values = columns.value.map((c) => c.sleep).filter((v): v is number => v !== null)
  if (values.length === 0) return { lo: 0, hi: 1 }
  const lo = Math.max(0, Math.min(...values) - 1)
  const hi = Math.max(...values)
  return { lo, hi: hi > lo ? hi : lo + 1 }
})
function sleepHeight(v: number): string {
  const { lo, hi } = sleepRange.value
  return `${Math.max(8, ((v - lo) / (hi - lo)) * 82)}%`
}

/** Точки линии в координатах viewBox: x — центр колонки, y — 0 сверху. */
function linePath(index: number): string {
  const n = columns.value.length
  let d = ''
  let pen = false
  columns.value.forEach((c, i) => {
    const v = c.lines[index]
    if (v === null || v === undefined) {
      pen = false // пропуск рвёт линию: тянуть её через «не знаю» — враньё
      return
    }
    const x = ((i + 0.5) / n) * 100
    const y = 100 - v * 10
    d += `${pen ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)} `
    pen = true
  })
  return d
}

/** Размах дней — вертикальными чертами под линией. */
function rangePath(index: number): string {
  const n = columns.value.length
  return columns.value
    .map((c, i) => {
      const r = c.lineRanges[index]
      const x = (((i + 0.5) / n) * 100).toFixed(2)
      return r ? `M${x},${100 - r.max * 10} L${x},${100 - r.min * 10}` : ''
    })
    .join(' ')
}
const hasRanges = computed(() => columns.value.some((c) => c.upRange || c.downRange || c.lineRanges.some(Boolean)))

/** Одиночные точки линии — те, у которых нет соседей, иначе их не видно. */
function lineDots(index: number): { x: number; y: number }[] {
  const n = columns.value.length
  return columns.value
    .map((c, i) => ({ v: c.lines[index], i }))
    .filter(({ v, i }) => {
      if (v === null || v === undefined) return false
      const prev = columns.value[i - 1]?.lines[index]
      const next = columns.value[i + 1]?.lines[index]
      return (prev === null || prev === undefined) && (next === null || next === undefined)
    })
    .map(({ v, i }) => ({ x: ((i + 0.5) / n) * 100, y: 100 - v! * 10 }))
}

const selectedBucket = computed(() => buckets.value.find((b) => b.key === selectedKey.value) ?? null)
const focusDates = computed(() =>
  selectedBucket.value ? selectedBucket.value.dates : buckets.value.flatMap((b) => b.dates),
)
const focusTitle = computed(() =>
  selectedBucket.value
    ? selectedBucket.value.title
    : `Последние ${BUCKET_COUNT[granularity.value]} ${{ day: 'дней', week: 'недель', month: 'месяцев' }[granularity.value]}`,
)

const summary = computed(() =>
  liveScales.value.map((tag) => {
    const { average, days } = scaleAverage(entryByDate.value, focusDates.value, tag.id)
    return {
      tag,
      average,
      days,
      color: categoryById.value.get(tag.categoryId)?.color ?? 'var(--fg-faint)',
    }
  }),
)

/** Что хоть раз повлияло на шкалы в окне, — для легенды. Событий много разных, поэтому они — по типу. */
const influencers = computed(() => {
  const seen = new Map<string, { key: string; name: string; color: string }>()
  const dates = buckets.value.flatMap((b) => b.dates)
  for (const scale of liveScales.value) {
    for (const date of dates) {
      for (const inf of influencesOnDate(scale.id, effectTags.value, entryByDate.value, date)) {
        const key = inf.tag?.id ?? inf.event!.kind
        const name = inf.tag?.name ?? EVENT_KINDS[inf.event!.kind].title
        seen.set(key, { key, name, color: influenceColor(inf, categoryById.value) })
      }
    }
  }
  return [...seen.values()]
})

// Разбор одного дня: значения всех шкал и что на каждую повлияло. Ради
// этого всё и затевалось — увидеть, что раздражительность упала не сама.
const selectedDay = computed(() => {
  const bucket = selectedBucket.value
  if (!bucket || bucket.dates.length !== 1) return null
  const date = bucket.dates[0]!
  const entry = entryByDate.value.get(date)
  return {
    date,
    rows: liveScales.value.map((tag) => ({
      tag,
      value: entry?.tagValues?.[tag.id] ?? null,
      points: pointsOf(entry, tag.id),
      influences: influencesOnDate(tag.id, effectTags.value, entryByDate.value, date),
    })),
  }
})

// Отметка из списка ниже: шкалы в дни с ней и без неё.
const countedEntries = computed(() => countedByDate(entries.value, allTags.value))
const comparison = computed(() => {
  const tag = allTags.value.find((t) => t.id === selectedTagId.value)
  if (!tag) return null
  const rows = liveScales.value
    .map((scale) => ({
      scale,
      ...scaleTagComparison(countedEntries.value, focusDates.value, scale.id, tag.id),
    }))
    .filter((r) => r.withTag.average !== null && r.withoutTag.average !== null)
    .map((r) => ({
      ...r,
      color: categoryById.value.get(r.scale.categoryId)?.color ?? 'var(--fg-faint)',
      diff: Math.round((r.withTag.average! - r.withoutTag.average!) * 10) / 10,
    }))
  return { tag, rows }
})
const round1 = (v: number) => formatNumber(Math.round(v * 10) / 10)

function select(key: string) {
  selectedKey.value = selectedKey.value === key ? null : key
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <Segmented v-model="granularity" :options="GRANULARITIES.map((g) => ({ value: g.value, label: g.label }))" />

    <div class="flex items-center gap-2 min-h-7 px-1">
      <p class="text-sm text-fg-subtle truncate">{{ focusTitle }}</p>
      <button
        v-if="selectedBucket"
        type="button"
        aria-label="Показать весь диапазон"
        @click="selectedKey = null"
        class="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-fg-subtle shrink-0"
      >
        <X :size="13" />
      </button>
    </div>

    <p v-if="liveScales.length === 0" class="card p-6 text-sm text-fg-subtle text-center">
      Шкал пока нет. Их можно включить у любой отметки в настройках → «Разделы и отметки».
    </p>

    <section v-else class="card p-4 flex flex-col gap-4">
      <!-- 1. Зеркало: подъём вверх, депрессия вниз. -->
      <div v-if="hasMirror" class="flex flex-col gap-2">
        <div class="flex items-center gap-3 text-xs">
          <span v-if="elevation" class="flex items-center gap-1.5 text-fg-muted">
            <span class="w-2.5 h-2.5 rounded-[3px]" :style="{ backgroundColor: ELEVATION_COLOR }" />
            {{ elevation.name }} ↑
          </span>
          <span v-if="depression" class="flex items-center gap-1.5 text-fg-muted">
            <span class="w-2.5 h-2.5 rounded-[3px]" :style="{ backgroundColor: DEPRESSION_COLOR }" />
            {{ depression.name }} ↓
          </span>
          <span class="flex items-center gap-1.5 text-fg-muted ml-auto">
            <span class="w-2.5 h-2.5 rounded-[3px] bg-muted ring-1 ring-inset ring-fg-faint" />
            смешанное
          </span>
        </div>

        <div class="relative flex gap-[3px] h-40">
          <!-- Ось — середина: выше неё подъём, ниже депрессия. -->
          <span aria-hidden="true" class="absolute inset-x-0 top-1/2 h-px bg-line" />
          <button
            v-for="(col, i) in columns"
            :key="col.key"
            type="button"
            :style="{ '--i': i }"
            :aria-label="`${col.title}: подъём ${col.up === null ? 'нет данных' : formatNumber(col.up)}, депрессия ${col.down === null ? 'нет данных' : formatNumber(col.down)}`"
            :aria-pressed="selectedKey === col.key"
            @click="select(col.key)"
            class="relative flex-1 min-w-0 h-full flex flex-col rounded-[5px] transition-colors"
            :class="[selectedKey === col.key || col.mixed ? 'bg-muted' : '', col.mixed ? 'ring-1 ring-inset ring-fg-faint/60' : '']"
          >
            <span class="relative h-1/2 flex flex-col justify-end items-center gap-[3px]">
              <InfluenceMark
                v-if="col.up !== null && col.upMark"
                :direction="col.upMark.direction"
                :color="col.upMark.color"
                :style="{ opacity: 0.4 + col.upMark.share * 0.6 }"
              />
              <span
                v-if="col.up !== null"
                class="bar-grow w-full rounded-t-[4px] transition-[height] duration-500 ease-[cubic-bezier(.2,.8,.2,1)]"
                :style="{
                  height: `${Math.max(3, col.up * 8.8)}%`,
                  backgroundColor: ELEVATION_COLOR,
                  opacity: selectedKey && selectedKey !== col.key ? 0.4 : 1,
                }"
              />
              <span
                v-if="col.upRange"
                class="absolute left-1/2 -translate-x-1/2 w-[3px] rounded-full bg-fg/55"
                :style="{ bottom: `${col.upRange.min * 8.8}%`, top: `${100 - col.upRange.max * 8.8}%` }"
              />
            </span>
            <span class="relative h-1/2 flex flex-col justify-start items-center gap-[3px]">
              <span
                v-if="col.down !== null"
                class="bar-grow bar-grow-down w-full rounded-b-[4px] transition-[height] duration-500 ease-[cubic-bezier(.2,.8,.2,1)]"
                :style="{
                  height: `${Math.max(3, col.down * 8.8)}%`,
                  backgroundColor: DEPRESSION_COLOR,
                  opacity: selectedKey && selectedKey !== col.key ? 0.4 : 1,
                }"
              />
              <span
                v-if="col.downRange"
                class="absolute left-1/2 -translate-x-1/2 w-[3px] rounded-full bg-fg/55"
                :style="{ top: `${col.downRange.min * 8.8}%`, bottom: `${100 - col.downRange.max * 8.8}%` }"
              />
              <InfluenceMark
                v-if="col.down !== null && col.downMark"
                :direction="col.downMark.direction"
                :color="col.downMark.color"
                :style="{ opacity: 0.4 + col.downMark.share * 0.6 }"
              />
            </span>
          </button>
        </div>
      </div>

      <!-- 2. Линии остальных шкал 0–10. -->
      <div v-if="lineScales.length" class="flex flex-col gap-2">
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="(tag, i) in lineScales"
            :key="tag.id"
            type="button"
            :aria-pressed="!hiddenLines.has(tag.id)"
            @click="toggleLine(tag.id)"
            class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-[opacity,background-color]"
            :class="hiddenLines.has(tag.id) ? 'bg-transparent text-fg-subtle opacity-60' : 'bg-muted text-fg-muted'"
          >
            <span class="w-2.5 h-[3px] rounded-full" :style="{ backgroundColor: lineColor(i) }" />
            {{ tag.name }}
          </button>
        </div>
        <div :key="`${granularity}-${entries.length > 0}`" class="curve-reveal relative h-24">
          <!-- Сетка 0 / 5 / 10. -->
          <span aria-hidden="true" class="absolute inset-x-0 top-0 h-px bg-line" />
          <span aria-hidden="true" class="absolute inset-x-0 top-1/2 h-px bg-line/60" />
          <span aria-hidden="true" class="absolute inset-x-0 bottom-0 h-px bg-line" />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
            <template v-for="(tag, i) in lineScales" :key="tag.id">
              <g v-if="!hiddenLines.has(tag.id)">
                <path :d="rangePath(i)" :stroke="lineColor(i)" stroke-width="5" stroke-linecap="round" opacity=".3" vector-effect="non-scaling-stroke" />
                <path
                  :d="linePath(i)"
                  fill="none"
                  :stroke="lineColor(i)"
                  stroke-width="2.25"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  vector-effect="non-scaling-stroke"
                />
                <!-- Круг в растянутом viewBox стал бы эллипсом — одиночную
                     точку рисуем нулевой линией с круглым концом. -->
                <path
                  v-for="(dot, j) in lineDots(i)"
                  :key="j"
                  :d="`M${dot.x},${dot.y} L${dot.x},${dot.y}`"
                  :stroke="lineColor(i)"
                  stroke-width="6"
                  stroke-linecap="round"
                  vector-effect="non-scaling-stroke"
                />
              </g>
            </template>
          </svg>
          <!-- Пометки влияний — HTML поверх SVG: круг в растянутом viewBox
               стал бы эллипсом. Кольцо цвета линии, внутри — цвет препарата. -->
          <template v-for="(tag, i) in lineScales" :key="`marks-${tag.id}`">
            <template v-if="!hiddenLines.has(tag.id)">
              <template v-for="(col, j) in columns" :key="`${tag.id}-${col.key}`">
                <!-- Точка на линии в цвет линии + стрелка препарата над ней. -->
                <span
                  v-if="col.lineMarks[i] && col.lines[i] !== null && col.lines[i] !== undefined"
                  aria-hidden="true"
                  class="absolute -translate-x-1/2 flex flex-col items-center pointer-events-none"
                  :style="{
                    left: `${((j + 0.5) / columns.length) * 100}%`,
                    top: `calc(${100 - col.lines[i]! * 10}% - 17px)`,
                  }"
                >
                  <InfluenceMark :direction="col.lineMarks[i]!.direction" :color="col.lineMarks[i]!.color" :size="11" />
                  <span class="mt-[1px] w-[7px] h-[7px] rounded-full" :style="{ backgroundColor: lineColor(i) }" />
                </span>
              </template>
            </template>
          </template>
          <!-- Прозрачные колонки поверх — чтобы и здесь можно было выбрать период. -->
          <div class="absolute inset-0 flex gap-[3px]">
            <button
              v-for="col in columns"
              :key="col.key"
              type="button"
              :aria-label="col.title"
              @click="select(col.key)"
              class="flex-1 min-w-0 h-full rounded-[5px]"
              :class="selectedKey === col.key ? 'bg-fg/5' : ''"
            />
          </div>
        </div>
      </div>

      <!-- 3. Сон. -->
      <div v-if="sleep" class="flex flex-col gap-1.5">
        <p class="flex items-center gap-1.5 text-xs text-fg-muted">
          <component :is="resolveIcon(sleep.icon)" :size="13" />
          {{ sleep.name }}
        </p>
        <div class="flex items-end gap-[3px] h-11">
          <button
            v-for="(col, i) in columns"
            :key="col.key"
            type="button"
            :style="{ '--i': i }"
            :aria-label="`${col.title}: ${col.sleep === null ? 'нет данных' : formatScaleValue(sleep.scale!, col.sleep)}`"
            @click="select(col.key)"
            class="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-[3px]"
          >
            <InfluenceMark
              v-if="col.sleep !== null && col.sleepMark"
              :direction="col.sleepMark.direction"
              :color="col.sleepMark.color"
              :style="{ opacity: 0.4 + col.sleepMark.share * 0.6 }"
            />
            <span
              v-if="col.sleep !== null"
              class="bar-grow w-full rounded-[3px] transition-[height] duration-500"
              :style="{
                height: sleepHeight(col.sleep),
                backgroundColor: categoryById.get(sleep.categoryId)?.color ?? '#818cf8',
                opacity: selectedKey && selectedKey !== col.key ? 0.35 : 0.85,
              }"
            />
          </button>
        </div>
      </div>

      <div class="flex gap-[3px] -mt-2">
        <span
          v-for="(col, i) in columns"
          :key="col.key"
          class="flex-1 min-w-0 text-[10px] text-center whitespace-nowrap tabular-nums"
          :class="selectedKey === col.key ? 'text-fg font-semibold' : 'text-fg-subtle'"
        >
          <!-- Выбран столбик — подписываем только его: обычная подпись соседа
               наезжала бы на выбранную («09.1310.12»). -->
          {{ (selectedKey ? selectedKey === col.key : i % labelEvery === 0) ? col.label : '' }}
        </span>
      </div>

      <div v-if="influencers.length" class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-fg-muted">
        <span
          v-for="item in influencers"
          :key="item.key"
          class="inline-flex items-center gap-1.5"
        >
          <!-- В легенде — только цвет: направление у одного препарата разное
               для разных шкал, его показывает сама стрелка у шкалы. -->
          <span class="w-2 h-2 rounded-full" :style="{ backgroundColor: item.color }" />
          {{ item.name }}
        </span>
        <span class="text-fg-subtle">— стрелка у шкалы: куда её в этот день сдвинуло</span>
      </div>

      <p class="text-xs text-fg-subtle">
        <template v-if="hasRanges">Черта поверх — от и до за день, сам график — среднее. </template>
        Нажмите на столбик, чтобы посмотреть {{ granularity === 'day' ? 'день' : 'период' }}.
      </p>
    </section>

    <!-- Выбранный день: все шкалы и что на них повлияло. -->
    <section v-if="selectedDay" class="card p-4 flex flex-col gap-3">
      <h2 class="text-sm font-semibold text-fg">{{ capitalizeFirst(formatDateWithWeekday(selectedDay.date)) }}</h2>
      <div v-for="row in selectedDay.rows" :key="row.tag.id" class="flex flex-col gap-1">
        <div class="flex items-center gap-2">
          <component :is="resolveIcon(row.tag.icon)" :size="15" :style="{ color: categoryById.get(row.tag.categoryId)?.color }" />
          <span class="flex-1 text-sm text-fg">{{ row.tag.name }}</span>
          <span class="text-sm font-semibold tabular-nums" :class="row.value === null ? 'text-fg-faint' : 'text-fg'">
            <span v-if="row.points.length > 1" class="text-xs font-normal text-fg-subtle">в среднем </span>
            {{ row.value === null ? '—' : formatScaleValue(row.tag.scale!, row.value) }}
          </span>
        </div>
        <DayCurve
          v-if="row.points.length > 1"
          :key="selectedDay.date"
          :points="row.points"
          :scale="row.tag.scale!"
          :color="categoryById.get(row.tag.categoryId)?.color ?? 'var(--fg-muted)'"
        />
        <InfluenceChips
          v-if="row.influences.length"
          class="pl-6"
          :influences="row.influences"
          :categories-by-id="categoryById"
          prev-label="накануне"
        />
      </div>
      <button
        type="button"
        @click="router.push(`/day/${selectedDay.date}`)"
        class="text-xs font-medium text-fg-muted self-start underline underline-offset-2"
      >
        Открыть запись
      </button>
    </section>

    <!-- Средние за выбранный период и вход в разбор каждой шкалы. -->
    <section v-if="liveScales.length" class="card overflow-hidden divide-y divide-line">
      <button
        v-for="row in summary"
        :key="row.tag.id"
        type="button"
        @click="router.push(`/stats/scale/${row.tag.id}`)"
        class="w-full px-4 py-3 flex items-center gap-3 text-left active:bg-muted transition-colors"
      >
        <component :is="resolveIcon(row.tag.icon)" :size="17" :stroke-width="2.2" :style="{ color: row.color }" />
        <span class="flex-1 min-w-0">
          <span class="block text-[15px] text-fg truncate">{{ row.tag.name }}</span>
          <span class="block text-xs text-fg-subtle">
            {{ row.days ? `в среднем за ${row.days} дн.` : 'нет данных за период' }}
          </span>
        </span>
        <span v-if="row.average !== null" class="text-[17px] font-semibold tabular-nums text-fg">
          {{ formatScaleValue(row.tag.scale!, Math.round(row.average * 10) / 10) }}
        </span>
        <ChevronRight :size="16" class="text-fg-faint shrink-0" />
      </button>
    </section>

    <section v-if="comparison" class="card p-4 flex flex-col gap-3">
      <div class="flex items-start gap-2">
        <h2 class="flex-1 text-sm font-semibold text-fg">Шкалы с «{{ comparison.tag.name }}» и без</h2>
        <button
          type="button"
          aria-label="Убрать сравнение"
          @click="selectedTagId = null"
          class="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-fg-subtle shrink-0"
        >
          <X :size="13" />
        </button>
      </div>
      <p v-if="comparison.rows.length === 0" class="text-sm text-fg-subtle">
        Сравнить не с чем: нужны заполненные шкалы и в дни с отметкой, и в дни без неё.
      </p>
      <div v-for="row in comparison.rows" :key="row.scale.id" class="flex items-center gap-3">
        <component :is="resolveIcon(row.scale.icon)" :size="16" class="shrink-0" :style="{ color: row.color }" />
        <span class="flex-1 min-w-0">
          <span class="block text-sm text-fg truncate">{{ row.scale.name }}</span>
          <span class="block text-xs text-fg-subtle tabular-nums">
            {{ round1(row.withTag.average!) }} с ней ({{ row.withTag.days }} дн.) · {{ round1(row.withoutTag.average!) }} без ({{ row.withoutTag.days }} дн.)
          </span>
        </span>
        <span class="text-sm font-semibold tabular-nums text-fg">
          {{ row.diff > 0 ? '+' : row.diff < 0 ? '−' : '' }}{{ formatNumber(Math.abs(row.diff)) }}
        </span>
      </div>
    </section>

    <TagCounts
      v-model="selectedTagId"
      :key="granularity"
      :entry-by-date="countedEntries"
      :dates="focusDates"
      :tags="allTags"
      :categories="categories"
      hint="Нажмите на отметку, чтобы сравнить шкалы в дни с ней и без неё."
    />
  </div>
</template>
