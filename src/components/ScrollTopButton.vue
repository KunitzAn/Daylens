<script setup lang="ts">
import { ArrowUp } from '@lucide/vue'
import { onScopeDispose, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

/**
 * «Наверх» — к новым записям. Появляется, когда экран прокручен дальше, чем
 * на высоту окна; полупрозрачная, чтобы не спорить с содержимым, под пальцем
 * и курсором — непрозрачная.
 */
defineProps<{ aboveTabBar: boolean }>()
const route = useRoute()
const visible = ref(false)

function update() {
  visible.value = window.scrollY > window.innerHeight
}
window.addEventListener('scroll', update, { passive: true })
onScopeDispose(() => window.removeEventListener('scroll', update))
watch(() => route.path, () => (visible.value = false))

function toTop() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
}
</script>

<template>
  <Transition name="to-top">
    <div v-if="visible" class="fixed inset-x-0 bottom-0 z-20 pointer-events-none">
      <div
        class="mx-auto max-w-md px-4 flex justify-end"
        :class="
          aboveTabBar
            ? 'pb-[calc(max(1rem,env(safe-area-inset-bottom))+70px)]'
            : 'pb-[max(1rem,env(safe-area-inset-bottom))]'
        "
      >
        <button
          type="button"
          aria-label="Наверх"
          @click="toTop"
          class="pointer-events-auto mr-[5px] w-12 h-12 rounded-full border border-line bg-surface text-fg shadow-float flex items-center justify-center opacity-55 transition-[opacity,scale] duration-200 hover:opacity-100 focus-visible:opacity-100 active:opacity-100 active:scale-95"
        >
          <ArrowUp :size="22" :stroke-width="2.2" />
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.to-top-enter-active,
.to-top-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.to-top-enter-from,
.to-top-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
