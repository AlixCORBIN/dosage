import { useCallback, useEffect, useMemo, useState } from 'react'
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

export function useGames() {
  const [saved, setSaved] = useState<Game[]>(() => {
    try { return parseSaved(localStorage.getItem(KEY)) } catch { return [] }
  })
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

  const games = useMemo(() => {
    const byId = new Map(saved.map((g) => [g.id, g]))
    const seeds = SEEDS.map((s) => byId.get(s.id) ?? s)
    return [...saved.filter((g) => !SEEDS.some((s) => s.id === g.id)), ...seeds]
  }, [saved])

  const put = useCallback((g: Game) => setSaved((l) => (l.some((x) => x.id === g.id) ? l.map((x) => (x.id === g.id ? g : x)) : [g, ...l])), [])
  /** Retire un jeu ajouté, ou rend ses taux de départ à un repère. */
  const drop = useCallback((id: string) => setSaved((l) => l.filter((x) => x.id !== id)), [])
  const patchRole = useCallback((game: Game, roleId: string, patch: Partial<Role>) => {
    setSaved((l) => {
      const base = l.find((x) => x.id === game.id) ?? game
      const next = { ...base, roles: base.roles.map((r) => (r.id === roleId ? { ...r, ...patch } : r)) }
      // Revenu au départ : le jeu n'a plus rien de modifié.
      if (JSON.stringify(next) === JSON.stringify(seedOf(game.id))) return l.filter((x) => x.id !== game.id)
      return l.some((x) => x.id === game.id) ? l.map((x) => (x.id === game.id ? next : x)) : [next, ...l]
    })
  }, [])
  /** Remet un rôle retiré à sa place. */
  const putRole = useCallback((id: string, role: Role, at: number) => setSaved((l) => l.flatMap((g) => {
    if (g.id !== id) return [g]
    const back = { ...g, roles: [...g.roles.slice(0, at), role, ...g.roles.slice(at)] }
    return JSON.stringify(back) === JSON.stringify(seedOf(id)) ? [] : [back]
  })), [])
  /** À appeler avant un déplacement : rend la fonction qui remet les taux, sans toucher à ce qui a été écrit depuis. */
  const beforeMove = useCallback((game: Game, roleId: string) => {
    const { micro, macro, meso, at } = game.roles.find((r) => r.id === roleId)!
    return () => setSaved((l) => l.flatMap((g) => {
      if (g.id !== game.id) return [g]
      const back = { ...g, roles: g.roles.map((r) => (r.id === roleId ? { ...r, micro, macro, meso, at } : r)) }
      // Revenu au départ : le jeu n'a plus rien de modifié.
      return JSON.stringify(back) === JSON.stringify(seedOf(g.id)) ? [] : [back]
    }))
  }, [])
  /** À appeler avant une remise à zéro ou une suppression : rend la fonction qui remet le jeu comme il était. */
  const checkpoint = useCallback((id: string) => {
    const before = saved.find((g) => g.id === id)
    return () => setSaved((l) => {
      if (!before) return l.filter((g) => g.id !== id)
      return l.some((g) => g.id === id) ? l.map((g) => (g.id === id ? before : g)) : [before, ...l]
    })
  }, [saved])
  const isSaved = useCallback((id: string) => saved.some((g) => g.id === id), [saved])
  return { games, put, drop, patchRole, putRole, beforeMove, checkpoint, isSaved, persisted }
}
