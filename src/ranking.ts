import { AXES, clampRate, pickRates, type Game, type Role } from './model'
import { seedOf } from './seeds'

const ORIGINS = ['video', 'proposition', 'commun']

/** Ce qui est personnel, et rien d'autre : le reste suit la moyenne. */
const tidy = (l: Game[]) => l.flatMap((g) => {
  if (g.origin === 'perso') return [g]
  const roles = g.roles.filter((r) => !r.common || r.own || r.taste || r.why || r.debated)
  return roles.length ? [{ ...g, roles }] : []
})

export function parseGames(list: unknown): Game[] {
  if (!Array.isArray(list)) return []
  return tidy(list
    .filter((g) => g && typeof g.id === 'string' && Array.isArray(g.roles) && g.roles.length)
    // Un jeu ajouté mais jamais nommé n'a pas été gardé.
    .filter((g) => ORIGINS.includes(g.origin) || String(g.name ?? '').trim() || g.roles.length > 1 || g.roles[0]?.taste || g.roles[0]?.why)
    .map((g): Game => ({
      id: g.id,
      name: String(g.name ?? ''),
      origin: ORIGINS.includes(g.origin) ? g.origin : 'perso',
      roles: g.roles.map((r: Partial<Role>, i: number): Role => {
        const role: Role = {
          id: String(r?.id ?? `r${i}`),
          name: String(r?.name ?? ''),
          micro: clampRate(Number(r?.micro)),
          macro: clampRate(Number(r?.macro)),
          meso: clampRate(Number(r?.meso)),
          taste: r?.taste === 2 || r?.taste === 1 || r?.taste === -1 ? r.taste : 0,
          why: String(r?.why ?? ''),
          debated: r?.debated === true,
          at: Array.isArray(r?.at) && r.at.length === 2 && r.at.every(Number.isFinite) ? [r.at[0], r.at[1]] : undefined,
        }
        if (r?.common) return { ...role, common: true, own: r.own === true }
        const seed = seedOf(g.id)?.roles.find((x) => x.id === role.id)
        if (!seed) return { ...role, own: true }
        // Écrit avant les comptes : un rôle commun pouvait être renommé. Il devient un rôle à soi.
        if (seed.name !== role.name) return { ...role, id: `${role.id}-perso`, own: true }
        return { ...role, common: true, own: AXES.some((a) => seed[a.id] !== role[a.id]) || !!role.at }
      }),
    })))
}
export function parseSaved(raw: string | null): Game[] {
  try { return parseGames(JSON.parse(raw ?? '[]')) } catch { return [] }
}

/** Le classement affiché : la moyenne, recouverte par ce qui est personnel. */
export const merge = (saved: Game[], means: Game[]): Game[] => [
  ...saved.filter((g) => g.origin === 'perso' && !means.some((m) => m.id === g.id)),
  ...means.map((m) => {
    const s = saved.find((g) => g.id === m.id)
    if (!s) return m
    const roles = m.roles.map((r): Role => {
      const p = s.roles.find((x) => x.id === r.id)
      return p ? { ...p, name: r.name, common: true, ...(p.own ? {} : { ...pickRates(r), at: undefined }) } : r
    })
    return { ...m, roles: [...roles, ...s.roles.filter((r) => !r.common && !m.roles.some((x) => x.id === r.id))] }
  }),
]

/** Ajoute un classement à un autre. En cas de doublon, celui qui arrive l'emporte. */
export const combine = (into: Game[], from: Game[]): Game[] => [
  ...into.map((g) => {
    const f = from.find((x) => x.id === g.id)
    return f ? { ...g, name: f.name || g.name, roles: [...g.roles.map((r) => f.roles.find((x) => x.id === r.id) ?? r), ...f.roles.filter((r) => !g.roles.some((x) => x.id === r.id))] } : g
  }),
  ...from.filter((g) => !into.some((x) => x.id === g.id)),
]

/** Un pas de l'historique : le classement d'avant, et le jeu concerné. */
type Step = { before: Game[]; key: string; time: number; game: string; role: string }
export type History = { saved: Game[]; past: Step[]; future: Step[] }
type Action =
  | { do: 'change'; to: (l: Game[]) => Game[]; key: string; time: number; game: string; role: string }
  | { do: 'quiet'; to: (l: Game[]) => Game[] }
  | { do: 'load'; saved: Game[] }
  | { do: 'undo' }
  | { do: 'redo' }
  | { do: 'cancel'; key: string }
const DEPTH = 200
/** Deux frappes séparées de moins que ça font un seul pas. */
const PAUSE = 1500

export function history(s: History, a: Action): History {
  if (a.do === 'quiet') return { ...s, saved: a.to(s.saved) }
  if (a.do === 'load') return { saved: a.saved, past: [], future: [] }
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
