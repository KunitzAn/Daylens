<script setup lang="ts">
import { Check } from '@lucide/vue'
import { MOOD_LEVELS } from '../lib/mood'
import MoodTile from './MoodTile.vue'
import Sheet from './Sheet.vue'

defineProps<{ activeLevel: number }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ pick: [level: number] }>()
</script>

<template>
  <Sheet v-model:open="open" title="Какое настроение?">
    <div class="card overflow-hidden shadow-none! divide-y divide-line">
      <button
        v-for="level in MOOD_LEVELS"
        :key="level.value"
        type="button"
        @click="emit('pick', level.value)"
        class="w-full px-3 py-2.5 flex items-center gap-3 text-left active:bg-muted transition-colors"
      >
        <MoodTile :level="level.value" :size="34" />
        <span class="flex-1 text-[15px] font-medium text-fg">{{ level.label }}</span>
        <Check v-if="activeLevel === level.value" :size="18" class="text-fg" />
      </button>
    </div>
  </Sheet>
</template>
