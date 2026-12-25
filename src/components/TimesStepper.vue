<script setup lang="ts">
import { Minus, Plus } from '@lucide/vue'

/** «−  3 раза в неделю  +»: число меняется вместе с подписью целиком. */
const props = defineProps<{ min: number; max: number; label: string }>()
const model = defineModel<number>({ required: true })

const step = (delta: number) => (model.value = Math.min(props.max, Math.max(props.min, model.value + delta)))
</script>

<template>
  <div class="flex items-center gap-3">
    <button
      type="button"
      aria-label="Меньше"
      :disabled="model <= min"
      @click="step(-1)"
      class="press w-11 h-11 shrink-0 rounded-control bg-muted text-fg flex items-center justify-center disabled:opacity-40"
    >
      <Minus :size="18" />
    </button>
    <p class="flex-1 text-center text-[17px] font-semibold text-fg tabular-nums" aria-live="polite">{{ label }}</p>
    <button
      type="button"
      aria-label="Больше"
      :disabled="model >= max"
      @click="step(1)"
      class="press w-11 h-11 shrink-0 rounded-control bg-muted text-fg flex items-center justify-center disabled:opacity-40"
    >
      <Plus :size="18" />
    </button>
  </div>
</template>
