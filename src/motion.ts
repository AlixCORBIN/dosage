/** Règles de mouvement de la DA d'Alix : entrées ease-out, déplacements ease-in-out, sorties 20 % plus courtes. */
export const ENTER = { duration: 0.22, ease: 'easeOut' } as const
export const EXIT = { duration: 0.176, ease: 'easeOut' } as const
export const MOVE = { duration: 0.36, ease: 'easeInOut' } as const
export const STAGGER = 0.03
export const STRETCH = 0.12

/** Élastique au dépassement : plus on tire, moins ça suit. */
export const rubber = (over: number, limit = 70) => (over * 0.55 * limit) / (over * 0.55 + limit)
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
