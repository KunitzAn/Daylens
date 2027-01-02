<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import InfluenceMark from '../components/InfluenceMark.vue'
import PageHeader from '../components/PageHeader.vue'
import SyncStatus from '../components/SyncStatus.vue'
import { db, type Category, type Entry, type Tag } from '../lib/db'
import {
  addMonths,
  currentMonth,
  daysInMonth,
  formatMonthTitle,
  isFutureDate,
  leadingBlanks,
  toDateString,
  todayLocalDate,
  WEEKDAY_LABELS,
} from '../lib/date'
import { MOOD_LEVELS } from '../lib/mood'
import { moodColor, readableTextOn } from '../lib/moodColors'
import { effectTagsOf, entryValue, formatScaleValue, influenceColor, influenceLabel, influencesOnDate, scaleShare, scaleTint, stateScales } from '../lib/scales'
import { useLiveQuery } from '../lib/useLiveQuery'

const router = useRouter()
const month = ref(currentMonth())
const today = todayLocalDate()

const entries = useLiveQuery<Entry[]>(() => db.entries.filter((e) => e.deletedAt === null).toArray(), [])
const entryByDate = computed(() => new Map(entries.value.map((e) => [e.date, e])))
const allTags = useLiveQuery<Tag[]>(() => db.tags.orderBy('sortOrder').toArray(), [])
// Переключать календарь можно на шкалы-состояния; препараты с дозой — не они.
const tags = computed(() => stateScales(allTags.value, categories.value))
const effectTags = computed(() => effectTagsOf(allTags.value))
const categories = useLiveQuery<Category[]>(() => db.categories.toArray(), [])
const categoryById = computed(() => new Map(categories.value.map((c) => [c.id, c])))

// Что раскрашивает календарь: одна из шкал («календарь тревожности») или
// настроение — 'mood', пока в дневнике есть дни с ним. Выбор помним на
// устройстве; localStorage, а не settings, чтобы первый кадр был уже тем.
const VIEW_KEY = 'daylens:calendar-view'
function savedView(): string | null {
  try {
    return localStorage.getItem(VIEW_KEY)
  } catch {
    return null
  }
}
const picked = ref(savedView())
function pick(value: string) {
  picked.value = value
  try {
    localStorage.setItem(VIEW_KEY, value)
  } catch {
    // Заблокированное хранилище — просто не запомним.
  }
}
const hasMood = computed(() => entries.value.some((e) => e.mood !== null))
const view = computed(() => {
  if (picked.value === 'mood' && hasMood.value) return 'mood'
  return (tags.value.find((t) => t.id === picked.value) ?? tags.value[0])?.id ?? 'mood'
})
const viewTag = computed(() => tags.value.find((t) => t.id === view.value) ?? null)
const viewColor = computed(() =>
  viewTag.value ? (categoryById.value.get(viewTag.value.categoryId)?.color ?? '#78716c') : '',
)

/** Есть ли у дня что показать в текущем режиме. */
function hasValue(date: string): boolean {
  const entry = entryByDate.value.get(date)
  if (!entry) return false
  return viewTag.value ? entryValue(entry, viewTag.value.id) !== null : entry.mood !== null
}

interface Cell {
  key: string
  date: string | null
  day: number | null
}

const cells = computed<Cell[]>(() => {
  const blanks: Cell[] = Array.from({ length: leadingBlanks(month.value) }, (_, i) => ({
    key: `blank-${i}`,
    date: null,
    day: null,
  }))
  const days: Cell[] = Array.from({ length: daysInMonth(month.value) }, (_, i) => {
    const day = i + 1
    const date = toDateString(month.value, day)
    return { key: date, date, day }
  })
  return [...blanks, ...days]
})

function cellStyle(date: string): Record<string, string> | undefined {
  const entry = entryByDate.value.get(date)
  if (!entry || !hasValue(date)) return undefined
  let color: string
  let text: string
  if (viewTag.value) {
    const scale = viewTag.value.scale!
    const value = entryValue(entry, viewTag.value.id)!
    color = scaleTint(viewColor.value, scale, value)
    // Заливка — смесь в CSS, яркость её отсюда не посчитать; берём по доле
    // шкалы: на насыщенной половине — белый текст, на бледной — обычный.
    text = scaleShare(scale, value) > 0.55 ? '#ffffff' : 'var(--fg)'
  } else {
    color = moodColor(entry.mood!)
    text = readableTextOn(color)
  }
  // У сегодняшнего дня фон рисует голографический край (.holo) через
  // --holo-fill, обычный backgroundColor его бы перебил.
  return date === today ? { '--holo-fill': color, color: text } : { backgroundColor: color, color: text }
}

/**
 * Что повлияло на выбранную шкалу в этот день (таблетка в тот же день или
 * накануне вечером — для сна). В режиме настроения не показываем: связи
 * заданы со шкалами, а не с настроением.
 */
