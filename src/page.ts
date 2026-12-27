import { reduced } from './motion'

/** Met le focus sur un élément qui n'existe pas encore : il apparaît au prochain rendu. */
export const focusSoon = (selector: string) =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }))

/** Bas de ce qui reste fixe en haut pendant le défilement : le schéma en une colonne, la recherche ou les onglets en deux. */
export function stickyBottom() {
  const one = matchMedia('(max-width: 1080px)').matches
  const el = one ? document.querySelector<HTMLElement>('.stage') : (document.querySelector<HTMLElement>('.find') ?? document.querySelector<HTMLElement>('nav'))
  if (!el) return 0
  const s = getComputedStyle(el)
  return s.position === 'sticky' ? parseFloat(s.top) + el.offsetHeight : 0
}

const DURATION = 320
/**
 * Garde une ligne en vue pendant que le jeu d'avant se replie au-dessus d'elle.
 * Elle reste où on l'a touchée, sauf si son contenu serait caché.
 */
export function holdInView(el: HTMLElement) {
  const from = el.getBoundingClientRect().top
  const low = stickyBottom() + 12
  const to = Math.max(low, Math.min(from, innerHeight - 380))
  const t0 = performance.now()
  let frame = 0
  const stop = () => {
    cancelAnimationFrame(frame)
    removeEventListener('wheel', stop)
    removeEventListener('touchmove', stop)
  }
  const step = (now: number) => {
    const t = reduced() ? 1 : Math.min(1, (now - t0) / DURATION)
    const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
    scrollBy({ top: el.getBoundingClientRect().top - (from + (to - from) * eased), behavior: 'instant' })
    // Un peu plus longtemps que le repli, pour finir sur la bonne position.
    if (now - t0 < DURATION + 80) frame = requestAnimationFrame(step)
    else stop()
  }
  addEventListener('wheel', stop, { passive: true })
  addEventListener('touchmove', stop, { passive: true })
  frame = requestAnimationFrame(step)
  return stop
}
