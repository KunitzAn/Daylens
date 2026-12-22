<script setup lang="ts" generic="T extends string | number">
import { computed } from 'vue'

/**
 * Сегментный переключатель с ползунком, который переезжает к выбранному
 * варианту. Ползунок — один элемент, сдвигаемый transform-ом на свою же
 * ширину: все сегменты одинаковой ширины, поэтому позиция считается от
 * индекса, без замеров DOM. Пружинистая кривая даёт лёгкий перелёт.
 */
const props = defineProps<{ options: { value: T; label: string }[]; size?: 'sm' | 'md' }>()
const model = defineModel<T>({ required: true })

const index = computed(() => Math.max(0, props.options.findIndex((o) => o.value === model.value)))
</script>

<template>
  <div
    role="radiogroup"
    class="relative grid rounded-control bg-muted p-1"
    :style="{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }"
  >
    <span
      aria-hidden="true"
      class="absolute top-1 bottom-1 left-1 rounded-[9px] bg-thumb shadow-control transition-transform duration-300 ease-[cubic-bezier(.3,1.25,.5,1)]"
      :style="{
        width: `calc((100% - 8px) / ${options.length})`,
        transform: `translateX(${index * 100}%)`,
      }"
    />
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      role="radio"
      :aria-checked="option.value === model"
      @click="model = option.value"
      class="relative z-10 rounded-[9px] transition-colors truncate"
      :class="[
        size === 'sm' ? 'py-1.5 text-xs' : 'py-2 text-sm',
        option.value === model ? 'text-fg font-semibold' : 'text-fg-subtle font-medium',
      ]"
    >
      {{ option.label }}
    </button>
  </div>
</template>
