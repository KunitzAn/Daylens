<script setup lang="ts">
import { Minus, Plus, X } from '@lucide/vue'
import { computed, ref } from 'vue'
import type { TagScale } from '../lib/db'
import { clampToScale, clampTyped, formatNumber, formatScaleValue, scaleStartValue } from '../lib/scales'
import RollingNumber from './RollingNumber.vue'

/**
 * Шкала-число и доза: «−», значение, «+». Нажатие на само число — ввод с
 * клавиатуры: дозу вроде «20,5» кнопками с шагом не натапаешь. Пустое —
 * «не отмечено»; первый тап по «+/−» начинает с правдоподобного значения
 * (для сна — 8 ч), а не с нуля.
 */
const props = defineProps<{ scale: TagScale; label: string; startEditing?: boolean }>()
const model = defineModel<number | null>({ required: true })

const display = computed(() => (model.value === null ? '—' : formatScaleValue(props.scale, model.value)))

function nudge(direction: 1 | -1) {
  if (model.value === null) {
    // У дозы правдоподобного «начала» нет (0,5 мг и 300 мг — обе обычные), —
    // сразу ввод с клавиатуры.
    if (props.scale.kind === 'dose') startEdit()
    else model.value = scaleStartValue(props.scale)
    return
  }
  model.value = clampToScale(props.scale, model.value + direction * props.scale.step)
}

// Поле ввода лежит прямо поверх числа (прозрачное, пока не в фокусе), и
// тап приходится в него самого. Иначе нельзя: iOS открывает клавиатуру,
// только если поле получает фокус синхронно в обработчике касания, — а
// поле, которое появляется после перерисовки, фокус получает уже вне жеста,
// и клавиатура не выезжает.
const editing = ref(!!props.startEditing)
const draft = ref('')
const input = ref<HTMLInputElement | null>(null)

function onFocus() {
  draft.value = model.value === null ? '' : formatNumber(model.value)
  editing.value = true
  // select() сразу в focus Safari игнорирует — после текущего кадра.
  requestAnimationFrame(() => input.value?.select())
}

function startEdit() {
  input.value?.focus()
}

/** Enter / «Готово» на клавиатуре: применить и убрать клавиатуру. */
function finish() {
  input.value?.blur()
  commit()
}

function commit() {
  if (!editing.value) return
  editing.value = false
  const text = draft.value.trim().replace(',', '.').replace(/\s/g, '')
  if (text === '') return // пустое поле — передумала, значение не трогаем
  const n = Number(text)
  if (Number.isFinite(n)) model.value = clampTyped(props.scale, n)
}

defineExpose({ startEdit })
</script>

<template>
  <div class="flex items-center gap-2">
    <button
      type="button"
      :aria-label="`${label}: меньше`"
      :disabled="model !== null && model <= scale.min"
      @click="nudge(-1)"
      class="press w-11 h-11 shrink-0 rounded-full bg-muted flex items-center justify-center text-fg disabled:opacity-35"
    >
      <Minus :size="18" />
    </button>

    <div class="relative flex-1 min-w-0 h-11 flex items-center justify-center">
      <span
        aria-hidden="true"
        class="pointer-events-none text-[22px] font-semibold"
        :class="[model === null ? 'text-fg-faint' : 'text-fg', editing ? 'invisible' : '']"
      >
        <RollingNumber :text="display" />
      </span>
      <!-- text + inputmode, а не type=number: iOS тогда показывает цифровую
           клавиатуру с запятой, а запятую мы понимаем. -->
      <input
        ref="input"
        v-model="draft"
        type="text"
        inputmode="decimal"
        enterkeyhint="done"
        autocomplete="off"
        :aria-label="`${label}${scale.unit ? `, ${scale.unit}` : ''}`"
        :placeholder="scale.unit || 'число'"
        @focus="onFocus"
        @blur="commit"
        @keydown.enter.prevent="finish"
        class="absolute inset-y-0 left-1/2 -translate-x-1/2 w-28 rounded-control bg-transparent text-center text-[22px] font-semibold tabular-nums text-fg outline-none transition-[opacity,background-color]"
        :class="editing ? 'opacity-100 bg-muted ring-1 ring-fg' : 'opacity-0 cursor-text'"
      />
    </div>

    <button
      type="button"
      :aria-label="`${label}: больше`"
      :disabled="model !== null && model >= scale.max"
      @click="nudge(1)"
      class="press w-11 h-11 shrink-0 rounded-full bg-muted flex items-center justify-center text-fg disabled:opacity-35"
    >
      <Plus :size="18" />
    </button>
    <button
      v-if="model !== null"
      type="button"
      :aria-label="`${label}: очистить`"
      @click="model = null"
      class="w-8 h-11 shrink-0 flex items-center justify-center text-fg-faint hover:text-fg-muted"
    >
      <X :size="16" />
    </button>
    <span v-else class="w-8 shrink-0" aria-hidden="true" />
  </div>
</template>
