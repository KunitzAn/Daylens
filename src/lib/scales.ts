import { db, type Category, type Entry, type Tag, type TagScale } from './db'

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
