import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm'
import {
  categories,
  entries,
  entryTags,
  streaks,
  tags,
  type WireDayEvent,
  type WireDayTime,
  type WireScalePoint,
  type WireTagEffect,
  type WireTagScale,
} from '../../db/schema'
import type { AuthedData } from '../_lib/context'
import { getDb, type Db } from '../_lib/db'
import type { Env } from '../_lib/env'
import { error, json, readJson, sameOrigin } from '../_lib/http'

interface WireCategory {
  id: string
  name: string
  color: string
  sortOrder: number
  archivedAt: string | null
  updatedAt: string
  /** Нет у клиентов до появления событий — тогда лежащее не трогаем. */
  showInEvents?: boolean
}

interface WireTag {
  id: string
  categoryId: string
  name: string
  icon: string
  sortOrder: number
  archivedAt: string | null
  updatedAt: string
  /**
   * v2. Клиенты до v2 поля не шлют вовсе — и это не «шкалы нет»: если на
   * этом основании затирать шкалу null-ом, старая вкладка, ещё не
   * обновившаяся до v2, молча снимала бы шкалы при каждой правке отметки.
   */
  scale?: WireTagScale | null
  /** v2.1, то же правило: поля нет у клиентов до v2.1 — не трогаем лежащее. */
  effects?: WireTagEffect[] | null
  /** Всегда за предыдущий день; то же правило. */
  prevDay?: boolean
}

interface WireEntry {
  id: string
  date: string
  /** null — запись без оценки настроения. */
  mood: number | null
  note: string
  tagIds: string[]
  /** v2, tagId → значение шкалы. Нет у клиентов до v2 — см. upsertEntry. */
  tagValues?: Record<string, number>
  /** tagId → время приёма. Нет у клиентов до его появления — то же правило. */
  tagTimes?: Record<string, WireDayTime[]>
  /** События дня. Нет у клиентов до их появления — то же правило. */
  events?: WireDayEvent[]
  /** tagId → точки шкалы за день. Нет у клиентов до их появления — то же правило. */
  tagPoints?: Record<string, WireScalePoint[]>
  /** «День заполнен». Нет поля — то же правило; null — кнопку не трогали. */
  filled?: boolean | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

interface WireStreak {
  id: string
  name: string
  tagIds: string[]
  mode: 'do' | 'avoid'
  per: 'day' | 'week'
  targets: { from: string; times: number }[]
  /** Нет у клиентов до появления целей — тогда лежащее не трогаем. */
  goals?: { from: string; length: number | null }[]
  since: string
  sortOrder: number
  archivedAt: string | null
  updatedAt: string
}

// GET /api/sync?since=<ISO8601> — отдаёт всё изменённое после `since`
// (пустой/отсутствующий since — первая синхронизация, отдаём всё).
export const onRequestGet: PagesFunction<Env, string, AuthedData> = async (ctx) => {
  const db = getDb(ctx.env)
  const userId = ctx.data.userId
  const since = new URL(ctx.request.url).searchParams.get('since')
  const sinceDate = since ? new Date(since) : null

  const categoryRows = await db
    .select()
    .from(categories)
    .where(
      sinceDate
        ? and(eq(categories.userId, userId), gt(categories.updatedAt, sinceDate))
        : eq(categories.userId, userId),
    )

  const tagRows = await db
    .select()
    .from(tags)
    .where(sinceDate ? and(eq(tags.userId, userId), gt(tags.updatedAt, sinceDate)) : eq(tags.userId, userId))

  const entryRows = await db
    .select()
    .from(entries)
    .where(
      sinceDate ? and(eq(entries.userId, userId), gt(entries.updatedAt, sinceDate)) : eq(entries.userId, userId),
    )

  // Стрики — всегда целиком, без since: их единицы, а updatedAt ставит
  // клиент, и стрик, заведённый офлайн до последнего синка другого
  // устройства, по курсору туда не попал бы никогда.
  const streakRows = await db.select().from(streaks).where(eq(streaks.userId, userId))

  const entryIds = entryRows.map((e) => e.id)
  const entryTagRows = entryIds.length
    ? await db.select().from(entryTags).where(inArray(entryTags.entryId, entryIds))
    : []
  const tagIdsByEntry = new Map<string, string[]>()
  const tagValuesByEntry = new Map<string, Record<string, number>>()
  const tagTimesByEntry = new Map<string, Record<string, WireDayTime[]>>()
  const tagPointsByEntry = new Map<string, Record<string, WireScalePoint[]>>()
  for (const row of entryTagRows) {
    const list = tagIdsByEntry.get(row.entryId) ?? []
    list.push(row.tagId)
    tagIdsByEntry.set(row.entryId, list)
    if (row.value !== null) {
      const values = tagValuesByEntry.get(row.entryId) ?? {}
      values[row.tagId] = row.value
      tagValuesByEntry.set(row.entryId, values)
    }
    if (row.times?.length) {
      const times = tagTimesByEntry.get(row.entryId) ?? {}
      times[row.tagId] = row.times
      tagTimesByEntry.set(row.entryId, times)
    }
    if (row.points?.length) {
      const points = tagPointsByEntry.get(row.entryId) ?? {}
      points[row.tagId] = row.points
      tagPointsByEntry.set(row.entryId, points)
    }
  }

  return json({
    serverTime: new Date().toISOString(),
    categories: categoryRows.map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color,
      sortOrder: c.sortOrder,
      archivedAt: c.archivedAt?.toISOString() ?? null,
      updatedAt: c.updatedAt.toISOString(),
      showInEvents: c.showInEvents,
    })),
    tags: tagRows.map((t) => ({
      id: t.id,
      categoryId: t.categoryId,
      name: t.name,
      icon: t.icon,
      sortOrder: t.sortOrder,
      archivedAt: t.archivedAt?.toISOString() ?? null,
      updatedAt: t.updatedAt.toISOString(),
      scale: t.scale ?? null,
      effects: t.effects ?? null,
      prevDay: t.prevDay,
    })),
    entries: entryRows.map((e) => ({
      id: e.id,
      date: e.date,
      mood: e.mood,
      note: e.note,
      tagIds: tagIdsByEntry.get(e.id) ?? [],
      tagValues: tagValuesByEntry.get(e.id) ?? {},
      tagTimes: tagTimesByEntry.get(e.id) ?? {},
      tagPoints: tagPointsByEntry.get(e.id) ?? {},
      events: e.events ?? [],
      filled: e.filled,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
      deletedAt: e.deletedAt?.toISOString() ?? null,
    })),
    streaks: streakRows.map((s) => ({
      id: s.id,
      name: s.name,
      tagIds: s.tagIds,
      mode: s.mode,
      per: s.per,
      targets: s.targets,
      goals: s.goals ?? [],
      since: s.since,
      sortOrder: s.sortOrder,
      archivedAt: s.archivedAt?.toISOString() ?? null,
      updatedAt: s.updatedAt.toISOString(),
    })),
  })
}

