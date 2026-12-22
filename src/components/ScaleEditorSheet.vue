<script setup lang="ts">
import { ref, watch } from 'vue'
import type { TagScale } from '../lib/db'
import { numberScale, ratingScale } from '../lib/scales'
import Segmented from './Segmented.vue'
import Sheet from './Sheet.vue'

/**
 * Настройка шкалы у отметки. Правит черновик и отдаёт его наружу по
 * «Готово» — сохранение в базу остаётся за экраном раздела, вместе с
 * остальными правками отметок.
 */
const props = defineProps<{ tagName: string; scale: TagScale | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ done: [scale: TagScale | null] }>()

type Kind = 'none' | 'rating' | 'number'
const kind = ref<Kind>('none')
const draft = ref<TagScale>(ratingScale({ polarity: 'high_is_bad' }))

watch(open, (isOpen) => {
  if (!isOpen) return
  kind.value = props.scale?.kind ?? 'none'
  draft.value = props.scale ? { ...props.scale } : ratingScale({ polarity: 'high_is_bad' })
})

// Смена типа — чистые значения по умолчанию для него, но ключ стартовой
// шкалы и «наверху формы» переживают переключение.
watch(kind, (next, prev) => {
  if (next === 'none' || next === prev || next === draft.value.kind) return
  const keep = { key: draft.value.key, pinned: draft.value.pinned }
  draft.value =
    next === 'rating' ? ratingScale({ polarity: 'high_is_bad', ...keep }) : numberScale({ max: 24, ...keep })
})

const KINDS: { value: Kind; label: string }[] = [
  { value: 'none', label: 'Нет' },
  { value: 'rating', label: '0–10' },
  { value: 'number', label: 'Число' },
]
const POLARITIES: { value: TagScale['polarity']; label: string }[] = [
  { value: 'high_is_bad', label: 'Больше — хуже' },
  { value: 'neutral', label: 'Нейтрально' },
  { value: 'high_is_good', label: 'Больше — лучше' },
]

function done() {
  if (kind.value === 'none') {
    emit('done', null)
  } else {
    const d = draft.value
    // Число: защищаемся от перепутанных границ и нулевого шага — иначе
    // кнопки «+/−» на форме дня зациклились бы на одном значении.
    const min = Math.min(d.min, d.max)
    const max = Math.max(d.min, d.max)
    const step = d.step > 0 ? d.step : 1
    emit('done', { ...d, min, max, step, lowLabel: d.lowLabel.trim(), highLabel: d.highLabel.trim(), unit: d.unit.trim() })
  }
  open.value = false
}
</script>

<template>
  <Sheet v-model:open="open" :title="`Шкала для «${tagName || 'отметки'}»`">
    <p class="-mt-1 text-sm text-fg-subtle">
      Со шкалой отметка — не «было / не было», а «насколько». Старые записи её не теряют: там она
      останется без значения.
    </p>

    <Segmented v-model="kind" :options="KINDS" />

    <template v-if="kind === 'rating'">
      <div class="grid grid-cols-2 gap-2">
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium text-fg-subtle">Подпись у 0</span>
          <input v-model="draft.lowLabel" type="text" placeholder="нет" class="field px-3 py-2.5 text-[15px]" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium text-fg-subtle">Подпись у 10</span>
          <input v-model="draft.highLabel" type="text" placeholder="невыносимо" class="field px-3 py-2.5 text-[15px]" />
        </label>
      </div>
      <div class="flex flex-col gap-1">
        <span class="text-xs font-medium text-fg-subtle">Что значит «больше»</span>
        <Segmented v-model="draft.polarity" :options="POLARITIES" size="sm" />
      </div>
    </template>

    <template v-if="kind === 'number'">
      <div class="grid grid-cols-4 gap-2">
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium text-fg-subtle">От</span>
          <input v-model.number="draft.min" type="number" inputmode="decimal" class="field px-3 py-2.5 text-[15px]" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium text-fg-subtle">До</span>
          <input v-model.number="draft.max" type="number" inputmode="decimal" class="field px-3 py-2.5 text-[15px]" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium text-fg-subtle">Шаг</span>
          <input v-model.number="draft.step" type="number" inputmode="decimal" step="0.1" class="field px-3 py-2.5 text-[15px]" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium text-fg-subtle">Единица</span>
          <input v-model="draft.unit" type="text" placeholder="ч" class="field px-3 py-2.5 text-[15px]" />
        </label>
      </div>
    </template>

    <label v-if="kind !== 'none'" class="flex items-center gap-3 py-1">
      <span class="flex-1 flex flex-col">
        <span class="text-[15px] text-fg">Наверху формы дня</span>
        <span class="text-xs text-fg-subtle">Иначе — в свёрнутом блоке «Ещё»</span>
      </span>
      <input v-model="draft.pinned" type="checkbox" class="switch" />
    </label>

    <button type="button" @click="done" class="btn-primary w-full py-3 text-[15px]">Готово</button>
  </Sheet>
</template>
