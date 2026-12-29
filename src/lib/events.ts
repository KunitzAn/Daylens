import type { DayEvent, Entry, EventKind, Tag, TagEffect } from './db'
import { moodColor } from './moodColors'

export const EVENT_KINDS: Record<EventKind, { button: string; title: string; color: string }> = {
  good: { button: 'Приятное', title: 'Приятное событие', color: moodColor(6) },
  bad: { button: 'Неприятное', title: 'Неприятное событие', color: moodColor(2) },
}

/** Пояснение, а без него — «Неприятное событие». */
export function eventLabel(event: DayEvent): string {
  return event.note.trim() || EVENT_KINDS[event.kind].title
}

/**
 * Куда событие скорее сдвинуло шкалу — первый тап в шторке. «Плохие» шкалы
 * приятное снижает, неприятное повышает; у сна, продуктивности и подъёма
 * наоборот. Только подсказка: второй тап меняет направление.
 */
export function likelyDirection(kind: EventKind, target: Tag): 'down' | 'up' {
  const scale = target.scale
  const goodRaises = scale?.polarity !== 'high_is_bad' || scale.key === 'elevation'
  return goodRaises === (kind === 'good') ? 'up' : 'down'
}

/**
 * События дня; связи — только с отметками, которые в этом дне стоят. Сняла
 * «Плакала» в сетке — событие на неё больше не ссылается.
 */
export function eventsOf(day: Pick<Entry, 'events' | 'tagIds'>): DayEvent[] {
  return (day.events ?? []).map((e) => ({ ...e, tagIds: e.tagIds.filter((id) => day.tagIds.includes(id)) }))
}

/** Обычный объект без реактивных обёрток: IndexedDB не клонирует Proxy. */
export function plainEvent(event: DayEvent): DayEvent {
  return {
    id: event.id,
    kind: event.kind,
    note: event.note.trim(),
    effects: event.effects.map((e): TagEffect => ({ scaleId: e.scaleId, lag: e.lag, direction: e.direction ?? 'down' })),
    tagIds: [...event.tagIds],
  }
}
