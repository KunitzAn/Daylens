import type { Entry } from './db'

export interface MoodAverage {
  average: number | null
  days: number
}

/** Доля заполненных дней бакета, где встречается тег. null — в бакете вообще нет записей. */
export function bucketTagShare(entryByDate: Map<string, Entry>, dates: string[], tagId: string): number | null {
  let filled = 0
  let withTag = 0
  for (const date of dates) {
    const entry = entryByDate.get(date)
    if (!entry) continue
    filled++
    if (entry.tagIds.includes(tagId)) withTag++
  }
  return filled ? withTag / filled : null
}

export interface TagMoodComparison {
  withTag: MoodAverage
  withoutTag: MoodAverage
}

/** Среднее настроение в дни с выбранным действием и в дни без него, за один и тот же диапазон дат. */
export function tagMoodComparison(
  entryByDate: Map<string, Entry>,
  dates: string[],
  tagId: string,
): TagMoodComparison {
  let withSum = 0
  let withCount = 0
  let withoutSum = 0
  let withoutCount = 0
  for (const date of dates) {
    const entry = entryByDate.get(date)
    if (!entry || entry.mood === null) continue
    if (entry.tagIds.includes(tagId)) {
      withSum += entry.mood
      withCount++
    } else {
      withoutSum += entry.mood
      withoutCount++
    }
  }
  return {
    withTag: { average: withCount ? withSum / withCount : null, days: withCount },
    withoutTag: { average: withoutCount ? withoutSum / withoutCount : null, days: withoutCount },
  }
}

/** Сколько дней диапазона заполнены записью именно с этим уровнем настроения. */
export function countMoodDays(entryByDate: Map<string, Entry>, dates: string[], level: number): number {
  let count = 0
  for (const date of dates) {
    if (entryByDate.get(date)?.mood === level) count++
  }
  return count
}

export interface MoodRun {
  days: number
  startDate: string | null
  endDate: string | null
}

/**
 * Самая длинная серия дней подряд с этим настроением и отдельно — без него.
 * Дата без записи рвёт обе серии: считать пропуск за «настроения не было»
 * было бы враньём (мы не знаем, какой был день), а тянуть серию сквозь
 * пропуск — тем более. `dates` обязаны быть календарными днями подряд, по
 * возрастанию — то, что уже отдаёт StatsWindow.
 */
export function longestMoodRuns(
  entryByDate: Map<string, Entry>,
  dates: string[],
  level: number,
): { withLevel: MoodRun; withoutLevel: MoodRun } {
  let withStart: string | null = null
  let withLen = 0
  let bestWith: MoodRun = { days: 0, startDate: null, endDate: null }

  let withoutStart: string | null = null
  let withoutLen = 0
  let bestWithout: MoodRun = { days: 0, startDate: null, endDate: null }

  let lastDate: string | null = null

  const flushWith = () => {
    if (withLen > bestWith.days) bestWith = { days: withLen, startDate: withStart, endDate: lastDate }
    withLen = 0
    withStart = null
  }
  const flushWithout = () => {
    if (withoutLen > bestWithout.days) bestWithout = { days: withoutLen, startDate: withoutStart, endDate: lastDate }
    withoutLen = 0
    withoutStart = null
  }

  for (const date of dates) {
    const entry = entryByDate.get(date)
    // День без настроения для серии — такой же пропуск, как день без записи.
    if (!entry || entry.mood === null) {
      flushWith()
      flushWithout()
      lastDate = null
      continue
    }
    if (entry.mood === level) {
      if (withLen === 0) withStart = date
      withLen++
      flushWithout()
    } else {
      if (withoutLen === 0) withoutStart = date
      withoutLen++
      flushWith()
    }
    lastDate = date
  }
  flushWith()
  flushWithout()

  return { withLevel: bestWith, withoutLevel: bestWithout }
}

export interface TagMoodAffinity {
  tagId: string
  /** Дней с этим тегом среди дней с нужным настроением. */
  matchingDays: number
  /** Всего дней с нужным настроением в диапазоне (знаменатель для matchingDays). */
  matchingTotal: number
  /** Дней с этим тегом среди ВСЕХ заполненных дней диапазона — обычная частота тега. */
  baselineDays: number
  /** Всего заполненных дней диапазона (знаменатель для baselineDays). */
  baselineTotal: number
}

/**
 * Насколько каждое действие характерно для дней с этим настроением — не
 * просто «встречалось в 80% таких дней», а «настолько чаще, чем обычно»:
 * без базовой частоты «прогулка в 80% грустных дней» ничего не говорит,
 * если прогулка вообще в 80% всех дней. Отдаёт только теги, которые хотя
 * бы раз встретились в день с нужным настроением — обогащение до Tag
 * (иконка/цвет/имя) и сортировка остаются на вызывающей стороне, как и
 * для tagCounts на главном экране статистики.
 */
