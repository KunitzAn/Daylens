<script setup lang="ts">
import { Gauge, Link2, Plus, Trash2 } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import IconPicker from '../components/IconPicker.vue'
import PageHeader from '../components/PageHeader.vue'
import TagSettingsSheet from '../components/TagSettingsSheet.vue'
import { archiveCategory, db, type Tag, type TagEffect, type TagScale } from '../lib/db'
import { isEventTag, isMedCategoryName, plainEffects } from '../lib/scales'
import { useLiveQuery } from '../lib/useLiveQuery'
import { runSync } from '../lib/sync'

const props = defineProps<{ id?: string }>()
const router = useRouter()

const isNew = computed(() => !props.id)
const categoryId = props.id ?? crypto.randomUUID()

// Без пользовательских палитр цвет раздела — выбор из спокойного набора,
// а не голый input[type=color] с кислотной радугой. Свой цвет, заведённый
// раньше, сохраняется и показывается первым.
const CATEGORY_COLORS = ['#7c83c9', '#818cf8', '#6aa592', '#38bdf8', '#e0a24a', '#d97a5c', '#c879a6', '#8a8178']

const name = ref('')
const color = ref(CATEGORY_COLORS[0]!)
const showInEvents = ref(true)
const colorOptions = computed(() =>
  CATEGORY_COLORS.includes(color.value) ? CATEGORY_COLORS : [color.value, ...CATEGORY_COLORS],
)

interface DraftTag {
  id: string
  name: string
  icon: string
  scale: TagScale | null
  effects: TagEffect[]
  prevDay: boolean
}
const tags = ref<DraftTag[]>([])
let originalTagIds: string[] = []
let originalSortOrder = 0

async function load(id: string | undefined) {
  if (!id) return
  const category = await db.categories.get(id)
  if (category) {
    name.value = category.name
    color.value = category.color
    showInEvents.value = category.showInEvents ?? true
    originalSortOrder = category.sortOrder
  }
  const existingTags = await db.tags
    .where('categoryId')
    .equals(id)
    .filter((t) => t.archivedAt === null)
    .sortBy('sortOrder')
  tags.value = existingTags.map((t) => ({
    id: t.id,
    name: t.name,
    icon: t.icon,
    scale: t.scale ?? null,
    effects: t.effects ?? [],
    prevDay: t.prevDay ?? false,
  }))
  originalTagIds = existingTags.map((t) => t.id)
}

watch(() => props.id, load, { immediate: true })

function addTag() {
  tags.value.push({ id: crypto.randomUUID(), name: '', icon: 'Circle', scale: null, effects: [], prevDay: false })
}

function removeTag(id: string) {
  tags.value = tags.value.filter((t) => t.id !== id)
}

const settingsOpen = ref(false)
const settingsTag = ref<DraftTag | null>(null)

function editSettings(tag: DraftTag) {
  settingsTag.value = tag
  settingsOpen.value = true
}

function applySettings(scale: TagScale | null, effects: TagEffect[], prevDay: boolean) {
  if (!settingsTag.value) return
  settingsTag.value.scale = scale
  settingsTag.value.effects = effects
  settingsTag.value.prevDay = prevDay
}

// На что может влиять отметка: шкалы-состояния из других разделов (как
// они лежат в базе) и из этого (как они в черновике — могли только что
// завести). Препараты сами — не цели.
const otherScales = useLiveQuery<Tag[]>(
  () => db.tags.filter((t) => t.archivedAt === null && !!t.scale && t.categoryId !== categoryId).toArray(),
  [],
)
const effectTargets = computed<Tag[]>(() => {
  const self = settingsTag.value?.id
  const fromDraft: Tag[] = tags.value
    .filter((t) => t.scale && t.scale.kind !== 'dose' && t.effects.length === 0 && t.id !== self)
    .map((t, i) => ({
      id: t.id,
      categoryId,
      name: t.name || 'Без названия',
      icon: t.icon,
      sortOrder: i,
      archivedAt: null,
      updatedAt: '',
      scale: t.scale,
    }))
  return [...otherScales.value.filter((t) => !isEventTag(t)), ...fromDraft]
})

function scaleSummary(scale: TagScale): string {
  if (scale.kind === 'rating') return '0–10'
  if (scale.kind === 'dose') return scale.unit || 'доза'
  return scale.unit ? `${scale.min}–${scale.max} ${scale.unit}` : `${scale.min}–${scale.max}`
}

const canSave = computed(() => name.value.trim().length > 0)

