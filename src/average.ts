import type { Db } from './api'
import type { Game, Role } from './model'
import { SEEDS } from './seeds'

export type Mean = { games: Game[]; votes: Map<string, number>; /** Désaccord entre les votes, à partir de trois. */ spread: Map<string, number>; state: 'wait' | 'live' | 'down' }
export const placeKey = (game: string, role: string) => `${game}/${role}`

type Row = { game_id: string; role_id: string; votes: number; micro: number | null; macro: number | null; meso: number | null; spread: number | null }

/** Les jeux communs et leur moyenne, dans l'ordre du classement de départ, puis ceux de la communauté. */
export async function readMean(from: Db): Promise<Omit<Mean, 'state'> | null> {
  const [games, roles, rows] = await Promise.all([
    from.from('games').select('id, name').eq('status', 'common').order('created_at').order('id'),
    from.from('roles').select('game_id, id, name').eq('status', 'common').order('created_at').order('id'),
    from.from('averages').select('game_id, role_id, votes, micro, macro, meso, spread'),
  ])
  if (games.error || roles.error || rows.error || !games.data.length) return null
  const at = new Map((rows.data as Row[]).map((r) => [placeKey(r.game_id, r.role_id), r]))
  const rank = (list: { id: string }[] | undefined, id: string) => { const i = list?.findIndex((x) => x.id === id) ?? -1; return i < 0 ? Infinity : i }
  const byRank = (list: { id: string }[] | undefined) => (a: { id: string }, b: { id: string }) => { const [x, y] = [rank(list, a.id), rank(list, b.id)]; return x === y ? 0 : x - y }
  const all = (games.data as { id: string; name: string }[]).map((g): Game => {
    const seed = SEEDS.find((s) => s.id === g.id)
    return {
      id: g.id,
      name: g.name,
      origin: seed?.origin ?? 'commun',
      roles: (roles.data as { game_id: string; id: string; name: string }[]).filter((r) => r.game_id === g.id).map((r): Role => {
        const m = at.get(placeKey(g.id, r.id))
        return { id: r.id, name: r.name, micro: m?.micro ?? 0, macro: m?.macro ?? 0, meso: m?.meso ?? 0, taste: 0, why: '', debated: false, common: true }
      }).sort(byRank(seed?.roles)),
    }
  }).filter((g) => g.roles.length).sort(byRank(SEEDS))
  return { games: all, votes: new Map([...at].map(([k, r]) => [k, r.votes])), spread: new Map([...at].flatMap(([k, r]) => (r.spread === null ? [] : [[k, r.spread] as const]))) }
}
