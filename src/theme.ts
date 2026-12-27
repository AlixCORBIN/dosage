import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'
const KEY = 'dosage.theme'
const BAR = { dark: '#1b1b1b', light: '#ffffff' }
const listeners = new Set<() => void>()

let theme: Theme = 'dark'
try {
  if (localStorage.getItem(KEY) === 'light') theme = 'light'
} catch { /* Stockage refusé : on reste en sombre. */ }

const apply = () => {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme])
}
apply()

export function setTheme(next: Theme) {
  theme = next
  apply()
  try { localStorage.setItem(KEY, next) } catch { /* Le choix vaut alors pour cette visite. */ }
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => { listeners.delete(f) }
}
export const useTheme = () => useSyncExternalStore(subscribe, () => theme)
