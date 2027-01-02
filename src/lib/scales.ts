import { Minus, Plus } from '@lucide/vue'
import type { Component } from 'vue'
import { shiftDate } from './date'
import { db, type Category, type DayEvent, type DayTime, type Entry, type Tag, type TagEffect, type TagScale } from './db'
import { EVENT_KINDS, eventLabel } from './events'
import { resolveIcon } from './icons'
import { isPrevDayTag } from './prevDay'

export function tagScale(tag: Tag | undefined | null): TagScale | null {
  return tag?.scale ?? null
}

/** Значение шкалы в записи; null — «не отмечено» (это не ноль). */
export function entryValue(entry: Entry | undefined, tagId: string): number | null {
  const value = entry?.tagValues?.[tagId]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })

export function formatNumber(value: number): string {
  return numberFormat.format(value)
}

/** «6», «7,5 ч». */
export function formatScaleValue(scale: TagScale, value: number): string {
  const n = formatNumber(value)
  return scale.unit ? `${n} ${scale.unit}` : n
}

/** Доля шкалы 0–1 — для заливок и высоты столбиков. */
export function scaleShare(scale: TagScale, value: number): number {
  if (scale.max === scale.min) return 0
  return Math.min(1, Math.max(0, (value - scale.min) / (scale.max - scale.min)))
}

/**
 * Последовательная заливка в тон раздела: 0 — почти фон, максимум — полный
 * цвет. У шкал нет «нейтральной середины», как у настроения, поэтому
 * палитра однотонная, а не диверигрующая.
 */
export function scaleTint(color: string, scale: TagScale, value: number): string {
  const pct = Math.round(14 + scaleShare(scale, value) * 86)
  return `color-mix(in oklab, ${color} ${pct}%, var(--muted))`
}

/** Начальное значение, когда шкалу числа трогают впервые за день. */
export function scaleStartValue(scale: TagScale): number {
  if (scale.key === 'sleep') return 8
  const mid = (scale.min + scale.max) / 2
  return Math.round(mid / scale.step) * scale.step
}

/**
 * Число, введённое с клавиатуры: только в границах шкалы, без привязки к
 * шагу — доза бывает и «12,5», даже если кнопки шагают по единице.
 */
export function clampTyped(scale: TagScale, value: number): number {
  return Math.min(scale.max, Math.max(scale.min, Math.round(value * 100) / 100))
}

export function clampToScale(scale: TagScale, value: number): number {
  const stepped = Math.round((value - scale.min) / scale.step) * scale.step + scale.min
  // Округляем до 2 знаков: шаг 0.5 в двоичной арифметике копит хвосты.
  return Math.min(scale.max, Math.max(scale.min, Math.round(stepped * 100) / 100))
}

export function ratingScale(fields: Partial<TagScale> & Pick<TagScale, 'polarity'>): TagScale {
  return {
    kind: 'rating',
    min: 0,
    max: 10,
    step: 1,
    unit: '',
    lowLabel: 'нет',
    highLabel: 'невыносимо',
    pinned: false,
    key: null,
    ...fields,
  }
}

export function numberScale(fields: Partial<TagScale>): TagScale {
  return {
    kind: 'number',
    min: 0,
    max: 24,
    step: 0.5,
    unit: '',
    polarity: 'neutral',
    lowLabel: '',
    highLabel: '',
    pinned: false,
    key: null,
    ...fields,
  }
}

export function doseScale(fields: Partial<TagScale>): TagScale {
  return {
    kind: 'dose',
    min: 0,
    max: 1000,
    step: 1,
    unit: 'мг',
    polarity: 'neutral',
    lowLabel: '',
    highLabel: '',
    pinned: false,
    key: null,
    ...fields,
  }
}

// ---------------------------------------------------------------------------
// Стартовый набор шкал (v2). Раздражительность и прочие могут уже жить у
// пользователя обычными отметками — тогда шкала достаётся существующей
// отметке, а не заводится рядом новая: история не рвётся, старые записи
// остаются «было, без значения».

interface ScaleSeed {
  name: string
  /** Под какими именами отметка могла уже существовать (сравнение без регистра). */
  aliases: string[]
  icon: string
  /** Куда класть новую: первый найденный раздел из списка, иначе «Состояние». */
  categoryNames: string[]
  scale: TagScale
}

const STATE_CATEGORY = { name: 'Состояние', color: '#7c83c9' }

