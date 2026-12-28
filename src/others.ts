import type { Db } from './api'
import { pickRates, type Game, type Rates, type Taste } from './model'
import { pull } from './sync'

/* Ce que les autres montrent. La base ne rend que les pages ouvertes à tous. */
export type Voice = { uid: string; handle: string; rates: Rates | null; taste: Taste; why: string }
type Row = { user_id: string; micro: number | null; macro: number | null; meso: number | null; taste: Taste; why: string }

/** Pseudos des personnes données, dans le même ordre. Une page fermée entre-temps disparaît. */
async function names(from: Db, uids: string[]) {
  if (!uids.length) return []
  const { data, error } = await from.from('profiles').select('user_id, handle').in('user_id', uids).eq('hidden', false)
  if (error) throw error
  const by = new Map((data as { user_id: string; handle: string }[]).map((p) => [p.user_id, p.handle]))
  return uids.flatMap((uid) => (by.has(uid) ? [{ uid, handle: by.get(uid)! }] : []))
}

/** Les avis publics sur un rôle : d'abord ceux qui s'expliquent. */
export async function readVoices(from: Db, game: string, role: string, me: string | null): Promise<Voice[]> {
  const { data, error } = await from.from('ratings').select('user_id, micro, macro, meso, taste, why').eq('game_id', game).eq('role_id', role).order('updated_at', { ascending: false }).limit(100)
  if (error) throw error
  const rows = (data as Row[]).filter((r) => r.user_id !== me && (r.why.trim() || r.micro !== null))
  const who = new Map((await names(from, rows.map((r) => r.user_id))).map((n) => [n.uid, n.handle]))
  return rows.filter((r) => who.has(r.user_id))
    .map((r) => ({ uid: r.user_id, handle: who.get(r.user_id)!, rates: r.micro === null ? null : pickRates(r as Rates), taste: r.taste, why: r.why.trim() }))
    .sort((a, b) => Number(!!b.why) - Number(!!a.why))
}

/** Les personnes qui ont classé quelque chose, la plus récente d'abord. */
export async function readPeople(from: Db, me: string | null) {
  const { data, error } = await from.from('ratings').select('user_id').order('updated_at', { ascending: false }).limit(1000)
  if (error) throw error
  return names(from, [...new Set((data as { user_id: string }[]).map((r) => r.user_id))].filter((u) => u !== me).slice(0, 100))
}

export type Guest = { handle: string; state: 'wait' | 'ok' | 'none' | 'down'; saved: Game[] }
/** Le classement de quelqu'un. Introuvable et caché se disent pareil : on ne révèle pas qui se cache. */
export async function readGuest(from: Db, handle: string): Promise<Guest> {
  const { data, error } = await from.from('profiles').select('user_id, handle').eq('handle', handle).eq('hidden', false)
  if (error) throw error
  const [p] = data as { user_id: string; handle: string }[]
  return p ? { handle: p.handle, state: 'ok', saved: await pull(from, p.user_id) } : { handle, state: 'none', saved: [] }
}
