<script setup lang="ts">
import { Check, ChevronDown, Minus, Plus, X } from '@lucide/vue'
import { computed, onScopeDispose, ref, watch } from 'vue'
import DaySeal from './DaySeal.vue'
import EventRow from './EventRow.vue'
import EventSheet from './EventSheet.vue'
import IconPicker from './IconPicker.vue'
import MedicationRow from './MedicationRow.vue'
import MedicationSheet from './MedicationSheet.vue'
import PrevDaySwitch from './PrevDaySwitch.vue'
import ScaleField from './ScaleField.vue'
import Sheet from './Sheet.vue'
import TimePicker from './TimePicker.vue'
import { db, type Category, type DayEvent, type DayTime, type Entry, type EventKind, type ScalePoint, type Tag } from '../lib/db'
import { capitalizeFirst, defaultEntryDate, formatDateWithWeekday, formatDayMonth, shiftDate } from '../lib/date'
import { EVENT_KINDS, eventsOf, plainEvent } from '../lib/events'
import { resolveIcon } from '../lib/icons'
import { MOOD_LEVELS, moodLevel } from '../lib/mood'
import { moodColor, moodTint } from '../lib/moodColors'
import { useNightCutoff } from '../lib/nightCutoff'
import { pointsAverage, pointsOf } from '../lib/points'
import { isPrevDayTag } from '../lib/prevDay'
import {
  effectTagsOf,
  formatScaleValue,
  influencesOn,
  isDoseTag,
  isEventTag,
  isMedCategoryName,
  isTimedTag,
  stateScales,
  type DayMarks,
} from '../lib/scales'
import { isFilledDay } from '../lib/streaks'
import { runSync } from '../lib/sync'
import { useLiveQuery } from '../lib/useLiveQuery'

const props = defineProps<{ date: string }>()
const emit = defineEmits<{ saved: [] }>()

const categories = useLiveQuery<Category[]>(
  () => db.categories.orderBy('sortOrder').filter((c) => c.archivedAt === null).toArray(),
  [],
)
const tags = useLiveQuery<Tag[]>(
  () => db.tags.orderBy('sortOrder').filter((t) => t.archivedAt === null).toArray(),
  [],
)

// Отметки-галочки — в сетках разделов; отметки со шкалой — отдельным
// блоком под событиями (закреплённые — крупно, остальные — в «Ещё»).
const medCategoryIds = computed(
  () => new Set(categories.value.filter((c) => isMedCategoryName(c.name)).map((c) => c.id)),
)

/**
 * Препарат — всё с дозой плюс обычные отметки раздела препаратов: у
 * «Предтрен/энергетик» дозы нет, но раздел показываем целиком в одном месте.
 */
function isMedication(tag: Tag): boolean {
  return isDoseTag(tag) || (!tag.scale && medCategoryIds.value.has(tag.categoryId))
}

const tagsByCategory = computed(() => {
  const map = new Map<string, Tag[]>()
  for (const tag of tags.value) {
    // Препараты — своим блоком под шкалами, не в сетке раздела.
    if (!isEventTag(tag) || isMedication(tag)) continue
    const list = map.get(tag.categoryId) ?? []
    list.push(tag)
    map.set(tag.categoryId, list)
  }
  return map
})

const categoryById = computed(() => new Map(categories.value.map((c) => [c.id, c])))

// Раздел, где все отметки — шкалы («Состояние»), в сетках не нужен: его
// шкалы и так в блоке выше. Пустой раздел оставляем — в него добавляют.
const gridCategories = computed(() =>
  categories.value.filter(
    (c) => tagsByCategory.value.has(c.id) || !tags.value.some((t) => t.categoryId === c.id),
  ),
)
const categoryOrder = computed(() => new Map(categories.value.map((c, i) => [c.id, i])))

const scaleTags = computed(() => stateScales(tags.value, categories.value))
const pinnedScales = computed(() => scaleTags.value.filter((t) => t.scale!.pinned))
const extraScales = computed(() => scaleTags.value.filter((t) => !t.scale!.pinned))
const extraOpen = ref(false)

function scaleColor(tag: Tag): string {
  return categoryById.value.get(tag.categoryId)?.color ?? '#78716c'
}