const SCALE_SEEDS: ScaleSeed[] = [
  {
    name: 'Депрессия',
    aliases: ['депрессия'],
    icon: 'CloudRain',
    categoryNames: [],
    scale: ratingScale({ polarity: 'high_is_bad', pinned: true, key: 'depression' }),
  },
  {
    name: 'Подъём',
    aliases: ['подъём', 'подъем', 'мания', 'гипомания'],
    icon: 'Zap',
    categoryNames: [],
    scale: ratingScale({ polarity: 'high_is_bad', pinned: true, key: 'elevation' }),
  },
  {
    name: 'Тревожность',
    aliases: ['тревожность', 'тревога'],
    icon: 'Waves',
    categoryNames: [],
    scale: ratingScale({ polarity: 'high_is_bad', pinned: true, key: 'anxiety' }),
  },
  {
    name: 'Раздражительность',
    aliases: ['раздражительность', 'раздражение'],
    icon: 'Flame',
    categoryNames: [],
    scale: ratingScale({ polarity: 'high_is_bad', pinned: true, key: 'irritability' }),
  },
  {
    name: 'Продуктивность',
    aliases: ['продуктивность'],
    icon: 'Target',
    categoryNames: ['работа'],
    scale: ratingScale({
      polarity: 'high_is_good',
      lowLabel: 'ничего не сделала',
      highLabel: 'на максимуме',
      key: 'productivity',
    }),
  },
  {
    // Ночь с понедельника на вторник записывается во вторник: сон влияет на
    // тот день, после которого проснулась.
    name: 'Часы сна',
    aliases: ['часы сна'],
    icon: 'Moon',
    categoryNames: ['сон'],
    scale: numberScale({ min: 0, max: 16, step: 0.5, unit: 'ч', key: 'sleep' }),
  },
]

/**
 * Отметки, которые шкалы заменяют. В новых записях их больше нет (скрыты из
 * выбора), в старых остаются как были — скрытие мягкое.
 */
const REPLACED_TAG_NAMES = ['выспался', 'выспалась', 'мало спал', 'мало спала', 'продуктивный день']

const norm = (s: string) => s.trim().toLowerCase()

/**
 * Разовая настройка стартового набора шкал. Признак «уже сделано» — сами
 * данные, а не флаг на устройстве: хоть одна отметка (включая скрытые) со
 * шкалой — значит, набор уже заведён, здесь или на другом устройстве и
 * доехал синком. Флаг в settings на втором телефоне был бы пустым, и набор
 * завёлся бы дважды.
 *
 * Возвращает true, если что-то поменяла.
 */
export async function ensureScalesSeeded(): Promise<boolean> {
  return db.transaction('rw', db.categories, db.tags, async () => {
    const allTags = await db.tags.toArray()
    if (allTags.some((t) => t.scale)) return false

    const now = new Date().toISOString()
    const categories = await db.categories.toArray()
    const liveCategories = categories.filter((c) => c.archivedAt === null)
    const findCategory = (names: string[]): Category | undefined =>
      names.map((n) => liveCategories.find((c) => norm(c.name) === n)).find(Boolean)

    let stateCategory: Category | undefined = findCategory([norm(STATE_CATEGORY.name)])
    async function getStateCategory(): Promise<Category> {
      if (stateCategory) return stateCategory
      const minOrder = Math.min(0, ...liveCategories.map((c) => c.sortOrder))
      stateCategory = {
        id: crypto.randomUUID(),
        name: STATE_CATEGORY.name,
        color: STATE_CATEGORY.color,
        sortOrder: minOrder - 1, // первым: это главное, ради чего шкалы заводились
        archivedAt: null,
        updatedAt: now,
      }
      await db.categories.add(stateCategory)
      return stateCategory
    }

    const used = new Set<string>()
    for (const seed of SCALE_SEEDS) {
      // Сначала живая отметка с тем же именем, потом скрытая (её оживляем).
      const match =
        allTags.find((t) => !used.has(t.id) && t.archivedAt === null && seed.aliases.includes(norm(t.name))) ??
        allTags.find((t) => !used.has(t.id) && seed.aliases.includes(norm(t.name)))

      if (match) {
        used.add(match.id)
        await db.tags.update(match.id, { scale: seed.scale, archivedAt: null, updatedAt: now })
        continue
      }

      const category = findCategory(seed.categoryNames) ?? (await getStateCategory())
      const siblings = allTags.filter((t) => t.categoryId === category.id)
      const tag: Tag = {
        id: crypto.randomUUID(),
        categoryId: category.id,
        name: seed.name,
        icon: seed.icon,
        sortOrder: siblings.length,
        archivedAt: null,
        updatedAt: now,
        scale: seed.scale,
      }
      allTags.push(tag)
      await db.tags.add(tag)
    }

    for (const tag of allTags) {
      if (tag.archivedAt === null && !tag.scale && REPLACED_TAG_NAMES.includes(norm(tag.name))) {
        await db.tags.update(tag.id, { archivedAt: now, updatedAt: now })
      }
    }
    return true
  })
}

