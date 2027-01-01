<script setup lang="ts">
/** «Всегда за предыдущий день» — в настройках отметки и по долгому нажатию в форме дня. */
const model = defineModel<boolean>({ required: true })
</script>

<template>
  <label class="flex items-center gap-3 py-1">
    <span class="flex-1 flex flex-col">
      <span class="text-[15px] text-fg">Всегда за предыдущий день</span>
      <span class="text-xs leading-snug text-fg-subtle">
        Для того, что бывает ночью. Отмечено 1 января — значит, в ночь с 31 на 1, и засчитается 31 декабря
      </span>
    </span>
    <input v-model="model" type="checkbox" class="switch" />
  </label>
</template>
