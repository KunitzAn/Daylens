<script setup lang="ts">
import { computed } from 'vue'
import DayEntryForm from '../components/DayEntryForm.vue'
import PageHeader from '../components/PageHeader.vue'
import { isFutureDate, todayLocalDate } from '../lib/date'
import { useGoBack } from '../lib/nav'

const props = defineProps<{ date?: string }>()
const goBack = useGoBack('/')

// Будущие дни недоступны — подстраховываемся и здесь, не только в UI
// календаря, откуда сюда попадают.
const date = computed(() => {
  const requested = props.date ?? todayLocalDate()
  return isFutureDate(requested) ? todayLocalDate() : requested
})
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1rem,env(safe-area-inset-top))] flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-2">
      <PageHeader back="/" />
      <DayEntryForm :date="date" @saved="goBack" />
    </div>
  </main>
</template>