// ---------------------------------------------------------------------------
// Влияния (v2.1): отметка → шкала, с учётом сдвига на день.

/**
 * Отметка-событие: «было / не было», даже если у неё есть шкала. Препарат с
 * дозой — это шкала-число (мг), но по сути событие: его отмечают в сетке
 * раздела и считают в днях, как обычную отметку. Отличает его то, что он на
 * что-то влияет. Часы сна — шкала-число без влияний — событием не являются.
 */
export function isEventTag(tag: Tag): boolean {
  return !tag.scale || tag.scale.kind === 'dose' || (tag.effects?.length ?? 0) > 0
}

const MED_CATEGORY_NAMES = ['препараты', 'лекарства', 'таблетки']

/** Раздел препаратов: в форме дня он целиком в своём блоке, а не в сетке. */
export function isMedCategoryName(name: string): boolean {
  return MED_CATEGORY_NAMES.includes(norm(name))
}

/** Отметка-событие с количеством (препарат с дозой): отметка + число под сеткой. */
export function isDoseTag(tag: Tag): boolean {
  return !!tag.scale && isEventTag(tag)
}

/**
 * Шкалы-состояния (не препараты) в порядке разделов из настроек, внутри
 * раздела — как отметки. Шкалы скрытого раздела не входят, как и его галочки.
 */
export function stateScales(tags: Tag[], categories: Category[]): Tag[] {
  const order = new Map(
    categories
      .filter((c) => c.archivedAt === null)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c, i) => [c.id, i]),
  )
  return tags
    .filter((t) => t.scale && t.archivedAt === null && !isEventTag(t) && order.has(t.categoryId))
    .sort((a, b) => order.get(a.categoryId)! - order.get(b.categoryId)! || a.sortOrder - b.sortOrder)
}

/** Отметки дня в той форме, которая есть и у записи, и у несохранённой формы. */
export interface DayMarks {
  tagIds: string[]
  tagValues?: Record<string, number>
  tagTimes?: Record<string, DayTime[]>
  events?: DayEvent[]
}

/** Что сдвинуло шкалу: отметка (по её связям) или событие дня — ровно одно из двух. */
export type Influence = { lag: 0 | 1; direction: 'down' | 'up' } & (
  | InfluenceByTag
  | { event: DayEvent; tag?: undefined }
)

interface InfluenceByTag {
  tag: Tag
  event?: undefined
  /** Доза в тот день, если у отметки шкала-число. */
  dose: number | null
  /** При каком времени приёма сработало; пусто — от времени не зависит или оно не указано. */
  times: DayTime[]
}

export const DAY_TIMES: { value: DayTime; label: string }[] = [
  { value: 'day', label: 'Днём' },
  { value: 'evening', label: 'Вечером' },
]

/** Влияние отметки зависит от времени приёма — у неё в форме дня спрашиваем время. */
export function isTimedTag(tag: Tag): boolean {
  return (tag.effects ?? []).some((e) => e.when)
}

/** Связи обычными объектами: IndexedDB не клонирует реактивные (Proxy). */
export function plainEffects(effects: TagEffect[]): TagEffect[] | null {
  if (!effects.length) return null
  return effects.map((e) => ({
    scaleId: e.scaleId,
    lag: e.lag,
    direction: e.direction ?? 'down',
    ...(e.when ? { when: e.when } : {}),
  }))
}

/**
 * Что повлияло на шкалу в этот день: отметки того же дня со связью lag 0 и
 * отметки вчерашнего дня со связью lag 1 (таблетка на ночь → сон, записанный
 * утром), а затем события этих дней. Только то, что пользователь сам связал, — ничего не угадываем.
 *
 * Отметка «за предыдущий день» была накануне, но записана сегодня и
 * действует на сегодняшние шкалы — что бы ни стояло в lag.
 *
 * Связь «днём» или «вечером» действует, только если отметка стоит на это
 * время. Время не указано (старая запись) — верим лишь тому, что одинаково и
 * днём, и вечером. Одинаковое влияние двух приёмов — одна пометка, а не две.
 */
