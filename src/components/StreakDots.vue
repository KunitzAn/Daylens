<script setup lang="ts">
import { Plus, X } from '@lucide/vue'
import { computed } from 'vue'
import { formatDateWithWeekday, shiftDate, WEEKDAY_LABELS } from '../lib/date'
import type { Entry } from '../lib/db'
import { streakDay, weekDates, type StreakDay, type StreakResult, type StreakRule } from '../lib/streaks'

/**
 * Неделя стрика — семь кружков. У ежедневного стрика дни одной серии
 * соединены полосой: цепочка видна буквально. Пустой день у «не делать» в
 * серию входит (полоса идёт сквозь него), но сам не закрашен.
 */
const props = withDefaults(
  defineProps<{
    rule: StreakRule
    result: StreakResult
    entryByDate: Map<string, Entry>
    monday: string
    today: string
    color: string
    size?: number
    labels?: boolean
    /** Плюс в сегодняшнем кружке: тап сразу ставит отметку. */
    quick?: boolean
    /** Ряд лежит на цветной полосе засчитанных недель — серое на ней тонет. */
    onTint?: boolean
    /** Кнопками становятся все прошедшие дни, а не только сегодня. */
    allDays?: boolean
  }>(),
  { size: 28 },
)
const emit = defineEmits<{ pick: [date: string] }>()

const inSameRun = (a: string, b: string) => props.result.runs.some((r) => r.start <= a && b <= r.end)

interface Dot {
  date: string
  label: string
  state: StreakDay
  linkLeft: boolean
  linkRight: boolean
  clickable: boolean
}

const dots = computed<Dot[]>(() =>
  weekDates(props.monday).map((date, i) => {
    const chain = props.rule.per === 'day'
    return {
      date,
      label: WEEKDAY_LABELS[i]!,
      state: streakDay(props.rule, props.result.start, props.entryByDate, date, props.today),
      linkLeft: chain && inSameRun(shiftDate(date, -1), date),
      linkRight: chain && inSameRun(date, shiftDate(date, 1)),
      clickable: date === props.today || (!!props.allDays && date < props.today),
    }
  }),
)

const STATE_LABELS: Record<StreakDay, string> = {
  hit: 'засчитан',
  mark: 'была отметка',
  miss: 'без отметки',
  unknown: 'нет записи',
  today: 'ещё не отмечен',
  future: '',
  before: 'до начала стрика',
}
</script>

<template>
  <div class="flex">
    <div v-for="dot in dots" :key="dot.date" class="flex-1 min-w-0 flex flex-col items-center gap-[5px]">
      <span
        v-if="labels"
        class="text-[11px] leading-[14px]"
        :class="dot.date === today ? 'text-fg font-semibold' : 'text-fg-subtle'"
      >
        {{ dot.label }}
      </span>
      <component
        :is="dot.clickable ? 'button' : 'div'"
        :type="dot.clickable ? 'button' : undefined"
        :aria-label="`${formatDateWithWeekday(dot.date)}${STATE_LABELS[dot.state] ? ', ' + STATE_LABELS[dot.state] : ''}`"
        :role="dot.clickable ? undefined : 'img'"
        @click="dot.clickable && (($event as Event).stopPropagation(), emit('pick', dot.date))"
        class="dot relative w-full flex justify-center"
      >
        <span v-if="dot.linkLeft" class="link left-0" :style="{ '--c': color }" />
        <span v-if="dot.linkRight" class="link right-0" :style="{ '--c': color }" />

        <span
          class="relative rounded-full flex items-center justify-center transition-[background-color,scale] duration-200"
          :style="{
            width: `${size}px`,
            height: `${size}px`,
            backgroundColor: dot.state === 'hit' ? color : undefined,
            borderColor: dot.state === 'mark' && rule.per === 'week' ? color : undefined,
          }"
          :class="{
            'bg-surface': (dot.state === 'miss' && onTint) || dot.state === 'today' || dot.state === 'unknown',
            'bg-muted': (dot.state === 'miss' && !onTint) || (dot.state === 'mark' && rule.per === 'day'),
            'border-2 border-ink': dot.state === 'today',
            'border-[1.5px] border-dashed border-fg-faint': dot.state === 'unknown',
            'border-2 bg-surface': dot.state === 'mark' && rule.per === 'week',
          }"
        >
          <Plus v-if="dot.state === 'today' && quick" :size="Math.round(size / 2)" :stroke-width="2.6" class="text-fg" />
          <template v-else-if="dot.state === 'mark'">
            <span v-if="rule.per === 'week'" class="w-2 h-2 rounded-full" :style="{ backgroundColor: color }" />
            <X v-else :size="Math.round(size / 2)" :stroke-width="2.4" class="text-fg-muted" />
          </template>
          <span v-else-if="dot.state === 'future' || dot.state === 'before'" class="w-[5px] h-[5px] rounded-full bg-fg-faint" />
        </span>
      </component>
    </div>
  </div>
</template>

<style scoped>
.link {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 50%;
  background: color-mix(in oklab, var(--c) 28%, var(--surface));
}
/* Кружок 22–28px — мало для пальца: область касания выше самого кружка. */
button.dot::after {
  content: '';
  position: absolute;
  inset: -8px 0;
}
button.dot:active > span:last-of-type {
  scale: 0.92;
}
</style>
