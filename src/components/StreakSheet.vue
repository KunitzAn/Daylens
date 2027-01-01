<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { db, type Category, type Entry, type Streak, type Tag } from '../lib/db'
import { todayLocalDate } from '../lib/date'
import { resolveIcon } from '../lib/icons'
import { streakFrame } from '../lib/prevDay'
import { isEventTag } from '../lib/scales'
import { computeStreak, goalNow, ruleLabel, streakTitle, streakUnit, targetFor, withGoal, withTarget } from '../lib/streaks'
import { runSync } from '../lib/sync'
import { useLiveQuery } from '../lib/useLiveQuery'
import Segmented from './Segmented.vue'
import Sheet from './Sheet.vue'
import TimesStepper from './TimesStepper.vue'

/**
 * Завести или изменить стрик. Внизу сразу видно, сколько уже накопилось по
 * дневнику, — счёт идёт по записям, а не со дня, когда стрик завели.
 */
const props = defineProps<{
  /** null — новый. */
  streak: Streak | null
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ removed: [] }>()

const tags = useLiveQuery<Tag[]>(() => db.tags.orderBy('sortOrder').toArray(), [])
const categories = useLiveQuery<Category[]>(
  () => db.categories.orderBy('sortOrder').filter((c) => c.archivedAt === null).toArray(),
  [],
)
const entries = useLiveQuery<Entry[]>(() => db.entries.filter((e) => e.deletedAt === null).toArray(), [])
const entryByDate = computed(() => new Map(entries.value.map((e) => [e.date, e])))
const tagsById = computed(() => new Map(tags.value.map((t) => [t.id, t])))

const mode = ref<Streak['mode']>('do')
const per = ref<Streak['per']>('week')
const times = ref(3)
/** null — без цели. */
const goal = ref<number | null>(null)
const tagIds = ref<string[]>([])
const name = ref('')
const categoryId = ref<string | null>(null)

const MODES: { value: Streak['mode']; label: string }[] = [
  { value: 'do', label: 'Делать' },
  { value: 'avoid', label: 'Не делать' },
]
const PERS = computed<{ value: Streak['per']; label: string }[]>(() =>
  mode.value === 'do'
    ? [
        { value: 'day', label: 'Каждый день' },
        { value: 'week', label: 'Несколько раз' },
      ]
    : [
        { value: 'day', label: 'Ни разу' },
        { value: 'week', label: 'Не больше…' },
      ],
)

const goalPresets = computed(() => (per.value === 'day' ? [7, 30, 60, 90] : [4, 8, 12, 26]))
const customGoal = computed(() => goal.value !== null && !goalPresets.value.includes(goal.value))

function setPer(value: Streak['per']) {
  // 90 дней и 90 недель — разные цели: число при смене единицы не переносим.
  if (value !== per.value) goal.value = null
  per.value = value
}

function typeGoal(event: Event) {
  const input = event.target as HTMLInputElement
  const digits = input.value.replace(/\D/g, '').slice(0, 4)
  input.value = digits
  goal.value = Number(digits) || null
}

// Отметки-события («было / не было», препараты). Шкалы — нет: тревожность
// нельзя «сделать». Скрытая отметка видна, только если уже выбрана.
const eventTags = computed(() =>
  tags.value.filter((t) => isEventTag(t) && (t.archivedAt === null || tagIds.value.includes(t.id))),
)
const tagCategories = computed(() => {
  const ids = new Set(eventTags.value.map((t) => t.categoryId))
  return categories.value.filter((c) => ids.has(c.id))
})
const activeCategoryId = computed(() => categoryId.value ?? tagCategories.value[0]?.id ?? null)

// Выбранные из других разделов остаются на виду впереди, иначе, перейдя в
// другой раздел, легко забыть, что уже выбрано.
const shownTags = computed(() => {
  const selected = eventTags.value.filter((t) => tagIds.value.includes(t.id) && t.categoryId !== activeCategoryId.value)
  return [...selected, ...eventTags.value.filter((t) => t.categoryId === activeCategoryId.value)]
})

function tagColor(tag: Tag): string {
  return categories.value.find((c) => c.id === tag.categoryId)?.color ?? '#78716c'
}

function toggle(id: string) {
  tagIds.value = tagIds.value.includes(id) ? tagIds.value.filter((t) => t !== id) : [...tagIds.value, id]
}