export function influencesOn(scaleId: string, tags: Tag[], today: DayMarks | undefined, yesterday: DayMarks | undefined): Influence[] {
  const out: Influence[] = []
  for (const tag of tags) {
    const effects = (tag.effects ?? []).filter((e) => e.scaleId === scaleId)
    for (const effect of effects) {
      const prevDay = isPrevDayTag(tag)
      const when = effect.when
      const lag = prevDay ? 1 : effect.lag
      const direction = effect.direction ?? 'down'
      const day = prevDay || lag === 0 ? today : yesterday
      if (!day?.tagIds.includes(tag.id)) continue
      const taken = day.tagTimes?.[tag.id] ?? []
      if (when) {
        const anyTime = effects.some(
          (e) => e.when && e.when !== when && (prevDay || e.lag === lag) && (e.direction ?? 'down') === direction,
        )
        if (taken.length ? !taken.includes(when) : !anyTime) continue
      }
      const times = when && taken.length ? [when] : []
      const same = out.find((i) => i.tag?.id === tag.id && i.lag === lag && i.direction === direction)
      if (same?.tag) {
        same.times.push(...times)
        continue
      }
      const dose = day.tagValues?.[tag.id]
      out.push({ tag, lag, direction, dose: typeof dose === 'number' ? dose : null, times })
    }
  }
  for (const [lag, day] of [[0, today], [1, yesterday]] as const) {
    for (const event of day?.events ?? []) {
      const effect = event.effects.find((e) => e.scaleId === scaleId && e.lag === lag)
      if (effect) out.push({ event, lag, direction: effect.direction ?? 'down' })
    }
  }
  return out
}

/** Ключ для v-for: одна отметка может влиять на шкалу дважды — вчера вечером и сегодня днём. */
export function influenceKey(influence: Influence): string {
  return `${(influence.tag ?? influence.event).id}:${influence.lag}:${influence.direction}`
}

export function influenceIcon(influence: Influence): Component {
  if (influence.tag) return resolveIcon(influence.tag.icon)
  return influence.event.kind === 'good' ? Plus : Minus
}

/** Отметка — в цвет раздела, событие — в цвет приятного или неприятного. */
export function influenceColor(influence: Influence, categoriesById: Map<string, Category>): string {
  if (influence.event) return EVENT_KINDS[influence.event.kind].color
  return categoriesById.get(influence.tag.categoryId)?.color ?? 'var(--fg-muted)'
}

/** «Мелатонин 3 мг», «Мелатонин», «Энергетик, вечером», «Погуляли с друзьями». */
export function influenceLabel(influence: Influence): string {
  if (influence.event) return eventLabel(influence.event)
  const scale = influence.tag.scale
  const name =
    influence.dose !== null && scale ? `${influence.tag.name} ${formatScaleValue(scale, influence.dose)}` : influence.tag.name
  const times = DAY_TIMES.filter((t) => influence.times.includes(t.value)).map((t) => t.label.toLowerCase())
  return times.length ? `${name}, ${times.join(' и ')}` : name
}

export function defaultLagFor(target: Tag): 0 | 1 {
  return target.scale?.key === 'sleep' ? 1 : 0
}

/** Сон препарат скорее удлиняет, тревогу и прочее «плохое» — снижает. */
export function defaultDirectionFor(target: Tag): 'down' | 'up' {
  if (target.scale?.key === 'sleep' || target.scale?.polarity === 'high_is_good') return 'up'
  return 'down'
}

export function directionArrow(direction: TagEffect['direction']): string {
  return direction === 'up' ? '↑' : '↓'
}

// Единицы, по которым шкала-число в v2 на деле — доза препарата. До v2.1
// типа «Доза» не было, и препараты заводили «Числом»; переводим их один раз,
// иначе они так и остались бы в блоке шкал, а не в своём разделе.
const DOSE_UNITS = ['мг', 'г', 'мкг', 'мл', 'таб', 'табл', 'шт', 'капс', 'кап', 'mg', 'g', 'ml']

export async function ensureDoseKinds(): Promise<boolean> {
  return db.transaction('rw', db.tags, async () => {
    const now = new Date().toISOString()
    let changed = false
    for (const tag of await db.tags.toArray()) {
      const scale = tag.scale
      if (!scale || scale.kind !== 'number' || scale.key === 'sleep') continue
      if (!DOSE_UNITS.includes(scale.unit.trim().toLowerCase().replace(/\.$/, ''))) continue
      await db.tags.update(tag.id, { scale: { ...scale, kind: 'dose', pinned: false }, updatedAt: now })
      changed = true
    }
    return changed
  })
}

/** То же, но по дате из готовых записей: вчерашняя — для связей lag 1. */
export function influencesOnDate(
  scaleId: string,
  tags: Tag[],
  entryByDate: Map<string, Entry>,
  date: string,
): Influence[] {
  return influencesOn(scaleId, tags, entryByDate.get(date), entryByDate.get(shiftDate(date, -1)))
}

/** Отметки, у которых есть хоть одна связь, — их и нужно передавать в influencesOn. */
export function effectTagsOf(tags: Tag[]): Tag[] {
  return tags.filter((t) => (t.effects?.length ?? 0) > 0)
}
