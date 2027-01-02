<script setup lang="ts">
import { ChevronDown, Clock } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { capitalizeFirst, defaultEntryDate, formatDateWithWeekday } from '../lib/date'
import { db, type Category, type Entry, type Tag } from '../lib/db'
import { resolveIcon } from '../lib/icons'
import { useNightCutoff } from '../lib/nightCutoff'
import { formatHour, pointsOf, savePointsAt } from '../lib/points'
import { formatNumber } from '../lib/scales'
import { runSync } from '../lib/sync'
import HourSelect from './HourSelect.vue'
import RatingInput from './RatingInput.vue'
import Sheet from './Sheet.vue'

/**
 * «Как сейчас?» — точки шкал за один час, не открывая весь день. Показывает
 * то, что на этот час уже записано, поэтому повторная запись в тот же час —
 * видимая правка, а не тихая замена.
 */
const props = defineProps<{ scales: Tag[]; categoriesById: Map<string, Category> }>()
const open = defineModel<boolean>('open', { required: true })

const cutoff = useNightCutoff()
const date = ref('')
const hour = ref(0)
const entry = ref<Entry | undefined>(undefined)
/** Только то, что трогали здесь; null — точку убрали. */
const edits = ref<Record<string, number | null>>({})
const showAll = ref(false)

// День и час запоминаем при открытии: шторка могла провисеть до полуночи.
watch(open, async (isOpen) => {
  if (!isOpen) return
  const now = new Date()
  date.value = defaultEntryDate(cutoff.value, now)
  hour.value = now.getHours()
  edits.value = {}
  showAll.value = false
  const found = await db.entries.where('date').equals(date.value).first()
  entry.value = found?.deletedAt === null ? found : undefined
})

const pinned = computed(() => props.scales.filter((t) => t.scale!.pinned))
const visible = computed(() => (showAll.value || pinned.value.length === 0 ? props.scales : pinned.value))
const hiddenScales = computed(() => props.scales.filter((t) => !visible.value.includes(t)))

const rows = computed(() =>
  visible.value.map((tag) => {
    const points = pointsOf(entry.value, tag.id)
    const saved = points.find((p) => p.hour === hour.value)?.value ?? null
    return {
      tag,
      color: props.categoriesById.get(tag.categoryId)?.color ?? '#78716c',
      value: tag.id in edits.value ? edits.value[tag.id]! : saved,
      earlier: points
        .filter((p) => p.hour !== hour.value)
        .map((p) => `${formatHour(p.hour)} — ${formatNumber(p.value)}`)
        .join(', '),
    }
  }),
)

const canSave = computed(() => Object.keys(edits.value).length > 0)

async function save() {
  if (!canSave.value) return
  await savePointsAt(date.value, hour.value, { ...edits.value }, cutoff.value)
  open.value = false
  void runSync()
}
</script>

<template>
  <Sheet v-model:open="open" title="Как сейчас?" no-autofocus>
    <div class="-mt-1 flex items-center justify-between gap-3">
      <p class="text-sm text-fg-subtle">{{ capitalizeFirst(formatDateWithWeekday(date)) }}</p>
      <span class="h-9 rounded-full bg-muted px-3 inline-flex items-center gap-1.5 text-sm font-semibold text-fg">
        <Clock :size="15" class="text-fg-subtle" />
        <HourSelect :model-value="hour" @update:model-value="hour = $event ?? hour" label="Час" />
      </span>
    </div>

    <div v-for="row in rows" :key="row.tag.id" class="flex flex-col gap-2 pt-1">
      <div class="flex items-center gap-2">
        <component :is="resolveIcon(row.tag.icon)" :size="16" :stroke-width="2.2" class="shrink-0" :style="{ color: row.color }" />
        <span class="shrink-0 text-sm font-semibold text-fg">{{ row.tag.name }}</span>
        <span class="flex-1 min-w-0 truncate text-right text-xs text-fg-subtle tabular-nums">{{ row.earlier }}</span>
      </div>
      <RatingInput
        :model-value="row.value"
        @update:model-value="edits = { ...edits, [row.tag.id]: $event }"
        :scale="row.tag.scale!"
        :color="row.color"
        :label="row.tag.name"
      />
    </div>

    <button
      v-if="hiddenScales.length"
      type="button"
      @click="showAll = true"
      class="flex items-center gap-2 py-2 text-left"
    >
      <span class="text-sm font-semibold text-fg">Ещё</span>
      <span class="flex-1 min-w-0 truncate text-xs text-fg-subtle">{{ hiddenScales.map((t) => t.name).join(', ') }}</span>
      <ChevronDown :size="18" class="text-fg-subtle shrink-0" />
    </button>

    <button type="button" :disabled="!canSave" @click="save" class="btn-primary w-full mt-1 py-3.5 text-[15px]">
      Записать
    </button>
  </Sheet>
</template>
