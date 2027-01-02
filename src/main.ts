import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { ensureDefaultCategoriesSeeded } from './lib/db'
import { componentTrace, installErrorOverlay, showError } from './lib/errorOverlay'
import { router } from './router'
import { installMorph } from './lib/morph'
import { ensureDoseKinds, ensureScalesSeeded } from './lib/scales'
import { deviceLinkedToAccount, installSyncTriggers, runSync } from './lib/sync'
import { installUpdates } from './lib/updates'

installErrorOverlay()

async function bootstrap() {
  try {
    // До mount() — только локальное, ничего сетевого. Раньше здесь стоял
    // `await checkSession()` и `await runSync()`: синк обязан был успеть
    // до засева дефолтных разделов, иначе на новом устройстве локальные
    // дефолты дублировались с серверными. Но на iOS в авиарежиме запрос
    // не падает, а висит — и холодный запуск офлайн навсегда застревал
    // до mount(), показывая пустой экран вместо дневника. Это и был тот
    // самый «белый экран без интернета».
    //
    // Порядок «сначала сид, потом pull» безопасен сам по себе: на первом
    // синке устройства mergePulled заменяет локальные разделы и теги
    // серверными целиком, а не мёржит по id (см. sync.ts) — дублей,
    // ради которых тут стояло ожидание, он не даст.
    await ensureDefaultCategoriesSeeded()
    // Шкалы — сразу только на устройстве без аккаунта. Привязанное заводит
    // их после pull (см. runSync), чтобы не завести второй набор, пока не
    // узнало о заведённом на другом устройстве.
    if (!(await deviceLinkedToAccount())) await ensureScalesSeeded()
    await ensureDoseKinds()
  } catch (err) {
    // Локальная подготовка не должна мешать показать приложение: лучше
    // дневник с плашкой ошибки, чем белый экран.
    showError('bootstrap', err)
  }

  const app = createApp(App)
  // Ошибки рендера Vue ловит сам, до window.onerror они не доходят — без
  // этого сломанный экран был бы просто белым. instance и info не выбрасываем:
  // минифицированный стек не говорит ничего, а цепочка компонентов и фаза
  // («render function», «scheduler flush») говорят почти всё.
  app.config.errorHandler = (err, instance, info) =>
    showError('vue', err, `${componentTrace(instance)} · ${info}`)
  router.onError((err) => showError('router', err))
  installMorph(router)
  app.use(router).mount('#app')

  installUpdates(router)
  installSyncTriggers()
  // Сеть — строго после mount и без ожидания. runSync сам проверит сессию
  // и молча ничего не сделает, если её нет или нет интернета.
  void runSync()
}

void bootstrap()
