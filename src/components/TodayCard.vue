<script setup lang="ts">
import { Activity, PenLine } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { capitalizeFirst, formatDateWithWeekday } from '../lib/date'
import { setDayFilled, type Category, type Entry, type Tag } from '../lib/db'
import { stateScales } from '../lib/scales'
import { isFilledDay } from '../lib/streaks'
import { runSync } from '../lib/sync'
import DaySeal from './DaySeal.vue'
import NowSheet from './NowSheet.vue'

/**
 * Сегодняшний день вверху ленты: «как сейчас», вся запись и «день заполнен».
 * Пока день не заполнен, у карточки голографический край — единственный на
 * экране; потом он гаснет, заодно это и напоминание.
 */
const props = defineProps<{ date: string; entry: Entry | undefined; tags: Tag[]; categories: Category[] }>()
const router = useRouter()

const filled = computed(() => isFilledDay(props.entry))
const scales = computed(() => stateScales(props.tags, props.categories).filter((t) => t.scale!.kind === 'rating'))
const categoriesById = computed(() => new Map(props.categories.map((c) => [c.id, c])))
const nowOpen = ref(false)

async function setFilled(value: boolean) {
  await setDayFilled(props.date, value)
  void runSync()
}
</script>

<template>
  <section class="p-4 flex flex-col gap-3.5" :class="filled ? 'card' : 'holo rounded-card shadow-card'">
    <DaySeal
      :model-value="filled"
      @update:model-value="setFilled"
      :size="44"
      :aria-label="filled ? 'День заполнен, снять отметку' : 'Отметить день заполненным'"
      class="flex items-center gap-3.5 text-left"
    >
      <span class="min-w-0 flex-1">
        <span class="block text-xs text-fg-subtle">{{ capitalizeFirst(formatDateWithWeekday(date)) }}</span>
        <span class="block text-[15px] font-semibold text-fg">{{ filled ? 'День заполнен' : 'День ещё не заполнен' }}</span>
        <span v-if="!filled" class="block text-xs text-fg-subtle">Нажмите, когда всё записали</span>
      </span>
    </DaySeal>

    <div class="grid gap-2" :class="scales.length ? 'grid-cols-2' : ''">
      <button
        v-if="scales.length"
        type="button"
        @click="nowOpen = true"
        class="press h-11 rounded-control bg-muted flex items-center justify-center gap-1.5 text-sm font-semibold text-fg"
      >
        <Activity :size="16" :stroke-width="2.2" class="text-fg-subtle" /> Как сейчас?
      </button>
      <button
        type="button"
        @click="router.push(`/day/${date}`)"
        class="press h-11 rounded-control bg-muted flex items-center justify-center gap-1.5 text-sm font-semibold text-fg"
      >
        <PenLine :size="16" :stroke-width="2.2" class="text-fg-subtle" /> Весь день
      </button>
    </div>

    <NowSheet v-model:open="nowOpen" :scales="scales" :categories-by-id="categoriesById" />
  </section>
</template>
