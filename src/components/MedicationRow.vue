<script setup lang="ts">
import { MoreHorizontal } from '@lucide/vue'
import { computed, ref } from 'vue'
import type { DayTime, Tag, TagEffect } from '../lib/db'
import { resolveIcon } from '../lib/icons'
import { clampTyped, DAY_TIMES, directionArrow, formatNumber, isTimedTag } from '../lib/scales'
import TimePicker from './TimePicker.vue'

/**
 * Строка препарата в форме дня. Значок — «приняла / нет» (тап), поле
 * справа — доза: набрала число — значит, приняла. Под названием — на что
 * влияет, чтобы не держать в голове.
 *
 * Поле — обычное видимое поле с шрифтом 17px: на iPhone фокус должен
 * случиться прямо в касании, и мельче 16px iOS зумит страницу.
 */
const props = defineProps<{
  medication: Tag
  color: string
  taken: boolean
  dose: number | null
  /** Последняя доза до этого дня — подставляется по тапу на значок. */
  lastDose: number | null
  /** Подпись «на что влияет»: «↓ Тревожность · ↑ Часы сна ночью». */
  targetNames: Map<string, string>
  /** Когда принята; пусто — время не указано. */
  times: DayTime[]
}>()
const emit = defineEmits<{
  take: [dose: number | null]
  untake: []
  dose: [value: number | null]
  times: [value: DayTime[]]
  settings: []
}>()

const input = ref<HTMLInputElement | null>(null)
const focused = ref(false)
const draft = ref('')
const shown = computed(() => (focused.value ? draft.value : props.dose === null ? '' : formatNumber(props.dose)))

const timed = computed(() => isTimedTag(props.medication))

function describe(effects: TagEffect[]): string {
  return effects
    .map((e) => {
      const name = props.targetNames.get(e.scaleId)
      if (!name) return null
      // Неразрывный пробел: стрелка не должна остаться на строке без шкалы.
      return `${directionArrow(e.direction)}\u00a0${name}${e.lag === 1 ? ' (на след. день)' : ''}`
    })
    .filter(Boolean)
    .join(' · ')
}

/** По строке на время приёма; время выбрано — только то, что сработает. */
const effectLines = computed(() => {
  const effects = props.medication.effects ?? []
  if (!timed.value) return [describe(effects) || 'Не связан со шкалами']
  return DAY_TIMES.filter((t) => props.times.length === 0 || props.times.includes(t.value)).map(
    (t) => `${t.label}: ${describe(effects.filter((e) => e.when === t.value)) || 'не влияет'}`,
  )
})

function toggle() {
  if (props.taken) {
    emit('untake')
    return
  }
  if (!props.medication.scale) {
    emit('take', null)
    return
  }
  if (props.lastDose !== null) {
    emit('take', props.lastDose)
    return
  }
  // Прошлой дозы нет — сразу в поле. focus() здесь, синхронно в обработчике
  // касания: иначе iOS не покажет клавиатуру.
  emit('take', null)
  input.value?.focus()
}

function onFocus() {
  draft.value = props.dose === null ? '' : formatNumber(props.dose)
  focused.value = true
  // Только непустое: иначе выделение через кадр накрывало первую набранную цифру.
  if (draft.value) requestAnimationFrame(() => input.value?.select())
}

function onBlur() {
  focused.value = false
  const text = draft.value.trim().replace(',', '.').replace(/\s/g, '')
  if (text === '') {
    if (props.dose !== null) emit('dose', null)
    return
  }
  const n = Number(text)
  if (Number.isFinite(n) && props.medication.scale) emit('dose', clampTyped(props.medication.scale, n))
}
</script>

<template>
  <div class="py-2.5 flex flex-col gap-2">
    <div class="flex items-center gap-3">
      <button
        type="button"
        :aria-pressed="taken"
        :aria-label="`${medication.name}: ${taken ? 'принята, снять' : 'отметить приём'}`"
        @click="toggle"
        class="flex-1 min-w-0 flex items-center gap-3 text-left"
      >
        <span
          class="w-10 h-10 shrink-0 rounded-full flex items-center justify-center transition-[background-color,scale] duration-200 ease-[cubic-bezier(.3,1.4,.5,1)] active:scale-90"
          :style="{ backgroundColor: taken ? color : `color-mix(in oklab, ${color} 14%, var(--muted))` }"
        >
          <component :is="resolveIcon(medication.icon)" :size="18" :stroke-width="2.2" :style="{ color: taken ? 'white' : color }" />
        </span>
        <span class="min-w-0 flex flex-col">
          <span class="truncate text-[15px]" :class="taken ? 'font-semibold text-fg' : 'text-fg-muted'">
            {{ medication.name }}
          </span>
          <!-- Две строки, а не обрезка: «↓ Тревожность · …» не говорит главного. -->
          <span v-for="line in effectLines" :key="line" class="line-clamp-2 text-xs leading-snug text-fg-subtle">{{ line }}</span>
        </span>
      </button>

      <!-- Без дозы — только отметка о приёме. -->
      <label
        v-if="medication.scale"
        class="h-11 w-[104px] shrink-0 flex items-center gap-1 rounded-control px-2.5 transition-colors"
        :class="focused ? 'bg-surface ring-1 ring-fg' : 'bg-muted'"
      >
        <input
          ref="input"
          :value="shown"
          @input="draft = ($event.target as HTMLInputElement).value"
          type="text"
          inputmode="decimal"
          enterkeyhint="done"
          autocomplete="off"
          placeholder="—"
          :aria-label="`${medication.name}, доза${medication.scale?.unit ? `, ${medication.scale.unit}` : ''}`"
          @focus="onFocus"
          @blur="onBlur"
          @keydown.enter.prevent="input?.blur()"
          class="w-full min-w-0 bg-transparent text-right text-[17px] font-semibold tabular-nums text-fg outline-none placeholder:text-fg-faint"
        />
        <span class="shrink-0 text-sm font-medium text-fg-subtle">{{ medication.scale?.unit }}</span>
      </label>

      <button
        type="button"
        :aria-label="`Настройки: ${medication.name}`"
        @click="emit('settings')"
        class="-mr-1.5 w-8 h-11 shrink-0 flex items-center justify-center text-fg-faint hover:text-fg-muted"
      >
        <MoreHorizontal :size="18" />
      </button>
    </div>
    <!-- Отступ — под текст, мимо значка: 40px + 12px. -->
    <TimePicker
      v-if="timed"
      class="pl-[52px]"
      :model-value="times"
      @update:model-value="emit('times', $event)"
      :label="medication.name"
    />
  </div>
</template>
