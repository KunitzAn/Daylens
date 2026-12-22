<script setup lang="ts">
import { ChevronRight, Gauge, Link2, Plus } from '@lucide/vue'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import { db, type Category, type Tag } from '../lib/db'
import { resolveIcon } from '../lib/icons'
import { useLiveQuery } from '../lib/useLiveQuery'

const router = useRouter()

const categories = useLiveQuery<Category[]>(
  () => db.categories.orderBy('sortOrder').filter((c) => c.archivedAt === null).toArray(),
  [],
)
const tags = useLiveQuery<Tag[]>(
  () => db.tags.orderBy('sortOrder').filter((t) => t.archivedAt === null).toArray(),
  [],
)

const tagsByCategory = computed(() => {
  const map = new Map<string, Tag[]>()
  for (const tag of tags.value) {
    const list = map.get(tag.categoryId) ?? []
    list.push(tag)
    map.set(tag.categoryId, list)
  }
  return map
})
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-12 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-3">
      <PageHeader title="Разделы и отметки" back="/more" />

      <p class="px-1 text-sm text-fg-subtle">
        Отметка со шкалой (<Gauge :size="13" class="inline -mt-0.5" />) спрашивает «насколько», а не «было ли».
        Отметка со связью (<Link2 :size="13" class="inline -mt-0.5" />) помечает шкалы, на которые влияет, —
        например, таблетка. Всё это — в настройках отметки внутри раздела.
      </p>

      <button
        v-for="category in categories"
        :key="category.id"
        type="button"
        @click="router.push(`/categories/${category.id}/edit`)"
        class="card press p-4 flex flex-col gap-3 text-left"
      >
        <span class="flex items-center gap-2 w-full">
          <span class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ backgroundColor: category.color }" />
          <span class="flex-1 truncate text-[15px] font-semibold text-fg">{{ category.name }}</span>
          <ChevronRight :size="16" class="text-fg-faint shrink-0" />
        </span>

        <span v-if="tagsByCategory.get(category.id)?.length" class="flex flex-wrap gap-1.5">
          <span
            v-for="tag in tagsByCategory.get(category.id)"
            :key="tag.id"
            class="inline-flex items-center gap-1.5 rounded-full bg-muted pl-2 pr-2.5 py-1 text-xs font-medium text-fg-muted"
          >
            <component :is="resolveIcon(tag.icon)" :size="13" :style="{ color: category.color }" />
            {{ tag.name }}
            <Gauge v-if="tag.scale" :size="12" class="text-fg-subtle" />
            <Link2 v-if="tag.effects?.length" :size="12" class="text-fg-subtle" />
          </span>
        </span>
        <span v-else class="text-sm text-fg-subtle">Отметок нет</span>
      </button>

      <button
        type="button"
        @click="router.push('/categories/new')"
        class="press flex items-center justify-center gap-2 rounded-card border border-dashed border-fg-faint text-fg-muted py-3.5 text-sm font-medium"
      >
        <Plus :size="16" /> Добавить раздел
      </button>
    </div>
  </main>
</template>
