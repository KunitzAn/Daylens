import { ref, watch, type Ref } from 'vue'
import type { StreakItem } from './useStreaks'

// Последний увиденный счёт каждого стрика, пока приложение открыто. Живёт вне
// компонентов: день отмечают в форме, а стрик виден уже на другом экране.
const seen = new Map<string, number>()

/** Сейчас взята цель или побит прежний рекорд. Каждый следующий день рекордной серии — уже не событие. */
function isMilestone(item: StreakItem, before: number): boolean {
  const { current, goal, runs } = item.result
  const record = Math.max(0, ...runs.filter((r) => !r.ongoing).map((r) => r.length))
  const passed = (mark: number) => before < mark && current >= mark
  return (goal !== null && passed(goal)) || (record > 0 && passed(record + 1))
}

/** Счётчик вспышек для :key: 0 — праздновать нечего. */
export function useMilestone(item: () => StreakItem): Ref<number> {
  const bursts = ref(0)
  watch(
    () => item().result.current,
    (current) => {
      const { id } = item().streak
      const before = seen.get(id)
      seen.set(id, current)
      if (before !== undefined && isMilestone(item(), before)) bursts.value++
    },
    { immediate: true },
  )
  return bursts
}