const entryId = ref<string | null>(null)
const mood = ref<number | null>(null)
// Общее настроение — только у дней, где оно уже стояло: в новых его
// заменили точки шкал. Запоминаем при загрузке, чтобы блок не исчез из-под
// пальца, если настроение сняли.
const showMood = ref(false)
const filled = ref(false)
const selectedTagIds = ref<string[]>([])
const tagValues = ref<Record<string, number>>({})
const tagTimes = ref<Record<string, DayTime[]>>({})
const tagPoints = ref<Record<string, ScalePoint[]>>({})
const events = ref<DayEvent[]>([])
const note = ref('')

function valueOf(tagId: string): number | null {
  const v = tagValues.value[tagId]
  return typeof v === 'number' ? v : null
}

/**
 * Значение шкалы. Отметка со значением всегда есть и в tagIds — на этом
 * держится вся статистика «в дни с отметкой»; снятое значение снимает и
 * отметку.
 */
function setValue(tagId: string, value: number | null) {
  const next = { ...tagValues.value }
  if (value === null) {
    delete next[tagId]
    selectedTagIds.value = selectedTagIds.value.filter((id) => id !== tagId)
  } else {
    next[tagId] = value
    if (!selectedTagIds.value.includes(tagId)) selectedTagIds.value.push(tagId)
  }
  tagValues.value = next
}

/** Точки шкалы: значение дня — их среднее. */
function setPoints(tagId: string, points: ScalePoint[]) {
  tagPoints.value = { ...tagPoints.value, [tagId]: points }
  setValue(tagId, pointsAverage(points))
}

// Час новой точки — текущий, если заполняют сегодня (ночью — ещё вчера).
// Обновляем при возвращении в приложение: форма может провисеть весь день.
const nightCutoff = useNightCutoff()
const now = ref(new Date())
const refreshNow = () => (now.value = new Date())
document.addEventListener('visibilitychange', refreshNow)
onScopeDispose(() => document.removeEventListener('visibilitychange', refreshNow))
const nowHour = computed(() =>
  props.date === defaultEntryDate(nightCutoff.value, now.value) ? now.value.getHours() : null,
)

/** Отмечено в записи до того, как у отметки появилась шкала: «было, без значения». */
function isLegacyMark(tagId: string): boolean {
  return valueOf(tagId) === null && selectedTagIds.value.includes(tagId)
}

const extraSummary = computed(() =>
  extraScales.value
    .filter((t) => valueOf(t.id) !== null)
    .map((t) => `${t.name} ${formatScaleValue(t.scale!, valueOf(t.id)!)}`)
    .join(' · '),
)

// Вчерашние отметки — для связей «на следующий день»: таблетка на ночь
// записана вчера, а сон, на который она подействовала, — сегодня.
const yesterdayMarks = ref<DayMarks | undefined>(undefined)
// Последняя доза каждой отметки-препарата до этого дня: отметил — и доза
// уже стоит та, что обычно, её остаётся только поправить.
const lastDose = ref<Record<string, number>>({})
// И время прошлого приёма — так же. По часам не угадываем: день часто
// заполняют вечером, хотя приём был днём.
const lastTimes = ref<Record<string, DayTime[]>>({})

async function loadEntry(date: string) {
  const existing = await db.entries.where('date').equals(date).first()
  const yesterday = await db.entries.where('date').equals(shiftDate(date, -1)).first()
  yesterdayMarks.value = yesterday && yesterday.deletedAt === null ? yesterday : undefined

  const doses: Record<string, number> = {}
  const before = await db.entries.where('date').below(date).filter((e) => e.deletedAt === null).sortBy('date')
  const times: Record<string, DayTime[]> = {}
  for (const e of before) {
    Object.assign(doses, e.tagValues ?? {})
    Object.assign(times, e.tagTimes ?? {})
  }
  lastDose.value = doses
  lastTimes.value = times

  // Удалённая запись за этот день всё ещё занимает дату (уникальный индекс),
  // поэтому её id мы держим, чтобы при сохранении оживить строку, а не
  // пытаться вставить вторую за тот же день. Но поля показываем пустые —
  // для пользователя день удалён и заполняется с нуля.
  const isDeleted = existing?.deletedAt != null

  entryId.value = existing?.id ?? null
  mood.value = isDeleted ? null : (existing?.mood ?? null)
  showMood.value = mood.value !== null
  filled.value = !isDeleted && isFilledDay(existing)
  selectedTagIds.value = isDeleted ? [] : [...(existing?.tagIds ?? [])]
  tagValues.value = isDeleted ? {} : { ...(existing?.tagValues ?? {}) }
  tagTimes.value = isDeleted ? {} : { ...(existing?.tagTimes ?? {}) }
  tagPoints.value = isDeleted ? {} : { ...(existing?.tagPoints ?? {}) }
  events.value = isDeleted ? [] : [...(existing?.events ?? [])]
  note.value = isDeleted ? '' : (existing?.note ?? '')
}

