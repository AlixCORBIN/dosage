import type { Db } from './api'
import { THRESHOLD, clampRate, type Game, type Point, type Role, type Taste } from './model'
import { placeKey } from './average'

/* Le classement perso, tel que la base le range : ses jeux, ses rôles, ses avis. */
type RoleRow = { game_id: string; id: string; name: string }
type RatingRow = { game_id: string; role_id: string; micro: number | null; macro: number | null; meso: number | null; x: number | null; y: number | null; taste: Taste; why: string; debated: boolean }
export type Rows = { games: Record<string, string>; roles: Record<string, RoleRow>; ratings: Record<string, RatingRow> }
export const NOTHING: Rows = { games: {}, roles: {}, ratings: {} }

const tenth = (v: number, max: number) => Math.round(Math.max(0, Math.min(max, v)) * 10) / 10

export function toRows(saved: Game[]): Rows {
  const rows: Rows = { games: {}, roles: {}, ratings: {} }
  for (const g of saved) {
    const perso = g.origin === 'perso'
    // Un jeu sans nom n'est pas encore un jeu.
    if (perso && !g.name.trim()) continue
    if (perso) rows.games[g.id] = g.name.trim()
    for (const r of g.roles) {
      const k = placeKey(g.id, r.id)
      if (!r.common) rows.roles[k] = { game_id: g.id, id: r.id, name: r.name.trim() }
      // En dessous du seuil, le jeu n'est pas classé : ce n'est pas un vote.
      const vote = !!r.own && Math.max(r.micro, r.macro, r.meso) >= THRESHOLD
      if (!vote && !r.taste && !r.why && !r.debated) continue
      rows.ratings[k] = {
        game_id: g.id, role_id: r.id,
        micro: vote ? r.micro : null, macro: vote ? r.macro : null, meso: vote ? r.meso : null,
        x: vote && r.at ? tenth(r.at[0], 680) : null, y: vote && r.at ? tenth(r.at[1], 640) : null,
        taste: r.taste, why: r.why, debated: r.debated,
      }
    }
  }
  return rows
}

export function fromRows({ games, roles, ratings }: Rows): Game[] {
  const out = new Map<string, Game>()
  // Le nom des jeux communs vient de la moyenne, à l'affichage.
  const game = (id: string) => out.get(id) ?? out.set(id, { id, name: games[id] ?? '', origin: id in games ? 'perso' : 'commun', roles: [] }).get(id)!
  const role = (gameId: string, id: string, name: string, common: boolean) => {
    const v = ratings[placeKey(gameId, id)]
    const at: Point | undefined = v?.x != null && v.y != null ? [v.x, v.y] : undefined
    game(gameId).roles.push({
      id, name, micro: clampRate(v?.micro ?? 0), macro: clampRate(v?.macro ?? 0), meso: clampRate(v?.meso ?? 0),
      taste: v?.taste ?? 0, why: v?.why ?? '', debated: v?.debated ?? false, at,
      ...(common ? { common, own: v?.micro != null } : { own: true }),
    } satisfies Role)
  }
  for (const r of Object.values(roles)) role(r.game_id, r.id, r.name, false)
  for (const [k, v] of Object.entries(ratings)) if (!roles[k]) role(v.game_id, v.role_id, '', true)
  return [...out.values()]
}

export const same = (a: Rows, b: Rows) => (['games', 'roles', 'ratings'] as const).every((t) => {
  const [x, y] = [a[t] as Record<string, unknown>, b[t] as Record<string, unknown>]
  const keys = Object.keys(x)
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && JSON.stringify(x[k]) === JSON.stringify(y[k]))
})

/** À refaire plus tard : réseau coupé, serveur occupé, ou limite d'envois atteinte. */
class Later extends Error { constructor(readonly slow: boolean) { super('plus tard') } }
type Answer = { error: { code?: string } | null; status: number }

