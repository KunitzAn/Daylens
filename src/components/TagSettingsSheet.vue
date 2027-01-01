<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Tag, TagEffect, TagScale } from '../lib/db'
import { doseScale, numberScale, ratingScale } from '../lib/scales'
import EffectsEditor from './EffectsEditor.vue'
import PrevDaySwitch from './PrevDaySwitch.vue'
import Segmented from './Segmented.vue'
import Sheet from './Sheet.vue'

/**
 * Настройки отметки: шкала (0–10, число) и «влияет на шкалы». Правит
 * черновик и отдаёт его наружу по «Готово» — сохранение в базу остаётся за
 * экраном раздела, вместе с остальными правками отметок.
 */
const props = defineProps<{
  tagName: string
  scale: TagScale | null
  effects: TagEffect[]
  prevDay: boolean
  /** У препаратов «за предыдущий день» нет: время приёма у них своё. */
  canPrevDay: boolean
  /** Шкалы, на которые можно сослаться (все, кроме самой отметки и препаратов). */
  targets: Tag[]
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ done: [scale: TagScale | null, effects: TagEffect[], prevDay: boolean] }>()

type Kind = 'none' | 'rating' | 'number' | 'dose'
const kind = ref<Kind>('none')
const draft = ref<TagScale>(ratingScale({ polarity: 'high_is_bad' }))
const effects = ref<TagEffect[]>([])
const prevDay = ref(false)
/** Со шкалой это уже не «было / не было», и сдвигать нечего. */
const asPrevDay = computed(() => props.canPrevDay && kind.value === 'none' && prevDay.value)

watch(open, (isOpen) => {
  if (!isOpen) return
  kind.value = props.scale?.kind ?? 'none'
  draft.value = props.scale ? { ...props.scale } : ratingScale({ polarity: 'high_is_bad' })
  effects.value = props.effects.map((e) => ({ ...e }))
  prevDay.value = props.prevDay
})

// Смена типа — чистые значения по умолчанию для него, но ключ стартовой
// шкалы и «наверху формы» переживают переключение.
watch(kind, (next, prev) => {
  if (next === 'none' || next === prev || next === draft.value.kind) return
  const keep = { key: draft.value.key, pinned: draft.value.pinned }
  draft.value =
    next === 'rating'
      ? ratingScale({ polarity: 'high_is_bad', ...keep })
      : next === 'dose'
        ? doseScale({ key: keep.key })
        : numberScale({ max: 24, ...keep })
})

const KINDS: { value: Kind; label: string }[] = [
  { value: 'none', label: 'Нет' },
  { value: 'rating', label: '0–10' },
  { value: 'number', label: 'Число' },
  { value: 'dose', label: 'Доза' },
]
const POLARITIES: { value: TagScale['polarity']; label: string }[] = [
  { value: 'high_is_bad', label: 'Больше — хуже' },
  { value: 'neutral', label: 'Нейтрально' },
  { value: 'high_is_good', label: 'Больше — лучше' },
]

function done() {
  let scale: TagScale | null = null
  if (kind.value !== 'none') {
    const d = draft.value
    // Число: защищаемся от перепутанных границ и нулевого шага — иначе
    // кнопки «+/−» на форме дня зациклились бы на одном значении.
    const min = Math.min(d.min, d.max)
    const max = Math.max(d.min, d.max)
    const step = d.step > 0 ? d.step : 1
    scale = { ...d, min, max, step, lowLabel: d.lowLabel.trim(), highLabel: d.highLabel.trim(), unit: d.unit.trim() }
  }
  // Ссылки на шкалы, которых уже нет в списке (скрыли), не тащим дальше.
  const targetIds = new Set(props.targets.map((t) => t.id))
  emit(
    'done',
    scale,
    effects.value.filter((e) => targetIds.has(e.scaleId)),
    asPrevDay.value,
  )
  open.value = false
}
</script>

<template>
  <Sheet v-model:open="open" :title="tagName || 'Отметка'">
    <section class="flex flex-col gap-2">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Шкала</h3>
      <p class="-mt-1 text-sm text-fg-subtle">
        Со шкалой отметка — не «было / не было», а «насколько». Для препарата выбери «Доза»: он
        останется в своём разделе, а количество вводится под сеткой, когда отметишь.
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

      <template v-if="kind === 'number' || kind === 'dose'">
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
            <input v-model="draft.unit" type="text" placeholder="мг" class="field px-3 py-2.5 text-[15px]" />
          </label>
        </div>
      </template>

      <!-- Шкале-событию (препарат) «наверху формы» не нужно: она живёт в сетке
           раздела, доза появляется под ней, когда отметишь. -->
      <label v-if="(kind === 'rating' || kind === 'number') && effects.length === 0" class="flex items-center gap-3 py-1">
        <span class="flex-1 flex flex-col">
          <span class="text-[15px] text-fg">Наверху формы дня</span>
          <span class="text-xs text-fg-subtle">Иначе — в свёрнутом блоке «Ещё»</span>
        </span>
        <input v-model="draft.pinned" type="checkbox" class="switch" />
      </label>
    </section>

    <PrevDaySwitch v-if="canPrevDay && kind === 'none'" v-model="prevDay" />

    <section v-if="targets.length" class="flex flex-col gap-2 pt-2">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Влияет на шкалы</h3>
      <p class="-mt-1 text-sm text-fg-subtle">
        В дни, когда эта отметка стоит, у выбранных шкал появится стрелка в её цвет — на графиках, в
        календаре и в ленте. Видно, что шкала сдвинулась из-за таблетки, а не сама. Насколько
        сильно — не спрашиваем: к препаратам вырабатывается привыкание, и сила меняется.
      </p>

      <EffectsEditor v-model="effects" :targets="targets" :prev-day="asPrevDay" />
    </section>

    <button type="button" @click="done" class="btn-primary w-full py-3 text-[15px]">Готово</button>
  </Sheet>
</template>
