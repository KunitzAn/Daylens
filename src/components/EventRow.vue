<script setup lang="ts">
import { Minus, Plus } from '@lucide/vue'
import { computed } from 'vue'
import type { DayEvent, Tag } from '../lib/db'
import { EVENT_KINDS, eventLabel } from '../lib/events'
import { directionArrow } from '../lib/scales'

/** Событие дня строкой: что случилось и на что повлияло — в форме дня и в ленте. */
const props = defineProps<{ event: DayEvent; tagsById: Map<string, Tag> }>()

const affected = computed(() =>
  [
    ...props.event.effects.map((e) => {
      const name = props.tagsById.get(e.scaleId)?.name
      // Неразрывный пробел: стрелка не должна остаться на строке без шкалы.
      return name && `${directionArrow(e.direction)}\u00a0${name}${e.lag === 1 ? ' (след.\u00a0ночь)' : ''}`
    }),
    ...props.event.tagIds.map((id) => props.tagsById.get(id)?.name),
  ]
    .filter(Boolean)
    .join(' · '),
)
</script>

<template>
  <span class="flex items-start gap-2.5 text-left">
    <span
      class="mt-px w-5 h-5 shrink-0 rounded-full flex items-center justify-center text-white"
      :style="{ backgroundColor: EVENT_KINDS[event.kind].color }"
    >
      <component :is="event.kind === 'good' ? Plus : Minus" :size="13" :stroke-width="3" />
    </span>
    <span class="min-w-0 flex flex-col gap-0.5">
      <span class="text-[15px] leading-snug break-words text-fg">
        <span v-if="event.note.trim()" class="sr-only">{{ EVENT_KINDS[event.kind].title }}: </span>{{ eventLabel(event) }}
      </span>
      <span v-if="affected" class="text-xs leading-snug text-fg-subtle">{{ affected }}</span>
    </span>
  </span>
</template>
