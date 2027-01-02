<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import { computed } from 'vue'
import { useNightCutoff } from '../lib/nightCutoff'
import { dayHours, formatHour } from '../lib/points'

/**
 * Час точки. Поверх подписи лежит прозрачный системный список: на iPhone это
 * привычный барабан, и свой выбор времени рисовать незачем. Шрифт списка
 * 16px — мельче iOS при фокусе увеличивает страницу.
 */
const props = defineProps<{ label: string; taken?: (number | null)[] }>()
const hour = defineModel<number | null>({ required: true })

const cutoff = useNightCutoff()
const hours = computed(() => dayHours(cutoff.value))

function onChange(event: Event) {
  const { value } = event.target as HTMLSelectElement
  hour.value = value === '' ? null : Number(value)
}
</script>

<template>
  <span class="relative inline-flex items-center gap-1 tabular-nums">
    {{ hour === null ? 'указать час' : formatHour(hour) }}
    <ChevronDown :size="13" :stroke-width="2.4" class="opacity-60" />
    <select
      :aria-label="label"
      :value="hour ?? ''"
      @change="onChange"
      class="absolute -inset-2 w-[calc(100%+1rem)] h-[calc(100%+1rem)] opacity-0 appearance-none text-base cursor-pointer"
    >
      <option v-if="hour === null" value="">без часа</option>
      <option v-for="h in hours" :key="h" :value="h" :disabled="h !== hour && props.taken?.includes(h)">
        {{ formatHour(h) }}{{ h < cutoff ? ', после полуночи' : '' }}
      </option>
    </select>
  </span>
</template>
