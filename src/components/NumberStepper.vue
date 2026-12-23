<script setup lang="ts">
import { Minus, Plus } from '@lucide/vue'
import { computed, ref } from 'vue'
import type { TagScale } from '../lib/db'
import { clampToScale, clampTyped, formatNumber, scaleStartValue } from '../lib/scales'

/**
 * Шкала-число (часы сна): «−», поле, «+». Поле — обычное видимое поле
 * ввода: в него можно просто ткнуть и набрать «6,5». Раньше поле было
 * прозрачным поверх анимированного числа, и на iPhone это не работало:
 * iOS увеличивал экран вместо того, чтобы показать клавиатуру.
 *
 * Шрифт поля — не меньше 16px: мельче iOS при фокусе зумит страницу.
 */
const props = defineProps<{ scale: TagScale; label: string }>()
const model = defineModel<number | null>({ required: true })

const focused = ref(false)
const draft = ref('')
const shown = computed(() => (focused.value ? draft.value : model.value === null ? '' : formatNumber(model.value)))

function onFocus(event: FocusEvent) {
  draft.value = model.value === null ? '' : formatNumber(model.value)
  focused.value = true
  const el = event.target as HTMLInputElement
  // Выделяем только уже стоящее значение — чтобы набор его заменил. Пустое
  // поле не трогаем: выделение через кадр успевало накрыть первую набранную
  // цифру, и «7,5» превращалось в «0,5».
  if (draft.value) requestAnimationFrame(() => el.select())
}

function onBlur() {
  focused.value = false
  const text = draft.value.trim().replace(',', '.').replace(/\s/g, '')
  if (text === '') {
    model.value = null
    return
  }
  const n = Number(text)
  if (Number.isFinite(n)) model.value = clampTyped(props.scale, n)
}

function nudge(direction: 1 | -1) {
  model.value =
    model.value === null ? scaleStartValue(props.scale) : clampToScale(props.scale, model.value + direction * props.scale.step)
}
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

    <label
      class="flex-1 min-w-0 h-11 flex items-center justify-center gap-1.5 rounded-control bg-muted focus-within:bg-surface focus-within:ring-1 focus-within:ring-fg transition-colors"
    >
      <!-- text + inputmode, а не type=number: iOS тогда показывает цифровую
           клавиатуру с запятой, а запятую мы понимаем. -->
      <input
        :value="shown"
        @input="draft = ($event.target as HTMLInputElement).value"
        type="text"
        inputmode="decimal"
        enterkeyhint="done"
        autocomplete="off"
        placeholder="—"
        :aria-label="`${label}${scale.unit ? `, ${scale.unit}` : ''}`"
        @focus="onFocus"
        @blur="onBlur"
        @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
        class="w-16 min-w-0 bg-transparent text-right text-[20px] font-semibold tabular-nums text-fg outline-none placeholder:text-fg-faint"
      />
      <span class="w-10 text-left text-[17px] font-medium text-fg-subtle">{{ scale.unit }}</span>
    </label>

    <button
      type="button"
      :aria-label="`${label}: больше`"
      :disabled="model !== null && model >= scale.max"
      @click="nudge(1)"
      class="press w-11 h-11 shrink-0 rounded-full bg-muted flex items-center justify-center text-fg disabled:opacity-35"
    >
      <Plus :size="18" />
    </button>
  </div>
</template>