/** Envoie les écarts entre `base`, l'état connu du serveur, et `want`. Rend le nombre de refus définitifs. */
export async function push(db: Db, uid: string, base: Rows, want: Rows) {
  let refused = 0
  const accepted = async (q: PromiseLike<Answer>) => {
    const { error, status } = await q
    if (!error) return true
    if (error.code === 'P0001') throw new Later(true)
    if (status >= 400 && status < 500 && ![401, 408, 429].includes(status)) return false
    throw new Later(false)
  }
  const send = async (q: PromiseLike<Answer>) => { if (!(await accepted(q))) refused++ }
  /** Tout d'un coup, ou ligne par ligne si l'une d'elles est refusée. */
  const each = async <T,>(rows: T[], go: (rows: T[]) => PromiseLike<Answer>) => {
    if (!rows.length || (rows.length > 1 && (await accepted(go(rows))))) return
    for (const r of rows) await send(go([r]))
  }
  const gone = (t: keyof Rows) => Object.keys(base[t]).filter((k) => !(k in want[t]))
  const added = (t: keyof Rows) => Object.keys(want[t]).filter((k) => !(k in base[t]))

  const deadGames = gone('games')
  const deadRoles = gone('roles').filter((k) => !deadGames.includes(base.roles[k].game_id))
  // Ce qui disparaît avec son jeu ou son rôle n'a pas à être effacé à part.
  const deadRatings = gone('ratings').filter((k) => !deadGames.includes(base.ratings[k].game_id) && !deadRoles.includes(k))
  if (deadRatings.length) {
    if (!Object.keys(want.ratings).length) await send(db.from('ratings').delete().eq('user_id', uid))
    else for (const g of new Set(deadRatings.map((k) => base.ratings[k].game_id)))
      await send(db.from('ratings').delete().eq('user_id', uid).eq('game_id', g).in('role_id', deadRatings.map((k) => base.ratings[k]).filter((r) => r.game_id === g).map((r) => r.role_id)))
  }
  for (const k of deadRoles) await send(db.from('roles').delete().eq('game_id', base.roles[k].game_id).eq('id', base.roles[k].id))
  if (deadGames.length) await send(db.from('games').delete().in('id', deadGames))
  base.ratings = Object.fromEntries(Object.entries(base.ratings).filter(([k]) => k in want.ratings))
  base.roles = Object.fromEntries(Object.entries(base.roles).filter(([k]) => k in want.roles))
  base.games = Object.fromEntries(Object.entries(base.games).filter(([k]) => k in want.games))

  await each(added('games').map((id) => ({ id, name: want.games[id], author: uid })), (l) => db.from('games').upsert(l, { onConflict: 'id', ignoreDuplicates: true }))
  for (const id of Object.keys(want.games)) if (base.games[id] !== undefined && base.games[id] !== want.games[id]) await send(db.from('games').update({ name: want.games[id] }).eq('id', id))
  base.games = { ...want.games }

  await each(added('roles').map((k) => ({ ...want.roles[k], author: uid })), (l) => db.from('roles').upsert(l, { onConflict: 'game_id,id', ignoreDuplicates: true }))
  for (const [k, r] of Object.entries(want.roles)) if (base.roles[k] && base.roles[k].name !== r.name) await send(db.from('roles').update({ name: r.name }).eq('game_id', r.game_id).eq('id', r.id))
  base.roles = { ...want.roles }

  const changed = Object.entries(want.ratings).filter(([k, r]) => JSON.stringify(base.ratings[k]) !== JSON.stringify(r))
  await each(changed.map(([, r]) => ({ ...r, user_id: uid })), (l) => db.from('ratings').upsert(l, { onConflict: 'user_id,game_id,role_id' }))
  base.ratings = { ...want.ratings }
  return refused
}

export async function pull(db: Db, uid: string): Promise<Game[]> {
  const [games, roles, ratings] = await Promise.all([
    db.from('games').select('id, name').eq('author', uid).eq('status', 'proposed'),
    db.from('roles').select('game_id, id, name').eq('author', uid).eq('status', 'proposed').order('created_at').order('id'),
    db.from('ratings').select('game_id, role_id, micro, macro, meso, x, y, taste, why, debated').eq('user_id', uid),
  ])
  if (games.error || roles.error || ratings.error) throw new Later(false)
  return fromRows({
    games: Object.fromEntries((games.data as { id: string; name: string }[]).map((g) => [g.id, g.name])),
    roles: Object.fromEntries((roles.data as RoleRow[]).map((r) => [placeKey(r.game_id, r.id), r])),
    ratings: Object.fromEntries((ratings.data as RatingRow[]).map((r) => [placeKey(r.game_id, r.role_id), r])),
  })
}

export type SyncState = 'wait' | 'ok' | 'late' | 'slow'
type Options = {
  db: Db
  uid: string
  /** Ce que ce navigateur gardait : l'état du serveur connu, et le classement, peut-être plus récent. */
  cached: { base: Rows; saved: Game[] } | null
  onLoad: (saved: Game[]) => void
  onState: (s: SyncState, sent: boolean, refused: number) => void
  wait?: number
}

/** Garde le classement et la base au même point : d'abord envoyer ce qui manque, ensuite relire. */
export function startSync({ db, uid, cached, onLoad, onState, wait = 800 }: Options) {
  let base = structuredClone(cached?.base ?? NOTHING)
  let want = cached ? toRows(cached.saved) : structuredClone(NOTHING)
  let ready = !!cached
  let stale = true
  let stopped = false
  let running: Promise<void> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let tries = 0
  const work = async () => {
    let sent = false
    let refused = 0
    try {
      while (!stopped && (stale || !same(base, want))) {
        if (!same(base, want)) {
          const n = await push(db, uid, base, want)
          sent = true
          refused += n
          // Un refus : on relit pour montrer ce qui est vraiment enregistré.
          if (n) stale = true
        } else {
          const got = await pull(db, uid)
          if (stopped || !same(base, want)) continue
          stale = false
          const rows = toRows(got)
          if (ready && same(rows, want)) continue
          base = rows
          want = structuredClone(rows)
          ready = true
          onLoad(got)
        }
      }
      tries = 0
      if (!stopped) onState('ok', sent, refused)
    } catch (e) {
      if (stopped) return
      const slow = e instanceof Later && e.slow
      onState(slow ? 'slow' : 'late', sent, refused)
      clearTimeout(timer)
      timer = setTimeout(flush, slow ? 600000 : Math.min(60000, 3000 * 2 ** tries++))
    }
  }
  const flush = (): Promise<void> => {
    clearTimeout(timer)
    if (stopped) return Promise.resolve()
    return (running ??= work().finally(() => { running = null }))
  }
  void flush()
  return {
    base: () => base,
    clean: () => same(base, want),
    /** Le classement a changé : envoi après une courte pause. */
    set(saved: Game[]) {
      if (!ready || stopped) return
      const next = toRows(saved)
      if (same(next, want)) return
      want = next
      clearTimeout(timer)
      timer = setTimeout(flush, wait)
    },
    flush,
    refresh() { stale = true; return flush() },
    stop() { stopped = true; clearTimeout(timer) },
  }
}