watch(() => props.date, loadEntry, { immediate: true })

/** Отметить событие; если оно зависит от времени — со временем прошлого приёма. */
function markTag(id: string) {
  if (selectedTagIds.value.includes(id)) return
  selectedTagIds.value.push(id)
  const tag = tags.value.find((t) => t.id === id)
  if (tag && isTimedTag(tag)) setTimes(id, lastTimes.value[id] ?? [])
}

function toggleTag(id: string) {
  if (selectedTagIds.value.includes(id)) {
    selectedTagIds.value = selectedTagIds.value.filter((t) => t !== id)
    setTimes(id, [])
  } else markTag(id)
}

function timesOf(id: string): DayTime[] {
  return tagTimes.value[id] ?? []
}

function setTimes(id: string, times: DayTime[]) {
  const next = { ...tagTimes.value }
  if (times.length) next[id] = [...times]
  else delete next[id]
  tagTimes.value = next
}

/** Отмеченные в разделе отметки, у которых важно время, — его выбирают под сеткой. */
function timedSelected(categoryId: string): Tag[] {
  return (tagsByCategory.value.get(categoryId) ?? []).filter((t) => isTimedTag(t) && selectedTagIds.value.includes(t.id))
}

// ---------------------------------------------------------------------------
// События дня. Живут в форме, как и всё остальное, — в базу едут по «Записать».

const dayEvents = computed(() => eventsOf({ events: events.value, tagIds: selectedTagIds.value }))
const tagsById = computed(() => new Map(tags.value.map((t) => [t.id, t])))

/** Что предлагать в событии: отметки сеток — без шкал и препаратов — из разделов, где это не выключено. */
const eventSections = computed(() =>
  gridCategories.value
    .filter((c) => c.showInEvents !== false)
    .map((category) => ({ category, tags: tagsByCategory.value.get(category.id) ?? [] }))
    .filter((s) => s.tags.length > 0),
)

const eventSheetOpen = ref(false)
const editingEvent = ref<DayEvent | null>(null)
const eventKind = ref<EventKind>('good')

function openEvent(kind: EventKind, event: DayEvent | null = null) {
  eventKind.value = kind
  editingEvent.value = event
  eventSheetOpen.value = true
}

function saveEvent(event: DayEvent) {
  const exists = events.value.some((e) => e.id === event.id)
  events.value = exists ? events.value.map((e) => (e.id === event.id ? event : e)) : [...events.value, event]
  // Событие вызвало «Плакала» — значит, в этот день она была.
  event.tagIds.forEach(markTag)
}

function removeEvent() {
  events.value = events.value.filter((e) => e.id !== editingEvent.value?.id)
}

const effectTags = computed(() => effectTagsOf(tags.value))
const todayMarks = computed<DayMarks>(() => ({
  tagIds: selectedTagIds.value,
  tagValues: tagValues.value,
  tagTimes: tagTimes.value,
  events: dayEvents.value,
}))

/** Что повлияло на шкалу сегодня — показываем под её названием. */
function influences(scaleId: string) {
  return influencesOn(scaleId, effectTags.value, todayMarks.value, yesterdayMarks.value)
}

// ---------------------------------------------------------------------------
// Препараты — своим блоком сразу под шкалами: доза и «на что влияет»
// ближе всего к шкалам, которые препарат сдвигает.

const medications = computed(() =>
  tags.value
    .filter((t) => isMedication(t) && categoryOrder.value.has(t.categoryId))
    .sort(
      (a, b) =>
        categoryOrder.value.get(a.categoryId)! - categoryOrder.value.get(b.categoryId)! || a.sortOrder - b.sortOrder,
    ),
)

// Куда класть новый препарат: в раздел с подходящим названием, иначе туда,
// где уже лежат препараты; нет и такого — шторка заведёт «Препараты».
const medHomeCategoryId = computed(() => [...medCategoryIds.value][0] ?? medications.value[0]?.categoryId ?? null)

// Шкалы-состояния — на что препарат может влиять; и их имена для подписей.
const effectTargets = computed(() => scaleTags.value)
const targetNames = computed(() => new Map(scaleTags.value.map((t) => [t.id, t.name])))

