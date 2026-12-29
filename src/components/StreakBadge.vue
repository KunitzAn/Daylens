<script setup lang="ts">
import { Ban } from '@lucide/vue'
import { computed } from 'vue'
import { resolveIcon } from '../lib/icons'

/**
 * Значок стрика — значок отметки; у «не делать» в углу маленький запрет.
 * У стрика с целью вокруг — кольцо: сколько пройдено (progress, 0–1).
 */
const props = withDefaults(
  defineProps<{ icon: string; color: string; avoid?: boolean; size?: number; progress?: number | null }>(),
  { size: 40, progress: null },
)

const RING = 4
const GAP = 2
const box = computed(() => props.size + (RING + GAP) * 2)
const radius = computed(() => (box.value - RING) / 2)
const length = computed(() => 2 * Math.PI * radius.value)
</script>

<template>
  <span
    class="relative shrink-0 flex items-center justify-center"
    :style="progress === null ? undefined : { width: `${box}px`, height: `${box}px` }"
  >
    <svg v-if="progress !== null" :width="box" :height="box" class="absolute inset-0 -rotate-90" aria-hidden="true">
      <circle :cx="box / 2" :cy="box / 2" :r="radius" fill="none" stroke="var(--muted)" :stroke-width="RING" />
      <!-- Ноль не рисуем: круглый конец линии оставил бы точку. -->
      <circle
        v-if="progress > 0"
        :cx="box / 2"
        :cy="box / 2"
        :r="radius"
        fill="none"
        :stroke="color"
        :stroke-width="RING"
        stroke-linecap="round"
        :stroke-dasharray="`${Math.min(1, progress) * length} ${length}`"
        class="transition-[stroke-dasharray] duration-500"
      />
    </svg>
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
  </span>
</template>
