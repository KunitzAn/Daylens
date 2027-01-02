import { db, entryForEdit, isEmptyEntry, type Entry, type ScalePoint } from './db'

/** Часы по порядку дня: до ночной границы (см. nightCutoff) — ещё конец этого дня, а не начало. */
export function dayHours(cutoff: number): number[] {
  return Array.from({ length: 24 }, (_, i) => (i + cutoff) % 24)
}

/** «9:00». Минут не храним: для дневника хватает часа. */
export function formatHour(hour: number | null): string {
  return hour === null ? 'за день' : `${hour}:00`
}

/** По порядку дня; точка без часа — первой. */
function sortPoints(points: ScalePoint[], cutoff: number): ScalePoint[] {
  const order = (p: ScalePoint) => (p.hour === null ? -1 : (p.hour - cutoff + 24) % 24)
  return [...points].sort((a, b) => order(a) - order(b))
}

/** Поставить, поменять или (null) убрать точку часа. На один час — одна точка. */
export function withPoint(
  points: ScalePoint[],
  hour: number | null,
  value: number | null,
  cutoff: number,
): ScalePoint[] {
  const rest = points.filter((p) => p.hour !== hour).map((p) => ({ hour: p.hour, value: p.value }))
  return value === null ? rest : sortPoints([...rest, { hour, value }], cutoff)
}

/** Среднее точек — оно же значение шкалы за день. До сотых, чтобы пережить real в базе. */
export function pointsAverage(points: ScalePoint[]): number | null {
  if (points.length === 0) return null
  return Math.round((points.reduce((sum, p) => sum + p.value, 0) / points.length) * 100) / 100
}

/**
 * Точки шкалы за день. Одно число без точек (старая запись) — точка без часа.
 *
 * Клиент старой версии меняет только среднее в tagValues, а точки оставляет
 * прежними. Разошлись — верим числу: его поставили позже.
 */
export function pointsOf(entry: Pick<Entry, 'tagValues' | 'tagPoints'> | undefined, tagId: string): ScalePoint[] {
  const value = entry?.tagValues?.[tagId]
  if (typeof value !== 'number') return []
  const points = entry?.tagPoints?.[tagId] ?? []
  const average = pointsAverage(points)
  return average !== null && Math.abs(average - value) < 0.02 ? points : [{ hour: null, value }]
}

/** Размах за день; null — точка одна или все одинаковые, и размаха нет. */
export function pointsRange(points: ScalePoint[]): { min: number; max: number } | null {
  const values = points.map((p) => p.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  return points.length > 1 && max > min ? { min, max } : null
}

/** «Как сейчас»: точки одного часа сразу по нескольким шкалам. null убирает точку. */
export async function savePointsAt(
  date: string,
  hour: number,
  values: Record<string, number | null>,
  cutoff: number,
): Promise<void> {
  const now = new Date().toISOString()
  await db.transaction('rw', db.entries, async () => {
    const entry = await entryForEdit(date, now)
    const tagIds = new Set(entry.tagIds)
    const tagValues = { ...(entry.tagValues ?? {}) }
    const tagPoints = { ...(entry.tagPoints ?? {}) }
    for (const [id, value] of Object.entries(values)) {
      const points = withPoint(pointsOf(entry, id), hour, value, cutoff)
      const average = pointsAverage(points)
      if (average === null) {
        tagIds.delete(id)
        delete tagValues[id]
        delete tagPoints[id]
      } else {
        tagIds.add(id)
        tagValues[id] = average
        tagPoints[id] = points
      }
    }
    const next: Entry = { ...entry, tagIds: [...tagIds], tagValues, tagPoints, updatedAt: now, dirty: true }
    await db.entries.put({ ...next, deletedAt: isEmptyEntry(next) ? now : null })
  })
}
