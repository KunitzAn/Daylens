<script setup lang="ts">
import { X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MoodBarChart from '../components/MoodBarChart.vue'
import MoodTile from '../components/MoodTile.vue'
import PageHeader from '../components/PageHeader.vue'
import Segmented from '../components/Segmented.vue'
import StateStats from '../components/StateStats.vue'
import SyncStatus from '../components/SyncStatus.vue'
import TagCounts from '../components/TagCounts.vue'
import { db, type Category, type Entry, type Tag } from '../lib/db'
import { resolveIcon } from '../lib/icons'
import { MOOD_LEVELS, moodLevel } from '../lib/mood'
import { moodColor } from '../lib/moodColors'
import {
  buildBuckets,
  BUCKET_COUNT,
  GRANULARITIES,
  type ChartBar,
  type Granularity,
} from '../lib/periods'
import { countedByDate } from '../lib/prevDay'
import { bucketTagShare, tagMoodComparison } from '../lib/stats'
import { useLiveQuery } from '../lib/useLiveQuery'

const router = useRouter()
const route = useRoute()

// Состояние / Настроение. Настроение — история: в новых днях его не
// спрашивают, и без единого такого дня переключателя нет. Живёт в адресе
// (?view=mood), а не в ref: из разбора настроения «назад» должно вернуть на него.
type StatsMode = 'mood' | 'state'
const mode = computed<StatsMode>({
  get: () => (route.query.view === 'mood' ? 'mood' : 'state'),
  set: (value) => router.replace({ query: value === 'mood' ? { view: 'mood' } : {} }),
})
const MODES: { value: StatsMode; label: string }[] = [
  { value: 'state', label: 'Состояние' },
  { value: 'mood', label: 'Настроение' },
]
const granularity = ref<Granularity>('day')
const selectedKey = ref<string | null>(null)
const selectedTagId = ref<string | null>(null)

const entries = useLiveQuery<Entry[]>(
  () => db.entries.filter((e) => e.deletedAt === null).toArray(),
  [],
)
const tags = useLiveQuery<Tag[]>(() => db.tags.toArray(), [])
const categories = useLiveQuery<Category[]>(() => db.categories.toArray(), [])

// Смена масштаба обнуляет оба выбора: ключи периодов разных масштабов
// несовместимы, а список тегов пересобирается заново — ранее выбранного
// действия там может уже не быть. А вот при выборе конкретного столбика
// (selectedKey) фильтр по действию нарочно остаётся: это и есть сценарий
// «посмотреть маркеры и сравнение именно для этой недели».
watch(granularity, () => {
  selectedKey.value = null
  selectedTagId.value = null
})

const buckets = computed(() => buildBuckets(granularity.value))
// Отметки «за предыдущий день» — уже в своём дне.
const entryByDate = computed(() => countedByDate(entries.value, tags.value))

const hasMood = computed(() => entries.value.some((e) => e.mood !== null))

interface BucketStats {
  filled: number
  total: number
  average: number | null
}

function statsFor(dates: string[]): BucketStats {
  let sum = 0
  let filled = 0
  for (const date of dates) {
    const entry = entryByDate.value.get(date)
    // Запись без настроения (только сон утром) в среднее не входит.
    if (!entry || entry.mood === null) continue
    sum += entry.mood
    filled++
  }
  return { filled, total: dates.length, average: filled ? sum / filled : null }
}

const bars = computed<ChartBar[]>(() =>
  buckets.value.map((bucket) => {
    const { average } = statsFor(bucket.dates)
    return {
      key: bucket.key,
      label: bucket.label,
      title: bucket.title,
      value: average,
      // Цвет — по округлённому среднему уровню.
      color: average === null ? undefined : moodColor(Math.round(average)),
      markerShare: selectedTagId.value
        ? bucketTagShare(entryByDate.value, bucket.dates, selectedTagId.value)
        : null,
    }
  }),
)

const selectedBucket = computed(() => buckets.value.find((b) => b.key === selectedKey.value) ?? null)

/** Что показываем в плашках и в списке действий: выбранный период либо весь диапазон. */
const focusDates = computed(() =>
  selectedBucket.value ? selectedBucket.value.dates : buckets.value.flatMap((b) => b.dates),
)
const focusTitle = computed(() =>
  selectedBucket.value
    ? selectedBucket.value.title
    : `Последние ${BUCKET_COUNT[granularity.value]} ${
        { day: 'дней', week: 'недель', month: 'месяцев' }[granularity.value]
      }`,
)

const focusStats = computed(() => statsFor(focusDates.value))
const focusLevel = computed(() =>
  focusStats.value.average === null ? null : Math.round(focusStats.value.average),
)

const tagsById = computed(() => new Map(tags.value.map((t) => [t.id, t])))
const categoriesById = computed(() => new Map(categories.value.map((c) => [c.id, c])))

const selectedTag = computed(() => {
  if (!selectedTagId.value) return null
  const tag = tagsById.value.get(selectedTagId.value)
  if (!tag) return null
  return { ...tag, color: categoriesById.value.get(tag.categoryId)?.color ?? '#a8a29e' }
})

const comparisonRows = computed(() => {
  if (!selectedTagId.value) return null
  const { withTag, withoutTag } = tagMoodComparison(entryByDate.value, focusDates.value, selectedTagId.value)
  return [
    { key: 'with', label: `С «${selectedTag.value?.name}»`, ...withTag },
    { key: 'without', label: 'Без него', ...withoutTag },
  ]
})

const moodDelta = computed(() => {
  const [withRow, withoutRow] = comparisonRows.value ?? []
  if (withRow?.average == null || withoutRow?.average == null) return null
  return withRow.average - withoutRow.average
})
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-32 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-3">
      <PageHeader title="Статистика" class="mb-2">
        <SyncStatus />
      </PageHeader>

      <Segmented v-if="hasMood || mode === 'mood'" v-model="mode" :options="MODES" />

      <StateStats v-if="mode === 'state'" />

      <template v-else>
      <Segmented
        v-model="granularity"
        :options="GRANULARITIES.map((g) => ({ value: g.value, label: g.label }))"
      />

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

      <div class="grid grid-cols-2 gap-3">
        <div class="card p-4 flex flex-col gap-2">
          <p class="text-xs font-medium text-fg-subtle">Среднее настроение</p>
          <p v-if="focusLevel === null" class="text-2xl font-semibold text-fg-faint">—</p>
          <div v-else class="flex items-center gap-2.5">
            <MoodTile :level="focusLevel" :size="40" />
            <div class="min-w-0">
              <p class="text-[15px] font-semibold text-fg truncate">{{ moodLevel(focusLevel)?.label }}</p>
              <p class="text-xs text-fg-subtle tabular-nums">{{ focusStats.average?.toFixed(1) }} из 7</p>
            </div>
          </div>
        </div>

        <div class="card p-4 flex flex-col gap-2">
          <p class="text-xs font-medium text-fg-subtle">Заполнено дней</p>
          <p class="text-[28px] leading-none font-semibold text-fg tabular-nums">
            {{ focusStats.filled }}<span class="text-base font-medium text-fg-subtle">/{{ focusStats.total }}</span>
          </p>
        </div>
      </div>

      <section class="card p-4 flex flex-col gap-3">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-fg">
            {{ GRANULARITIES.find((g) => g.value === granularity)?.chartTitle }}
          </h2>
          <div v-if="selectedTag" class="flex items-center gap-1.5">
            <span
              class="flex items-center gap-1 rounded-full pl-1.5 pr-2 py-1 text-xs font-medium"
              :style="{ backgroundColor: `color-mix(in oklab, ${selectedTag.color} 14%, var(--surface))`, color: selectedTag.color }"
            >
              <component :is="resolveIcon(selectedTag.icon)" :size="12" />
              {{ selectedTag.name }}
            </span>
            <button
              type="button"
              aria-label="Убрать фильтр по отметке"
              @click="selectedTagId = null"
              class="w-5 h-5 rounded-full bg-muted flex items-center justify-center text-fg-subtle shrink-0"
            >
              <X :size="11" />
            </button>
          </div>
        </div>
        <MoodBarChart
          :bars="bars"
          :selected-key="selectedKey"
          :marker-color="selectedTag?.color ?? null"
          @select="selectedKey = $event"
        />
        <p class="text-xs text-fg-subtle">
          {{
            selectedTag
              ? 'Точки под графиком — дни с этой отметкой.'
              : 'Нажмите на столбик, чтобы посмотреть период.'
          }}
        </p>
      </section>

      <section v-if="selectedTag && comparisonRows" class="card p-4 flex flex-col gap-3">
        <h2 class="text-sm font-semibold text-fg">Настроение с «{{ selectedTag.name }}» и без</h2>
        <div class="grid grid-cols-2 gap-3">
          <div v-for="row in comparisonRows" :key="row.key" class="flex flex-col gap-2">
            <p class="text-xs text-fg-subtle">{{ row.label }} · {{ row.days }}</p>
            <p v-if="row.average === null" class="text-lg text-fg-faint">—</p>
            <div v-else class="flex items-center gap-2">
              <MoodTile :level="Math.round(row.average)" :size="32" />
              <span class="text-[15px] font-semibold text-fg tabular-nums">{{ row.average.toFixed(1) }}</span>
            </div>
          </div>
        </div>
        <p v-if="moodDelta !== null" class="text-xs text-fg-subtle">
          Разница: <span class="font-semibold text-fg tabular-nums">{{ moodDelta > 0 ? '+' : '' }}{{ moodDelta.toFixed(1) }}</span>
        </p>
      </section>

      <TagCounts
        v-model="selectedTagId"
        :key="granularity"
        :entry-by-date="entryByDate"
        :dates="focusDates"
        :tags="tags"
        :categories="categories"
        hint="Нажмите на отметку, чтобы сравнить дни с ней и без — см. график выше."
      />

      <section class="card p-4 flex flex-col gap-3">
        <div class="flex flex-col gap-0.5">
          <h2 class="text-sm font-semibold text-fg">Разбор по настроению</h2>
          <p class="text-xs text-fg-subtle">
            Частота, самые длинные периоды и подходящие отметки — по каждому настроению.
          </p>
        </div>
        <div class="grid grid-cols-7 gap-1.5">
          <button
            v-for="level in MOOD_LEVELS"
            :key="level.value"
            type="button"
            :aria-label="level.label"
            @click="router.push(`/stats/mood/${level.value}`)"
            class="press flex justify-center"
          >
            <MoodTile :level="level.value" :size="40" />
          </button>
        </div>
      </section>
      </template>
    </div>
  </main>
</template>
