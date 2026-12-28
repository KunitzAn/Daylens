/** `Date` → «2026-09-17» в локальной зоне (toISOString дал бы UTC и мог сдвинуть день). */
function toLocalDateString(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function todayLocalDate(): string {
  return toLocalDateString(new Date())
}

/**
 * За какой день записывать по умолчанию: ночью, до cutoffHour, ещё за
 * вчерашний — дневник заполняют перед сном, а не ровно до полуночи.
 */
export function defaultEntryDate(cutoffHour: number, now = new Date()): string {
  const today = toLocalDateString(now)
  return now.getHours() < cutoffHour ? shiftDate(today, -1) : today
}

/** Дата со сдвигом на days дней. */
export function shiftDate(date: string, days: number): string {
  const d = parseLocalDate(date)
  d.setDate(d.getDate() + days)
  return toLocalDateString(d)
}

/** Понедельник недели, в которую попадает дата. */
export function weekStart(date: string): string {
  return shiftDate(date, -((parseLocalDate(date).getDay() + 6) % 7))
}

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']

/** «11 дек» — короче, чем даёт Intl («11 дек.»), для плотных строк. */
export function formatDayMonth(date: string): string {
  const d = parseLocalDate(date)
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()] ?? ''}`
}

/** «14–20 дек», «30 ноя–6 дек». */
export function formatDateRange(from: string, to: string): string {
  if (from === to) return formatDayMonth(from)
  if (from.slice(0, 7) === to.slice(0, 7)) return `${parseLocalDate(from).getDate()}–${formatDayMonth(to)}`
  return `${formatDayMonth(from)}–${formatDayMonth(to)}`
}

function parseLocalDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year!, month! - 1, day!)
}

/**
 * Форматирование не должно ронять экран. `Intl.DateTimeFormat.format()` на
 * невалидной дате бросает RangeError — а зовут его прямо из рендера карточки
 * в ленте. Одна битая строка в IndexedDB (недоехавшая запись, правка руками,
 * старый формат) из-за этого обрушивала патч всего списка: шапка на месте,
 * а ни карточек, ни заглушки «записей пока нет» — проверено, симптом ровно
 * такой. Лучше прочерк в одной карточке, чем пустой дневник.
 */
function safeFormat(value: Date, options: Intl.DateTimeFormatOptions): string {
  if (Number.isNaN(value.getTime())) return '—'
  return new Intl.DateTimeFormat('ru-RU', options).format(value)
}

export function formatDateHuman(date: string): string {
  return safeFormat(parseLocalDate(date), { day: 'numeric', month: 'long' })
}

/** «суббота, 29 авг.» — заголовок карточки в ленте. */
export function formatDateWithWeekday(date: string): string {
  return safeFormat(parseLocalDate(date), { weekday: 'long', day: 'numeric', month: 'short' })
}

/** Заглавная только первая буква: CSS `capitalize` задрал бы и «сент.» в «Сент.». */
export function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Время записи — из createdAt, не из даты дня. */
export function formatTime(isoTimestamp: string): string {
  return safeFormat(new Date(isoTimestamp), { hour: '2-digit', minute: '2-digit' })
}

export function isFutureDate(date: string): boolean {
  return date > todayLocalDate()
}

export interface Month {
  year: number
  /** 1–12, а не как в Date — чтобы не путаться при сборке строки даты. */
  month: number
}

export function currentMonth(): Month {
  const d = new Date()
  return { year: d.getFullYear(), month: d.getMonth() + 1 }
}

export function addMonths({ year, month }: Month, delta: number): Month {
  const zeroBased = month - 1 + delta
  return {
    year: year + Math.floor(zeroBased / 12),
    month: ((zeroBased % 12) + 12) % 12 + 1,
  }
}

export function formatMonthTitle({ year, month }: Month): string {
  const title = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(
    new Date(year, month - 1, 1),
  )
  // Заглавная только первая буква: CSS `capitalize` задрал бы и «г.» в «Г.»
  return title.charAt(0).toUpperCase() + title.slice(1)
}

export function toDateString({ year, month }: Month, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function daysInMonth({ year, month }: Month): number {
  return new Date(year, month, 0).getDate()
}

/** Сколько пустых клеток перед первым числом. Неделя начинается с понедельника. */
export function leadingBlanks({ year, month }: Month): number {
  const sunday0 = new Date(year, month - 1, 1).getDay()
  return (sunday0 + 6) % 7
}

export const WEEKDAY_LABELS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']

/** Последние n дней включая сегодня, по возрастанию. */
export function lastNDays(n: number): string[] {
  const out: string[] = []
  const d = new Date()
  d.setHours(12, 0, 0, 0) // полдень: переход на летнее время не сдвинет дату
  d.setDate(d.getDate() - (n - 1))
  for (let i = 0; i < n; i++) {
    out.push(toLocalDateString(d))
    d.setDate(d.getDate() + 1)
  }
  return out
}

/** «16.09» — подпись под столбиком графика. */
export function formatDayShort(date: string): string {
  const [, month, day] = date.split('-')
  return `${day}.${month}`
}
