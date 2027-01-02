import { shiftDate } from './date'
import type { Entry, Tag } from './db'
import { isMissedDay } from './streaks'

/**
 * Отметки «всегда за предыдущий день» (почитать на ночь, поздно лечь). В
 * записи они лежат там, где их поставили, — 1 января, а засчитываются 31
 * декабря. Поэтому настройку можно включить и выключить, ничего не потеряв.
 */
export function isPrevDayTag(tag: Tag | undefined): boolean {
  return !!tag?.prevDay && !tag.scale
}

/** Дневник, где такие отметки стоят в своём дне, — для статистики действий. */
export function countedByDate(entries: Iterable<Entry>, tags: Iterable<Tag>): Map<string, Entry> {
  const shifted = new Set<string>()
  for (const tag of tags) if (isPrevDayTag(tag)) shifted.add(tag.id)

  const out = new Map<string, Entry>()
  const moved: { date: string; entry: Entry; tagIds: string[] }[] = []
  for (const entry of entries) {
    const tagIds = entry.tagIds.filter((id) => shifted.has(id))
    if (tagIds.length) moved.push({ date: shiftDate(entry.date, -1), entry, tagIds })
    out.set(entry.date, tagIds.length ? { ...entry, tagIds: entry.tagIds.filter((id) => !shifted.has(id)) } : entry)
  }
  for (const { date, entry, tagIds } of moved) {
    const day = out.get(date)
    // Дня в дневнике нет — заводим пустой и незаполненный: действие было.
    out.set(
      date,
      day
        ? { ...day, tagIds: [...day.tagIds, ...tagIds] }
        : {
            ...entry,
            id: `${entry.id}:prev`,
            date,
            mood: null,
            filled: null,
            note: '',
            tagIds,
            tagValues: {},
            tagTimes: {},
            tagPoints: {},
            events: [],
          },
    )
  }
  return out
}

/** Дневник и «сегодня» глазами одного стрика. */
export interface StreakFrame {
  entryByDate: Map<string, Entry>
  today: string
  /** На сколько дней позже самого дня лежит запись, где его отмечают. */
  recordShift: 0 | 1
}

/**
 * Стрик из отметок «за предыдущий день» весь живёт на день раньше: сегодня
 * решается вчерашний день, а пропущен он, если не заполнена запись после
 * него. Поэтому сдвигаем записи целиком, вместе с «день заполнен».
 */
export function streakFrame(
  tagIds: string[],
  tagsById: Map<string, Tag>,
  entryByDate: Map<string, Entry>,
  today: string,
): StreakFrame {
  const shifted = tagIds.filter((id) => isPrevDayTag(tagsById.get(id)))
  if (shifted.length === 0) return { entryByDate, today, recordShift: 0 }
  if (shifted.length === tagIds.length) {
    return {
      entryByDate: new Map([...entryByDate].map(([date, entry]) => [shiftDate(date, -1), entry])),
      today: shiftDate(today, -1),
      recordShift: 1,
    }
  }
  // Вперемешку с обычными: дни на своих местах, но вчерашний ещё не решён,
  // пока не заполнен сегодняшний.
  const counted = countedByDate(entryByDate.values(), tagsById.values())
  const yesterday = shiftDate(today, -1)
  const last = counted.get(yesterday)
  if (last && isMissedDay(entryByDate.get(today))) counted.set(yesterday, { ...last, filled: false })
  return { entryByDate: counted, today, recordShift: 0 }
}