// POST /api/sync — принимает всё, что клиент пометил dirty, и апсертит.
// Last-write-wins по updatedAt (осознанное решение, см. README).
export const onRequestPost: PagesFunction<Env, string, AuthedData> = async (ctx) => {
  if (!sameOrigin(ctx.request, ctx.env.APP_URL)) return error(403, 'forbidden')

  const db = getDb(ctx.env)
  const userId = ctx.data.userId
  const body = await readJson<{
    categories?: WireCategory[]
    tags?: WireTag[]
    entries?: WireEntry[]
    streaks?: WireStreak[]
  }>(ctx.request)
  if (!body) return error(400, 'invalid_body')

  const acceptedCategories = await upsertCategories(db, userId, body.categories ?? [])
  const acceptedTags = await upsertTags(db, userId, body.tags ?? [])

  const acceptedStreaks = await upsertStreaks(db, userId, body.streaks ?? [])

  const acceptedEntries: string[] = []
  for (const e of body.entries ?? []) {
    if (await upsertEntry(db, userId, e)) acceptedEntries.push(e.id)
  }

  return json({
    serverTime: new Date().toISOString(),
    accepted: { categories: acceptedCategories, tags: acceptedTags, entries: acceptedEntries, streaks: acceptedStreaks },
  })
}

/**
 * Раньше апсертили по одной строке — select, потом insert/update, на
 * категорию или тег. У Neon HTTP-драйвера это две сети на строку, а
 * Cloudflare Workers режет запрос на 50-м сабзапросе: 11 разделов + 42 тега
 * (совсем не экстремальный объём для полугода дневника) уже перешагивали
 * порог, и `POST /api/sync` падал с "Worker threw exception" ПОСЛЕ того,
 * как разделы успевали записаться, но до того, как доходило до тегов и тем
 * более до entries — новые записи с телефона поэтому не доезжали вовсе,
 * не только новые действия. Разбирались по факту жалобы, воспроизвели
 * ровно на границе 50/51 строки.
 *
 * Чинится массовым upsert: один INSERT ... ON CONFLICT ... RETURNING на всю
 * пачку сразу — один сабзапрос вместо 2×N. `excluded.<col>` — это
 * предложенная (INSERT-нутая) версия строки, стандартный способ Postgres
 * сослаться на неё внутри ON CONFLICT DO UPDATE. `setWhere` воспроизводит
 * прежнюю логику поштучно: чужую строку (по user_id) не трогаем, более
 * старую (по updatedAt) не трогаем — если апдейт не применился, строка не
 * попадёт в RETURNING, и она не попадёт в `accepted`.
 */
