import Dexie, { type EntityTable } from 'dexie'

export interface Category {
  id: string
  name: string
  color: string // hex, все иконки тегов этой категории красятся в него
  sortOrder: number
  archivedAt: string | null
  updatedAt: string
}

/**
 * Шкала у отметки. Отметка без шкалы — галочка «было / не было»; со шкалой —
 * величина, которая есть всегда и меняется степенью (тревожность 0–10, часы
 * сна). Это одна сущность, а не две: обычная отметка, получившая шкалу,
 * сохраняет историю — в старых записях она остаётся «было, без значения».
 */
export interface TagScale {
  /**
   * rating — целое 0–10, кнопками; number — число с шагом и единицей (часы
   * сна); dose — количество препарата (мг, г, шт). number и dose вводятся
   * одинаково, но dose — событие «приняла, столько-то»: живёт в сетке своего
   * раздела, а не в блоке шкал-состояний.
   */
  kind: 'rating' | 'number' | 'dose'
  min: number
  max: number
  step: number
  /** Единица для number, напр. «ч». У rating пустая. */
  unit: string
  /** Что значит «больше»: от этого зависит, куда смотрит тренд и как красить. */
  polarity: 'high_is_bad' | 'high_is_good' | 'neutral'
  /** Подписи краёв — без них 0–10 разъезжается между месяцами. */
  lowLabel: string
  highLabel: string
  /** Крупно наверху формы дня; иначе — в свёрнутом блоке «Ещё». */
  pinned: boolean
  /**
   * Стабильный ключ шкалы из стартового набора (depression, elevation, sleep…).
   * Нужен экрану «Состояние»: зеркальный график строится из депрессии и
   * подъёма, полоска — из сна, и найти их по имени нельзя — имя меняется.
   * У шкал, заведённых вручную, null.
   */
  key: string | null
}

export interface Tag {
  id: string
  categoryId: string
  name: string
  icon: string // имя компонента из @lucide/vue, напр. "Moon"
  sortOrder: number
  archivedAt: string | null
  updatedAt: string
  /** Нет у строк до v2 — читать как null (см. tagScale). */
  scale?: TagScale | null
  /**
   * На какие шкалы влияет эта отметка (препарат, кофе, алкоголь) — по
   * отметке пользователя, а не вычислено. Нет у строк до v2.1.
   */
  effects?: TagEffect[] | null
}

/**
 * Связь «отметка → шкала». lag — через сколько дней сказывается: 0 — в тот
 * же день (утренняя таблетка и раздражительность), 1 — на следующий
 * (таблетка на ночь и часы сна: сон записывается в день пробуждения, а
 * таблетка — в запись вечера накануне).
 */
export interface TagEffect {
  scaleId: string
  lag: 0 | 1
  /**
   * В какую сторону сдвигает шкалу — по ощущению пользователя, без «насколько»:
   * к препаратам вырабатывается толерантность, и сила эффекта со временем
   * меняется. Нет у связей, заведённых до этого поля, — читать как 'down'.
   */
  direction?: 'down' | 'up'
}

export interface Entry {
  id: string
  date: string // YYYY-MM-DD, локальная дата — уникальна на юзера
  /**
   * 1–7. null — день записан без настроения: например, утром только сон и
   * препараты. Вся статистика настроения такие дни пропускает, как пустые.
   */
  mood: number | null
  note: string
  tagIds: string[]
  /**
   * Значения шкал этого дня: tagId → число. Отметка со значением всегда есть
   * и в tagIds; отметка в tagIds без значения — запись до того, как у неё
   * появилась шкала («было, без значения»). Нет у строк до v2.
   */
  tagValues?: Record<string, number>
  createdAt: string
  updatedAt: string
  deletedAt: string | null
  dirty: boolean // не синхронизировано с сервером
}

export interface Setting {
  key: string
  value: string
}

export const db = new Dexie('daylens') as Dexie & {
  categories: EntityTable<Category, 'id'>
  tags: EntityTable<Tag, 'id'>
  entries: EntityTable<Entry, 'id'>
  settings: EntityTable<Setting, 'key'>
}

db.version(1).stores({
  categories: 'id, sortOrder, archivedAt',
  tags: 'id, categoryId, sortOrder, archivedAt',
  // &date — уникальный индекс, даёт правило «одна запись в день» на уровне IndexedDB
  // *tagIds — multi-entry индекс, позволяет искать записи по отдельному тегу
  entries: 'id, &date, dirty, deletedAt, *tagIds',
  settings: 'key',
  moodPalettes: 'id',
})

// v2: свои наборы настроений из эмодзи. Dexie требует перечислять в новой
// версии ВСЕ таблицы (не только добавленные) — иначе те, что пропущены,
// у уже установленных пользователей будут удалены при апгрейде.
db.version(2).stores({
  categories: 'id, sortOrder, archivedAt',
  tags: 'id, categoryId, sortOrder, archivedAt',
  entries: 'id, &date, dirty, deletedAt, *tagIds',
  settings: 'key',
  moodPalettes: 'id',
  moodEmojiSets: 'id',
})

