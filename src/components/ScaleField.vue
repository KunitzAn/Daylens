<script setup lang="ts">
import { Plus, X } from '@lucide/vue'
import { computed, ref } from 'vue'
import type { Category, ScalePoint, Tag } from '../lib/db'
import { resolveIcon } from '../lib/icons'
import { useNightCutoff } from '../lib/nightCutoff'
import { dayHours, formatHour, pointsAverage, pointsRange, withPoint } from '../lib/points'
import { formatNumber, type Influence } from '../lib/scales'
import HourSelect from './HourSelect.vue'
import InfluenceChips from './InfluenceChips.vue'
import NumberStepper from './NumberStepper.vue'
import RatingInput from './RatingInput.vue'
import RollingNumber from './RollingNumber.vue'

/**
 * Одна шкала в форме дня. Число (часы сна) — одно на день; у 0–10 точек может
 * быть несколько, каждая со своим часом. Ряд 0–10 всегда правит одну точку —
 * ту, что выделена среди чипов.
 */
const props = defineProps<{
  tag: Tag
  color: string
  value: number | null
  points: ScalePoint[]
  /** Отмечено до того, как у отметки появилась шкала: «было, без значения». */
  legacy: boolean
  influences: Influence[]
  categoriesById: Map<string, Category>
  /** Текущий час, если заполняют сегодняшний день; за прошлые дни — null. */
  nowHour: number | null
}>()
const emit = defineEmits<{ value: [value: number | null]; points: [points: ScalePoint[]] }>()

const cutoff = useNightCutoff()
const scale = computed(() => props.tag.scale!)
const average = computed(() => pointsAverage(props.points))
const range = computed(() => pointsRange(props.points))

// Какой час правит ряд. Пока не выбрали сами: сегодня — текущий, чтобы
// вечерний тап не переписал утреннюю точку; в прошлом дне — последняя точка.
const picked = ref<number | null | undefined>(undefined)
const slot = computed(() => {
  if (picked.value !== undefined) return picked.value
  return props.nowHour ?? props.points.at(-1)?.hour ?? null
})
const current = computed(() => props.points.find((p) => p.hour === slot.value) ?? null)

const chips = computed<{ hour: number | null; value: number | null }[]>(() => {
  if (current.value) return props.points
  // Ещё не поставленная точка — тоже чип: видно, куда ляжет следующий тап, и
  // час можно выбрать до числа. Поэтому он есть и у пустой шкалы.
  const placed = withPoint(props.points, slot.value, 0, cutoff.value)
  return placed.map((p) => (p.hour === slot.value ? { hour: p.hour, value: null } : p))
})

function setPoint(value: number | null) {
  picked.value = slot.value
  emit('points', withPoint(props.points, slot.value, value, cutoff.value))
}

function moveTo(hour: number | null) {
  const point = current.value
  if (point) {
    const rest = withPoint(props.points, point.hour, null, cutoff.value)
    emit('points', withPoint(rest, hour, point.value, cutoff.value))
  }
  picked.value = hour
}

function addPoint() {
  const hours = dayHours(cutoff.value)
  const last = props.points.at(-1)?.hour
  const from = hours.indexOf(props.nowHour ?? (last == null ? 18 : hours[Math.min(23, hours.indexOf(last) + 3)]!))
  const free = (h: number) => !props.points.some((p) => p.hour === h)
  picked.value = hours.slice(from).find(free) ?? hours.slice(0, from).reverse().find(free) ?? null
}

function removePoint() {
  const rest = withPoint(props.points, slot.value, null, cutoff.value)
  picked.value = rest.at(-1)?.hour ?? null
  emit('points', rest)
}
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <!-- Высота — по крупному числу: появляясь, оно не сдвигает ряд под пальцем. -->
    <div class="flex items-center gap-2" :class="scale.kind === 'rating' ? 'min-h-[26px]' : ''">
      <component :is="resolveIcon(tag.icon)" :size="16" :stroke-width="2.2" class="shrink-0" :style="{ color }" />
      <span class="flex-1 min-w-0 truncate text-sm font-semibold text-fg">{{ tag.name }}</span>
      <!-- У шкалы-числа значение и так крупно в самом степпере. -->
      <template v-if="scale.kind === 'rating'">
        <template v-if="average !== null">
          <span v-if="range" class="shrink-0 text-xs text-fg-subtle tabular-nums">
            {{ range.min }}–{{ range.max }}, в среднем
          </span>
          <span class="text-[17px] font-semibold text-fg">
            <RollingNumber :text="formatNumber(average)" />
          </span>
        </template>
        <span v-else-if="legacy" class="text-xs text-fg-subtle">отмечено, без значения</span>
        <span v-else class="text-xs text-fg-subtle">не отмечено</span>
      </template>
    </div>

    <InfluenceChips
      v-if="influences.length"
      class="-mt-1"
      :influences="influences"
      :categories-by-id="categoriesById"
      prev-label="вчера"
    />

    <template v-if="scale.kind === 'rating'">
      <RatingInput
        :model-value="current?.value ?? null"
        @update:model-value="setPoint"
        :scale="scale"
        :color="color"
        :label="tag.name"
      />

      <!-- Точки — под рядом, а не над ним: новые чипы не должны сдвигать ряд
           из-под пальца, иначе тот же тап попадает ещё и в «+». -->
      <TransitionGroup
        name="chip"
        tag="div"
        role="group"
        :aria-label="`${tag.name}: точки за день`"
        class="flex flex-wrap items-center gap-1.5"
      >
        <span v-for="chip in chips" :key="`${chip.hour}`" class="inline-flex">
          <span
            v-if="chip.hour === slot"
            class="h-8 rounded-full pl-3 pr-2.5 inline-flex items-center gap-1.5 text-xs font-semibold"
            :class="chip.value === null ? 'border border-dashed border-fg-faint text-fg-muted' : 'bg-ink text-on-ink'"
          >
            <span v-if="chip.value !== null" class="text-[13px] tabular-nums">{{ formatNumber(chip.value) }}</span>
            <HourSelect
              :model-value="chip.hour"
              @update:model-value="moveTo"
              :label="`${tag.name}: час`"
              :taken="points.map((p) => p.hour)"
            />
            <button
              v-if="chip.value !== null && points.length > 1"
              type="button"
              :aria-label="`${tag.name}: убрать точку ${formatHour(slot)}`"
              @click="removePoint"
              class="relative z-10 -mr-1 w-6 h-8 flex items-center justify-center opacity-60"
            >
              <X :size="14" :stroke-width="2.4" />
            </button>
          </span>
          <button
            v-else
            type="button"
            :aria-label="`${tag.name}, ${formatHour(chip.hour)}: ${chip.value}, изменить`"
            @click="picked = chip.hour"
            class="press h-8 rounded-full bg-muted px-3 inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted tabular-nums"
          >
            <span class="text-[13px] font-semibold text-fg">{{ formatNumber(chip.value!) }}</span>
            {{ formatHour(chip.hour) }}
          </button>
        </span>
        <button
          v-if="current"
          key="add"
          type="button"
          :aria-label="`${tag.name}: ещё точка за день`"
          @click="addPoint"
          class="press w-8 h-8 rounded-full border border-dashed border-fg-faint flex items-center justify-center text-fg-subtle"
        >
          <Plus :size="15" />
        </button>
      </TransitionGroup>
    </template>
    <NumberStepper
      v-else
      :model-value="value"
      @update:model-value="emit('value', $event)"
      :scale="scale"
      :label="tag.name"
    />
  </div>
</template>
