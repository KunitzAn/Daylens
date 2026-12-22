<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ICON_GROUPS, resolveIcon } from '../lib/icons'

defineProps<{ modelValue: string; color?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const open = ref(false)
const query = ref('')

// Список открывался всегда вниз и у нижних действий в форме наполовину
// уезжал за край экрана. Перед открытием меряем, где больше места, и
// раскрываемся в эту сторону, а высоту списка подрезаем под то, что есть.
const trigger = ref<HTMLElement | null>(null)
const dropUp = ref(false)
const listMaxHeight = ref(256)

/** Поле поиска, отступы и заголовок — всё, что в карточке занимает место помимо списка. */
const CHROME_PX = 92
const MIN_LIST_PX = 150
const MAX_LIST_PX = 320
const EDGE_GAP_PX = 12

function toggle() {
  open.value = !open.value
  if (!open.value) return

  const rect = trigger.value?.getBoundingClientRect()
  if (!rect) return
  const below = window.innerHeight - rect.bottom - EDGE_GAP_PX
  const above = rect.top - EDGE_GAP_PX

  // Вверх разворачиваемся, только если снизу и правда тесно, а сверху
  // просторнее: иначе список прыгал бы вверх при малейшем недостатке места.
  dropUp.value = below < MIN_LIST_PX + CHROME_PX && above > below
  const room = (dropUp.value ? above : below) - CHROME_PX
  listMaxHeight.value = Math.min(MAX_LIST_PX, Math.max(MIN_LIST_PX, room))
}

// Ищем и по английскому имени иконки, и по русской подписи группы:
// совпало название группы — показываем её целиком.
const filteredGroups = computed(() => {
  const q = query.value.trim().toLowerCase()
  return ICON_GROUPS.map((group) => {
    const names = Object.keys(group.icons)
    if (!q || group.label.toLowerCase().includes(q)) return { label: group.label, names }
    return { label: group.label, names: names.filter((n) => n.toLowerCase().includes(q)) }
  }).filter((group) => group.names.length > 0)
})

watch(open, (isOpen) => {
  if (!isOpen) query.value = ''
})

function pick(name: string) {
  emit('update:modelValue', name)
  open.value = false
}
</script>

<template>
  <div class="relative shrink-0">
    <button
      ref="trigger"
      type="button"
      @click="toggle"
      aria-label="Выбрать иконку"
      class="press w-11 h-11 rounded-control flex items-center justify-center"
      :style="{
        backgroundColor: `color-mix(in oklab, ${color ?? '#78716c'} 14%, var(--muted))`,
        color: color ?? 'var(--fg-muted)',
      }"
    >
      <component :is="resolveIcon(modelValue)" :size="20" />
    </button>

    <template v-if="open">
      <div class="fixed inset-0 z-40" @click="open = false" />
      <div
        class="absolute z-50 w-72 p-3 bg-sheet border border-line rounded-card shadow-float flex flex-col gap-2"
        :class="dropUp ? 'bottom-full mb-2' : 'top-full mt-2'"
      >
        <input
          v-model="query"
          type="text"
          placeholder="Поиск: спорт, еда, coffee…"
          autofocus
          class="field px-3 py-2 text-sm"
        />

        <!-- overscroll-contain: долистав список до конца, палец не утаскивает
             за собой страницу под открытым пикером. -->
        <div
          class="overflow-y-auto overscroll-contain flex flex-col gap-2"
          :style="{ maxHeight: `${listMaxHeight}px` }"
        >
          <section v-for="group in filteredGroups" :key="group.label" class="flex flex-col gap-1">
            <h3 class="text-[11px] font-semibold uppercase tracking-wide text-fg-subtle sticky top-0 bg-sheet py-1">{{ group.label }}</h3>
            <div class="grid grid-cols-6 gap-2">
              <button
                v-for="name in group.names"
                :key="name"
                type="button"
                :title="name"
                @click="pick(name)"
                class="w-9 h-9 rounded-[10px] flex items-center justify-center hover:bg-muted"
                :class="name === modelValue ? 'bg-muted ring-1 ring-fg-faint' : ''"
              >
                <component :is="resolveIcon(name)" :size="18" :style="{ color: color ?? 'var(--fg-muted)' }" />
              </button>
            </div>
          </section>
          <p v-if="filteredGroups.length === 0" class="text-center text-xs text-fg-subtle py-4">
            Ничего не найдено
          </p>
        </div>
      </div>
    </template>
  </div>
</template>
