<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed, ref } from 'vue'
import type { Category, Entry, Tag } from '../lib/db'
import { resolveIcon } from '../lib/icons'
import { isEventTag } from '../lib/scales'
import Segmented from './Segmented.vue'

/**
 * Какие отметки и сколько раз были за период. Тап выбирает отметку — что с
 * ней сравнить, решает экран. Фильтры живут здесь; на другом масштабе они
 * теряют смысл, поэтому экран пересоздаёт блок по :key.
 */
const props = defineProps<{
  /** Дневник, где отметки «за предыдущий день» стоят в своём дне (countedByDate). */
  entryByDate: Map<string, Entry>
  dates: string[]
  tags: Tag[]
  categories: Category[]
  hint: string
}>()
const selectedId = defineModel<string | null>({ required: true })

const tagsById = computed(() => new Map(props.tags.map((t) => [t.id, t])))
const categoriesById = computed(() => new Map(props.categories.map((c) => [c.id, c])))
const showAllTags = ref(false)

const TOP_TAGS = 8

const tagCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const date of props.dates) {
    const entry = props.entryByDate.get(date)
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
  return props.categories.filter((c) => ids.has(c.id)).sort((a, b) => a.sortOrder - b.sortOrder)
})

const COUNT_FILTERS: { value: number; label: string }[] = [
  { value: 1, label: 'Все' },
  { value: 2, label: '2+' },
  { value: 3, label: '3+' },
  { value: 5, label: '5+' },
]
const minCountFilter = ref(1)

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
</script>

<template>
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
        :aria-pressed="selectedId === row.tag.id"
        @click="selectedId = selectedId === row.tag.id ? null : row.tag.id"
        class="flex items-center gap-2.5 w-full text-left rounded-[10px] px-2 py-2 -mx-2 transition-colors"
        :class="selectedId === row.tag.id ? 'bg-muted' : 'active:bg-muted'"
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
      {{ hint }}
    </p>
  </section>
</template>
