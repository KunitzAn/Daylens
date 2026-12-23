<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { db, type Category, type Tag, type TagEffect } from '../lib/db'
import { doseScale } from '../lib/scales'
import { runSync } from '../lib/sync'
import EffectsEditor from './EffectsEditor.vue'
import IconPicker from './IconPicker.vue'
import Sheet from './Sheet.vue'

/**
 * Препарат целиком в одном месте: название, единица дозы, на какие шкалы
 * влияет. Открывается прямо из формы дня — заводить и править препараты
 * через «Разделы и отметки» не нужно.
 *
 * Хранится это обычной отметкой со шкалой «доза» и связями (`effects`):
 * так препарат сам собой синкается и попадает во всю статистику отметок.
 * Раздел — тот, где уже лежат препараты; если такого нет — «Препараты».
 */
const props = defineProps<{
  /** null — новый препарат. */
  medication: Tag | null
  /** Шкалы-состояния, на которые можно сослаться. */
  targets: Tag[]
  categories: Category[]
  /** Раздел, где уже живут препараты, — туда кладём новый. */
  homeCategoryId: string | null
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [tagId: string] }>()

const UNITS = ['мг', 'г', 'мкг', 'мл', 'таб', 'капс']

const name = ref('')
const icon = ref('Pill')
const unit = ref('мг')
/** false — просто «приняла», без количества (энергетик, витамины). */
const hasDose = ref(true)
const effects = ref<TagEffect[]>([])

watch(open, (isOpen) => {
  if (!isOpen) return
  const m = props.medication
  name.value = m?.name ?? ''
  icon.value = m?.icon ?? 'Pill'
  unit.value = m?.scale?.unit || 'мг'
  hasDose.value = m ? !!m.scale : true
  effects.value = (m?.effects ?? []).map((e) => ({ ...e }))
})

const color = computed(
  () =>
    props.categories.find((c) => c.id === (props.medication?.categoryId ?? props.homeCategoryId))?.color ?? '#e0a24a',
)

const MED_CATEGORY = { name: 'Препараты', color: '#e0a24a' }

async function ensureHomeCategory(now: string): Promise<string> {
  if (props.homeCategoryId) return props.homeCategoryId
  const id = crypto.randomUUID()
  await db.categories.add({
    id,
    name: MED_CATEGORY.name,
    color: MED_CATEGORY.color,
    sortOrder: props.categories.length,
    archivedAt: null,
    updatedAt: now,
  })
  return id
}

async function save() {
  const trimmed = name.value.trim()
  if (!trimmed) return
  const now = new Date().toISOString()
  const m = props.medication
  const scale = !hasDose.value
    ? null
    : m?.scale?.kind === 'dose'
      ? { ...m.scale, unit: unit.value.trim() }
      : doseScale({ unit: unit.value.trim() })
  // Копии, а не реактивные объекты: IndexedDB не клонирует Proxy.
  const plainEffects = effects.value.map((e) => ({ scaleId: e.scaleId, lag: e.lag, direction: e.direction ?? 'down' }))

  let id: string
  if (m) {
    id = m.id
    await db.tags.update(m.id, {
      name: trimmed,
      icon: icon.value,
      scale,
      effects: plainEffects.length ? plainEffects : null,
      updatedAt: now,
    })
  } else {
    id = crypto.randomUUID()
    const categoryId = await ensureHomeCategory(now)
    const siblings = await db.tags.where('categoryId').equals(categoryId).count()
    await db.tags.add({
      id,
      categoryId,
      name: trimmed,
      icon: icon.value,
      sortOrder: siblings,
      archivedAt: null,
      updatedAt: now,
      scale,
      effects: plainEffects.length ? plainEffects : null,
    })
  }
  open.value = false
  emit('saved', id)
  void runSync()
}

async function hide() {
  const m = props.medication
  if (!m) return
  if (!confirm(`Скрыть «${m.name}»? В прошлых записях приём и дозы останутся.`)) return
  const now = new Date().toISOString()
  await db.tags.update(m.id, { archivedAt: now, updatedAt: now })
  open.value = false
  void runSync()
}
</script>

<template>
  <Sheet v-model:open="open" :title="medication ? medication.name : 'Новый препарат'">
    <div class="flex items-center gap-2">
      <IconPicker v-model="icon" :color="color" />
      <input
        v-model="name"
        type="text"
        placeholder="Название, например Диазепам"
        class="field flex-1 min-w-0 px-3 py-3 text-[16px]"
      />
    </div>

    <section class="flex flex-col gap-2">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Единица дозы</h3>
      <div class="flex flex-wrap gap-1.5">
        <button
          type="button"
          @click="hasDose = false"
          class="press rounded-full px-3.5 py-2 text-sm font-semibold transition-colors"
          :class="!hasDose ? 'bg-ink text-on-ink' : 'bg-muted text-fg-muted'"
        >
          без дозы
        </button>
        <button
          v-for="u in UNITS"
          :key="u"
          type="button"
          @click="((unit = u), (hasDose = true))"
          class="press rounded-full px-3.5 py-2 text-sm font-semibold transition-colors"
          :class="hasDose && unit === u ? 'bg-ink text-on-ink' : 'bg-muted text-fg-muted'"
        >
          {{ u }}
        </button>
        <input
          :value="UNITS.includes(unit) ? '' : unit"
          @input="((unit = ($event.target as HTMLInputElement).value), (hasDose = true))"
          type="text"
          placeholder="своя"
          class="field w-20 px-3 py-2 text-[16px]"
          :class="!hasDose || UNITS.includes(unit) ? '' : 'ring-1 ring-fg'"
        />
      </div>
    </section>

    <section v-if="targets.length" class="flex flex-col gap-2">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Влияет на шкалы</h3>
      <p class="-mt-1 text-sm text-fg-subtle">
        В дни приёма у этих шкал появится стрелка в сторону сдвига — на графиках, в календаре и в
        ленте. Таблетку на ночь, которая влияет на сон, отметь «на сон этой ночью»: сон записывается в
        день, когда проснулась.
      </p>
      <EffectsEditor v-model="effects" :targets="targets" />
    </section>

    <button type="button" :disabled="!name.trim()" @click="save" class="btn-primary w-full py-3 text-[15px]">
      {{ medication ? 'Сохранить' : 'Добавить препарат' }}
    </button>
    <button
      v-if="medication"
      type="button"
      @click="hide"
      class="btn-secondary w-full py-3 text-[15px] text-red-600 dark:text-red-400"
    >
      Скрыть препарат
    </button>
  </Sheet>
</template>