// v3 (Daylens v2): своих палитр, наборов настроений и цвета приложения
// больше нет. `null` у таблицы — это удаление её при апгрейде; остальные
// перечислены, потому что пропущенная в новой версии таблица тоже удаляется.
// Выбор, сделанный в старых настройках, чистим вместе с таблицами — иначе
// он лежал бы в settings мёртвым грузом.
db.version(3)
  .stores({
    categories: 'id, sortOrder, archivedAt',
    tags: 'id, categoryId, sortOrder, archivedAt',
    entries: 'id, &date, dirty, deletedAt, *tagIds',
    settings: 'key',
    moodPalettes: null,
    moodEmojiSets: null,
  })
  .upgrade(async (tx) => {
    await tx.table('settings').bulkDelete(['activeMoodSetId', 'activeMoodPaletteId', 'activeAccentId'])
  })

try {
  // Кэш цвета приложения для первого кадра (см. старый lib/accents) — тоже не нужен.
  localStorage.removeItem('daylens:accent-hex')
} catch {
  // Заблокированное хранилище — не повод падать.
}

interface DefaultTag {
  name: string
  icon: string
}

interface DefaultCategory {
  name: string
  color: string
  tags: DefaultTag[]
}

const DEFAULT_CATEGORIES: DefaultCategory[] = [
  {
    // «Выспался» / «Мало спал» / «Продуктивный день» больше не сеем: их
    // заменили шкалы «Часы сна» и «Продуктивность» (см. scales.ts).
    name: 'Сон',
    color: '#818cf8',
    tags: [
      { name: 'Лёг рано', icon: 'BedDouble' },
      { name: 'Дневной сон', icon: 'Sun' },
    ],
  },
  {
    name: 'Работа',
    color: '#fbbf24',
    tags: [
      { name: 'Удалёнка', icon: 'Laptop' },
      { name: 'Встречи', icon: 'Presentation' },
      { name: 'Завал в почте', icon: 'Mail' },
    ],
  },
  {
    name: 'Спорт',
    color: '#34d399',
    tags: [
      { name: 'Тренировка', icon: 'Dumbbell' },
      { name: 'Прогулка', icon: 'Footprints' },
      { name: 'Велосипед', icon: 'Bike' },
      { name: 'Растяжка', icon: 'PersonStanding' },
    ],
  },
  {
    name: 'Люди',
    color: '#38bdf8',
    tags: [
      { name: 'Друзья', icon: 'Users' },
      { name: 'Свидание', icon: 'Heart' },
      { name: 'Созвон', icon: 'PhoneCall' },
      { name: 'Переписка', icon: 'MessageCircle' },
    ],
  },
  {
    name: 'Учёба',
    color: '#fb7185',
    tags: [
      { name: 'Читал', icon: 'BookOpen' },
      { name: 'Курс', icon: 'GraduationCap' },
      { name: 'Писал', icon: 'PenLine' },
      { name: 'Учил новое', icon: 'Brain' },
    ],
  },
  {
    name: 'Отдых',
    color: '#2dd4bf',
    tags: [
      { name: 'Природа', icon: 'Leaf' },
      { name: 'Игры', icon: 'Gamepad2' },
      { name: 'Кино/сериал', icon: 'Film' },
      { name: 'Творчество', icon: 'Palette' },
    ],
  },
]

/**
 * Удаление записи — мягкое: строка остаётся с `deletedAt`, иначе синк не
 * сможет отличить «удалено на другом устройстве» от «ещё не доехало сюда».
 * Строка также держит за собой дату: в Dexie на `date` висит уникальный
 * индекс, поэтому запись за тот же день потом не создаётся заново, а
 * оживляется (см. DayEntryForm).
 */
export async function softDeleteEntry(entryId: string): Promise<void> {
  const now = new Date().toISOString()
  await db.entries.update(entryId, { deletedAt: now, updatedAt: now, dirty: true })
}

export async function archiveCategory(categoryId: string): Promise<void> {
  const now = new Date().toISOString()
  await db.transaction('rw', db.categories, db.tags, async () => {
    await db.categories.update(categoryId, { archivedAt: now, updatedAt: now })
    const categoryTags = await db.tags.where('categoryId').equals(categoryId).toArray()
    for (const tag of categoryTags) {
      await db.tags.update(tag.id, { archivedAt: now, updatedAt: now })
    }
  })
}

export async function ensureDefaultCategoriesSeeded(): Promise<void> {
  const count = await db.categories.count()
  if (count > 0) return

  const now = new Date().toISOString()

  await db.transaction('rw', db.categories, db.tags, async () => {
    for (const [categoryIndex, category] of DEFAULT_CATEGORIES.entries()) {
      const categoryId = crypto.randomUUID()
      await db.categories.add({
        id: categoryId,
        name: category.name,
        color: category.color,
        sortOrder: categoryIndex,
        archivedAt: null,
        updatedAt: now,
      })
      await db.tags.bulkAdd(
        category.tags.map((tag, tagIndex) => ({
          id: crypto.randomUUID(),
          categoryId,
          name: tag.name,
          icon: tag.icon,
          sortOrder: tagIndex,
          archivedAt: null,
          updatedAt: now,
        })),
      )
    }
  })
}
