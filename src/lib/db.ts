import Dexie, { type EntityTable } from 'dexie'

export interface Category {
  id: string
  name: string
  color: string // hex, все иконки тегов этой категории красятся в него
  sortOrder: number
  archivedAt: string | null
  updatedAt: string
  /** Предлагать ли отметки раздела в событии дня. Нет поля — да. */
  showInEvents?: boolean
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
  /**
   * Всегда за предыдущий день: отмечена 1 января — значит, была в ночь с 31
   * на 1 и засчитывается 31 декабря. Только без шкалы; см. prevDay.ts.
   */
  prevDay?: boolean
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
  /**
   * При каком времени приёма действует. Нет — при любом. Если зависит от
   * времени, поле стоит у всех связей отметки, и на одну шкалу их может быть
   * две: днём и вечером (см. isTimedTag).
   */
  when?: DayTime
}

/** Время приёма. Утро — тоже «днём»: различаем только то, что действует по-разному. */
export type DayTime = 'day' | 'evening'

export type EventKind = 'good' | 'bad'

/**
 * Приятное или неприятное событие дня. Разовое: на что повлияло, выбирают
 * для этого события, а не настраивают заранее, как у препарата.
 */
export interface DayEvent {
  id: string
  kind: EventKind
  /** Пояснение, может быть пустым. */
  note: string
  effects: TagEffect[]
  /** Отметки, которые событие вызвало («Плакала»): они стоят и в самом дне. */
  tagIds: string[]
}

/**
 * Отметка шкалы в течение дня: в такой-то час было столько-то. Одного числа
 * на день мало, когда раздражительность утром 2, а к обеду 8.
 */
export interface ScalePoint {
  /** 0–23. null — без часа: день записан одним числом или задним числом. */
  hour: number | null
  value: number
}

export interface Entry {
  id: string
  date: string // YYYY-MM-DD, локальная дата — уникальна на юзера
  /**
   * 1–7, общее настроение дня. В новых днях его больше не спрашивают: за день
   * оно меняется, и его заменили точки шкал (tagPoints). Осталось у дней,
   * где уже стояло; у остальных null, и статистика настроения их пропускает.
   */
  mood: number | null
  note: string
  tagIds: string[]
  /**
   * Значения шкал этого дня: tagId → число. Отметка со значением всегда есть
   * и в tagIds; отметка в tagIds без значения — запись до того, как у неё
   * появилась шкала («было, без значения»). Нет у строк до v2.
   *
   * Если за день у шкалы несколько точек, здесь их среднее — поэтому графики,
   * средние и клиенты старых версий работают, ничего о точках не зная.
   */
  tagValues?: Record<string, number>
  /** Точки шкал 0–10: tagId → по порядку дня. Читать через pointsOf (points.ts). */
  tagPoints?: Record<string, ScalePoint[]>
  /**
   * Время приёма: tagId → днём, вечером или оба. Нет ключа — время не
   * указано (отметка от него не зависит, старая запись, тап в стриках).
   * Доза при двух приёмах — общая за день, в tagValues.
   */
  tagTimes?: Record<string, DayTime[]>
  /** События дня по порядку добавления. Читать через eventsOf (events.ts). */
  events?: DayEvent[]
  /**
   * «День заполнен» — кнопкой. От неё зависят стрики. null или нет поля —
   * кнопку не трогали, и судим по настроению. Читать через isFilledDay.
   */
  filled?: boolean | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
  dirty: boolean // не синхронизировано с сервером
}

/**
 * Стрик: «делать» или «не делать» отметку — каждый день или сколько-то раз в
 * неделю. Заводится только вручную. Здесь лежит лишь правило: сам счёт нигде
 * не хранится и каждый раз считается по записям (см. streaks.ts), поэтому
 * отметка, поставленная или снятая задним числом, сразу меняет стрик.
 */
export interface Streak {
  id: string
  /** Своё название; пустое — берём имена отметок. */
  name: string
  /** Любая из этих отметок засчитывает день («делать») или прерывает («не делать»). */
  tagIds: string[]
  mode: 'do' | 'avoid'
  per: 'day' | 'week'
  /**
   * Сколько раз в неделю: для «делать» — не меньше, для «не делать» — не
   * больше. Списком, а не числом: сменив 3 раза на 4, прошлые недели судим
   * по-старому. `from` — понедельник, с которого действует число; у первого
   * пустая строка — «с самого начала». Для per: 'day' не используется.
   */
  targets: StreakTarget[]
  /**
   * Цели по времени, не обязательны. Списком: попытка — серия, во время
   * которой цель стояла, и для прошлых серий это надо помнить. Нет поля —
   * целей не было.
   */
  goals?: StreakGoal[]
  /**
   * С какого дня считаем (YYYY-MM-DD): первый день с отметкой на момент,
   * когда стрик завели, или сам этот день. Хранится, а не выводится: иначе,
   * сняв задним числом единственный срыв, вместе с ним потеряли бы и точку
   * отсчёта. Отметка, поставленная ещё раньше, сдвигает начало сама.
   */
  since: string
  sortOrder: number
  /** Удаление мягкое, как у отметок: иначе синк вернул бы стрик обратно. */
  archivedAt: string | null
  updatedAt: string
}

