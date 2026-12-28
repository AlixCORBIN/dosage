import data from './data/classement-initial.json'
import type { Axis, Game, Rates } from './model'

/** Classement de départ. Pour corriger un taux ou un argument, modifier le fichier JSON. */
export type Voice = { score: number; argument: string }
export type Debate = { verdict: string; axes: Record<Axis, { pour: Voice; contre: Voice; retenu: number }> }

const rates = (r: { mi: number; ma: number; me: number }): Rates => ({ micro: r.mi, macro: r.ma, meso: r.me })
const seeds: Game[] = data.jeux.map((g) => ({
  id: g.id,
  name: g.name,
  origin: g.video.cite ? 'video' : 'proposition',
  roles: g.roles.map((r) => ({ id: r.id, name: r.name, ...rates(r), taste: 0, why: '', debated: false, common: true })),
}))
// Les jeux divisés par rôle d'abord : c'est là que le classement devient intéressant.
export const SEEDS: Game[] = [...seeds].sort((a, b) => Number(b.roles.length > 1) - Number(a.roles.length > 1))
export const seedOf = (id: string) => SEEDS.find((g) => g.id === id)

const lol = SEEDS.find((g) => g.name === 'League of Legends') ?? SEEDS[0]
/** Ce qui est ouvert à l'arrivée. */
export const START = { g: lol.id, r: (lol.roles.find((r) => r.name === 'Jungle') ?? lol.roles[0]).id }

export function debateOf(gameId: string, roleId: string): Debate | null {
  const r = data.jeux.find((g) => g.id === gameId)?.roles.find((x) => x.id === roleId)
  return r ? { verdict: r.verdict, axes: { micro: r.debat.mi, macro: r.debat.ma, meso: r.debat.me } } : null
}

/** Les places où le débat ne suit pas la vidéo. */
export const CONTESTED = data.jeux.flatMap((g) =>
  g.roles.filter((r) => r.contreditVideo).map((r) => ({
    gameId: g.id, roleId: r.id, name: r.name ? `${g.name}, ${r.name}` : g.name, videoZone: g.video.zone, rates: rates(r), verdict: r.verdict,
  })),
)
