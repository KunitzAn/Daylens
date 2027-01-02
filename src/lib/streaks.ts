import { shiftDate, todayLocalDate, weekStart } from './date'
import type { Entry, Streak, StreakGoal, StreakTarget, Tag } from './db'

/**
 * Счёт стрика. Ничего не хранит: каждый раз проходит дневник от начала до
 * сегодня. Поэтому у исправлений задним числом нет срока — отметила
 * позавчерашнюю тренировку, и стрик сросся; сняла отметку — распался.
 */

/** То, что нужно для счёта, — есть и у сохранённого стрика, и у черновика в шторке. */
export type StreakRule = Pick<Streak, 'tagIds' | 'mode' | 'per' | 'targets' | 'goals' | 'since'>

export type StreakDay =
  /** Засчитан: отметка есть («делать») или её нет, а день не пропущен («не делать»). */
  | 'hit'
  /** «Не делать», а отметка есть. Для недельного лимита это ещё не срыв. */
  | 'mark'
  /** День записан, отметки нет, а нужна была (или не обязательна — в недельном). */
  | 'miss'
  /** День пропущен: не отмечен заполненным (или записи нет вовсе). */
  | 'unknown'
  /** Сегодня, ещё не решилось. */
  | 'today'
  | 'future'
  /** До начала стрика — в счёт не идёт. */
  | 'before'

export interface StreakRun {
  /** Дней или недель — смотря по правилу. */
  length: number
  start: string
  /** Последний засчитанный день; у недель — воскресенье. */
  end: string
  ongoing: boolean
}

export interface StreakWeek {
  monday: string
  count: number
  target: number
  /** Засчитана ли неделя; null — ещё не решилось. */
  ok: boolean | null
  /** «Не делать»: первый пропущенный день, из-за которого неделя не в счёт. */
  missed: string | null
}

export interface StreakResult {
  current: number
  best: number
  /** Все серии, от старых к новым. */
  runs: StreakRun[]
  /** Когда прервался в последний раз, сколько было и не из-за пропущенного ли дня. */
  lastBreak: { date: string; length: number; missed: boolean } | null
  /** Первый день, который идёт в счёт. */
  start: string
  /** Недели по возрастанию, только для per: 'week'. */
  weeks: StreakWeek[]
  /** Вчера не дописано: пока держим стрик, чтобы он не гас в полночь. */
  yesterdayOpen: boolean
  /** Цель сейчас; null — без цели. */
  goal: number | null
  /** Сколько серий шло с целью, вместе с текущей. */
  attempts: number
}

export function targetFor(targets: StreakTarget[], monday: string): number {
  let times = targets[0]?.times ?? 1
  for (const t of targets) if (t.from <= monday) times = t.times
  return times
}

/**
 * Новое число раз — с этой недели, прошлые остаются при своём. Повторная
 * правка на той же неделе заменяет предыдущую.
 */
export function withTarget(targets: StreakTarget[], times: number, today = todayLocalDate()): StreakTarget[] {
  const monday = weekStart(today)
  if (targetFor(targets, monday) === times) return targets
  const kept = targets.filter((t) => t.from < monday)
  if (kept.length === 0) return [{ from: '', times }]
  return kept.at(-1)!.times === times ? kept : [...kept, { from: monday, times }]
}

export function goalNow(goals: StreakGoal[] = []): number | null {
  return goals.at(-1)?.length ?? null
}

/**
 * Поставить, сменить или снять цель. Цель посреди серии относится ко всей
 * серии, поэтому действует с её начала (runStart), а без серии — с сегодня:
 * сорвалась и в тот же день поставила цель — прошлая серия не попытка.
 */
export function withGoal(
  goals: StreakGoal[],
  length: number | null,
  runStart: string | null,
  today = todayLocalDate(),
): StreakGoal[] {
  if (goalNow(goals) === length) return goals
  const from = length === null ? today : (runStart ?? today)
  const kept = goals.filter((g) => g.from < from)
  return goalNow(kept) === length ? kept : [...kept, { from, length }]
}

