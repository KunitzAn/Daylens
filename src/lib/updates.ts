import type { Router } from 'vue-router'

/**
 * Доставка новой версии на телефон. Service worker сам скачивает её и сразу
 * берёт управление, но уже открытая страница продолжает работать на старом
 * коде, а PWA на iOS неделями не перезапускается, только сворачивается.
 * Поэтому проверяем обновление при каждом возвращении в приложение и
 * перезагружаем страницу, когда новая версия готова.
 *
 * Перезагрузка — только на основных вкладках и без открытой шторки: на форме
 * дня она стёрла бы незаписанное. Иначе ждём перехода на вкладку.
 */
export function installUpdates(router: Router): void {
  if (!('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker

  // Самая первая установка тоже даёт controllerchange, но это не обновление.
  let hadController = !!sw.controller
  let ready = false

  function reloadIfSafe() {
    if (!ready || !router.currentRoute.value.meta.tabBar) return
    if (document.querySelector('[role="dialog"]')) return
    ready = false
    location.reload()
  }

  sw.addEventListener('controllerchange', () => {
    if (hadController) ready = true
    hadController = true
    reloadIfSafe()
  })
  router.afterEach(() => reloadIfSafe())

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    reloadIfSafe()
    // Без сети update() отклоняется — это нормально, проверим в следующий раз.
    void sw.getRegistration().then((r) => r?.update()).catch(() => {})
  })
}
