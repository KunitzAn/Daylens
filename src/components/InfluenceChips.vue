<script setup lang="ts">
import type { Category } from '../lib/db'
import { directionArrow, influenceColor, influenceIcon, influenceKey, influenceLabel, type Influence } from '../lib/scales'

/** Что сдвинуло шкалу в этот день — препараты, отметки и события, плашками под её названием. */
defineProps<{
  influences: Influence[]
  categoriesById: Map<string, Category>
  /** Как назвать прошлый день: «вчера» в форме, «накануне» в разборе. */
  prevLabel: string
}>()
</script>

<template>
  <div class="flex flex-wrap gap-1.5">
    <!-- truncate: пояснение события может быть длиннее экрана. -->
    <span
      v-for="inf in influences"
      :key="influenceKey(inf)"
      class="max-w-full inline-flex items-center gap-1 rounded-full bg-muted pl-1.5 pr-2 py-0.5 text-[11px] font-medium text-fg-muted"
    >
      <component
        :is="influenceIcon(inf)"
        :size="12"
        :stroke-width="2.2"
        class="shrink-0"
        :style="{ color: influenceColor(inf, categoriesById) }"
      />
      <span class="truncate">{{ directionArrow(inf.direction) }} {{ influenceLabel(inf) }}</span>
      <span v-if="inf.lag === 1" class="shrink-0">· {{ prevLabel }}</span>
    </span>
  </div>
</template>
