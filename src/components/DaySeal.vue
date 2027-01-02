<script setup lang="ts">
import { ref } from 'vue'

/** Кнопка «День заполнен»: печать с галочкой, подпись — слотом. Движение — в style.css (.seal). */
withDefaults(defineProps<{ size?: number }>(), { size: 28 })
const filled = defineModel<boolean>({ required: true })

const SPARKS = ['#f2a7cd', '#f1cf8e', '#a3dfc5', '#97c3ee', '#bca8ec']

// Праздник — только по нажатию: когда открываешь уже заполненный день, его нет.
const burst = ref(0)
function toggle() {
  // Через переменную: filled обновится, только когда новое значение вернёт родитель.
  const next = !filled.value
  filled.value = next
  burst.value = next ? burst.value + 1 : 0
}
</script>

<template>
  <button type="button" :aria-pressed="filled" @click="toggle" class="press">
    <span class="seal relative shrink-0 block" :style="{ width: `${size}px`, height: `${size}px` }" aria-hidden="true">
      <svg viewBox="0 0 40 40" class="w-full h-full">
        <circle class="seal-track" cx="20" cy="20" r="17" />
        <circle class="seal-fill" cx="20" cy="20" r="18.5" />
        <path class="seal-check" d="M12.5 20.5 L17.8 25.8 L27.8 14.8" />
      </svg>
      <span v-if="burst" :key="burst" class="absolute inset-0 pointer-events-none">
        <span class="seal-ring" />
        <span
          v-for="i in 10"
          :key="i"
          class="seal-spark"
          :style="{ '--i': i, backgroundColor: SPARKS[i % SPARKS.length] }"
        />
      </span>
    </span>
    <slot />
  </button>
</template>
