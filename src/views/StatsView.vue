<script setup lang="ts">
import { ChevronRight, X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MoodBarChart from '../components/MoodBarChart.vue'
import MoodTile from '../components/MoodTile.vue'
import PageHeader from '../components/PageHeader.vue'
import Segmented from '../components/Segmented.vue'
import StateStats from '../components/StateStats.vue'
import SyncStatus from '../components/SyncStatus.vue'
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
import { isEventTag } from '../lib/scales'
import { useLiveQuery } from '../lib/useLiveQuery'

const router = useRouter()
const route = useRoute()

// Настроение / Состояние. Живёт в адресе (?view=state), а не в ref: из
// разбора шкалы «назад» должно вернуть на «Состояние», а не на настроение.
type StatsMode = 'mood' | 'state'
const mode = computed<StatsMode>({
  get: () => (route.query.view === 'state' ? 'state' : 'mood'),
  set: (value) => router.replace({ query: value === 'state' ? { view: 'state' } : {} }),
})
const MODES: { value: StatsMode; label: string }[] = [
  { value: 'mood', label: 'Настроение' },
  { value: 'state', label: 'Состояние' },
]
const granularity = ref<Granularity>('day')
const selectedKey = ref<string | null>(null)
const selectedTagId = ref<string | null>(null)
const showAllTags = ref(false)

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

const TOP_TAGS = 8

const tagCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const date of focusDates.value) {
    const entry = entryByDate.value.get(date)
    if (!entry) continue
    for (const id of entry.tagIds) {
      // Шкалы — не «было / не было», считать их в днях бессмысленно; у них
      // свой разбор на «Состоянии».
      const tag = tagsById.value.get(id)
      if (tag && !isEventTag(tag)) continue
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  const max = Math.max(...counts.values(), 1)
  return [...counts.entries()]
    .map(([id, count]) => ({ tag: tagsById.value.get(id), count, share: (count / max) * 100 }))
    .filter((row): row is { tag: Tag; count: number; share: number } => row.tag !== undefined)
    .sort((a, b) => b.count - a.count || a.tag.name.localeCompare(b.tag.name))
})

// Фильтр по разделу — только те разделы, у которых в периоде вообще есть
// хоть одно действие: раздел без единой отметки в списке фильтров бесполезен.
const categoryFilterId = ref<string | null>(null)
const availableFilterCategories = computed(() => {
  const ids = new Set(tagCounts.value.map((row) => row.tag.categoryId))
  return categories.value.filter((c) => ids.has(c.id)).sort((a, b) => a.sortOrder - b.sortOrder)
})

const COUNT_FILTERS: { value: number; label: string }[] = [
  { value: 1, label: 'Все' },
  { value: 2, label: '2+' },
  { value: 3, label: '3+' },
  { value: 5, label: '5+' },
]
const minCountFilter = ref(1)

// Смена периода/масштаба может увести раздел или порог фильтра в
// бессмысленное состояние (раздела больше нет в списке) — но, как и с
// selectedTagId, нарочно не сбрасываем при выборе конкретного столбика:
// «показать только Спорт» — это предпочтение по всему экрану, а не по бакету.
watch(granularity, () => {
  categoryFilterId.value = null
  minCountFilter.value = 1
})

const filteredTagCounts = computed(() =>
  tagCounts.value.filter(
    (row) =>
      (categoryFilterId.value === null || row.tag.categoryId === categoryFilterId.value) &&
      row.count >= minCountFilter.value,
  ),
)

const visibleTags = computed(() =>
  showAllTags.value ? filteredTagCounts.value : filteredTagCounts.value.slice(0, TOP_TAGS),
)

function selectTag(tagId: string) {
  selectedTagId.value = selectedTagId.value === tagId ? null : tagId
}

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

      <Segmented v-model="mode" :options="MODES" />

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

      <section class="card p-4 flex flex-col gap-3">
        <h2 class="text-sm font-semibold text-fg">Отметки за период</h2>

        <div v-if="availableFilterCategories.length > 1" class="flex gap-1.5 overflow-x-auto -mx-4 px-4 no-scrollbar">
          <button
            type="button"
            @click="categoryFilterId = null"
            class="shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors"
            :class="categoryFilterId === null ? 'bg-ink text-on-ink' : 'bg-muted text-fg-muted'"
          >
            Все разделы
          </button>
          <button
            v-for="cat in availableFilterCategories"
            :key="cat.id"
            type="button"
            @click="categoryFilterId = categoryFilterId === cat.id ? null : cat.id"
            class="shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors"
            :class="categoryFilterId === cat.id ? 'text-white' : 'bg-muted text-fg-muted'"
            :style="categoryFilterId === cat.id ? { backgroundColor: cat.color } : undefined"
          >
            {{ cat.name }}
          </button>
        </div>

        <div class="flex items-center gap-3">
          <span class="text-xs text-fg-subtle shrink-0">Не реже</span>
          <Segmented v-model="minCountFilter" :options="COUNT_FILTERS" size="sm" class="flex-1" />
        </div>

        <p v-if="tagCounts.length === 0" class="text-sm text-fg-subtle">
          За этот период ничего не отмечено.
        </p>
        <p v-else-if="filteredTagCounts.length === 0" class="text-sm text-fg-subtle">
          Под фильтр ничего не подходит.
        </p>

        <div class="flex flex-col">
          <button
            v-for="row in visibleTags"
            :key="row.tag.id"
            type="button"
            :aria-pressed="selectedTagId === row.tag.id"
            @click="selectTag(row.tag.id)"
            class="flex items-center gap-2.5 w-full text-left rounded-[10px] px-2 py-2 -mx-2 transition-colors"
            :class="selectedTagId === row.tag.id ? 'bg-muted' : 'active:bg-muted'"
          >
            <component
              :is="resolveIcon(row.tag.icon)"
              :size="16"
              class="shrink-0"
              :style="{ color: categoriesById.get(row.tag.categoryId)?.color ?? 'var(--fg-faint)' }"
            />
            <span class="text-sm text-fg w-24 shrink-0 truncate">{{ row.tag.name }}</span>
            <span class="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
              <span
                class="block h-full rounded-full transition-[width] duration-500"
                :style="{
                  width: `${row.share}%`,
                  backgroundColor: categoriesById.get(row.tag.categoryId)?.color ?? 'var(--fg-faint)',
                }"
              />
            </span>
            <span class="text-sm font-medium text-fg-muted tabular-nums w-6 text-right shrink-0">
              {{ row.count }}
            </span>
            <ChevronRight :size="14" class="text-fg-faint shrink-0" />
          </button>
        </div>

        <button
          v-if="filteredTagCounts.length > TOP_TAGS"
          type="button"
          @click="showAllTags = !showAllTags"
          class="text-xs font-medium text-fg-muted self-start underline underline-offset-2"
        >
          {{ showAllTags ? 'Свернуть' : `Показать все (${filteredTagCounts.length})` }}
        </button>

        <p v-if="tagCounts.length > 0" class="text-xs text-fg-subtle">
          Нажмите на отметку, чтобы сравнить дни с ней и без — см. график выше.
        </p>
      </section>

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
