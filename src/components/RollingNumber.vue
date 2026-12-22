<script setup lang="ts">
import { computed } from 'vue'

/**
 * Число, у которого цифры прокручиваются к новому значению, как на
 * механическом счётчике. Каждая цифра — колонка 0–9, сдвинутая на нужную
 * строку; всё остальное (запятая, «ч», тире) стоит на месте.
 *
 * Ключ колонки — позиция с конца строки, а не с начала: тогда у «9 → 10»
 * разряд единиц остаётся той же колонкой и крутится от 9 к 0, а слева
 * появляется новая единица, вместо того чтобы все цифры перескочили.
 */
const props = defineProps<{ text: string }>()

const chars = computed(() => {
  const list = [...props.text]
  return list.map((char, i) => ({
    char,
    key: `${list.length - i}`,
    digit: /\d/.test(char) ? Number(char) : null,
  }))
})
</script>

<template>
  <span class="inline-flex tabular-nums leading-none" :aria-label="text" role="text">
    <template v-for="c in chars" :key="c.key">
      <span v-if="c.digit !== null" class="relative inline-block h-[1em] overflow-hidden" aria-hidden="true">
        <span
          class="flex flex-col transition-transform duration-500 ease-[cubic-bezier(.2,1,.3,1)]"
          :style="{ transform: `translateY(-${c.digit * 10}%)` }"
        >
          <span v-for="n in 10" :key="n" class="h-[1em] leading-none">{{ n - 1 }}</span>
        </span>
      </span>
      <span v-else aria-hidden="true" class="whitespace-pre">{{ c.char }}</span>
    </template>
  </span>
</template>
