<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import StreakCard from '../components/StreakCard.vue'
import StreakSheet from '../components/StreakSheet.vue'
import SyncStatus from '../components/SyncStatus.vue'
import { toggleTagOnDate } from '../lib/db'
import { runSync } from '../lib/sync'
import { firstUrgent, useStreaks, type StreakItem } from '../lib/useStreaks'

const router = useRouter()
const { items, entryByDate, today } = useStreaks()
const sheetOpen = ref(false)

const urgentId = computed(() => firstUrgent(items.value ?? [], entryByDate.value, today.value))

/** Тап по сегодняшнему кружку: отметить сразу, а где нельзя — открыть день. */
async function onToday(item: StreakItem) {
  if (item.quickTagId === null) {
    router.push(`/day/${today.value}`)
    return
  }
  await toggleTagOnDate(item.quickTagId, today.value)
  void runSync()
}
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-32 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-3">
      <PageHeader title="Стрики" class="mb-2">
        <SyncStatus />
      </PageHeader>

      <section v-if="items?.length === 0" class="card px-5 pt-7 pb-5 flex flex-col gap-5">
        <div aria-hidden="true" class="flex justify-between px-3">
          <span v-for="i in 7" :key="i" class="w-7 h-7 rounded-full border-[1.5px] border-dashed border-fg-faint" />
        </div>
        <div class="flex flex-col gap-1.5 text-center">
          <h2 class="text-[17px] font-semibold text-fg">Стриков пока нет</h2>
          <p class="text-sm text-fg-subtle">
            Выберите отметку и решите, как часто её делать или не делать. Дальше стрик считается по дневнику.
          </p>
        </div>
        <button type="button" @click="sheetOpen = true" class="btn-primary w-full py-3.5 text-[15px]">Новый стрик</button>
      </section>

      <template v-else-if="items">
        <StreakCard
          v-for="item in items"
          :key="item.streak.id"
          :item="item"
          :entry-by-date="entryByDate"
          :today="today"
          :urgent="item.streak.id === urgentId"
          @today="onToday(item)"
        />
        <button
          type="button"
          @click="sheetOpen = true"
          class="btn-secondary h-[46px] flex items-center justify-center gap-2 text-sm"
        >
          <Plus :size="16" /> Новый стрик
        </button>
      </template>
    </div>

    <StreakSheet v-model:open="sheetOpen" :streak="null" />
  </main>
</template>
