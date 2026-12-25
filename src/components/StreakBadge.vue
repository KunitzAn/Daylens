<script setup lang="ts">
import { Ban } from '@lucide/vue'
import { resolveIcon } from '../lib/icons'

/** Значок стрика — значок отметки; у «не делать» в углу маленький запрет. */
withDefaults(defineProps<{ icon: string; color: string; avoid?: boolean; size?: number }>(), { size: 40 })
</script>

<template>
  <span
    class="relative shrink-0 rounded-full flex items-center justify-center"
    :style="{ width: `${size}px`, height: `${size}px`, backgroundColor: `color-mix(in oklab, ${color} 14%, var(--surface))` }"
  >
    <component :is="resolveIcon(icon)" :size="Math.round(size * 0.48)" :stroke-width="2" :style="{ color }" />
    <span
      v-if="avoid"
      class="absolute -right-[3px] -bottom-[3px] rounded-full bg-surface flex items-center justify-center"
      :style="{ width: `${Math.round(size * 0.45)}px`, height: `${Math.round(size * 0.45)}px` }"
    >
      <Ban :size="Math.round(size * 0.45) - 4" :stroke-width="2.6" :style="{ color }" />
    </span>
  </span>
</template>
