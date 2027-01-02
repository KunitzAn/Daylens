import { computed, onScopeDispose, ref, type ComputedRef, type Ref } from 'vue'
import { shiftDate, todayLocalDate, formatDayMonth } from './date'
import { db, type Category, type Entry, type Streak, type Tag } from './db'
import { streakFrame, type StreakFrame } from './prevDay'
import {
  computeStreak,
  isMissedDay,
  needsToday,
  plural,
  ruleLabel,
  streakTitle,
  streakUnit,
  targetFor,
  type StreakResult,
} from './streaks'
import { useLiveQuery } from './useLiveQuery'

/** Стрик со всем, что нужно экрану: счёт, название, значок и цвет первой отметки. */
export interface StreakItem extends StreakFrame {
  streak: Streak
  result: StreakResult
  title: string
  rule: string
  icon: string
  color: string
  /**
   * Отметка, которую можно поставить за сегодня одним тапом: «делать», одна
   * отметка, без дозы. Иначе null — тап по сегодня открывает форму дня.
   */
  quickTagId: string | null
}

const FALLBACK_COLOR = '#78716c'

/** Сегодняшняя дата, которая не залипает, если приложение неделю не закрывали. */
export function useToday(): Ref<string> {
  const today = ref(todayLocalDate())
  const refresh = () => {
    if (document.visibilityState === 'visible') today.value = todayLocalDate()
  }
  document.addEventListener('visibilitychange', refresh)
  onScopeDispose(() => document.removeEventListener('visibilitychange', refresh))
  return today
}

export function useStreaks(): {
  /** null — база ещё не ответила: пустой экран показывать рано. */
  items: ComputedRef<StreakItem[] | null>
} {
  const today = useToday()
  const streaks = useLiveQuery<Streak[] | null>(
    () => db.streaks.orderBy('sortOrder').filter((s) => s.archivedAt === null).toArray(),
    null,
  )
  const entries = useLiveQuery<Entry[] | null>(() => db.entries.filter((e) => e.deletedAt === null).toArray(), null)
  const tags = useLiveQuery<Tag[] | null>(() => db.tags.toArray(), null)
  const categories = useLiveQuery<Category[] | null>(() => db.categories.toArray(), null)

  const entryByDate = computed(() => new Map((entries.value ?? []).map((e) => [e.date, e])))
  const items = computed(() => {
    if (!streaks.value || !entries.value || !tags.value || !categories.value) return null
    const tagsById = new Map(tags.value.map((t) => [t.id, t]))
    const categoryById = new Map(categories.value.map((c) => [c.id, c]))
    return streaks.value.map((streak): StreakItem => {
      const known = streak.tagIds.map((id) => tagsById.get(id)).filter((t): t is Tag => t !== undefined)
      const first = known[0]
      const frame = streakFrame(streak.tagIds, tagsById, entryByDate.value, today.value)
      const rule = ruleLabel(streak, targetFor(streak.targets, frame.today))
      return {
        ...frame,
        streak,
        result: computeStreak(streak, frame.entryByDate, frame.today),
        title: streakTitle(streak, tagsById),
        rule: frame.recordShift ? `${rule} · за вчера` : rule,
        icon: first?.icon ?? 'Circle',
        color: (first && categoryById.get(first.categoryId)?.color) ?? FALLBACK_COLOR,
        quickTagId: streak.mode === 'do' && known.length === 1 && !first!.scale ? first!.id : null,
      }
    })
  })
  return { items }
}

/** В какой записи отмечают этот день стрика. */
export function recordDate(item: StreakItem, date: string): string {
  return shiftDate(date, item.recordShift)
}

/** Первый стрик, которому отметка нужна именно сегодня, — ему и достаётся голографический край. */
export function firstUrgent(items: StreakItem[]): string | null {
  return items.find((i) => needsToday(i.streak, i.result, i.entryByDate, i.today))?.streak.id ?? null
}

const YESTERDAY_OPEN = 'Вчерашний день не заполнен, можно дописать'

const times = (n: number) => (n === 1 ? 'раз' : `${n} ${plural(n, 'раз', 'раза', 'раз')}`)

/**
 * Строка под неделей: что сейчас и что дальше. Без упрёков, когда прервался.
 * «Сегодня» и «вчера» тут — когда заполняют запись, поэтому верны и для
 * стрика, который считает на день раньше.
 */
export function streakStatus(item: StreakItem): string {
  const { streak, result, entryByDate, today } = item
  const entry = entryByDate.get(today)
  const marked = !!entry && streak.tagIds.some((id) => entry.tagIds.includes(id))

  if (streak.per === 'week') {
    const week = result.weeks.at(-1)
    if (!week) return ''
    const progress = `${week.count} из ${week.target}`
    const left = week.target - week.count
    if (streak.mode === 'avoid') {
      if (week.missed) return `${formatDayMonth(week.missed)} день не заполнен, неделя не засчитается`
      if (result.yesterdayOpen) return YESTERDAY_OPEN
      if (left < 0) return `${progress} · неделя не засчитается`
      if (left === 0) return `${progress} · лимит на эту неделю`
      return week.count === 0 ? 'На этой неделе ни разу' : `${progress} · до воскресенья можно ещё ${times(left)}`
    }
    if (left <= 0) return `${progress} · неделя засчитана`
    const sunday = shiftDate(week.monday, 6)
    if (today === sunday) return left === 1 && !marked ? `${progress} · ещё раз сегодня` : progress
    return `${progress} · ещё ${times(left)} до воскресенья`
  }

  const broken = result.lastBreak
  const was = broken ? `${broken.length} ${streakUnit('day', broken.length)}` : ''
  if (streak.mode === 'avoid') {
    if (marked) return broken?.date === today ? `Прервался сегодня. Было ${was}` : 'Сегодня была отметка'
    if (result.yesterdayOpen) return YESTERDAY_OPEN
    // Причину называем: пропущенный день можно дописать, и стрик вернётся.
    if (broken && broken.date > shiftDate(today, -7)) {
      const why = broken.missed ? ', день не заполнен' : ''
      return `Прервался ${formatDayMonth(broken.date)}${why}. Было ${was}`
    }
    return isMissedDay(entry) ? 'Сегодня засчитается, когда отметите день заполненным' : 'Сегодня засчитано'
  }
  if (result.yesterdayOpen) return 'Вчера не отмечено, можно дописать'
  if (marked) return 'Сегодня отмечено'
  if (result.current === 0 && broken) return `Прервался ${formatDayMonth(broken.date)}. Было ${was}`
  return 'Сегодня ещё не отмечено'
}
