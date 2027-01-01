<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { DayTime, Tag, TagEffect } from '../lib/db'
import { DAY_TIMES, defaultDirectionFor, defaultLagFor } from '../lib/scales'
import Segmented from './Segmented.vue'

/**
 * «Влияет на шкалы»: на какие шкалы, в какую сторону и когда. Без силы
 * эффекта — к препаратам вырабатывается привыкание, и она меняется.
 *
 * Если влияние зависит от времени приёма, у «Днём» и «Вечером» — свои
 * наборы связей, и список шкал ниже правит набор открытой вкладки.
 */
defineProps<{
  targets: Tag[]
  /** Отметка «за предыдущий день»: действует на день, где стоит, — «когда» не спрашиваем. */
  prevDay?: boolean
}>()
const effects = defineModel<TagEffect[]>({ required: true })

const isTimed = (list: TagEffect[]) => list.some((e) => e.when)
const timed = ref(isTimed(effects.value))
const tab = ref<DayTime>('day')
// Наборы на момент выключения: включила обратно, ничего не тронув, — вернутся.
let stash: TagEffect[] | null = null

// Пустой список о режиме ничего не говорит: только что включили, шкал ещё нет.
watch(effects, (list) => {
  if (list.length) timed.value = isTimed(list)
})

const current = computed(() => (timed.value ? effects.value.filter((e) => e.when === tab.value) : effects.value))

function setTimed(on: boolean) {
  if (on) {
    effects.value =
      stash ?? DAY_TIMES.flatMap(({ value }) => effects.value.map((e) => ({ ...e, when: value })))
    stash = null
  } else {
    stash = effects.value
    // Остаётся то, что на экране; вкладка пустая — другой набор, а не ничего.
    const kept = current.value.length ? current.value : effects.value
    effects.value = kept.map(({ when: _, ...e }) => e)
  }
  timed.value = on
}

function effectFor(target: Tag): TagEffect | undefined {
  return current.value.find((e) => e.scaleId === target.id)
}

function toggle(target: Tag) {
  stash = null
  const existing = effectFor(target)
  if (existing) effects.value = effects.value.filter((e) => e !== existing)
  else
    effects.value = [
      ...effects.value,
      {
        scaleId: target.id,
        lag: defaultLagFor(target),
        direction: defaultDirectionFor(target),
        ...(timed.value ? { when: tab.value } : {}),
      },
    ]
}

function patch(target: Tag, change: Partial<TagEffect>) {
  stash = null
  const existing = effectFor(target)
  effects.value = effects.value.map((e) => (e === existing ? { ...e, ...change } : e))
}

const DIRECTIONS: { value: 'down' | 'up'; label: string }[] = [
  { value: 'down', label: '↓ Снижает' },
  { value: 'up', label: '↑ Повышает' },
]

/** «На следующую ночь» понятнее про сон, чем «на следующий день». */
function lagOptions(target: Tag): { value: 0 | 1; label: string }[] {
  return [
    { value: 0, label: 'В тот же день' },
    { value: 1, label: target.scale?.key === 'sleep' ? 'На следующую ночь' : 'На следующий день' },
  ]
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <label class="flex items-center gap-3 py-1">
      <span class="flex-1 flex flex-col">
        <span class="text-[15px] text-fg">Зависит от времени приёма</span>
        <span class="text-xs text-fg-subtle">Днём и вечером действует по-разному</span>
      </span>
      <input
        :checked="timed"
        type="checkbox"
        class="switch"
        @change="setTimed(($event.target as HTMLInputElement).checked)"
      />
    </label>
    <Segmented v-if="timed" v-model="tab" :options="DAY_TIMES" />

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
            v-if="!prevDay"
            :model-value="effectFor(target)!.lag"
            @update:model-value="patch(target, { lag: $event })"
            :options="lagOptions(target)"
            size="sm"
          />
        </template>
      </div>
    </div>
  </div>
</template>
