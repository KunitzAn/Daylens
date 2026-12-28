<script setup lang="ts">
import { ChevronRight, Fingerprint, LayoutGrid, LogOut, Trash2 } from '@lucide/vue'
import { onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import TimesStepper from '../components/TimesStepper.vue'
import { logout, me } from '../lib/auth'
import {
  listPasskeys,
  passkeyAvailable,
  PasskeyCancelled,
  registerPasskey,
  removePasskey,
  type PasskeyInfo,
} from '../lib/passkey'
import { formatDateHuman } from '../lib/date'
import { NIGHT_CUTOFF_MAX, useNightCutoff } from '../lib/nightCutoff'

const nightCutoff = useNightCutoff()

const links = [{ to: '/settings/categories', label: 'Разделы и отметки', icon: LayoutGrid }]

// Офлайн-копия готова, когда страницей управляет service worker — он
// активируется, только скачав приложение целиком. Пока не готова,
// выключать интернет и перезапускать приложение бесполезно: iOS пойдёт
// в сеть и покажет свою ошибку вместо дневника. Без этого статуса
// понять, дождалась установка или нет, было нечем.
const offlineReady = ref(false)
if ('serviceWorker' in navigator) {
  offlineReady.value = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    offlineReady.value = !!navigator.serviceWorker.controller
  })
}

// --- Вход по Face ID ---
const canUsePasskey = ref(false)
const keys = ref<PasskeyInfo[]>([])
const keysLoaded = ref(false)
const passkeyBusy = ref(false)
const passkeyError = ref<string | null>(null)

async function refreshKeys() {
  if (!me.value) {
    keys.value = []
    keysLoaded.value = true
    return
  }
  try {
    keys.value = await listPasskeys()
  } catch {
    // Нет сети — просто не показываем список, экран от этого не ломается.
    keys.value = []
  } finally {
    keysLoaded.value = true
  }
}

onMounted(async () => {
  canUsePasskey.value = await passkeyAvailable()
  await refreshKeys()
})
// Вошли/вышли уже на этом экране — список ключей больше не про того человека.
watch(me, refreshKeys)

async function addKey() {
  passkeyBusy.value = true
  passkeyError.value = null
  try {
    await registerPasskey()
    await refreshKeys()
  } catch (err) {
    if (!(err instanceof PasskeyCancelled)) {
      passkeyError.value = 'Не получилось завести ключ. Попробуйте ещё раз.'
    }
  } finally {
    passkeyBusy.value = false
  }
}

