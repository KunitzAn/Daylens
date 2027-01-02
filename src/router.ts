import { createRouter, createWebHistory } from 'vue-router'
import CalendarView from './views/CalendarView.vue'
import CategoriesSettingsView from './views/CategoriesSettingsView.vue'
import CategoryEditView from './views/CategoryEditView.vue'
import EntryView from './views/EntryView.vue'
import FeedView from './views/FeedView.vue'
import LoginView from './views/LoginView.vue'
import MoodStatsView from './views/MoodStatsView.vue'
import MoreView from './views/MoreView.vue'
import ScaleStatsView from './views/ScaleStatsView.vue'
import StatsView from './views/StatsView.vue'
import StreaksView from './views/StreaksView.vue'
import StreakView from './views/StreakView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** Таб-бар показываем только на четырёх основных экранах. */
    tabBar?: boolean
  }
}

/**
 * Экран рисуется раньше, чем приходят записи из базы: прокрутить сразу —
 * упереться в пустую страницу и остаться вверху. Ждём, пока прежний экран
 * уйдёт, а новый дорастёт до нужного места, но не дольше полсекунды.
 */
async function whenTallEnough<T extends { top: number }>(saved: T): Promise<T> {
  const until = performance.now() + 500
  const ready = () =>
    !document.querySelector('.page-leave-active') &&
    document.documentElement.scrollHeight >= saved.top + window.innerHeight
  while (!ready() && performance.now() < until) await new Promise((resolve) => setTimeout(resolve, 16))
  return saved
}

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'feed', component: FeedView, meta: { tabBar: true } },
    { path: '/streaks', name: 'streaks', component: StreaksView, meta: { tabBar: true } },
    { path: '/stats', name: 'stats', component: StatsView, meta: { tabBar: true } },
    { path: '/calendar', name: 'calendar', component: CalendarView, meta: { tabBar: true } },

    // Открываются поверх табов, со своей кнопкой «назад»
    { path: '/more', name: 'more', component: MoreView },
    { path: '/streaks/:id', name: 'streak', component: StreakView, props: true },
    { path: '/day/:date', name: 'day', component: EntryView, props: true },
    { path: '/stats/mood/:level', name: 'mood-stats', component: MoodStatsView, props: true },
    { path: '/stats/scale/:id', name: 'scale-stats', component: ScaleStatsView, props: true },
    { path: '/settings/categories', name: 'categories-settings', component: CategoriesSettingsView },
    { path: '/categories/new', name: 'category-new', component: CategoryEditView },
    {
      path: '/categories/:id/edit',
      name: 'category-edit',
      component: CategoryEditView,
      props: true,
    },
    // не требует сессии для показа — сам логин, страница обязана быть публичной
    { path: '/login', name: 'login', component: LoginView },
  ],
  // Переход на новый экран начинается сверху, «назад» возвращает туда, где был.
  scrollBehavior: (_to, _from, saved) => (saved ? whenTallEnough(saved) : { top: 0 }),
})