/** Попытка — серия, во время которой стояла цель; случайные цепочки до неё не в счёт. */
function isAttempt(run: StreakRun, goals: StreakGoal[]): boolean {
  return goals.some((g, i) => {
    const until = goals[i + 1]?.from
    return g.length !== null && g.from <= run.end && (until === undefined || until > run.start)
  })
}

function isMarked(entry: Entry | undefined, tagIds: string[]): boolean {
  return !!entry && tagIds.some((id) => entry.tagIds.includes(id))
}

/**
 * Откуда считать: со дня, запомненного в стрике, или раньше, если отметка
 * есть и раньше. Для «не делать» это важно — иначе все месяцы до того, как
 * отметку завели, сошли бы за «удержалась».
 */
function startDate(rule: StreakRule, entryByDate: Map<string, Entry>, today: string): string {
  let first = rule.since && rule.since < today ? rule.since : today
  for (const [date, entry] of entryByDate) {
    if (date < first && isMarked(entry, rule.tagIds)) first = date
  }
  return first
}

/**
 * День заполнен: нажата кнопка «День заполнен». В днях, записанных до неё,
 * то же самое значило настроение.
 */
export function isFilledDay(entry: Entry | undefined): boolean {
  return !!entry && (entry.filled ?? entry.mood !== null)
}

/**
 * День пропущен: не заполнен, даже если что-то отмечено (утром — только
 * сон). Для «не делать» это срыв: что отметки не было, подтвердить нечем.
 * Отметили день заполненным задним числом — он снова в счёт.
 */
export function isMissedDay(entry: Entry | undefined): boolean {
  return !isFilledDay(entry)
}

export function computeStreak(
  rule: StreakRule,
  entryByDate: Map<string, Entry>,
  today = todayLocalDate(),
): StreakResult {
  const start = startDate(rule, entryByDate, today)
  const yesterday = shiftDate(today, -1)
  const runs: StreakRun[] = []
  const weeks: StreakWeek[] = []
  let run: StreakRun | null = null
  let lastBreak: StreakResult['lastBreak'] = null
  let yesterdayOpen = false

  const extend = (from: string, to: string) => {
    if (run) {
      run.length++
      run.end = to
    } else {
      run = { length: 1, start: from, end: to, ongoing: true }
      runs.push(run)
    }
  }
  const stop = (date: string, missed = false) => {
    if (!run) return
    run.ongoing = false
    lastBreak = { date, length: run.length, missed }
    run = null
  }

  if (rule.per === 'day') {
    for (let date = start; date <= today; date = shiftDate(date, 1)) {
      const entry = entryByDate.get(date)
      const marked = isMarked(entry, rule.tagIds)
      if (rule.mode === 'do') {
        if (marked) extend(date, date)
        else if (date === today) continue
        else if (date === yesterday && isMissedDay(entry)) yesterdayOpen = run !== null
        else stop(date)
      } else {
        if (marked) stop(date)
        else if (!isMissedDay(entry)) extend(date, date)
        else if (date === today) continue
        else if (date === yesterday) yesterdayOpen = run !== null
        else stop(date, true)
      }
    }
  } else {
    const thisMonday = weekStart(today)
    for (let monday = weekStart(start); monday <= thisMonday; monday = shiftDate(monday, 7)) {
      const target = targetFor(rule.targets, monday)
      const sunday = shiftDate(monday, 6)
      let count = 0
      let missed: string | null = null
      for (let i = 0; i < 7; i++) {
        const date = shiftDate(monday, i)
        if (date > today) break
        const entry = entryByDate.get(date)
        if (isMarked(entry, rule.tagIds)) count++
        if (rule.mode === 'avoid' && date >= start && date < yesterday && isMissedDay(entry)) missed ??= date
      }
      const isCurrent = monday === thisMonday
      const yesterdayMissed = monday <= yesterday && yesterday <= sunday && isMissedDay(entryByDate.get(yesterday))
      let ok: boolean | null
      if (rule.mode === 'do') {
        // В понедельник вчерашнее воскресенье ещё могут дописать — та же
        // отсрочка, что у ежедневного, если его хватит до нормы.
        const canStillClose = sunday === yesterday && yesterdayMissed && count + 1 >= target
        if (count >= target) ok = true
        else if (isCurrent) ok = null
        else if (canStillClose) {
          ok = null
          yesterdayOpen = run !== null
        } else ok = false
      } else {
        const waiting = yesterdayMissed && yesterday >= start
        if (count > target || missed) ok = false
        else ok = isCurrent || waiting ? null : true
        if (ok === null && waiting) yesterdayOpen = run !== null
      }
      weeks.push({ monday, count, target, ok, missed })
      if (ok === true) extend(monday, sunday)
      else if (ok === false) stop(missed ?? (isCurrent ? today : sunday), missed !== null)
    }
  }

  return {
    current: run ? (run as StreakRun).length : 0,
    best: runs.reduce((max, r) => Math.max(max, r.length), 0),
    runs,
    lastBreak,
    start,
    weeks,
    yesterdayOpen,
    goal: goalNow(rule.goals),
    attempts: runs.filter((r) => isAttempt(r, rule.goals ?? [])).length,
  }
}

