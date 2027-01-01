<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import {
  addMonths,
  capitalizeFirst,
  currentMonth,
  daysInMonth,
  formatDateWithWeekday,
  formatMonthTitle,
  leadingBlanks,
  shiftDate,
  toDateString,
  todayLocalDate,
  WEEKDAY_LABELS,
} from '../lib/date'
import Sheet from './Sheet.vue'

/**
 * «За какой день?» Календарь свой, а не input[type=date]: на iPhone пустое
 * поле получает сегодняшнюю дату, едва его открыли, и шторка уводила на
 * сегодня, не дав выбрать.
 */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ pick: [date: string] }>()

// Обновляем при открытии: шторка смонтирована всё время, а свёрнутое
// приложение живёт сутками.
const today = ref(todayLocalDate())
const month = ref(currentMonth())
watch(open, (isOpen) => {
  if (!isOpen) return
  today.value = todayLocalDate()
  month.value = currentMonth()
})

const quickDays = computed(() => [
  { date: today.value, label: 'Сегодня' },
  { date: shiftDate(today.value, -1), label: 'Вчера' },
])
const days = computed(() =>
  Array.from({ length: daysInMonth(month.value) }, (_, i) => ({ day: i + 1, date: toDateString(month.value, i + 1) })),
)
const isLastMonth = computed(() => toDateString(month.value, 1).slice(0, 7) >= today.value.slice(0, 7))
</script>

<template>
  <Sheet v-model:open="open" title="За какой день?">
    <div class="card overflow-hidden shadow-none! divide-y divide-line">
      <button
        v-for="day in quickDays"
        :key="day.date"
        type="button"
        @click="emit('pick', day.date)"
        class="w-full px-4 py-3.5 flex items-center gap-3 text-left active:bg-muted focus-visible:bg-muted focus-visible:outline-none transition-colors"
      >
        <span class="flex-1 text-[15px] font-medium text-fg">{{ day.label }}</span>
        <span class="text-sm text-fg-subtle">{{ capitalizeFirst(formatDateWithWeekday(day.date)) }}</span>
        <ChevronRight :size="16" class="text-fg-faint" />
      </button>
    </div>

    <section class="card shadow-none! p-3 flex flex-col gap-1" aria-label="Другой день">
      <header class="flex items-center">
        <button
          type="button"
          aria-label="Предыдущий месяц"
          @click="month = addMonths(month, -1)"
          class="press w-10 h-10 rounded-full flex items-center justify-center text-fg-muted"
        >
          <ChevronLeft :size="20" />
        </button>
        <span class="flex-1 text-center text-[15px] font-semibold text-fg">{{ formatMonthTitle(month) }}</span>
        <button
          type="button"
          aria-label="Следующий месяц"
          :disabled="isLastMonth"
          @click="month = addMonths(month, 1)"
          class="press w-10 h-10 rounded-full flex items-center justify-center text-fg-muted disabled:opacity-30"
        >
          <ChevronRight :size="20" />
        </button>
      </header>
      <div class="grid grid-cols-7">
        <span v-for="label in WEEKDAY_LABELS" :key="label" aria-hidden="true" class="py-1 text-center text-[11px] text-fg-subtle">
          {{ label }}
        </span>
        <span v-for="i in leadingBlanks(month)" :key="`blank-${i}`" />
        <button
          v-for="{ day, date } in days"
          :key="date"
          type="button"
          :disabled="date > today"
          :aria-label="formatDateWithWeekday(date)"
          @click="emit('pick', date)"
          class="press h-10 rounded-full text-[15px] tabular-nums text-fg active:bg-muted disabled:text-fg-faint"
          :class="date === today ? 'font-bold ring-1 ring-inset ring-fg-faint' : ''"
        >
          {{ day }}
        </button>
      </div>
    </section>
  </Sheet>
</template>
