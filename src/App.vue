<script setup lang="ts">
import { computed } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import ScrollTopButton from './components/ScrollTopButton.vue'
import TabBar from './components/TabBar.vue'

const route = useRoute()
// Длинные экраны для чтения: лента, графики, стрики. На форме дня внизу уже
// прибита «Записать», и кнопка «наверх» мешала бы ей.
const scrollsToTop = computed(() => !!route.meta.tabBar || /^\/(stats|streaks)\//.test(route.path))
</script>

<template>
  <!-- Ключ — путь, а не имя маршрута: /day/2026-12-20 → /day/2026-12-21
       тоже новый экран и должен проявиться заново. -->
  <RouterView v-slot="{ Component, route: viewRoute }">
    <Transition name="page" mode="out-in">
      <component :is="Component" :key="viewRoute.path" />
    </Transition>
  </RouterView>
  <ScrollTopButton v-if="scrollsToTop" :above-tab-bar="!!route.meta.tabBar" />
  <TabBar v-if="route.meta.tabBar" />
</template>
