export interface MoodLevel {
  value: number
  emoji: string
  label: string
}

// 1 — худший день, 7 — лучший. Набор эмодзи один на всё приложение: свои
// наборы и картинки убрали в v2. Цвета — в moodColors.ts.
export const MOOD_LEVELS: MoodLevel[] = [
  { value: 1, emoji: '😭', label: 'Ужасно' },
  { value: 2, emoji: '😢', label: 'Плохо' },
  { value: 3, emoji: '🙁', label: 'Так себе' },
  { value: 4, emoji: '😐', label: 'Нормально' },
  { value: 5, emoji: '🙂', label: 'Хорошо' },
  { value: 6, emoji: '😄', label: 'Отлично' },
  { value: 7, emoji: '🤩', label: 'Прекрасно' },
]

export function moodLevel(value: number): MoodLevel | undefined {
  return MOOD_LEVELS.find((level) => level.value === value)
}

export function moodEmoji(value: number): string {
  return moodLevel(value)?.emoji ?? '🙂'
}