function medLastDose(id: string): number | null {
  return lastDose.value[id] ?? null
}

function takeMed(id: string, dose: number | null) {
  markTag(id)
  if (dose !== null) setDose(id, dose)
}

function untakeMed(id: string) {
  setValue(id, null)
  setTimes(id, [])
}

/** Выбрала время — значит, приняла; сняла последнее — приёма не было. */
function setMedTimes(id: string, times: DayTime[]) {
  if (times.length === 0) {
    untakeMed(id)
    return
  }
  if (!selectedTagIds.value.includes(id)) takeMed(id, medLastDose(id))
  setTimes(id, times)
}

/** Набрала дозу — значит, приняла; стёрла — приём остался без дозы. */
function doseMed(id: string, value: number | null) {
  if (value !== null) markTag(id)
  setDose(id, value)
}

function setDose(tagId: string, value: number | null) {
  const next = { ...tagValues.value }
  if (value === null) delete next[tagId]
  else next[tagId] = value
  tagValues.value = next
}

const medSheetOpen = ref(false)
const editingMed = ref<Tag | null>(null)
function openMed(med: Tag | null) {
  editingMed.value = med
  medSheetOpen.value = true
}

// ---------------------------------------------------------------------------
// Долгое нажатие на отметку — редактировать, а не только отметить. Собрано на
// pointerdown/up/move: сработает и на пальце, и на мыши. Порог движения
// отменяет распознавание — иначе случайный свайп ленты открывал бы
// редактирование. suppressClick гасит клик-тоггл, который иначе полетел бы
// следом за отпусканием пальца после долгого нажатия.
const LONG_PRESS_MS = 480
const MOVE_CANCEL_PX = 10
let pressTimer: ReturnType<typeof setTimeout> | null = null
let pressStart = { x: 0, y: 0 }
let suppressClick = false
const pressingTagId = ref<string | null>(null)
/** Только что поставленная отметка — у неё волна; при открытии дня волн нет. */
const poppedTagId = ref<string | null>(null)

function clearPress() {
  if (pressTimer) clearTimeout(pressTimer)
  pressTimer = null
  pressingTagId.value = null
}

function onTagPointerDown(tag: Tag, event: PointerEvent) {
  pressStart = { x: event.clientX, y: event.clientY }
  suppressClick = false
  pressingTagId.value = tag.id
  pressTimer = setTimeout(() => {
    suppressClick = true
    pressingTagId.value = null
    openEditTag(tag)
  }, LONG_PRESS_MS)
}

function onTagPointerMove(event: PointerEvent) {
  if (!pressTimer) return
  const dx = event.clientX - pressStart.x
  const dy = event.clientY - pressStart.y
  if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) clearPress()
}

function onTagClick(tag: Tag) {
  clearPress()
  if (suppressClick) {
    suppressClick = false
    return
  }
  toggleTag(tag.id)
  poppedTagId.value = selectedTagIds.value.includes(tag.id) ? tag.id : null
}

const editingTag = ref<Tag | null>(null)
const editSheetOpen = ref(false)
const editTagName = ref('')
const editTagIcon = ref('Circle')
const editTagPrevDay = ref(false)
const editingTagColor = computed(
  () => categories.value.find((c) => c.id === editingTag.value?.categoryId)?.color ?? '#78716c',
)

function openEditTag(tag: Tag) {
  editingTag.value = tag
  editTagName.value = tag.name
  editTagIcon.value = tag.icon
  editTagPrevDay.value = tag.prevDay ?? false
  editSheetOpen.value = true
}

async function saveEditedTag() {
  const tag = editingTag.value
  const name = editTagName.value.trim()
  if (!tag || !name) return
  await db.tags.update(tag.id, {
    name,
    icon: editTagIcon.value,
    prevDay: editTagPrevDay.value,
    updatedAt: new Date().toISOString(),
  })
  editSheetOpen.value = false
  void runSync()
}

async function archiveEditedTag() {
  const tag = editingTag.value
  if (!tag) return
  if (!confirm(`Скрыть отметку «${tag.name}»? Уже сохранённые записи её не потеряют.`)) return
  const now = new Date().toISOString()
  await db.tags.update(tag.id, { archivedAt: now, updatedAt: now })
  // Если отметка выбрана в этой ещё не сохранённой записи — снимаем выбор,
  // иначе запись ссылалась бы на скрытую из выбора отметку.
  selectedTagIds.value = selectedTagIds.value.filter((id) => id !== tag.id)
  setTimes(tag.id, [])
  editSheetOpen.value = false
  void runSync()
}

