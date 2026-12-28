import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { clampRate, type Game, type Role } from './model'
import { SEEDS, seedOf } from './seeds'

/** Seuls les jeux ajoutés ou modifiés sont enregistrés : les repères restent dans le code. */
const KEY = 'dosage.v1'

export function parseSaved(raw: string | null): Game[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]')
    if (!Array.isArray(list)) return []
    return list
      .filter((g) => g && typeof g.id === 'string' && Array.isArray(g.roles) && g.roles.length)
      // Un jeu ajouté mais jamais nommé n'a pas été gardé.
      .filter((g) => g.origin === 'video' || g.origin === 'proposition' || String(g.name ?? '').trim() || g.roles.length > 1 || g.roles[0]?.taste || g.roles[0]?.why)
      .map((g): Game => ({
        id: g.id,
        name: String(g.name ?? ''),
        origin: g.origin === 'video' || g.origin === 'proposition' ? g.origin : 'perso',
        roles: g.roles.map((r: Partial<Role>, i: number): Role => ({
          id: String(r?.id ?? `r${i}`),
          name: String(r?.name ?? ''),
          micro: clampRate(Number(r?.micro)),
          macro: clampRate(Number(r?.macro)),
          meso: clampRate(Number(r?.meso)),
          taste: r?.taste === 2 || r?.taste === 1 || r?.taste === -1 ? r.taste : 0,
          why: String(r?.why ?? ''),
          debated: r?.debated === true,
          at: Array.isArray(r?.at) && r.at.length === 2 && r.at.every(Number.isFinite) ? [r.at[0], r.at[1]] : undefined,
        })),
      }))
  } catch {
    return []
  }
}

/** Un pas de l'historique : le classement d'avant, et le jeu concerné. */
type Step = { before: Game[]; key: string; time: number; game: string; role: string }
export type History = { saved: Game[]; past: Step[]; future: Step[] }
type Action =
  | { do: 'change'; to: (l: Game[]) => Game[]; key: string; time: number; game: string; role: string }
  | { do: 'quiet'; to: (l: Game[]) => Game[] }
  | { do: 'undo' }
  | { do: 'redo' }
  | { do: 'cancel'; key: string }
const DEPTH = 200
/** Deux frappes séparées de moins que ça font un seul pas. */
const PAUSE = 1500

/** Revenu à la moyenne : le jeu n'a plus rien de personnel. */
const tidy = (l: Game[]) => l.filter((g) => JSON.stringify(g) !== JSON.stringify(seedOf(g.id)))

export function history(s: History, a: Action): History {
  if (a.do === 'quiet') return { ...s, saved: a.to(s.saved) }
  if (a.do === 'undo') {
    const last = s.past.at(-1)
    return last ? { saved: last.before, past: s.past.slice(0, -1), future: [...s.future, { ...last, before: s.saved }] } : s
  }
  if (a.do === 'redo') {
    const next = s.future.at(-1)
    return next ? { saved: next.before, past: [...s.past, { ...next, before: s.saved }], future: s.future.slice(0, -1) } : s
  }
  const last = s.past.at(-1)
  if (a.do === 'cancel') return last?.key === a.key ? { ...s, saved: last.before, past: s.past.slice(0, -1) } : s
  const saved = tidy(a.to(s.saved))
  if (JSON.stringify(saved) === JSON.stringify(s.saved)) return s
  // Un geste entier, ou une phrase tapée d'une traite, s'annule d'un coup.
  const same = last?.key === a.key && (a.key.startsWith('geste') || a.time - last.time < PAUSE)
  const step = { before: same ? last.before : s.saved, key: a.key, time: a.time, game: a.game, role: a.role }
  return { saved, past: [...(same ? s.past.slice(0, -1) : s.past), step].slice(-DEPTH), future: [] }
}

const merge = (saved: Game[]) => [...saved.filter((g) => !seedOf(g.id)), ...SEEDS.map((s) => saved.find((g) => g.id === s.id) ?? s)]

/** Le classement perso : ses écarts avec la moyenne, et tout ce qu'il faut pour revenir en arrière. */
export function useGames() {
  const [state, send] = useReducer(history, null, (): History => {
    try { return { saved: parseSaved(localStorage.getItem(KEY)), past: [], future: [] } } catch { return { saved: [], past: [], future: [] } }
  })
  const { saved, past, future } = state
  const [persisted, setPersisted] = useState(true)
  useEffect(() => {
    const t = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(saved)); setPersisted(true) } catch { setPersisted(false) }
    }, 120)
    return () => clearTimeout(t)
  }, [saved])
  // Une modification juste avant la fermeture de l'onglet ne doit pas se perdre.
  useEffect(() => {
    const flush = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)) } catch { /* signalé ci-dessus */ } }
    addEventListener('pagehide', flush)
    return () => removeEventListener('pagehide', flush)
  }, [saved])
  const games = useMemo(() => merge(saved), [saved])

  const change = useCallback((key: string, game: string, role: string, to: (l: Game[]) => Game[]) => send({ do: 'change', to, key, time: Date.now(), game, role }), [])
  const put = useCallback((key: string, g: Game, role = '') => change(key, g.id, role, (l) => (l.some((x) => x.id === g.id) ? l.map((x) => (x.id === g.id ? g : x)) : [g, ...l])), [])
  /** Retire un jeu ajouté, ou rend ses taux moyens à un autre. */
  const drop = useCallback((key: string, id: string) => change(key, id, '', (l) => l.filter((x) => x.id !== id)), [])
  const reset = useCallback(() => change('tout', '', '', () => []), [])
  const patchRole = useCallback((key: string, game: Game, roleId: string, patch: Partial<Role>) => change(key, game.id, roleId, (l) => {
    const base = l.find((x) => x.id === game.id) ?? game
    const next = { ...base, roles: base.roles.map((r) => (r.id === roleId ? { ...r, ...patch } : r)) }
    return l.some((x) => x.id === game.id) ? l.map((x) => (x.id === game.id ? next : x)) : [next, ...l]
  }), [])
  /** Retouche sans pas d'historique : un jeu jamais nommé qu'on quitte. */
  const quiet = useCallback((to: (l: Game[]) => Game[]) => send({ do: 'quiet', to }), [])
  const undo = useCallback(() => send({ do: 'undo' }), [])
  const redo = useCallback(() => send({ do: 'redo' }), [])
  const cancel = useCallback((key: string) => send({ do: 'cancel', key }), [])
  const isSaved = useCallback((id: string) => saved.some((g) => g.id === id), [saved])
  return { games, put, drop, reset, patchRole, quiet, undo, redo, cancel, isSaved, persisted, last: past.at(-1), next: future.at(-1) }
}
