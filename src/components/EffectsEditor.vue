<script setup lang="ts">
import type { Tag, TagEffect } from '../lib/db'
import { defaultDirectionFor, defaultLagFor } from '../lib/scales'
import Segmented from './Segmented.vue'

/**
 * «Влияет на шкалы»: на какие шкалы, в какую сторону и когда. Без силы
 * эффекта — к препаратам вырабатывается привыкание, и она меняется.
 */
defineProps<{ targets: Tag[] }>()
const effects = defineModel<TagEffect[]>({ required: true })

function effectFor(target: Tag): TagEffect | undefined {
  return effects.value.find((e) => e.scaleId === target.id)
}

function toggle(target: Tag) {
  if (effectFor(target)) effects.value = effects.value.filter((e) => e.scaleId !== target.id)
  else
    effects.value = [
      ...effects.value,
      { scaleId: target.id, lag: defaultLagFor(target), direction: defaultDirectionFor(target) },
    ]
}

function patch(target: Tag, change: Partial<TagEffect>) {
  effects.value = effects.value.map((e) => (e.scaleId === target.id ? { ...e, ...change } : e))
}

const DIRECTIONS: { value: 'down' | 'up'; label: string }[] = [
  { value: 'down', label: '↓ Снижает' },
  { value: 'up', label: '↑ Повышает' },
]

/** «На сон этой ночью» понятнее про сон, чем «на следующий день». */
function lagOptions(target: Tag): { value: 0 | 1; label: string }[] {
  return [
    { value: 0, label: 'В тот же день' },
    { value: 1, label: target.scale?.key === 'sleep' ? 'На сон этой ночью' : 'На следующий день' },
  ]
}
</script>

<template>
  <div class="card overflow-hidden shadow-none! divide-y divide-line">
    <div v-for="target in targets" :key="target.id" class="px-4 py-3 flex flex-col gap-2.5">
      <label class="flex items-center gap-3">
        <span class="flex-1 text-[15px] text-fg">{{ target.name }}</span>
        <input :checked="!!effectFor(target)" type="checkbox" class="switch" @change="toggle(target)" />
      </label>
      <template v-if="effectFor(target)">
        <Segmented
          :model-value="effectFor(target)!.direction ?? 'down'"
          @update:model-value="patch(target, { direction: $event })"
          :options="DIRECTIONS"
          size="sm"
        />
        <Segmented
          :model-value="effectFor(target)!.lag"
          @update:model-value="patch(target, { lag: $event })"
          :options="lagOptions(target)"
          size="sm"
        />
      </template>
    </div>
  </div>
</template>
