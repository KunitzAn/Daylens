<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { authChecked, me } from '../lib/auth'
import { lastSyncError, pendingCount, syncing } from '../lib/sync'
</script>

<template>
  <!-- Пока сессия не проверена, не утверждаем ничего: проверка идёт фоном
       после mount (см. main.ts), и без этой заслонки каждый холодный старт
       на секунду показывал бы «Войти» уже вошедшему человеку. -->
  <span v-if="!authChecked" class="shrink-0" />
  <RouterLink
    v-else-if="!me"
    to="/login"
    class="shrink-0 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-fg-muted"
  >
    Войти
  </RouterLink>
  <div v-else class="shrink-0 min-w-0 max-w-[55%] flex items-center gap-1.5 text-xs text-fg-subtle">
    <!-- Точка — статус одним взглядом; слова — для тех, кто вчитывается. -->
    <span
      class="w-1.5 h-1.5 rounded-full shrink-0"
      :class="
        syncing
          ? 'bg-fg-faint animate-pulse'
          : lastSyncError
            ? 'bg-amber-500'
            : pendingCount > 0
              ? 'bg-fg-faint'
              : 'bg-emerald-500'
      "
    />
    <span class="truncate" :title="me.email">
      <template v-if="syncing">Синхронизация…</template>
      <template v-else-if="lastSyncError">Синк не удался, попробую снова</template>
      <template v-else-if="pendingCount > 0">Ждут отправки: {{ pendingCount }}</template>
      <template v-else>Синхронизировано</template>
    </span>
  </div>
</template>
