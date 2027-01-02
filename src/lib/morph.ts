import { nextTick, ref } from 'vue'
import type { Router } from 'vue-router'

/**
 * Карточка дня (или клетка календаря) раскрывается в запись и сворачивается
 * обратно: на время перехода оба экрана на месте, и верхний виден сквозь
 * окно (clip-path), которое растёт из карточки или сжимается в неё.
 *
 * Не View Transitions API: в WebKit новый экран в нём оставался пустым до
 * самого конца движения, а здесь это обычные элементы.
 */

interface Morph {
  kind: 'open' | 'close'
  date: string
  /** Где была карточка на экране — для раскрытия. */
  from: DOMRect | null
  /** Прокрутка уходящего экрана: он остаётся видимым, но уже вне потока. */
  scrollY: number
  finished: Promise<void>
  finish: () => void
  animation: Animation | null
}

/** Идёт раскрытие: обычный переход между экранами на это время выключен (App.vue). */
export const morphing = ref(false)
let current: Morph | null = null

/** Дольше карточку не ждём: лента читает базу и возвращает прокрутку, обычно это несколько кадров. */
const WAIT_MS = 400
const EASE = 'cubic-bezier(.3, .8, .25, 1)'
const RADIUS = '20px'

const dayOf = (path: string) => path.match(/^\/day\/(\d{4}-\d{2}-\d{2})$/)?.[1]

function tileOf(date: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`[data-day="${date}"]`)
  if (!el) return null
  const { top, bottom } = el.getBoundingClientRect()
  return bottom > 0 && top < window.innerHeight ? el : null
}

async function waitForTile(date: string): Promise<HTMLElement | null> {
  const until = performance.now() + WAIT_MS
  let el = tileOf(date)
  while (!el && performance.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 16))
    el = tileOf(date)
  }
  return el
}

/** Окно в координатах экрана → clip-path элемента, у которого верх экрана на offset ниже его начала. */
function windowOn(el: HTMLElement, rect: { top: number; right: number; bottom: number; left: number }, offset: number, radius: string) {
  const top = rect.top + offset
  const bottom = el.offsetHeight - rect.bottom - offset
  return `inset(${top}px ${window.innerWidth - rect.right}px ${bottom}px ${rect.left}px round ${radius})`
}
const wholeScreen = () => ({ top: 0, right: window.innerWidth, bottom: window.innerHeight, left: 0 })

/** Уходящий экран — вне потока, на том же месте, где его видели. */
function freeze(el: HTMLElement, scrollY: number, zIndex: number) {
  Object.assign(el.style, { position: 'fixed', top: `${-scrollY}px`, left: '0', right: '0', zIndex, pointerEvents: 'none' })
}

async function enter(element: Element, done: () => void) {
  const morph = current
  const el = element as HTMLElement
  if (morph?.kind === 'open' && morph.from) {
    Object.assign(el.style, { position: 'relative', zIndex: '30', background: 'var(--app-bg)' })
    morph.animation = el.animate(
      [
        { clipPath: windowOn(el, morph.from, 0, RADIUS), opacity: 0 },
        { opacity: 1, offset: 0.35 },
        { clipPath: windowOn(el, wholeScreen(), 0, '0px'), opacity: 1 },
      ],
      { duration: 380, easing: EASE },
    )
    await morph.animation.finished.catch(() => {})
    Object.assign(el.style, { position: '', zIndex: '', background: '' })
    morph.finish()
  }
  done()
}

async function leave(element: Element, done: () => void) {
  const morph = current
  const el = element as HTMLElement
  if (morph?.kind === 'open') {
    freeze(el, morph.scrollY, 0)
    await morph.finished
  } else if (morph) {
    freeze(el, morph.scrollY, 30)
    el.style.background = 'var(--app-bg)'
    const tile = await waitForTile(morph.date)
    // Пока ждали, могли уйти на другой экран.
    if (current === morph) {
      const whole = windowOn(el, wholeScreen(), morph.scrollY, '0px')
      morph.animation = el.animate(
        tile
          ? [
              { clipPath: whole, opacity: 1 },
              { opacity: 1, offset: 0.5 },
              { clipPath: windowOn(el, tile.getBoundingClientRect(), morph.scrollY, RADIUS), opacity: 0 },
            ]
          : [{ opacity: 1 }, { opacity: 0 }],
        { duration: tile ? 340 : 160, easing: EASE, fill: 'forwards' },
      )
      await morph.animation.finished.catch(() => {})
    }
    morph.finish()
  }
  done()
}

/** Вместо обычного перехода — для <Transition>, пока morphing. */
export const morphHooks = { css: false, onEnter: enter, onLeave: leave }

export function installMorph(router: Router): void {
  router.beforeResolve(async (to, from) => {
    // Ушли, не дождавшись конца, — доводим прежнее раскрытие сразу.
    if (current) {
      current.animation?.finish()
      current.finish()
      await nextTick()
    }
    const opening = dayOf(to.path)
    const closing = dayOf(from.path)
    const date = opening ?? closing
    // Только «список ↔ день»: с одного дня на другой раскрывать нечего.
    if (!date || (opening && closing)) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Возвращаются не только к спискам: из стрика — к стрику, там карточки дня нет.
    if (closing && !to.meta.tabBar) return
    const tile = opening ? tileOf(date) : null
    if (opening && !tile) return

    let resolve = () => {}
    const finished = new Promise<void>((r) => (resolve = r))
    const morph: Morph = {
      kind: opening ? 'open' : 'close',
      date,
      from: tile?.getBoundingClientRect() ?? null,
      scrollY: window.scrollY,
      finished,
      finish: () => {
        resolve()
        if (current !== morph) return
        current = null
        morphing.value = false
      },
      animation: null,
    }
    current = morph
    morphing.value = true
  })
  // Переход не состоялся — анимировать нечего.
  router.afterEach((_to, _from, failure) => {
    if (failure) current?.finish()
  })
  router.onError(() => current?.finish())
}
