<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import type { Category, DayEvent, EventKind, Tag, TagEffect } from '../lib/db'
import { EVENT_KINDS, likelyDirection } from '../lib/events'
import { defaultLagFor, directionArrow } from '../lib/scales'
import Sheet from './Sheet.vue'

/**
 * Приятное или неприятное событие дня. Обязателен только сам тип; пояснение
 * и «на что повлияло» — по желанию. Влияние разовое, для этого события, и
 * нигде больше не запоминается — в отличие от связей препарата.
 */
const props = defineProps<{
  /** null — новое событие. */
  event: DayEvent | null
  kind: EventKind
  scales: Tag[]
  sections: { category: Category; tags: Tag[] }[]
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [event: DayEvent]; remove: [] }>()

const note = ref('')
const effects = ref<TagEffect[]>([])
const tagIds = ref<string[]>([])
// Разделы свёрнуты: показываются все, и раскрытыми они заняли бы три экрана.
const openSections = ref<string[]>([])

watch(open, (isOpen) => {
  if (!isOpen) return
  note.value = props.event?.note ?? ''
  effects.value = (props.event?.effects ?? []).map((e) => ({ ...e }))
  tagIds.value = [...(props.event?.tagIds ?? [])]
  openSections.value = []
})

const directionOf = computed(() => new Map(effects.value.map((e) => [e.scaleId, e.direction ?? 'down'])))

/** Тап по кругу: вероятное направление → обратное → не повлияло. */
function cycle(scale: Tag) {
  const likely = likelyDirection(props.kind, scale)
  const current = directionOf.value.get(scale.id)
  const rest = effects.value.filter((e) => e.scaleId !== scale.id)
  if (current && current !== likely) {
    effects.value = rest
    return
  }
  const direction = !current ? likely : likely === 'up' ? 'down' : 'up'
  // Сон — только следующей ночью: прошлая уже была до события.
  effects.value = [...rest, { scaleId: scale.id, lag: defaultLagFor(scale), direction }]
}

function scaleState(scale: Tag): string {
  const direction = directionOf.value.get(scale.id)
  return direction === 'up' ? 'повысило' : direction === 'down' ? 'снизило' : 'не повлияло'
}

const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

function selectedNames(tags: Tag[]): string {
  return tags
    .filter((t) => tagIds.value.includes(t.id))
    .map((t) => t.name)
    .join(', ')
}

function save() {
  emit('save', {
    id: props.event?.id ?? crypto.randomUUID(),
    kind: props.kind,
    note: note.value.trim(),
    effects: effects.value,
    tagIds: tagIds.value,
  })
  open.value = false
}

function remove() {
  emit('remove')
  open.value = false
}
</script>

<template>
  <Sheet v-model:open="open" :title="EVENT_KINDS[kind].title">
    <textarea
      v-model="note"
      rows="2"
      aria-label="Пояснение"
      placeholder="Что случилось (не обязательно)"
      class="field w-full shrink-0 px-3 py-3 text-[16px] leading-snug resize-none"
    />

    <section v-if="scales.length" class="flex flex-col gap-2">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Повлияло на шкалы</h3>
      <p class="-mt-1 text-sm text-fg-subtle">Второй тап — наоборот, третий — убрать.</p>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="scale in scales"
          :key="scale.id"
          type="button"
          :aria-label="`${scale.name}: ${scaleState(scale)}`"
          @click="cycle(scale)"
          class="press rounded-full px-3.5 py-2 text-sm font-semibold transition-colors"
          :class="directionOf.has(scale.id) ? 'bg-ink text-on-ink' : 'bg-muted text-fg-muted'"
        >
          {{ directionOf.has(scale.id) ? `${directionArrow(directionOf.get(scale.id))} ` : '' }}{{ scale.name
          }}{{ scale.scale?.key === 'sleep' ? ' следующей ночью' : '' }}
        </button>
      </div>
    </section>

    <section v-if="sections.length" class="flex flex-col gap-2">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Повлияло на действия и настроения</h3>
      <p class="-mt-1 text-sm text-fg-subtle">Выбранное отметится и в самом дне.</p>
      <div class="card overflow-hidden shadow-none! divide-y divide-line">
        <div v-for="{ category, tags } in sections" :key="category.id">
          <button
            type="button"
            :aria-expanded="openSections.includes(category.id)"
            @click="openSections = toggleIn(openSections, category.id)"
            class="w-full flex items-center gap-2 px-4 py-3 text-left"
          >
            <span class="w-2 h-2 rounded-full shrink-0" :style="{ backgroundColor: category.color }" />
            <span class="shrink-0 max-w-[60%] truncate text-[15px] text-fg">{{ category.name }}</span>
            <!-- Свёрнутый раздел показывает выбранное: иначе его не видно. -->
            <span class="flex-1 min-w-0 truncate text-right text-xs font-semibold text-fg-muted">
              {{ selectedNames(tags) }}
            </span>
            <ChevronDown
              :size="18"
              class="text-fg-subtle shrink-0 transition-transform duration-300"
              :class="openSections.includes(category.id) ? 'rotate-180' : ''"
            />
          </button>
          <div v-if="openSections.includes(category.id)" class="flex flex-wrap gap-1.5 px-4 pb-4">
            <button
              v-for="tag in tags"
              :key="tag.id"
              type="button"
              :aria-pressed="tagIds.includes(tag.id)"
              @click="tagIds = toggleIn(tagIds, tag.id)"
              class="press rounded-full px-3.5 py-2 text-sm font-semibold transition-colors"
              :class="tagIds.includes(tag.id) ? 'bg-ink text-on-ink' : 'bg-muted text-fg-muted'"
            >
              {{ tag.name }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <button type="button" @click="save" class="btn-primary w-full shrink-0 py-3 text-[15px]">
      {{ event ? 'Готово' : 'Добавить' }}
    </button>
    <button
      v-if="event"
      type="button"
      @click="remove"
      class="btn-secondary w-full shrink-0 py-3 text-[15px] text-red-600 dark:text-red-400"
    >
      Удалить событие
    </button>
  </Sheet>
</template>
