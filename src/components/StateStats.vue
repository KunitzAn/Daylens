<script setup lang="ts">
import { ChevronRight, X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Segmented from './Segmented.vue'
import { db, type Category, type Entry, type Tag } from '../lib/db'
import { resolveIcon } from '../lib/icons'
import { buildBuckets, BUCKET_COUNT, GRANULARITIES, type Granularity } from '../lib/periods'
import { formatNumber, formatScaleValue } from '../lib/scales'
import { scaleAverage } from '../lib/stats'
import { useLiveQuery } from '../lib/useLiveQuery'

/**
 * «Состояние» — интерактивный mood chart. Три дорожки на одной оси времени:
 *
 * 1. Зеркало: подъём вверх от середины, депрессия вниз. Две независимые
 *    шкалы, а не одна ось «−/+», ровно ради дней, где высоки обе
 *    (смешанные) — на зеркале они видны встречными столбиками.
 * 2. Линии остальных шкал 0–10 (тревожность, раздражительность…).
 * 3. Полоска сна. Связь «сон сократился → через пару дней подъём» видна
 *    только когда сон и состояние на одной оси.
 */
const router = useRouter()

const granularity = ref<Granularity>('day')
const selectedKey = ref<string | null>(null)
watch(granularity, () => (selectedKey.value = null))

const entries = useLiveQuery<Entry[]>(() => db.entries.filter((e) => e.deletedAt === null).toArray(), [])
const tags = useLiveQuery<Tag[]>(() => db.tags.orderBy('sortOrder').filter((t) => !!t.scale).toArray(), [])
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

function avg(tag: Tag | null, dates: string[]): number | null {
  return tag ? scaleAverage(entryByDate.value, dates, tag.id).average : null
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
      // Смешанное: обе стороны заметны одновременно. Порог 4 из 10 — «уже
      // мешает», а не фон.
      mixed: up !== null && down !== null && up >= 4 && down >= 4,
      sleep: avg(sleep.value, b.dates),
      lines: lineScales.value.map((t) => avg(t, b.dates)),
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
  return `${Math.max(8, ((v - lo) / (hi - lo)) * 100)}%`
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
      Шкал пока нет. Их можно включить у любой отметки в «Больше» → «Разделы и отметки».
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
            v-for="col in columns"
            :key="col.key"
            type="button"
            :aria-label="`${col.title}: подъём ${col.up === null ? 'нет данных' : formatNumber(col.up)}, депрессия ${col.down === null ? 'нет данных' : formatNumber(col.down)}`"
            :aria-pressed="selectedKey === col.key"
            @click="select(col.key)"
            class="relative flex-1 min-w-0 h-full flex flex-col rounded-[5px] transition-colors"
            :class="[selectedKey === col.key || col.mixed ? 'bg-muted' : '', col.mixed ? 'ring-1 ring-inset ring-fg-faint/60' : '']"
          >
            <span class="h-1/2 flex items-end">
              <span
                v-if="col.up !== null"
                class="w-full rounded-t-[4px] transition-[height] duration-500 ease-[cubic-bezier(.2,.8,.2,1)]"
                :style="{
                  height: `${Math.max(3, col.up * 10)}%`,
                  backgroundColor: ELEVATION_COLOR,
                  opacity: selectedKey && selectedKey !== col.key ? 0.4 : 1,
                }"
              />
            </span>
            <span class="h-1/2 flex items-start">
              <span
                v-if="col.down !== null"
                class="w-full rounded-b-[4px] transition-[height] duration-500 ease-[cubic-bezier(.2,.8,.2,1)]"
                :style="{
                  height: `${Math.max(3, col.down * 10)}%`,
                  backgroundColor: DEPRESSION_COLOR,
                  opacity: selectedKey && selectedKey !== col.key ? 0.4 : 1,
                }"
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
        <div class="relative h-24">
          <!-- Сетка 0 / 5 / 10. -->
          <span aria-hidden="true" class="absolute inset-x-0 top-0 h-px bg-line" />
          <span aria-hidden="true" class="absolute inset-x-0 top-1/2 h-px bg-line/60" />
          <span aria-hidden="true" class="absolute inset-x-0 bottom-0 h-px bg-line" />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
            <template v-for="(tag, i) in lineScales" :key="tag.id">
              <g v-if="!hiddenLines.has(tag.id)">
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
        <div class="flex items-end gap-[3px] h-9">
          <button
            v-for="col in columns"
            :key="col.key"
            type="button"
            :aria-label="`${col.title}: ${col.sleep === null ? 'нет данных' : formatScaleValue(sleep.scale!, col.sleep)}`"
            @click="select(col.key)"
            class="flex-1 min-w-0 h-full flex items-end"
          >
            <span
              v-if="col.sleep !== null"
              class="w-full rounded-[3px] transition-[height] duration-500"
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
          {{ selectedKey === col.key || i % labelEvery === 0 ? col.label : '' }}
        </span>
      </div>

      <p class="text-xs text-fg-subtle">Нажмите на столбик, чтобы посмотреть период.</p>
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
  </div>
</template>
