<script setup lang="ts">
import { computed } from 'vue'
import { moodLevel } from '../lib/mood'
import { moodTint } from '../lib/moodColors'

/**
 * Эмодзи настроения на мягкой подложке в его цвет. Подложка — подмес, а не
 * сплошная заливка: в спокойном дизайне цвет настроения не должен кричать,
 * он подсказывает. Форма одна везде — лента, статистика, шторки.
 */
const props = defineProps<{ level: number; size?: number }>()
const px = computed(() => props.size ?? 44)
const label = computed(() => moodLevel(props.level)?.label ?? '')
</script>

<template>
  <span
    role="img"
    :aria-label="label"
    class="inline-flex items-center justify-center shrink-0 leading-none"
    :style="{
      width: `${px}px`,
      height: `${px}px`,
      borderRadius: `${Math.round(px * 0.32)}px`,
      backgroundColor: moodTint(level),
      fontSize: `${Math.round(px * 0.52)}px`,
    }"
  >
    {{ moodLevel(level)?.emoji }}
  </span>
</template>
