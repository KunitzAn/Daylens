import { useRouter } from 'vue-router'

/**
 * «Назад» внутри приложения. Не `history.length`: начальный about:blank
 * вкладки тоже считается записью, и «назад» уводил бы из приложения.
 * vue-router держит в state.back путь предыдущего экрана *внутри*
 * приложения — null, если зашли сюда напрямую (закладка, холодный старт PWA
 * на этом маршруте). Тогда идём на заданный запасной экран.
 */
export function useGoBack(fallback: string): () => void {
  const router = useRouter()
  return () => {
    const previous = router.options.history.state.back
    if (typeof previous === 'string') router.back()
    else router.push(fallback)
  }
}