async function dropKey(key: PasskeyInfo) {
  if (!confirm('Удалить этот ключ? Входить по Face ID на этом устройстве больше не выйдет.')) return
  passkeyBusy.value = true
  passkeyError.value = null
  try {
    await removePasskey(key.id)
    await refreshKeys()
  } catch {
    passkeyError.value = 'Не получилось удалить ключ.'
  } finally {
    passkeyBusy.value = false
  }
}
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-12 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-6">
      <PageHeader title="Настройки" back="/" />

      <nav class="card overflow-hidden divide-y divide-line">
        <RouterLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          class="flex items-center gap-3 px-4 py-3.5 text-[15px] text-fg active:bg-muted transition-colors"
        >
          <component :is="link.icon" :size="19" class="text-fg-subtle" />
          <span class="flex-1">{{ link.label }}</span>
          <ChevronRight :size="16" class="text-fg-faint" />
        </RouterLink>
      </nav>

      <section class="flex flex-col gap-2">
        <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Запись ночью</h2>
        <div class="card p-4 flex flex-col gap-3">
          <TimesStepper
            v-model="nightCutoff"
            :min="0"
            :max="NIGHT_CUTOFF_MAX"
            :label="nightCutoff ? `До ${nightCutoff}:00 — за вчера` : 'Всегда за сегодня'"
          />
          <p class="text-sm text-fg-subtle">
            {{
              nightCutoff
                ? `До ${nightCutoff}:00 карточка «Как прошёл день?» и «+» в правом верхнем углу «Записей» открывают вчерашний день, а с ${nightCutoff}:00 — сегодняшний.`
                : 'Карточка «Как прошёл день?» и «+» в правом верхнем углу «Записей» всегда открывают сегодняшний день.'
            }}
            «+» внизу по-прежнему спросит, за какой день.
          </p>
        </div>
      </section>

      <section class="flex flex-col gap-2">
        <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Аккаунт</h2>

        <div v-if="me" class="card overflow-hidden divide-y divide-line">
          <p class="selectable px-4 py-3.5 text-[15px] text-fg truncate">{{ me.email }}</p>
          <button
            type="button"
            @click="logout"
            class="w-full flex items-center gap-3 px-4 py-3.5 text-[15px] text-red-600 dark:text-red-400 active:bg-muted"
          >
            <LogOut :size="19" />
            Выйти
          </button>
        </div>

        <RouterLink
          v-else
          to="/login"
          class="card flex items-center gap-3 px-4 py-3.5 text-[15px] text-fg active:bg-muted"
        >
          <span class="flex-1">Войти — синхронизация между устройствами</span>
          <ChevronRight :size="16" class="text-fg-faint" />
        </RouterLink>
      </section>

      <!-- Только для вошедших: ключ привязывается к аккаунту, без него привязывать
           не к чему. И только там, где есть встроенный аутентификатор. -->
      <section v-if="me && canUsePasskey && keysLoaded" class="flex flex-col gap-2">
        <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Вход по Face ID</h2>

        <div v-if="keys.length === 0" class="card p-4 flex flex-col gap-3">
          <p class="text-sm text-fg-muted">
            Чтобы не вводить почту и код заново после переустановки приложения. Ключ хранится
            в связке ключей iCloud, а не в приложении — он переживёт и очистку Safari, и
            новый телефон.
          </p>
          <button
            type="button"
            :disabled="passkeyBusy"
            @click="addKey"
            class="btn-primary w-full py-3 flex items-center justify-center gap-2 text-[15px]"
          >
            <Fingerprint :size="18" />
            {{ passkeyBusy ? 'Минутку…' : 'Включить вход по Face ID' }}
          </button>
        </div>

        <template v-else>
          <div class="card overflow-hidden divide-y divide-line">
            <div v-for="key in keys" :key="key.id" class="px-4 py-3 flex items-center gap-3">
              <Fingerprint :size="19" class="text-fg-subtle shrink-0" />
              <div class="min-w-0 flex-1">
                <p class="text-[15px] text-fg truncate">{{ key.label ?? 'Ключ' }}</p>
                <p class="text-xs text-fg-subtle">добавлен {{ formatDateHuman(key.createdAt.slice(0, 10)) }}</p>
              </div>
              <button
                type="button"
                :aria-label="`Удалить ключ ${key.label ?? ''}`"
                :disabled="passkeyBusy"
                @click="dropKey(key)"
                class="w-9 h-9 rounded-full flex items-center justify-center text-fg-faint hover:text-red-600 shrink-0 disabled:opacity-40"
              >
                <Trash2 :size="17" />
              </button>
            </div>
          </div>
          <button
            type="button"
            :disabled="passkeyBusy"
            @click="addKey"
            class="px-1 text-sm font-medium text-fg-muted self-start underline underline-offset-2 disabled:opacity-40"
          >
            Добавить ещё одно устройство
          </button>
        </template>

        <p v-if="passkeyError" class="px-1 text-sm text-red-600 dark:text-red-400">{{ passkeyError }}</p>
      </section>

      <section class="flex flex-col gap-2">
        <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Офлайн</h2>
        <div class="card p-4 flex flex-col gap-1">
          <p class="flex items-center gap-2 text-[15px] text-fg">
            <span class="w-2 h-2 rounded-full" :class="offlineReady ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'" />
            Работа без интернета: {{ offlineReady ? 'готова' : 'ещё загружается' }}
          </p>
          <p class="text-sm text-fg-subtle">
            {{
              offlineReady
                ? 'Дневник откроется и без сети — записи хранятся на устройстве.'
                : 'Подержите приложение открытым с интернетом, пока статус не сменится на «готова».'
            }}
          </p>
        </div>
      </section>
    </div>
  </main>
</template>