async function upsertCategories(db: Db, userId: number, rows: WireCategory[]): Promise<string[]> {
  if (rows.length === 0) return []
  // Пачку шлёт один клиент: поле либо есть у всех разделов, либо ни у одного.
  const writeShowInEvents = rows.every((c) => c.showInEvents !== undefined)
  const accepted = await db
    .insert(categories)
    .values(
      rows.map((c) => ({
        id: c.id,
        userId,
        name: c.name,
        color: c.color,
        sortOrder: c.sortOrder,
        archivedAt: c.archivedAt ? new Date(c.archivedAt) : null,
        updatedAt: new Date(c.updatedAt),
        showInEvents: c.showInEvents ?? true,
      })),
    )
    .onConflictDoUpdate({
      target: categories.id,
      set: {
        name: sql`excluded.name`,
        color: sql`excluded.color`,
        sortOrder: sql`excluded.sort_order`,
        archivedAt: sql`excluded.archived_at`,
        updatedAt: sql`excluded.updated_at`,
        ...(writeShowInEvents ? { showInEvents: sql`excluded.show_in_events` } : {}),
      },
      setWhere: sql`${categories.userId} = ${userId} and excluded.updated_at > ${categories.updatedAt}`,
    })
    .returning({ id: categories.id })
  return accepted.map((r) => r.id)
}