// Добавление отметки прямо отсюда: «вспомнил в момент записи» — самый
// частый повод завести новую, гонять за этим в настройки не надо.
const addingInCategoryId = ref<string | null>(null)
const newTagName = ref('')
const newTagIcon = ref('Circle')

function startAddingTag(categoryId: string) {
  addingInCategoryId.value = categoryId
  newTagName.value = ''
  newTagIcon.value = 'Circle'
}

async function saveNewTag(categoryId: string) {
  const name = newTagName.value.trim()
  if (!name) return
  const existing = tagsByCategory.value.get(categoryId) ?? []
  const id = crypto.randomUUID()
  await db.tags.add({
    id,
    categoryId,
    name,
    icon: newTagIcon.value,
    sortOrder: existing.length,
    archivedAt: null,
    updatedAt: new Date().toISOString(),
  })
  selectedTagIds.value.push(id) // раз только что завёл — почти наверняка хочет отметить
  addingInCategoryId.value = null
  void runSync()
}

// Утром можно записать только сон и препараты, остальное — вечером.
// Записывать нечего — только если пусто совсем; пустой, но «заполненный»
// день — тоже запись: ничего из отмечаемого не было.
const canSave = computed(
  () =>
    filled.value ||
    mood.value !== null ||
    selectedTagIds.value.length > 0 ||
    events.value.length > 0 ||
    Object.keys(tagValues.value).length > 0 ||
    note.value.trim() !== '',
)

async function save() {
  if (!canSave.value) return
  const now = new Date().toISOString()
  // Массивы внутри тоже копируем: они реактивные, а IndexedDB Proxy не клонирует.
  const times = Object.fromEntries(Object.entries(tagTimes.value).map(([id, list]) => [id, [...list]]))
  const points = Object.fromEntries(
    Object.keys(tagPoints.value)
      .map((id) => [id, pointsOf({ tagValues: tagValues.value, tagPoints: tagPoints.value }, id).map((p) => ({ ...p }))] as const)
      .filter(([, list]) => list.length > 0),
  )
  // Снятая галочка у дня с настроением — «не заполнен»; без него хватает null.
  const filledValue = filled.value || (mood.value === null ? null : false)

  if (entryId.value) {
    const patch: Partial<Entry> = {
      mood: mood.value,
      tagIds: [...selectedTagIds.value],
      tagValues: { ...tagValues.value },
      tagTimes: times,
      tagPoints: points,
      events: dayEvents.value.map(plainEvent),
      filled: filledValue,
      note: note.value,
      updatedAt: now,
      deletedAt: null, // оживляем, если день до этого удаляли
      dirty: true,
    }
    await db.entries.update(entryId.value, patch)
  } else {
    const id = crypto.randomUUID()
    await db.entries.add({
      id,
      date: props.date,
      mood: mood.value,
      note: note.value,
      tagIds: [...selectedTagIds.value],
      tagValues: { ...tagValues.value },
      tagTimes: times,
      tagPoints: points,
      events: dayEvents.value.map(plainEvent),
      filled: filledValue,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      dirty: true,
    })
    entryId.value = id
  }

  void runSync()
  emit('saved')
}
</script>