watch(open, (isOpen) => {
  if (!isOpen) return
  const s = props.streak
  mode.value = s?.mode ?? 'do'
  per.value = s?.per ?? 'week'
  times.value = s ? targetFor(s.targets, todayLocalDate()) : 3
  goal.value = goalNow(s?.goals)
  tagIds.value = [...(s?.tagIds ?? [])]
  name.value = s?.name ?? ''
  categoryId.value = s ? (tagsById.value.get(s.tagIds[0] ?? '')?.categoryId ?? null) : null
})

const frame = computed(() => streakFrame(tagIds.value, tagsById.value, entryByDate.value, todayLocalDate()))

/** Стрик таким, каким он сохранится. */
const draft = computed(() => {
  const s = props.streak
  // Поменялось только число раз — прошлые недели остаются при старом.
  // Поменялся сам вид стрика — вся история считается по новому правилу.
  const sameKind = !!s && s.mode === mode.value && s.per === per.value
  const rule = {
    name: name.value.trim(),
    tagIds: [...tagIds.value],
    mode: mode.value,
    per: per.value,
    targets: sameKind
      ? withTarget(s.targets.map((t) => ({ from: t.from, times: t.times })), times.value, frame.value.today)
      : [{ from: '', times: times.value }],
    since: s?.since ?? frame.value.today,
  }
  const { current, runs } = computeStreak(rule, frame.value.entryByDate, frame.value.today)
  const goals = sameKind ? (s.goals ?? []).map((g) => ({ from: g.from, length: g.length })) : []
  return { ...rule, goals: withGoal(goals, goal.value, current ? runs.at(-1)!.start : null, frame.value.today) }
})
const preview = computed(() => (tagIds.value.length ? computeStreak(draft.value, frame.value.entryByDate, frame.value.today) : null))
const defaultName = computed(() => streakTitle({ name: '', tagIds: tagIds.value }, tagsById.value))

const previewTitle = computed(() => {
  if (!preview.value) return 'Выберите отметку'
  const n = preview.value.current
  if (n === 0) return props.streak ? `${streakUnit(per.value, 0)} сейчас` : 'Начнётся с нуля'
  return `${streakUnit(per.value, n)} ${props.streak ? 'с такими настройками' : 'уже есть'}`
})
const previewHint = computed(() => {
  if (!preview.value) return 'Стрик считается по записям дневника'
  const { best } = preview.value
  if (best > preview.value.current) return `По записям. Самый длинный — ${best} ${streakUnit(per.value, best)}`
  return preview.value.current ? 'Посчитано по прошлым записям' : 'По прошлым записям серии пока нет'
})

async function save() {
  if (tagIds.value.length === 0) return
  const updatedAt = new Date().toISOString()
  // Точку отсчёта запоминаем: сняв потом самую раннюю отметку, её не потеряем.
  const fields = { ...draft.value, since: computeStreak(draft.value, frame.value.entryByDate, frame.value.today).start, updatedAt }
  if (props.streak) {
    await db.streaks.update(props.streak.id, fields)
  } else {
    const last = await db.streaks.orderBy('sortOrder').last()
    await db.streaks.add({
      id: crypto.randomUUID(),
      ...fields,
      sortOrder: (last?.sortOrder ?? -1) + 1,
      archivedAt: null,
    })
  }
  open.value = false
  void runSync()
}

async function remove() {
  const s = props.streak
  if (!s) return
  if (!confirm(`Удалить стрик «${streakTitle(s, tagsById.value)}»? Отметки в дневнике останутся.`)) return
  const now = new Date().toISOString()
  await db.streaks.update(s.id, { archivedAt: now, updatedAt: now })
  open.value = false
  emit('removed')
  void runSync()
}
</script>