async function upsertTags(db: Db, userId: number, rows: WireTag[]): Promise<string[]> {
  if (rows.length === 0) return []
  // Необязательные поля (scale — с v2, effects — с v2.1) пишем, только если
  // клиент их прислал: у клиента старее поля нет вовсе, и это не «пусто», а
  // «не знаю» — затирать null-ом то, что выставило обновлённое устройство,
  // нельзя. Строки группируем по набору присланных полей; каждая группа —
  // один запрос, как и раньше (лимит сабзапросов Workers, см. ниже).
  const groups = new Map<string, WireTag[]>()
  for (const t of rows) {
    const key = `${'scale' in t}|${'effects' in t}|${'prevDay' in t}`
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  const accepted: string[] = []
  for (const group of groups.values()) {
    const sample = group[0]!
    accepted.push(...(await upsertTagBatch(db, userId, group, 'scale' in sample, 'effects' in sample, 'prevDay' in sample)))
  }
  return accepted
}

async function upsertTagBatch(
  db: Db,
  userId: number,
  rows: WireTag[],
  writeScale: boolean,
  writeEffects: boolean,
  writePrevDay: boolean,
): Promise<string[]> {
  const accepted = await db
    .insert(tags)
    .values(
      rows.map((t) => ({
        id: t.id,
        userId,
        categoryId: t.categoryId,
        name: t.name,
        icon: t.icon,
        sortOrder: t.sortOrder,
        archivedAt: t.archivedAt ? new Date(t.archivedAt) : null,
        updatedAt: new Date(t.updatedAt),
        scale: writeScale ? (t.scale ?? null) : null,
        effects: writeEffects ? (t.effects ?? null) : null,
        prevDay: t.prevDay ?? false,
      })),
    )
    .onConflictDoUpdate({
      target: tags.id,
      set: {
        categoryId: sql`excluded.category_id`,
        name: sql`excluded.name`,
        icon: sql`excluded.icon`,
        sortOrder: sql`excluded.sort_order`,
        archivedAt: sql`excluded.archived_at`,
        updatedAt: sql`excluded.updated_at`,
        ...(writeScale ? { scale: sql`excluded.scale` } : {}),
        ...(writeEffects ? { effects: sql`excluded.effects` } : {}),
        ...(writePrevDay ? { prevDay: sql`excluded.prev_day` } : {}),
      },
      setWhere: sql`${tags.userId} = ${userId} and excluded.updated_at > ${tags.updatedAt}`,
    })
    .returning({ id: tags.id })
  return accepted.map((r) => r.id)
}

/** Одним запросом на всю пачку и с той же защитой, что у разделов, — см. upsertCategories. */
async function upsertStreaks(db: Db, userId: number, rows: WireStreak[]): Promise<string[]> {
  if (rows.length === 0) return []
  const writeGoals = rows.every((s) => s.goals !== undefined)
  const accepted = await db
    .insert(streaks)
    .values(
      rows.map((s) => ({
        id: s.id,
        userId,
        name: s.name,
        tagIds: s.tagIds,
        mode: s.mode,
        per: s.per,
        targets: s.targets,
        goals: s.goals ?? null,
        since: s.since,
        sortOrder: s.sortOrder,
        archivedAt: s.archivedAt ? new Date(s.archivedAt) : null,
        updatedAt: new Date(s.updatedAt),
      })),
    )
    .onConflictDoUpdate({
      target: streaks.id,
      set: {
        name: sql`excluded.name`,
        tagIds: sql`excluded.tag_ids`,
        mode: sql`excluded.mode`,
        per: sql`excluded.per`,
        targets: sql`excluded.targets`,
        ...(writeGoals ? { goals: sql`excluded.goals` } : {}),
        since: sql`excluded.since`,
        sortOrder: sql`excluded.sort_order`,
        archivedAt: sql`excluded.archived_at`,
        updatedAt: sql`excluded.updated_at`,
      },
      setWhere: sql`${streaks.userId} = ${userId} and excluded.updated_at > ${streaks.updatedAt}`,
    })
    .returning({ id: streaks.id })
  return accepted.map((r) => r.id)
}

async function upsertEntry(db: Db, userId: number, e: WireEntry): Promise<boolean> {
  const [existing] = await db.select().from(entries).where(eq(entries.id, e.id)).limit(1)
  const updatedAt = new Date(e.updatedAt)

  if (existing) {
    if (existing.userId !== userId) return false
    if (updatedAt <= existing.updatedAt) return false
    await db
      .update(entries)
      .set({
        date: e.date,
        mood: e.mood,
        note: e.note,
        ...(e.events ? { events: e.events } : {}),
        ...(e.filled !== undefined ? { filled: e.filled } : {}),
        updatedAt,
        deletedAt: e.deletedAt ? new Date(e.deletedAt) : null,
      })
      .where(eq(entries.id, e.id))
  } else {
    // День уже может быть занят строкой с другим id — тот же день, заведённый
    // на двух устройствах независимо. На (user_id, date) висит частичный
    // уникальный индекс, и голый insert свалил бы весь POST в 500. Разводим
    // тем же last-write-wins: проигравшую строку гасим мягко, чтобы удаление
    // доехало до устройства, которое её создало, и дубль там тоже исчез.
    if (!e.deletedAt) {
      const [occupant] = await db
        .select()
        .from(entries)
        .where(and(eq(entries.userId, userId), eq(entries.date, e.date), isNull(entries.deletedAt)))
        .limit(1)

      if (occupant) {
        if (occupant.updatedAt >= updatedAt) return false
        await db
          .update(entries)
          .set({ deletedAt: updatedAt, updatedAt })
          .where(eq(entries.id, occupant.id))
      }
    }

    await db.insert(entries).values({
      id: e.id,
      userId,
      date: e.date,
      mood: e.mood,
      note: e.note,
      events: e.events ?? null,
      filled: e.filled ?? null,
      createdAt: new Date(e.createdAt),
      updatedAt,
      deletedAt: e.deletedAt ? new Date(e.deletedAt) : null,
    })
  }

  // Значения шкал, их точки и время приёма. Старый клиент этих полей не шлёт вовсе —
  // тогда берём то, что уже лежит у этой записи, иначе его правка заметки
  // стёрла бы выставленное с обновлённого устройства.
  const kept =
    e.tagValues && e.tagTimes && e.tagPoints ? [] : await db.select().from(entryTags).where(eq(entryTags.entryId, e.id))
  const values: Record<string, number | null> =
    e.tagValues ?? Object.fromEntries(kept.map((r) => [r.tagId, r.value]))
  const times: Record<string, WireDayTime[] | null> =
    e.tagTimes ?? Object.fromEntries(kept.map((r) => [r.tagId, r.times]))
  const points: Record<string, WireScalePoint[] | null> =
    e.tagPoints ?? Object.fromEntries(kept.map((r) => [r.tagId, r.points]))

  // Полная замена связей тега — проще и надёжнее частичного diff,
  // клиент всегда шлёт полный актуальный набор tagIds.
  await db.delete(entryTags).where(eq(entryTags.entryId, e.id))
  if (e.tagIds.length > 0) {
    await db.insert(entryTags).values(
      e.tagIds.map((tagId) => {
        const value = values[tagId]
        return {
          entryId: e.id,
          tagId,
          value: typeof value === 'number' && Number.isFinite(value) ? value : null,
          times: times[tagId]?.length ? times[tagId] : null,
          points: points[tagId]?.length ? points[tagId] : null,
        }
      }),
    )
  }

  return true
}
