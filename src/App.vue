<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import TabBar from './components/TabBar.vue'

const route = useRoute()
</script>

<template>
  <!-- Ключ — путь, а не имя маршрута: /day/2026-12-20 → /day/2026-12-21
       тоже новый экран и должен проявиться заново. -->
  <RouterView v-slot="{ Component, route: viewRoute }">
    <Transition name="page" mode="out-in">
      <component :is="Component" :key="viewRoute.path" />
    </Transition>
  </RouterView>
  <TabBar v-if="route.meta.tabBar" />
</template>
