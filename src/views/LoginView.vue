<script setup lang="ts">
import { Fingerprint } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import { ApiError } from '../lib/api'
import { requestLoginCode, verifyLoginCode } from '../lib/auth'
import { loginWithPasskey, passkeyAvailable, PasskeyCancelled } from '../lib/passkey'
import { runSync } from '../lib/sync'

const router = useRouter()

const email = ref('')
const code = ref('')
const step = ref<'email' | 'code'>('email')
const loading = ref(false)
const errorMessage = ref<string | null>(null)

// Кнопку показываем, только если на устройстве есть встроенный аутентификатор.
// Предлагать «вход по Face ID» там, где его нет, — обещание, которое не сдержим.
const canUsePasskey = ref(false)
const passkeyLoading = ref(false)
onMounted(async () => {
  canUsePasskey.value = await passkeyAvailable()
})

async function signInWithPasskey() {
  passkeyLoading.value = true
  errorMessage.value = null
  try {
    await loginWithPasskey()
    void runSync()
    router.push('/')
  } catch (err) {
    // Передумал прикладывать палец — молча возвращаем как было, это не ошибка.
    if (err instanceof PasskeyCancelled) return
    errorMessage.value =
      err instanceof ApiError && err.status === 400
        ? 'Этот ключ не подошёл. Войдите по коду с почты — и ключ можно будет завести заново.'
        : 'Не получилось войти по Face ID. Попробуйте код с почты.'
  } finally {
    passkeyLoading.value = false
  }
}

async function submitEmail() {
  if (!email.value.trim()) return
  loading.value = true
  errorMessage.value = null
  try {
    await requestLoginCode(email.value.trim())
    step.value = 'code'
  } catch {
    errorMessage.value = 'Не получилось отправить письмо. Попробуйте ещё раз чуть позже.'
  } finally {
    loading.value = false
  }
}

async function submitCode() {
  if (!code.value.trim()) return
  loading.value = true
  errorMessage.value = null
  try {
    await verifyLoginCode(email.value.trim(), code.value.trim())
    void runSync()
    router.push('/')
  } catch (err) {
    errorMessage.value =
      err instanceof ApiError && err.status === 400
        ? 'Неверный или устаревший код. Проверьте письмо или запросите новый.'
        : 'Не получилось войти. Попробуйте ещё раз.'
  } finally {
    loading.value = false
  }
}

async function resend() {
  step.value = 'email'
  code.value = ''
  errorMessage.value = null
}
</script>

<template>
  <main class="min-h-dvh px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-12 flex justify-center">
    <div class="w-full max-w-md flex flex-col gap-5">
      <PageHeader title="Вход" back="/" />

      <template v-if="step === 'email'">
        <!-- Первым, до формы: если ключ заведён, это самый короткий путь —
             вводить не нужно вообще ничего. -->
        <template v-if="canUsePasskey">
          <button
            type="button"
            :disabled="passkeyLoading"
            @click="signInWithPasskey"
            class="btn-secondary w-full py-3.5 flex items-center justify-center gap-2 text-[15px] disabled:opacity-40"
          >
            <Fingerprint :size="18" />
            {{ passkeyLoading ? 'Проверяю…' : 'Войти по Face ID' }}
          </button>
          <div class="flex items-center gap-3">
            <span class="h-px flex-1 bg-line" />
            <span class="text-xs text-fg-subtle">или по коду с почты</span>
            <span class="h-px flex-1 bg-line" />
          </div>
        </template>

        <p class="text-sm text-fg-muted">
          Без пароля — пришлём код на почту, введёте его здесь. Пригодится, если открываете
          Daylens на новом устройстве.
        </p>
        <!-- Настоящий <form> с submit-кнопкой, а не просто input с обработчиком:
             iOS опознаёт поле как логин и предлагает почту из карточки «Мои
             данные» в полосе над клавиатурой. Вне формы он это делает заметно
             неохотнее. `contents` — чтобы форма не стала flex-элементом и не
             сломала колонку с gap-6 снаружи. -->
        <form class="contents" @submit.prevent="submitEmail">
          <input
            v-model="email"
            type="email"
            name="email"
            autocomplete="email"
            inputmode="email"
            autocapitalize="none"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint="send"
            placeholder="you@example.com"
            class="field px-4 py-3 text-[15px]"
          />
          <p v-if="errorMessage" class="text-sm text-red-600 dark:text-red-400">{{ errorMessage }}</p>
          <button
            type="submit"
            :disabled="!email.trim() || loading"
            class="btn-primary w-full py-3.5 text-[15px]"
          >
            {{ loading ? 'Отправляю…' : 'Прислать код' }}
          </button>
        </form>
      </template>

      <template v-else>
        <p class="card p-4 text-sm text-fg-muted">
          Отправили код на <strong>{{ email }}</strong> — введите его ниже, действует 15 минут.
        </p>
        <form class="contents" @submit.prevent="submitCode">
          <!-- Скрытая копия почты: по ней iOS понимает, что эти два экрана —
               один вход, и не теряет контекст между шагом с почтой и шагом
               с кодом. -->
          <input type="email" name="email" autocomplete="email" :value="email" hidden readonly />
          <input
            v-model="code"
            type="text"
            name="code"
            inputmode="numeric"
            pattern="[0-9]*"
            maxlength="6"
            placeholder="000000"
            autocomplete="one-time-code"
            enterkeyhint="go"
            class="field px-4 py-3 text-2xl text-center tracking-[0.3em] tabular-nums"
          />
          <p v-if="errorMessage" class="text-sm text-red-600 dark:text-red-400">{{ errorMessage }}</p>
          <button
            type="submit"
            :disabled="!code.trim() || loading"
            class="btn-primary w-full py-3.5 text-[15px]"
          >
            {{ loading ? 'Проверяю…' : 'Войти' }}
          </button>
        </form>
        <button type="button" @click="resend" class="text-sm font-medium text-fg-muted underline underline-offset-2">
          Отправить код ещё раз
        </button>
      </template>
    </div>
  </main>
</template>