<template>
  <div class="w-full flex flex-col gap-5 pb-24">
    <header class="flex flex-col gap-0.5">
      <p class="text-sm text-fg-subtle">{{ capitalizeFirst(formatDateWithWeekday(props.date)) }}</p>
      <h1 class="text-[28px] leading-tight tracking-tight font-semibold text-fg">Как прошёл день?</h1>
    </header>

    <!-- Настроение. Сетка на 7 колонок, а не flex-wrap: шкала — одна
         последовательность, седьмой уровень не должен уезжать на новую строку.
         Выбранный уровень — единственный голографический край на экране. -->
    <section v-if="showMood" class="card p-3 flex flex-col gap-2">
      <div class="grid grid-cols-7 gap-1.5">
        <button
          v-for="level in MOOD_LEVELS"
          :key="level.value"
          type="button"
          :aria-label="level.label"
          :aria-pressed="mood === level.value"
          @click="mood = mood === level.value ? null : level.value"
          class="aspect-square rounded-tile flex items-center justify-center text-[22px] leading-none transition-[translate,scale,opacity] duration-200 ease-[cubic-bezier(.3,1.4,.5,1)] active:scale-95"
          :class="mood === level.value ? 'holo -translate-y-0.5' : mood === null ? '' : 'opacity-45'"
          :style="
            mood === level.value
              ? { '--holo-fill': moodTint(level.value, 30) }
              : { backgroundColor: moodTint(level.value, 18) }
          "
        >
          {{ level.emoji }}
        </button>
      </div>
      <!-- Подпись — обычным текстом, цвет настроения несёт точка: светлые тона
           палитры (середина шкалы) текстом на белом не читаются. -->
      <p class="h-5 flex items-center justify-center gap-1.5 text-sm">
        <template v-if="mood">
          <span class="w-2 h-2 rounded-full" :style="{ backgroundColor: moodColor(mood) }" />
          <span class="font-semibold text-fg">{{ moodLevel(mood)?.label }}</span>
        </template>
        <span v-else class="text-fg-subtle">Настроение снято</span>
      </p>
    </section>

    <!-- События — над шкалами: стрелки «что сдвинуло» появляются ниже, у шкал. -->
    <section class="card p-4 flex flex-col gap-3">
      <h2 class="text-sm font-semibold text-fg">События</h2>
      <button
        v-for="event in dayEvents"
        :key="event.id"
        type="button"
        @click="openEvent(event.kind, event)"
        class="press"
      >
        <EventRow :event="event" :tags-by-id="tagsById" />
      </button>
      <div class="grid grid-cols-2 gap-2">
        <button
          v-for="kind in ['good', 'bad'] as const"
          :key="kind"
          type="button"
          :aria-label="`Добавить ${EVENT_KINDS[kind].title.toLowerCase()}`"
          @click="openEvent(kind)"
          class="press h-11 rounded-control bg-muted flex items-center justify-center gap-1.5 text-sm font-semibold text-fg"
        >
          <component
            :is="kind === 'good' ? Plus : Minus"
            :size="16"
            :stroke-width="2.6"
            :style="{ color: EVENT_KINDS[kind].color }"
          />
          {{ EVENT_KINDS[kind].button }}
        </button>
      </div>
    </section>

    <!-- Шкалы дня. Закреплённые — сразу, остальные — под «Ещё»: каждая
         лишняя строка на виду — это минус к тому, что форму вообще
         заполнят вечером. -->
    <section v-if="scaleTags.length" class="card px-4 pt-4 pb-2 flex flex-col">
      <ScaleField
        v-for="tag in pinnedScales"
        :key="tag.id"
        :tag="tag"
        :color="scaleColor(tag)"
        :value="valueOf(tag.id)"
        :points="pointsOf({ tagValues, tagPoints }, tag.id)"
        :legacy="isLegacyMark(tag.id)"
        :influences="influences(tag.id)"
        :categories-by-id="categoryById"
        :now-hour="nowHour"
        @value="setValue(tag.id, $event)"
        @points="setPoints(tag.id, $event)"
        class="pb-4 mb-3 border-b border-line last:border-b-0 last:mb-0"
      />

      <template v-if="extraScales.length">
        <button
          type="button"
          :aria-expanded="extraOpen"
          @click="extraOpen = !extraOpen"
          class="flex items-center gap-2 py-3 text-left"
          :class="pinnedScales.length ? '-mt-3' : ''"
        >
          <span class="text-sm font-semibold text-fg">Ещё</span>
          <span class="flex-1 min-w-0 truncate text-xs text-fg-subtle">
            {{ extraSummary || extraScales.map((t) => t.name).join(', ') }}
          </span>
          <ChevronDown
            :size="18"
            class="text-fg-subtle shrink-0 transition-transform duration-300"
            :class="extraOpen ? 'rotate-180' : ''"
          />
        </button>
        <!-- Раскрытие по высоте через grid-template-rows 0fr → 1fr: плавно и
             без замера высоты в JS. -->
        <div
          class="grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(.2,.8,.2,1)]"
          :class="extraOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'"
        >
          <div class="overflow-hidden">
            <ScaleField
              v-for="tag in extraScales"
              :key="tag.id"
              :tag="tag"
              :color="scaleColor(tag)"
              :value="valueOf(tag.id)"
              :points="pointsOf({ tagValues, tagPoints }, tag.id)"
              :legacy="isLegacyMark(tag.id)"
              :influences="influences(tag.id)"
              :categories-by-id="categoryById"
              :now-hour="nowHour"
              @value="setValue(tag.id, $event)"
              @points="setPoints(tag.id, $event)"
              class="pt-1 pb-4"
            />
          </div>
        </div>
      </template>
    </section>

    <!-- Препараты: значок — «приняла», поле — доза. Под названием — на какие
         шкалы и в какую сторону влияет. -->
    <section class="card px-4 pt-3.5 pb-1 flex flex-col">
      <h2 class="text-sm font-semibold text-fg">Препараты</h2>
      <div class="flex flex-col divide-y divide-line">
        <MedicationRow
          v-for="med in medications"
          :key="med.id"
          :medication="med"
          :color="scaleColor(med)"
          :taken="selectedTagIds.includes(med.id)"
          :dose="valueOf(med.id)"
          :last-dose="medLastDose(med.id)"
          :target-names="targetNames"
          :times="timesOf(med.id)"
          @take="takeMed(med.id, $event)"
          @untake="untakeMed(med.id)"
          @dose="doseMed(med.id, $event)"
          @times="setMedTimes(med.id, $event)"
          @settings="openMed(med)"
        />
      </div>
      <button
        type="button"
        @click="openMed(null)"
        class="flex items-center gap-2 py-3 text-sm font-medium text-fg-muted"
        :class="medications.length ? 'border-t border-line' : ''"
      >
        <Plus :size="16" /> Добавить препарат
      </button>
    </section>

    <section v-for="category in gridCategories" :key="category.id" class="card p-4 flex flex-col gap-3">
      <h2 class="flex items-center gap-2 text-sm font-semibold text-fg">
        <span class="w-2 h-2 rounded-full shrink-0" :style="{ backgroundColor: category.color }" />
        <span class="truncate">{{ category.name }}</span>
      </h2>

      <!-- Сетка, а не flex-wrap: у плитки фиксированная ширина колонки, и
           подпись переносится внутри неё, а не распирает соседей. -->
      <div class="grid grid-cols-4 gap-x-2 gap-y-3">
        <button
          v-for="tag in tagsByCategory.get(category.id) ?? []"
          :key="tag.id"
          type="button"
          :title="`${tag.name} · долгое нажатие — изменить`"
          :aria-pressed="selectedTagIds.includes(tag.id)"
          @pointerdown="onTagPointerDown(tag, $event)"
          @pointermove="onTagPointerMove"
          @pointerup="clearPress"
          @pointercancel="clearPress"
          @pointerleave="clearPress"
          @click="onTagClick(tag)"
          @contextmenu.prevent
          class="flex flex-col items-center gap-1.5 min-w-0 select-none"
        >
          <!-- Во время долгого нажатия плитка слегка приседает — палец
               распознан, а не проигнорирован. -->
          <span
            class="w-12 h-12 shrink-0 rounded-full flex items-center justify-center transition-[scale,background-color] duration-200 ease-[cubic-bezier(.3,1.4,.5,1)]"
            :class="[pressingTagId === tag.id ? 'scale-90' : 'active:scale-95', poppedTagId === tag.id ? 'tag-pop' : '']"
            :style="{
              '--wave': category.color,
              backgroundColor: selectedTagIds.includes(tag.id)
                ? category.color
                : `color-mix(in oklab, ${category.color} 12%, var(--muted))`,
            }"
          >
            <component
              :is="resolveIcon(tag.icon)"
              :size="20"
              :stroke-width="2"
              :style="{ color: selectedTagIds.includes(tag.id) ? 'white' : category.color }"
            />
          </span>
          <!-- hyphens-auto, чтобы «Продуктивный» переносилось по слогам,
               а не рвалось как «Продуктивны/й». Работает от lang документа. -->
          <span
            class="w-full text-[11px] text-center leading-tight break-words hyphens-auto"
            :class="selectedTagIds.includes(tag.id) ? 'text-fg font-semibold' : 'text-fg-muted'"
          >
            {{ tag.name }}
            <span v-if="isPrevDayTag(tag)" class="block text-[10px] font-normal text-fg-subtle">
              за {{ formatDayMonth(shiftDate(props.date, -1)) }}
            </span>
          </span>
        </button>

        <button
          v-if="addingInCategoryId !== category.id"
          type="button"
          :aria-label="`Добавить отметку в раздел ${category.name}`"
          @click="startAddingTag(category.id)"
          class="flex flex-col items-center gap-1.5 min-w-0"
        >
          <span
            class="w-12 h-12 shrink-0 rounded-full flex items-center justify-center border border-dashed border-fg-faint text-fg-subtle"
          >
            <Plus :size="20" />
          </span>
          <span class="w-full text-[11px] text-fg-subtle text-center leading-tight">Добавить</span>
        </button>
      </div>

      <div v-for="tag in timedSelected(category.id)" :key="tag.id" class="flex items-center gap-3">
        <span class="flex-1 min-w-0 truncate text-sm text-fg">{{ tag.name }}</span>
        <TimePicker
          :model-value="timesOf(tag.id)"
          @update:model-value="$event.length ? setTimes(tag.id, $event) : toggleTag(tag.id)"
          :label="tag.name"
        />
      </div>

      <div v-if="addingInCategoryId === category.id" class="flex items-center gap-2">
        <IconPicker v-model="newTagIcon" :color="category.color" />
        <input
          v-model="newTagName"
          type="text"
          placeholder="Название отметки"
          @keyup.enter="saveNewTag(category.id)"
          class="field flex-1 min-w-0 px-3 py-2.5 text-sm"
        />
        <button
          type="button"
          aria-label="Сохранить отметку"
          :disabled="!newTagName.trim()"
          @click="saveNewTag(category.id)"
          class="btn-primary w-10 h-10 flex items-center justify-center shrink-0"
        >
          <Check :size="18" />
        </button>
        <button
          type="button"
          aria-label="Отменить"
          @click="addingInCategoryId = null"
          class="w-10 h-10 rounded-control flex items-center justify-center text-fg-subtle shrink-0"
        >
          <X :size="18" />
        </button>
      </div>
    </section>

    <textarea
      v-model="note"
      placeholder="Заметка — что было, о чём думала"
      rows="4"
      class="field w-full p-4 text-[15px] leading-relaxed resize-none"
    />

    <!-- Кнопка прибита к низу экрана: форма длинная, и листать до конца
         ради «Записать» — лишний путь. Подложка с растушёвкой, чтобы
         содержимое под кнопкой не обрывалось резко. -->
    <div
      class="fixed bottom-0 inset-x-0 z-20 px-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-app via-app/90 to-transparent pointer-events-none"
    >
      <div class="mx-auto max-w-md grid grid-cols-2 gap-2">
        <!-- Рядом с «Записать», а не в конце формы: от этой отметки зависят
             стрики, и забыть её внизу длинной страницы было бы легко. -->
        <DaySeal
          v-model="filled"
          class="pointer-events-auto h-[52px] rounded-control bg-surface border border-line shadow-float flex items-center justify-center gap-2 text-[15px] font-semibold text-fg"
        >
          {{ filled ? 'День заполнен' : 'Заполнен?' }}
        </DaySeal>
        <button
          type="button"
          :disabled="!canSave"
          @click="save"
          class="btn-primary pointer-events-auto h-[52px] text-[15px] shadow-float"
        >
          {{ entryId ? 'Сохранить' : 'Записать' }}
        </button>
      </div>
    </div>

    <!-- Редактирование отметки — по долгому нажатию на её плитку. Правишь в
         моменте, не теряя того, что уже заполнил в записи. -->
    <Sheet v-model:open="editSheetOpen" title="Отметка">
      <div class="flex items-center gap-2">
        <IconPicker v-model="editTagIcon" :color="editingTagColor" />
        <input
          v-model="editTagName"
          type="text"
          placeholder="Название отметки"
          @keyup.enter="saveEditedTag"
          class="field flex-1 min-w-0 px-3 py-3 text-[15px]"
        />
      </div>
      <PrevDaySwitch v-model="editTagPrevDay" />
      <button
        type="button"
        :disabled="!editTagName.trim()"
        @click="saveEditedTag"
        class="btn-primary w-full py-3 text-[15px]"
      >
        Сохранить
      </button>
      <button
        type="button"
        @click="archiveEditedTag"
        class="btn-secondary w-full py-3 text-[15px] text-red-600 dark:text-red-400"
      >
        Скрыть отметку
      </button>
    </Sheet>

    <EventSheet
      v-model:open="eventSheetOpen"
      :event="editingEvent"
      :kind="eventKind"
      :scales="scaleTags"
      :sections="eventSections"
      @save="saveEvent"
      @remove="removeEvent"
    />

    <MedicationSheet
      v-model:open="medSheetOpen"
      :medication="editingMed"
      :targets="effectTargets"
      :categories="categories"
      :home-category-id="medHomeCategoryId"
    />
  </div>
</template>
