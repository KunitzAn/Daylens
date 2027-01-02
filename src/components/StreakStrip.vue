<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { useStreaks } from '../lib/useStreaks'
import StreakStripItem from './StreakStripItem.vue'

/** Строка стриков в ленте: значок и число. Пока стриков нет, её нет совсем. */
const { items } = useStreaks()
</script>

<template>
  <RouterLink
    v-if="items?.length"
    to="/streaks"
    aria-label="Стрики"
    class="card flex gap-2.5 px-3 py-3 overflow-x-auto no-scrollbar"
  >
    <StreakStripItem v-for="item in items" :key="item.streak.id" :item="item" />
  </RouterLink>
</template>