async function save() {
  if (!canSave.value) return
  const now = new Date().toISOString()

  await db.transaction('rw', db.categories, db.tags, async () => {
    const sortOrder = isNew.value ? await db.categories.count() : originalSortOrder
    await db.categories.put({
      id: categoryId,
      name: name.value.trim(),
      color: color.value,
      sortOrder,
      archivedAt: null,
      updatedAt: now,
      showInEvents: showInEvents.value,
    })

    for (const [index, tag] of tags.value.entries()) {
      await db.tags.put({
        id: tag.id,
        categoryId,
        name: tag.name.trim() || 'Без названия',
        icon: tag.icon,
        sortOrder: index,
        archivedAt: null,
        updatedAt: now,
        // Копии, а не сами объекты: они реактивные (Proxy), а IndexedDB такие
        // не клонирует — put упал бы с DataCloneError.
        scale: tag.scale ? { ...tag.scale } : null,
        effects: plainEffects(tag.effects),
        prevDay: tag.prevDay,
      })
    }

    const currentIds = new Set(tags.value.map((t) => t.id))
    for (const id of originalTagIds.filter((id) => !currentIds.has(id))) {
      await db.tags.update(id, { archivedAt: now, updatedAt: now })
    }
  })

  void runSync()
  router.push('/settings/categories')
}

async function deleteCategory() {
  if (!confirm(`Удалить раздел «${name.value}»? Все его отметки тоже скроются из выбора.`)) return
  await archiveCategory(categoryId)
  void runSync()
  router.push('/settings/categories')
}
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-12 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-6">
      <PageHeader :title="isNew ? 'Новый раздел' : 'Раздел'" back="/settings/categories" />

      <label class="flex flex-col gap-1.5">
        <span class="px-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Название</span>
        <input v-model="name" type="text" placeholder="Например, Сон" class="field px-4 py-3 text-[15px]" />
      </label>

      <div class="flex flex-col gap-1.5">
        <span class="px-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Цвет</span>
        <div class="flex flex-wrap gap-2.5">
          <button
            v-for="option in colorOptions"
            :key="option"
            type="button"
            :aria-label="`Цвет ${option}`"
            :aria-pressed="color === option"
            @click="color = option"
            class="press w-9 h-9 rounded-full ring-offset-2 ring-offset-app transition-shadow"
            :class="color === option ? 'ring-2 ring-fg' : ''"
            :style="{ backgroundColor: option }"
          />
        </div>
      </div>

      <!-- Препараты в событиях не предлагаются — и переключать нечего. -->
      <label v-if="!isMedCategoryName(name)" class="flex items-center gap-3 px-1">
        <span class="flex-1 flex flex-col">
          <span class="text-[15px] text-fg">Показывать в событиях</span>
          <span class="text-xs text-fg-subtle">Отметки раздела можно выбрать в «Повлияло на»</span>
        </span>
        <input v-model="showInEvents" type="checkbox" class="switch" />
      </label>

      <div class="flex flex-col gap-2">
        <span class="px-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Отметки в разделе</span>

        <div v-for="tag in tags" :key="tag.id" class="flex items-center gap-2">
          <IconPicker v-model="tag.icon" :color="color" />
          <input
            v-model="tag.name"
            type="text"
            placeholder="Название отметки"
            class="field flex-1 min-w-0 px-3 py-3 text-[15px]"
          />
          <!-- Настройки отметки: пустая кнопка — обычная отметка; подпись —
               шкала; скрепка — на что влияет. -->
          <button
            type="button"
            :aria-label="`Настройки отметки ${tag.name}`"
            @click="editSettings(tag)"
            class="press h-11 shrink-0 rounded-control flex items-center gap-1 px-2.5 text-xs font-semibold transition-colors"
            :class="tag.scale || tag.effects.length ? 'bg-ink text-on-ink' : 'bg-muted text-fg-subtle'"
          >
            <Gauge v-if="!tag.effects.length || tag.scale" :size="16" />
            <span v-if="tag.scale" class="tabular-nums">{{ scaleSummary(tag.scale) }}</span>
            <Link2 v-if="tag.effects.length" :size="15" />
          </button>
          <button
            type="button"
            :aria-label="`Удалить отметку ${tag.name}`"
            @click="removeTag(tag.id)"
            class="w-9 h-11 rounded-control flex items-center justify-center text-fg-faint hover:text-red-600 shrink-0"
          >
            <Trash2 :size="17" />
          </button>
        </div>

        <button
          type="button"
          @click="addTag"
          class="press flex items-center justify-center gap-2 rounded-control border border-dashed border-fg-faint text-fg-muted py-3 text-sm font-medium"
        >
          <Plus :size="16" /> Добавить отметку
        </button>
      </div>

      <div class="flex flex-col gap-2">
        <button type="button" :disabled="!canSave" @click="save" class="btn-primary w-full py-3.5 text-[15px]">
          Сохранить
        </button>
        <button
          v-if="!isNew"
          type="button"
          @click="deleteCategory"
          class="btn-secondary w-full py-3.5 text-[15px] text-red-600 dark:text-red-400"
        >
          Удалить раздел
        </button>
      </div>
    </div>

    <TagSettingsSheet
      v-model:open="settingsOpen"
      :tag-name="settingsTag?.name ?? ''"
      :scale="settingsTag?.scale ?? null"
      :effects="settingsTag?.effects ?? []"
      :prev-day="settingsTag?.prevDay ?? false"
      :can-prev-day="!isMedCategoryName(name)"
      :targets="effectTargets"
      @done="applySettings"
    />
  </main>
</template>