function cellInfluence(date: string) {
  if (!viewTag.value) return null
  return influencesOnDate(viewTag.value.id, effectTags.value, entryByDate.value, date)[0] ?? null
}

function open(date: string) {
  if (isFutureDate(date)) return
  router.push(`/day/${date}`)
}
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-32 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-3">
      <PageHeader title="Календарь" class="mb-2">
        <SyncStatus />
      </PageHeader>

      <!-- Переключатель «что раскрашивает календарь». Лента чипов, а не
           сегменты: шкал может быть сколько угодно. -->
      <div v-if="tags.length" class="flex gap-1.5 overflow-x-auto -mx-4 px-4 no-scrollbar">
        <button
          v-for="tag in tags"
          :key="tag.id"
          type="button"
          @click="pick(tag.id)"
          class="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="view === tag.id ? 'bg-ink text-on-ink' : 'bg-surface border border-line text-fg-muted'"
        >
          {{ tag.name }}
        </button>
        <button
          v-if="hasMood"
          type="button"
          @click="pick('mood')"
          class="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="view === 'mood' ? 'bg-ink text-on-ink' : 'bg-surface border border-line text-fg-muted'"
        >
          Настроение
        </button>
      </div>

      <section class="card p-4 flex flex-col gap-4">
        <div class="flex items-center justify-between">
          <button
            type="button"
            aria-label="Предыдущий месяц"
            @click="month = addMonths(month, -1)"
            class="press w-9 h-9 rounded-full flex items-center justify-center text-fg-subtle hover:bg-muted"
          >
            <ChevronLeft :size="20" />
          </button>
          <p class="text-[15px] font-semibold text-fg">{{ formatMonthTitle(month) }}</p>
          <button
            type="button"
            aria-label="Следующий месяц"
            @click="month = addMonths(month, 1)"
            class="press w-9 h-9 rounded-full flex items-center justify-center text-fg-subtle hover:bg-muted"
          >
            <ChevronRight :size="20" />
          </button>
        </div>

        <div class="grid grid-cols-7 gap-1.5 text-center">
          <span v-for="label in WEEKDAY_LABELS" :key="label" class="text-[11px] font-medium text-fg-subtle pb-1">
            {{ label }}
          </span>

          <template v-for="cell in cells" :key="cell.key">
            <span v-if="!cell.date" />
            <button
              v-else
              type="button"
              :disabled="isFutureDate(cell.date)"
              :aria-label="cell.date"
              :data-day="cell.date"
              @click="open(cell.date)"
              class="relative aspect-square rounded-[10px] flex items-center justify-center text-sm tabular-nums transition-[scale] duration-150 active:scale-90 disabled:opacity-35"
              :class="[
                hasValue(cell.date) ? 'font-semibold' : 'text-fg-subtle',
                cell.date === today ? 'holo' : hasValue(cell.date) ? '' : 'bg-muted',
              ]"
              :style="cellStyle(cell.date)"
            >
              {{ cell.day }}
              <!-- Значок препарата в углу: в этот день на шкалу повлияла
                   отметка, связанная с ней («стало легче из-за таблетки»). -->
              <span
                v-if="cellInfluence(cell.date)"
                class="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-surface border border-line flex items-center justify-center"
                :title="influenceLabel(cellInfluence(cell.date)!)"
              >
                <InfluenceMark
                  :direction="cellInfluence(cell.date)!.direction"
                  :color="influenceColor(cellInfluence(cell.date)!, categoryById)"
                  :size="10"
                />
              </span>
            </button>
          </template>
        </div>
      </section>

      <div v-if="viewTag" class="flex items-center justify-center gap-2 py-1">
        <span class="text-xs text-fg-subtle">{{ viewTag.scale!.lowLabel || formatScaleValue(viewTag.scale!, viewTag.scale!.min) }}</span>
        <span class="flex gap-1">
          <span
            v-for="i in 6"
            :key="i"
            class="w-4 h-4 rounded-[5px]"
            :style="{
              backgroundColor: scaleTint(
                viewColor,
                viewTag.scale!,
                viewTag.scale!.min + ((viewTag.scale!.max - viewTag.scale!.min) * (i - 1)) / 5,
              ),
            }"
          />
        </span>
        <span class="text-xs text-fg-subtle">{{ viewTag.scale!.highLabel || formatScaleValue(viewTag.scale!, viewTag.scale!.max) }}</span>
      </div>

      <div v-else class="flex items-center justify-center gap-2 py-1">
        <span class="text-xs text-fg-subtle">Хуже</span>
        <span class="flex gap-1">
          <span
            v-for="level in MOOD_LEVELS"
            :key="level.value"
            class="w-4 h-4 rounded-[5px]"
            :style="{ backgroundColor: moodColor(level.value) }"
            :title="level.label"
          />
        </span>
        <span class="text-xs text-fg-subtle">Лучше</span>
      </div>
    </div>
  </main>
</template>
