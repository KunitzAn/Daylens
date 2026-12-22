<script setup lang="ts">
import { BarChart3, CalendarDays, MoreHorizontal, NotebookPen, Plus } from '@lucide/vue'
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import PickDaySheet from './PickDaySheet.vue'

const router = useRouter()
const route = useRoute()
const pickingDay = ref(false)

const tabs = [
  { to: '/', label: 'Записи', icon: NotebookPen },
  { to: '/stats', label: 'Статистика', icon: BarChart3 },
  { to: '/calendar', label: 'Календарь', icon: CalendarDays },
  { to: '/more', label: 'Больше', icon: MoreHorizontal },
]

const activeIndex = computed(() => tabs.findIndex((t) => t.to === route.path))

function openDay(date: string) {
  pickingDay.value = false
  router.push(`/day/${date}`)
}
</script>

<template>
  <div class="fixed bottom-0 inset-x-0 z-30 pointer-events-none">
    <div class="mx-auto max-w-md px-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex items-end gap-3">
      <nav
        class="glass pointer-events-auto relative flex-1 grid grid-cols-4 rounded-[22px] border border-line p-1.5 shadow-float"
      >
        <!-- Подложка активной вкладки переезжает между ними, а не мигает:
             одна плашка, сдвиг на свою ширину по индексу вкладки. -->
        <span
          v-if="activeIndex >= 0"
          aria-hidden="true"
          class="absolute top-1.5 bottom-1.5 left-1.5 rounded-2xl bg-muted transition-transform duration-300 ease-[cubic-bezier(.3,1.25,.5,1)]"
          :style="{ width: 'calc((100% - 12px) / 4)', transform: `translateX(${activeIndex * 100}%)` }"
        />
        <RouterLink
          v-for="(tab, i) in tabs"
          :key="tab.to"
          :to="tab.to"
          class="press relative z-10 flex flex-col items-center gap-1 py-1.5 transition-colors"
          :class="i === activeIndex ? 'text-fg' : 'text-fg-subtle'"
        >
          <component :is="tab.icon" :size="20" :stroke-width="i === activeIndex ? 2.2 : 1.8" />
          <span class="text-[10px] leading-none" :class="i === activeIndex ? 'font-semibold' : 'font-medium'">
            {{ tab.label }}
          </span>
        </RouterLink>
      </nav>

      <!-- «+» само спрашивает «за какой день», а «Сегодня» — первый и самый
           быстрый вариант в шторке: обычный ежедневный путь длиннее не стал. -->
      <button
        type="button"
        aria-label="Добавить запись"
        @click="pickingDay = true"
        class="btn-primary pointer-events-auto w-[58px] h-[58px] shrink-0 rounded-full! flex items-center justify-center shadow-float"
      >
        <Plus :size="26" :stroke-width="2.2" />
      </button>
    </div>
  </div>

  <PickDaySheet v-model:open="pickingDay" @pick="openDay" />
</template>
