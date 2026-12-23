import { getBabelOutputPlugin } from '@rollup/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        // Обход бага JIT в Safari 26: в долгой сессии разбор массива
        // (`let [a, b] = x`) изредка падает с «undefined is not a function
        // (near '...[a,b]...')» — у нас это случилось внутри самого Vue
        // (setFullProps, `let [i, a] = instance.propsOptions`), то есть в
        // коде, который мы не пишем. Тот же класс ошибки — в vuejs/core#16666.
        // Babel переписывает разбор массивов во всём готовом бандле
        // (включая Vue и Reka) на хелпер, который для настоящих массивов
        // берёт элементы по индексу, без протокола итератора — до
        // сломанного пути JIT дело не доходит. Остальной синтаксис не
        // трогаем: только этот плагин, без пресета.
        plugins: [
          getBabelOutputPlugin({
            plugins: ['@babel/plugin-transform-destructuring'],
            compact: true,
          }),
        ],
      },
    },
  },
  server: {
    // `npm run dev:api` поднимает Functions отдельно (wrangler pages dev,
    // порт 8788) — без этого прокси фронтенд на 5183 не видит /api/*.
    proxy: {
      '/api': 'http://localhost:8788',
    },
  },
  plugins: [
    vue(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // apple-touch-icon нужен на старте — из него сделана заглушка в
      // index.html, без него холодный запуск офлайн показал бы пустоту.
      // favicon.svg сюда не входит осознанно: он весит 592 КБ (обведённый
      // растр из imagetracer), а нужен только для вкладки браузера —
      // в офлайн-копии ему делать нечего. favicon.ico (12 КБ) остаётся
      // запасным вариантом и precache-ится обычным правилом.
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      // Иконки манифеста (672 КБ) системе нужны только при «На экран
      // Домой» — а это всегда онлайн. Precache отдаёт страницы из кэша
      // только скачав ВСЁ целиком: на телефоне установка не успевала до
      // того, как приложение закрывали, и холодный запуск офлайн уходил
      // в сеть — там его ловила ошибка Safari вместо дневника.
      includeManifestIcons: false,
      manifest: {
        name: 'Daylens',
        short_name: 'Daylens',
        description: 'Личный трекер настроения',
        start_url: '/',
        display: 'standalone',
        background_color: '#f6f5f3',
        theme_color: '#f6f5f3',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        // /api/* — живые данные, отдавать на них index.html из кэша нельзя
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,jpeg,ico,woff2}'],
        // Всё, что не нужно самому приложению при офлайн-запуске. Размер
        // офлайн-копии здесь не косметика: SW начинает обслуживать
        // страницы, только скачав её целиком, так что каждый лишний
        // мегабайт — это ещё один шанс, что установка не успеет
        // завершиться до того, как приложение закроют (см. README).
        //
        // icons/** — иконки манифеста, нужны системе только при «На экран
        //   Домой», а это всегда онлайн.
        // favicon.svg — 592 КБ ради значка вкладки браузера.
        // Оба остаются обычными файлами в dist/, просто не в install-time
        // кэше.
        //
        // splash/** раньше был здесь же — и зря: iOS берёт картинку сплэша
        // при каждом запуске, и без неё в кэше холодный старт показывал
        // белый экран вместо фона. Теперь сплэши весят 88 КБ на все 22
        // файла вместо 3 МБ (убрали с них фотоиконку, см.
        // scripts/generate-splash.mjs) и спокойно помещаются в precache.
        globIgnores: ['icons/**', 'favicon.svg'],
      },
    }),
  ],
})
