import { computed, type WritableComputedRef } from 'vue'
import { db } from './db'
import { useLiveQuery } from './useLiveQuery'

const KEY = 'nightCutoffHour'
export const NIGHT_CUTOFF_DEFAULT = 3
export const NIGHT_CUTOFF_MAX = 6

/**
 * До какого часа ночи «+» в шапке записывает за вчера; 0 — всегда за сегодня.
 * Настройка устройства: лежит в settings и не синхронизируется.
 */
export function useNightCutoff(): WritableComputedRef<number> {
  const row = useLiveQuery(() => db.settings.get(KEY), undefined)
  return computed({
    get: () => {
      const hour = Number(row.value?.value ?? NIGHT_CUTOFF_DEFAULT)
      return Number.isInteger(hour) && hour >= 0 && hour <= NIGHT_CUTOFF_MAX ? hour : NIGHT_CUTOFF_DEFAULT
    },
    set: (hour) => void db.settings.put({ key: KEY, value: String(hour) }),
  })
}
