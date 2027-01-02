<script setup lang="ts">
/** Разовая вспышка вокруг значка: перелив и искры. Повторить — сменить :key. Движение — в style.css. */
withDefaults(defineProps<{ reach?: number; delay?: number }>(), { reach: 34, delay: 0 })

const COLORS = ['#f2a7cd', '#f1cf8e', '#a3dfc5', '#97c3ee', '#bca8ec']
</script>

<template>
  <span
    class="absolute inset-0 pointer-events-none"
    aria-hidden="true"
    :style="{ '--reach': `${reach}px`, '--wait': `${delay}ms` }"
  >
    <span class="spark-ring" />
    <span v-for="i in 10" :key="i" class="spark" :style="{ '--i': i, backgroundColor: COLORS[i % COLORS.length] }" />
  </span>
</template>
