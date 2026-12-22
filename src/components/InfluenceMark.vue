<script setup lang="ts">
import { ArrowDown, ArrowUp } from '@lucide/vue'

/**
 * Пометка «здесь шкалу сдвинул препарат» — стрелка в сторону сдвига, в
 * цвет раздела препарата. Насколько — не показываем: пользователь силу не
 * отмечает (привыкание меняет её со временем), только направление.
 */
withDefaults(defineProps<{ direction: 'down' | 'up'; color: string; size?: number; label?: string }>(), {
  size: 11,
  label: undefined,
})
</script>

<template>
  <component
    :is="direction === 'up' ? ArrowUp : ArrowDown"
    :size="size"
    :stroke-width="3.2"
    :style="{ color }"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
    class="shrink-0"
  />
</template>