<template>
  <Sheet v-model:open="open" :title="streak ? 'Изменить стрик' : 'Новый стрик'">
    <Segmented v-model="mode" :options="MODES" />

    <section class="mt-2 flex flex-col gap-2.5">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Какие отметки</h3>
      <div v-if="tagCategories.length > 1" class="flex gap-1.5 overflow-x-auto -mx-5 px-5 no-scrollbar">
        <button
          v-for="cat in tagCategories"
          :key="cat.id"
          type="button"
          :aria-pressed="activeCategoryId === cat.id"
          @click="categoryId = cat.id"
          class="shrink-0 rounded-full px-3 py-2 text-xs font-medium transition-colors"
          :class="activeCategoryId === cat.id ? 'bg-ink text-on-ink' : 'bg-muted text-fg-muted'"
        >
          {{ cat.name }}
        </button>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="tag in shownTags"
          :key="tag.id"
          type="button"
          :aria-pressed="tagIds.includes(tag.id)"
          @click="toggle(tag.id)"
          class="press h-11 max-w-full rounded-full border-[1.5px] pl-3 pr-3.5 flex items-center gap-[7px] text-sm font-medium text-fg"
          :class="tagIds.includes(tag.id) ? '' : 'border-line'"
          :style="
            tagIds.includes(tag.id)
              ? { borderColor: tagColor(tag), backgroundColor: `color-mix(in oklab, ${tagColor(tag)} 14%, var(--surface))` }
              : undefined
          "
        >
          <component :is="resolveIcon(tag.icon)" :size="16" class="shrink-0" :style="{ color: tagColor(tag) }" />
          <span class="truncate">{{ tag.name }}</span>
        </button>
      </div>
      <p class="text-[13px] leading-[18px] text-fg-subtle">
        {{
          mode === 'do'
            ? 'Если выбрать несколько, засчитается любая из них.'
            : 'Если выбрать несколько, учитывается любая из них.'
        }}
      </p>
    </section>

    <section class="mt-1 flex flex-col gap-2.5">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Как часто</h3>
      <Segmented :model-value="per" @update:model-value="setPer" :options="PERS" />
      <TimesStepper
        v-if="per === 'week'"
        v-model="times"
        :min="1"
        :max="6"
        :label="ruleLabel({ mode, per }, times)"
      />
    </section>

    <section class="mt-1 flex flex-col gap-2.5">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-fg-subtle">
        Цель, {{ per === 'day' ? 'дней' : 'недель' }} подряд
      </h3>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="n in [null, ...goalPresets]"
          :key="n ?? 'none'"
          type="button"
          :aria-pressed="goal === n"
          @click="goal = n"
          class="press rounded-full px-3.5 py-2 text-sm font-semibold transition-colors"
          :class="goal === n ? 'bg-ink text-on-ink' : 'bg-muted text-fg-muted'"
        >
          {{ n ?? 'без цели' }}
        </button>
        <input
          :value="customGoal ? goal : ''"
          @input="typeGoal"
          type="text"
          inputmode="numeric"
          enterkeyhint="done"
          autocomplete="off"
          placeholder="своя"
          aria-label="Своя цель"
          class="field w-20 px-3 py-2 text-[16px]"
          :class="customGoal ? 'ring-1 ring-fg' : ''"
        />
      </div>
      <p class="text-[13px] leading-[18px] text-fg-subtle">
        Попытки считаются только с целью. Серии до неё — просто серии.
      </p>
    </section>

    <section class="mt-1 flex flex-col gap-2.5">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Название</h3>
      <input
        v-model="name"
        type="text"
        aria-label="Название стрика"
        :placeholder="tagIds.length ? defaultName : 'Как у отметки'"
        class="field px-3 py-3 text-[16px]"
      />
    </section>

    <section class="mt-1 rounded-2xl bg-app px-4 py-3.5 flex items-center gap-3.5" aria-live="polite">
      <span class="text-[34px] leading-9 font-semibold tracking-tight text-fg tabular-nums">
        {{ preview ? preview.current : '–' }}
      </span>
      <span class="min-w-0">
        <span class="block text-sm font-semibold text-fg">{{ previewTitle }}</span>
        <span class="block text-[13px] leading-[18px] text-fg-subtle">{{ previewHint }}</span>
      </span>
    </section>

    <button type="button" :disabled="tagIds.length === 0" @click="save" class="btn-primary mt-1 w-full py-3.5 text-[15px]">
      {{ streak ? 'Сохранить' : 'Начать стрик' }}
    </button>
    <button
      v-if="streak"
      type="button"
      @click="remove"
      class="btn-secondary w-full py-3 text-[15px] text-red-600 dark:text-red-400"
    >
      Удалить стрик
    </button>
  </Sheet>
</template>
