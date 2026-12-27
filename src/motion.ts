import { MotionGlobalConfig } from 'motion/react'

/** Jetons de mouvement de la DA d'Alix, v2.1, en secondes. Les mêmes sont en variables CSS dans styles.css. */
const BASE = 0.2
/** Durée maximale de tout mouvement. */
const SLOW = 0.32
const EASE_OUT = [0.16, 1, 0.3, 1] as const
const EASE_IN = [0.7, 0, 0.84, 0] as const
const EASE_IN_OUT = [0.65, 0, 0.35, 1] as const

/** Entrées ease-out, sorties ease-in 20 % plus courtes, déplacements ease-in-out. */
export const ENTER = { duration: BASE, ease: EASE_OUT } as const
export const EXIT = { duration: BASE * 0.8, ease: EASE_IN } as const
export const MOVE = { duration: SLOW, ease: EASE_IN_OUT } as const
export const SLIDE = { duration: BASE, ease: EASE_IN_OUT } as const
export const STRETCH = 0.12

const STAGGER = 0.03
/** Entrée d'une ligne, 30 ms après la précédente. Le retard est plafonné pour que la dernière finisse à temps. */
export const enterRow = (i: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { ...ENTER, delay: Math.min((i + 1) * STAGGER, SLOW - BASE) } },
})

/** Élastique au dépassement : plus on tire, moins ça suit. */
export const rubber = (over: number, limit = 70) => (over * 0.55 * limit) / (over * 0.55 + limit)

const still = matchMedia('(prefers-reduced-motion: reduce)')
export const reduced = () => still.matches
/** Mouvement réduit : tout arrive directement à son état final. */
const follow = () => { MotionGlobalConfig.skipAnimations = still.matches }
follow()
still.addEventListener('change', follow)
