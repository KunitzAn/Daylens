<script setup lang="ts">
import { ChevronLeft } from '@lucide/vue'
import { useGoBack } from '../lib/nav'

/**
 * Шапка экрана. С `back` — кнопка «назад» слева (экраны поверх табов), без
 * него — крупный заголовок таба. Правый слот — для статуса синка и т.п.
 */
const props = defineProps<{ title?: string; back?: string }>()
const goBack = useGoBack(props.back ?? '/')
</script>

<template>
  <header class="flex items-center gap-2 min-h-10">
    <button
      v-if="back"
      type="button"
      aria-label="Назад"
      @click="goBack"
      class="press -ml-2 w-10 h-10 rounded-full flex items-center justify-center text-fg-muted shrink-0 hover:bg-muted"
    >
      <ChevronLeft :size="24" :stroke-width="2" />
    </button>
    <h1 v-if="title" class="flex-1 min-w-0 truncate font-semibold text-fg" :class="back ? 'text-lg' : 'text-[28px] leading-tight tracking-tight'">
      {{ title }}
    </h1>
    <div v-else class="flex-1 min-w-0"><slot name="title" /></div>
    <slot />
  </header>
</template>