export function tagMoodAffinity(entryByDate: Map<string, Entry>, dates: string[], level: number): TagMoodAffinity[] {
  const matchingCounts = new Map<string, number>()
  const baselineCounts = new Map<string, number>()
  let matchingTotal = 0
  let baselineTotal = 0

  for (const date of dates) {
    const entry = entryByDate.get(date)
    if (!entry || entry.mood === null) continue
    baselineTotal++
    for (const tagId of entry.tagIds) baselineCounts.set(tagId, (baselineCounts.get(tagId) ?? 0) + 1)
    if (entry.mood === level) {
      matchingTotal++
      for (const tagId of entry.tagIds) matchingCounts.set(tagId, (matchingCounts.get(tagId) ?? 0) + 1)
    }
  }

  return [...matchingCounts.entries()].map(([tagId, matchingDays]) => ({
    tagId,
    matchingDays,
    matchingTotal,
    baselineDays: baselineCounts.get(tagId) ?? 0,
    baselineTotal,
  }))
}

/** Даты диапазона с этим настроением, по убыванию (свежие сверху). */
export function moodDays(entryByDate: Map<string, Entry>, dates: string[], level: number): string[] {
  return dates.filter((date) => entryByDate.get(date)?.mood === level).reverse()
}

// ---------------------------------------------------------------------------
// Шкалы (v2). Везде одно правило: день без значения шкалы в расчёт не входит
// вовсе — ни нулём, ни «средним по больнице». Пустая шкала — это «не знаю»,
// а не «не было».

export interface ScaleAverage {
  average: number | null
  days: number
}

/** Значение шкалы в записи; null — не отмечено. Дублирует scales.entryValue, чтобы stats не тянул Dexie. */
function valueOf(entry: Entry | undefined, tagId: string): number | null {
  const v = entry?.tagValues?.[tagId]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

export function scaleAverage(entryByDate: Map<string, Entry>, dates: string[], tagId: string): ScaleAverage {
  let sum = 0
  let days = 0
  for (const date of dates) {
    const v = valueOf(entryByDate.get(date), tagId)
    if (v === null) continue
    sum += v
    days++
  }
  return { average: days ? sum / days : null, days }
}

/** Значения шкалы по дням диапазона, только заполненные, в порядке дат. */
export function scaleValues(
  entryByDate: Map<string, Entry>,
  dates: string[],
  tagId: string,
): { date: string; value: number }[] {
  const out: { date: string; value: number }[] = []
  for (const date of dates) {
    const v = valueOf(entryByDate.get(date), tagId)
    if (v !== null) out.push({ date, value: v })
  }
  return out
}

export interface ScaleTagComparison {
  withTag: ScaleAverage
  withoutTag: ScaleAverage
}

/** Среднее шкалы в дни с отметкой и без неё — тот же вопрос, что tagMoodComparison, но про шкалу. */
export function scaleTagComparison(
  entryByDate: Map<string, Entry>,
  dates: string[],
  scaleTagId: string,
  tagId: string,
): ScaleTagComparison {
  let withSum = 0
  let withDays = 0
  let withoutSum = 0
  let withoutDays = 0
  for (const date of dates) {
    const entry = entryByDate.get(date)
    const v = valueOf(entry, scaleTagId)
    if (v === null) continue
    if (entry!.tagIds.includes(tagId)) {
      withSum += v
      withDays++
    } else {
      withoutSum += v
      withoutDays++
    }
  }
  return {
    withTag: { average: withDays ? withSum / withDays : null, days: withDays },
    withoutTag: { average: withoutDays ? withoutSum / withoutDays : null, days: withoutDays },
  }
}

/** Источник второй переменной для корреляции: другая шкала или настроение. */
export type SeriesSource = { kind: 'scale'; tagId: string } | { kind: 'mood' }

function seriesValue(entry: Entry | undefined, source: SeriesSource): number | null {
  if (!entry) return null
  return source.kind === 'mood' ? entry.mood : valueOf(entry, source.tagId)
}

export interface Correlation {
  /** Коэффициент Пирсона, −1…1. */
  r: number
  /** Дней, где есть обе величины. */
  days: number
}

/** Меньше — не считаем: на четырёх точках «сильная связь» получается из ничего. */
export const MIN_CORRELATION_DAYS = 7

/**
 * Насколько две величины ходят вместе по дням: «чем меньше сна, тем выше
 * тревога». Пирсон по дням, где заполнены обе. null — данных мало или одна
 * из величин не менялась вовсе (делить не на что).
 */
export function correlation(
  entryByDate: Map<string, Entry>,
  dates: string[],
  a: SeriesSource,
  b: SeriesSource,
): Correlation | null {
  const xs: number[] = []
  const ys: number[] = []
  for (const date of dates) {
    const entry = entryByDate.get(date)
    const x = seriesValue(entry, a)
    const y = seriesValue(entry, b)
    if (x === null || y === null) continue
    xs.push(x)
    ys.push(y)
  }
  const n = xs.length
  if (n < MIN_CORRELATION_DAYS) return null
  const mx = xs.reduce((s, v) => s + v, 0) / n
  const my = ys.reduce((s, v) => s + v, 0) / n
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx
    const dy = ys[i]! - my
    sxy += dx * dy
    sxx += dx * dx
    syy += dy * dy
  }
  if (sxx === 0 || syy === 0) return null
  return { r: sxy / Math.sqrt(sxx * syy), days: n }
}

/** Словами — цифра коэффициента сама по себе мало кому что говорит. */
export function correlationStrength(r: number): string {
  const a = Math.abs(r)
  if (a < 0.2) return 'почти не связаны'
  if (a < 0.4) return 'слабая связь'
  if (a < 0.6) return 'заметная связь'
  return 'сильная связь'
}