/** Цель серии: столько дней (у недельного — недель) подряд. null — цель сняли. */
export interface StreakGoal {
  from: string
  length: number | null
}

export interface StreakTarget {
  from: string
  times: number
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
  streaks: EntityTable<Streak, 'id'>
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

// v4: стрики. Прежние таблицы перечислены по той же причине, что и выше.
db.version(4).stores({
  categories: 'id, sortOrder, archivedAt',
  tags: 'id, categoryId, sortOrder, archivedAt',
  entries: 'id, &date, dirty, deletedAt, *tagIds',
  settings: 'key',
  streaks: 'id, sortOrder, archivedAt',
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

/**
 * Поставить или снять отметку за день, не открывая форму, — тап по
 * сегодняшнему кружку в стриках. Возвращает, стоит ли отметка теперь.
 */
export async function toggleTagOnDate(tagId: string, date: string): Promise<boolean> {
  const now = new Date().toISOString()
  return db.transaction('rw', db.entries, async () => {
    const entry = await db.entries.where('date').equals(date).first()
    if (!entry) {
      await db.entries.add({
        id: crypto.randomUUID(),
        date,
        mood: null,
        note: '',
        tagIds: [tagId],
        tagValues: {},
        tagTimes: {},
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        dirty: true,
      })
      return true
    }
    // Удалённый день держит за собой дату (см. softDeleteEntry) — оживляем
    // его пустым, старое содержимое пользователь стёр.
    if (entry.deletedAt !== null) {
      await db.entries.update(entry.id, {
        mood: null,
        note: '',
        tagIds: [tagId],
        tagValues: {},
        tagTimes: {},
        tagPoints: {},
        events: [],
        filled: null,
        updatedAt: now,
        deletedAt: null,
        dirty: true,
      })
      return true
    }

    const on = !entry.tagIds.includes(tagId)
    const tagIds = on ? [...entry.tagIds, tagId] : entry.tagIds.filter((id) => id !== tagId)
    const tagValues = { ...(entry.tagValues ?? {}) }
    const tagTimes = { ...(entry.tagTimes ?? {}) }
    const tagPoints = { ...(entry.tagPoints ?? {}) }
    if (!on) {
      delete tagValues[tagId]
      delete tagTimes[tagId]
      delete tagPoints[tagId]
    }
    await db.entries.update(entry.id, {
      tagIds,
      tagValues,
      tagTimes,
      tagPoints,
      updatedAt: now,
      deletedAt: isEmptyEntry({ ...entry, tagIds }) ? now : null,
      dirty: true,
    })
    return on
  })
}

/** Сняли единственное, что было в записи, — пустой день в ленте не нужен. */
export function isEmptyEntry(entry: Entry): boolean {
  return (
    entry.tagIds.length === 0 &&
    entry.mood === null &&
    entry.note.trim() === '' &&
    !entry.events?.length &&
    !entry.filled
  )
}

/** Живая запись за день; нет её или день удалён — новая пустая. Сохранять через put. */
export async function entryForEdit(date: string, now: string): Promise<Entry> {
  const entry = await db.entries.where('date').equals(date).first()
  if (entry && entry.deletedAt === null) return entry
  // Удалённый день держит за собой дату (см. softDeleteEntry): берём его id,
  // а содержимое — пустое, старое пользователь стёр.
  return {
    id: entry?.id ?? crypto.randomUUID(),
    date,
    mood: null,
    note: '',
    tagIds: [],
    tagValues: {},
    tagTimes: {},
    tagPoints: {},
    events: [],
    filled: null,
    createdAt: entry?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
    dirty: true,
  }
}

/** «День заполнен» из ленты, не открывая форму. */
export async function setDayFilled(date: string, filled: boolean): Promise<void> {
  const now = new Date().toISOString()
  await db.transaction('rw', db.entries, async () => {
    const entry = await entryForEdit(date, now)
    // Сняли галочку — «не заполнен» важно помнить, только если стоит настроение:
    // без него null значит то же самое (см. isFilledDay).
    const unfilled = entry.mood === null ? null : false
    const next: Entry = { ...entry, filled: filled || unfilled, updatedAt: now, dirty: true }
    await db.entries.put({ ...next, deletedAt: isEmptyEntry(next) ? now : null })
  })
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
