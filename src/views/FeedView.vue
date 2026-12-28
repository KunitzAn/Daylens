<script setup lang="ts">
import { ChevronRight, Pencil, Plus, Settings, Trash2 } from '@lucide/vue'
import { computed, onScopeDispose, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import EntryCard from '../components/EntryCard.vue'
import PageHeader from '../components/PageHeader.vue'
import Sheet from '../components/Sheet.vue'
import StreakStrip from '../components/StreakStrip.vue'
import SyncStatus from '../components/SyncStatus.vue'
import { db, softDeleteEntry, type Category, type Entry, type Tag } from '../lib/db'
import { capitalizeFirst, defaultEntryDate, formatDateWithWeekday, shiftDate } from '../lib/date'
import { useNightCutoff } from '../lib/nightCutoff'
import { runSync } from '../lib/sync'
import { useLiveQuery } from '../lib/useLiveQuery'

const router = useRouter()
const PAGE_SIZE = 20
const limit = ref(PAGE_SIZE)
const nightCutoff = useNightCutoff()

// День, про который спрашивает карточка: ночью, до часа из настроек, ещё
// вчерашний — как и у «+» в шапке. Время обновляем при возвращении в
// приложение: свёрнутым оно живёт сутками.
const now = ref(new Date())
const refreshNow = () => (now.value = new Date())
document.addEventListener('visibilitychange', refreshNow)
onScopeDispose(() => document.removeEventListener('visibilitychange', refreshNow))
const askedDate = computed(() => defaultEntryDate(nightCutoff.value, now.value))

const entries = useLiveQuery<Entry[] | null>(
  () =>
    db.entries
      .orderBy('date')
      .reverse()
      .filter((e) => e.deletedAt === null)
      .toArray(),
  null,
)
const tags = useLiveQuery<Tag[]>(() => db.tags.toArray(), [])
const categories = useLiveQuery<Category[]>(() => db.categories.toArray(), [])

// Читаем из IndexedDB всё (записей даже за годы — тысячи мелких объектов,
// это миллисекунды), а ограничиваем то, что рендерим: тормозит именно
// отрисовка сотен карточек, а не чтение.
const allEntries = computed(() => entries.value ?? [])
const visibleEntries = computed(() => allEntries.value.slice(0, limit.value))
const hasMore = computed(() => allEntries.value.length > limit.value)

// Карточка-приглашение «сегодня ещё не записано». Ждём первого ответа
// базы (null), иначе на холодном старте она мигала бы у уже заполненного дня.
// Запись без настроения (утром — только сон) приглашение не гасит: вечером
// про день ещё стоит спросить.
const todayMissing = computed(
  () => entries.value !== null && !allEntries.value.some((e) => e.date === askedDate.value && e.mood !== null),
)

const tagsById = computed(() => new Map(tags.value.map((t) => [t.id, t])))
const entryByDate = computed(() => new Map(allEntries.value.map((e) => [e.date, e])))
const categoriesById = computed(() => new Map(categories.value.map((c) => [c.id, c])))

const menuEntry = ref<Entry | null>(null)
const menuOpen = ref(false)

function openMenu(entry: Entry) {
  menuEntry.value = entry
  menuOpen.value = true
}

function editFromMenu() {
  const entry = menuEntry.value
  menuOpen.value = false
  if (entry) router.push(`/day/${entry.date}`)
}

async function removeFromMenu() {
  const entry = menuEntry.value
  if (!entry) return
  if (!confirm(`Удалить запись за ${formatDateWithWeekday(entry.date)}? Отменить будет нельзя.`)) return
  menuOpen.value = false
  await softDeleteEntry(entry.id)
  void runSync()
}
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-32 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-3">
      <PageHeader title="Записи" class="mb-2">
        <SyncStatus class="max-w-[36%]!" />
        <RouterLink
          to="/more"
          aria-label="Настройки"
          class="press w-10 h-10 rounded-full flex items-center justify-center text-fg-muted shrink-0 hover:bg-muted"
        >
          <Settings :size="21" :stroke-width="1.8" />
        </RouterLink>
        <!-- Быстрая запись без выбора дня; ночью — ещё за вчера (см.
             настройки). Другой день — через «+» внизу. -->
        <button
          type="button"
          aria-label="Записать день"
          @click="router.push(`/day/${defaultEntryDate(nightCutoff)}`)"
          class="btn-primary w-10 h-10 shrink-0 rounded-full! flex items-center justify-center"
        >
          <Plus :size="20" :stroke-width="2.2" />
        </button>
      </PageHeader>

      <!-- Единственный голографический край на экране: «сейчас» — это
           сегодняшний день, пока он не записан. После записи край гаснет —
           заодно и напоминание. -->
      <button
        v-if="todayMissing"
        type="button"
        @click="router.push(`/day/${askedDate}`)"
        class="holo press w-full rounded-card p-4 flex items-center gap-3 text-left shadow-card"
      >
        <div class="min-w-0 flex-1">
          <p class="text-xs text-fg-subtle">{{ capitalizeFirst(formatDateWithWeekday(askedDate)) }}</p>
          <p class="text-[15px] font-semibold text-fg">Как прошёл день?</p>
        </div>
        <ChevronRight :size="20" class="text-fg-faint shrink-0" />
      </button>

      <StreakStrip />

      <p
        v-if="entries !== null && allEntries.length === 0"
        class="text-sm text-fg-subtle text-center px-6 py-10"
      >
        Записей пока нет. Нажмите «+», чтобы выбрать день и записать.
      </p>

      <TransitionGroup name="list" tag="div" class="flex flex-col gap-3">
        <EntryCard
          v-for="entry in visibleEntries"
          :key="entry.id"
          :entry="entry"
          :tags-by-id="tagsById"
          :categories-by-id="categoriesById"
          :prev-entry="entryByDate.get(shiftDate(entry.date, -1))"
          @open="router.push(`/day/${entry.date}`)"
          @menu="openMenu(entry)"
        />
      </TransitionGroup>

      <button
        v-if="hasMore"
        type="button"
        @click="limit += PAGE_SIZE"
        class="btn-secondary py-3 text-sm text-fg-muted"
      >
        Показать ещё
      </button>
    </div>

    <Sheet
      v-model:open="menuOpen"
      :title="menuEntry ? capitalizeFirst(formatDateWithWeekday(menuEntry.date)) : 'Запись'"
    >
      <div class="card overflow-hidden shadow-none! divide-y divide-line">
        <button
          type="button"
          @click="editFromMenu"
          class="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[15px] font-medium text-fg active:bg-muted"
        >
          <Pencil :size="18" class="text-fg-subtle" /> Изменить
        </button>
        <button
          type="button"
          @click="removeFromMenu"
          class="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[15px] font-medium text-red-600 dark:text-red-400 active:bg-muted"
        >
          <Trash2 :size="18" /> Удалить запись
        </button>
      </div>
    </Sheet>
  </main>
</template>