/** Состояние одного дня — для кружков недели и истории. */
export function streakDay(
  rule: StreakRule,
  start: string,
  entryByDate: Map<string, Entry>,
  date: string,
  today = todayLocalDate(),
): StreakDay {
  if (date > today) return 'future'
  const entry = entryByDate.get(date)
  const marked = isMarked(entry, rule.tagIds)
  if (rule.mode === 'do') {
    if (marked) return 'hit'
    if (date === today) return 'today'
    if (date < start) return 'before'
    return isMissedDay(entry) ? 'unknown' : 'miss'
  }
  if (marked) return 'mark'
  if (date < start) return 'before'
  if (isMissedDay(entry)) return date === today ? 'today' : 'unknown'
  return rule.per === 'day' ? 'hit' : 'miss'
}

export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => shiftDate(monday, i))
}

/**
 * Нужна ли отметка именно сегодня, чтобы стрик не прервался: у ежедневного
 * «делать» — пока не отмечено, у недельного — когда дней осталось ровно
 * столько, сколько не хватает раз.
 */
export function needsToday(
  rule: StreakRule,
  result: StreakResult,
  entryByDate: Map<string, Entry>,
  today = todayLocalDate(),
): boolean {
  if (rule.mode !== 'do' || isMarked(entryByDate.get(today), rule.tagIds)) return false
  if (rule.per === 'day') return true
  const week = result.weeks.at(-1)
  if (!week) return false
  const daysLeft = 7 - weekDates(week.monday).indexOf(today)
  const left = week.target - week.count
  return left > 0 && left >= daysLeft
}

// ---------------------------------------------------------------------------
// Подписи

export function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100
  const ones = n % 10
  if (ones === 1 && tens !== 11) return one
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return few
  return many
}

export function streakUnit(per: Streak['per'], n: number): string {
  return per === 'day' ? plural(n, 'день', 'дня', 'дней') : plural(n, 'неделя', 'недели', 'недель')
}

/** «3 раза в неделю», «Каждый день», «Ни разу», «Не больше 2 раз в неделю». */
export function ruleLabel(rule: Pick<Streak, 'mode' | 'per'>, times: number): string {
  if (rule.per === 'day') return rule.mode === 'do' ? 'Каждый день' : 'Ни разу'
  return rule.mode === 'do'
    ? `${times} ${plural(times, 'раз', 'раза', 'раз')} в неделю`
    : `Не больше ${times} ${plural(times, 'раза', 'раз', 'раз')} в неделю`
}

export function streakTitle(streak: Pick<Streak, 'name' | 'tagIds'>, tagsById: Map<string, Tag>): string {
  if (streak.name.trim()) return streak.name.trim()
  const names = streak.tagIds.map((id) => tagsById.get(id)?.name).filter(Boolean)
  return names.join(' или ') || 'Отметка удалена'
}
