<script setup lang="ts">
import { DrawerContent, DrawerDescription, DrawerOverlay, DrawerPortal, DrawerRoot, DrawerTitle } from 'reka-ui'

/**
 * Нижняя шторка. Drawer из Reka UI даёт поведение: смахивание вниз, фокус,
 * блокировку прокрутки под шторкой, закрытие по тапу мимо. Внешний вид и
 * движение — в style.css (.sheet, .sheet-overlay).
 *
 * Управляется только через v-model:open и остаётся смонтированной: если
 * обернуть её в v-if снаружи, анимация закрытия обрывалась бы на полпути —
 * родитель убирал бы шторку раньше, чем она успевала уехать вниз.
 */
const props = defineProps<{
  title: string
  description?: string
  /**
   * Не ставить фокус на первое поле при открытии. Нужно, если оно — список:
   * iPhone от фокуса сразу его раскрывает.
   */
  noAutofocus?: boolean
}>()
const open = defineModel<boolean>('open', { required: true })

/** Фокус всё же забираем внутрь шторки: иначе он остался бы на кнопке под ней. */
function onOpenAutoFocus(event: Event) {
  if (!props.noAutofocus) return
  event.preventDefault()
  ;(event.target as HTMLElement).focus({ preventScroll: true })
}

function close() {
  open.value = false
}
</script>

<template>
  <DrawerRoot v-model:open="open">
    <DrawerPortal>
      <DrawerOverlay class="sheet-overlay" />
      <DrawerContent class="sheet" @open-auto-focus="onOpenAutoFocus">
        <div class="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-fg-faint/70" aria-hidden="true" />
        <div class="px-5 pt-4 pb-6 overflow-y-auto overscroll-contain flex flex-col gap-3">
          <DrawerTitle class="text-base font-semibold text-fg">{{ title }}</DrawerTitle>
          <DrawerDescription v-if="description" class="-mt-2 text-sm text-fg-subtle">
            {{ description }}
          </DrawerDescription>
          <slot :close="close" />
        </div>
      </DrawerContent>
    </DrawerPortal>
  </DrawerRoot>
</template>
