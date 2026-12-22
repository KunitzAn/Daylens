<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed, ref } from 'vue'
import { capitalizeFirst, formatDateWithWeekday, isFutureDate, shiftDate, todayLocalDate } from '../lib/date'
import Sheet from './Sheet.vue'

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ pick: [date: string] }>()

const today = todayLocalDate()
const yesterday = computed(() => shiftDate(today, -1))
const chosen = ref('')

const quickDays = computed(() => [
  { date: today, label: 'Сегодня' },
  { date: yesterday.value, label: 'Вчера' },
])

function pickChosen() {
  // Будущие дни не заполняем. У input[type=date] есть max, но он не
  // обязателен к исполнению — на некоторых платформах дату можно ввести и с
  // клавиатуры, так что проверяем сами.
  if (!chosen.value || isFutureDate(chosen.value)) return
  emit('pick', chosen.value)
  chosen.value = ''
}
</script>

<template>
  <Sheet v-model:open="open" title="За какой день?">
    <div class="card overflow-hidden shadow-none! divide-y divide-line">
      <button
        v-for="day in quickDays"
        :key="day.date"
        type="button"
        @click="emit('pick', day.date)"
        class="w-full px-4 py-3.5 flex items-center gap-3 text-left active:bg-muted transition-colors"
      >
        <span class="flex-1 text-[15px] font-medium text-fg">{{ day.label }}</span>
        <span class="text-sm text-fg-subtle">{{ capitalizeFirst(formatDateWithWeekday(day.date)) }}</span>
        <ChevronRight :size="16" class="text-fg-faint" />
      </button>

      <label class="w-full px-4 py-3 flex items-center justify-between gap-3">
        <span class="text-[15px] font-medium text-fg">Другой день</span>
        <input
          v-model="chosen"
          type="date"
          :max="today"
          @change="pickChosen"
          class="text-sm text-fg-muted bg-transparent outline-none"
        />
      </label>
    </div>
  </Sheet>
</template>
