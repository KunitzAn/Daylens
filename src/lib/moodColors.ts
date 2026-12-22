/**
 * Одна палитра настроения на всё приложение — своих палитр больше нет.
 *
 * Шкала диверигрующая: плохое и хорошее — два разных тона (терракота и
 * сине-зелёный), «нормально» посередине — тёплый серый, чтобы не читалось
 * ни как плохо, ни как хорошо. Светлота растёт от краёв к середине, поэтому
 * шкала читается и в оттенках серого, и при дальтонизме. Насыщенность
 * намеренно приглушённая: края — это «плохо» и «хорошо», а не тревога и
 * праздник.
 *
 * Индекс 0 — уровень 1.
 */
export const MOOD_COLORS = ['#b4533e', '#cf7a5c', '#e2a989', '#dcd6cd', '#a9cbbd', '#6aa592', '#367a67']

const FALLBACK = '#a8a29e'

export function moodColor(level: number): string {
  return MOOD_COLORS[level - 1] ?? FALLBACK
}

function luminance(hex: string): number {
  const h = hex.replace('#', '')
  const channel = (i: number) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
}

function contrast(a: number, b: number): number {
  const [hi, lo] = a > b ? [a, b] : [b, a]
  return (hi + 0.05) / (lo + 0.05)
}

const DARK_TEXT = '#1c1917'
const LIGHT_TEXT = '#ffffff'

/**
 * Цвет текста поверх цветной плашки: из двух вариантов берём тот, у
 * которого контраст выше, а не режем по порогу яркости — на средних тонах
 * порог промахивался в сторону худшего.
 */
export function readableTextOn(background: string): string {
  const bg = luminance(background)
  return contrast(bg, luminance(DARK_TEXT)) >= contrast(bg, luminance(LIGHT_TEXT)) ? DARK_TEXT : LIGHT_TEXT
}

/** Мягкая подложка в тон настроения — для плиток с эмодзи, не для заливки. */
export function moodTint(level: number, amount = 26): string {
  return `color-mix(in oklab, ${moodColor(level)} ${amount}%, var(--surface))`
}
