import type { Db } from './api'
import { newId } from './model'

/* Les débats, un par rôle commun. */
export type Message = { id: string; author: string; handle: string; /** Sa page est ouverte à tous. */ open: boolean; replyTo: string | null; body: string; at: string; edited: boolean; hidden: boolean }
type Row = { id: string; author: string; reply_to: string | null; body: string; created_at: string; edited_at: string | null; hidden_at: string | null }
type Person = { user_id: string; handle: string; hidden: boolean }

const people = async (db: Db, uids: string[]) => {
  if (!uids.length) return new Map<string, Person>()
  const { data, error } = await db.from('profiles').select('user_id, handle, hidden').in('user_id', [...new Set(uids)])
  if (error) throw error
  return new Map((data as Person[]).map((p) => [p.user_id, p]))
}

/** Les 300 derniers messages d'un rôle, du plus ancien au plus récent. */
export async function readTalk(db: Db, game: string, role: string): Promise<Message[]> {
  const { data, error } = await db.from('messages').select('id, author, reply_to, body, created_at, edited_at, hidden_at').eq('game_id', game).eq('role_id', role).order('created_at', { ascending: false }).limit(300)
  if (error) throw error
  const rows = (data as Row[]).reverse()
  const who = await people(db, rows.map((r) => r.author))
  return rows.map((r) => ({
    id: r.id, author: r.author, handle: who.get(r.author)?.handle ?? 'Quelqu’un', open: who.get(r.author)?.hidden === false,
    replyTo: r.reply_to, body: r.body, at: r.created_at, edited: !!r.edited_at, hidden: !!r.hidden_at,
  }))
}

export type Thread = { root: Message; replies: (Message & { to: string | null })[] }
/** Un seul niveau de retrait : une réponse à une réponse reste dans le même fil et dit à qui elle s'adresse. */
export function threads(list: Message[]): Thread[] {
  const by = new Map(list.map((m) => [m.id, m]))
  const parent = (m: Message) => (m.replyTo ? by.get(m.replyTo) : undefined)
  const rootOf = (m: Message) => {
    const seen = new Set<string>()
    for (let p = parent(m); p && !seen.has(p.id); p = parent(m)) { seen.add(p.id); m = p }
    return m
  }
  const out = new Map<string, Thread>()
  for (const m of list) if (rootOf(m) === m) out.set(m.id, { root: m, replies: [] })
  for (const m of list) {
    const root = rootOf(m)
    if (root === m) continue
    const p = parent(m)!
    out.get(root.id)!.replies.push({ ...m, to: p === root ? null : p.handle })
  }
  // Le fil où l'on vient de parler passe devant.
  const last = (t: Thread) => t.replies.at(-1)?.at ?? t.root.at
  return [...out.values()].sort((a, b) => (last(a) < last(b) ? 1 : -1))
}

const DOWN = 'Le serveur ne répond pas. Ton texte est toujours là, réessaie.'
const why = (e: { code?: string } | null, down = DOWN) => (!e ? undefined : e.code === 'P0001' ? 'Trop de messages en peu de temps. Attends un peu avant de recommencer.' : e.code === '42501' ? 'Ce débat n’est plus ouvert.' : down)

export const newMessageId = newId
/** L'identifiant vient d'ici : renvoyer un message déjà arrivé ne le double pas. */
export async function say(db: Db, me: string, id: string, game: string, role: string, body: string, replyTo: string | null) {
  const { error } = await db.from('messages').insert({ id, game_id: game, role_id: role, author: me, reply_to: replyTo, body: body.trim() })
  return error?.code === '23505' ? undefined : why(error)
}
export const reword = async (db: Db, id: string, body: string) => why((await db.from('messages').update({ body: body.trim() }).eq('id', id)).error)
export const unsay = async (db: Db, id: string) => why((await db.from('messages').delete().eq('id', id)).error, 'Le serveur ne répond pas. Réessaie.')
export async function report(db: Db, me: string, target: { message_id: string } | { rating_user: string; rating_game: string; rating_role: string }) {
  const { error } = await db.from('reports').insert({ reporter: me, ...target })
  return !error ? 'Signalé. La modération va regarder.' : error.code === '23505' ? 'Tu l’as déjà signalé.' : error.code === 'P0001' ? 'Tu as fait beaucoup de signalements aujourd’hui. Réessaie demain.' : 'Le signalement n’est pas parti. Réessaie plus tard.'
}

export type Hot = { game: string; role: string; count: number; last: string }
/** Les débats où l'on a parlé récemment. */
export async function readHot(db: Db): Promise<Hot[]> {
  const { data, error } = await db.from('messages').select('game_id, role_id, created_at').is('hidden_at', null).order('created_at', { ascending: false }).limit(500)
  if (error) throw error
  const by = new Map<string, Hot>()
  for (const m of data as { game_id: string; role_id: string; created_at: string }[]) {
    const k = `${m.game_id}/${m.role_id}`
    const h = by.get(k)
    if (h) h.count++
    else by.set(k, { game: m.game_id, role: m.role_id, count: 1, last: m.created_at })
  }
  return [...by.values()].slice(0, 12)
}

/* ---------- Modération ---------- */
export type Proposal = { game: string; name: string; /** Rôle ajouté à un jeu commun, seul à valider. */ role: string | null; roles: string[]; by: string }
export type Complaint = { ids: string[]; text: string; by: string; game: string; role: string; target: { message: string } | { owner: string } }

export async function amModerator(db: Db, me: string) {
  const { data } = await db.from('moderators').select('user_id').eq('user_id', me)
  return !!data?.length
}

export async function readDesk(db: Db): Promise<{ proposals: Proposal[]; complaints: Complaint[] }> {
  const [games, roles, reports] = await Promise.all([
    db.from('games').select('id, name, author').eq('status', 'proposed').order('created_at').limit(200),
    db.from('roles').select('game_id, id, name, author').eq('status', 'proposed').order('created_at').limit(500),
    db.from('reports').select('id, message_id, rating_user, rating_game, rating_role, copy').is('resolved_at', null).order('created_at').limit(200),
  ])
  if (games.error || roles.error || reports.error) throw games.error ?? roles.error ?? reports.error
  type G = { id: string; name: string; author: string }
  type R = { game_id: string; id: string; name: string; author: string }
  type C = { id: string; message_id: string | null; rating_user: string | null; rating_game: string | null; rating_role: string | null; copy: string }
  const [gs, rs, cs] = [games.data as G[], roles.data as R[], reports.data as C[]]
  const aimed = cs.flatMap((c) => (c.message_id ? [c.message_id] : []))
  const messages = aimed.length ? await db.from('messages').select('id, author, game_id, role_id').in('id', [...new Set(aimed)]) : { data: [], error: null }
  if (messages.error) throw messages.error
  const byId = new Map((messages.data as { id: string; author: string; game_id: string; role_id: string }[]).map((m) => [m.id, m]))
  // Les rôles proposés sur un jeu déjà commun se valident un par un.
  const alone = rs.filter((r) => !gs.some((g) => g.id === r.game_id))
  const parents = alone.length ? await db.from('games').select('id, name, status').in('id', [...new Set(alone.map((r) => r.game_id))]) : { data: [], error: null }
  if (parents.error) throw parents.error
  const common = new Map((parents.data as { id: string; name: string; status: string }[]).filter((g) => g.status === 'common').map((g) => [g.id, g.name]))
  const who = await people(db, [...gs.map((g) => g.author), ...alone.map((r) => r.author), ...[...byId.values()].map((m) => m.author), ...cs.flatMap((c) => c.rating_user ?? [])])
  const name = (uid: string) => who.get(uid)?.handle ?? 'Quelqu’un'
  const complaints = new Map<string, Complaint>()
  for (const c of cs) {
    const m = c.message_id ? byId.get(c.message_id) : undefined
    if (c.message_id && !m) continue
    // Plusieurs personnes ont signalé la même chose : une seule décision.
    const key = m ? m.id : `${c.rating_user}/${c.rating_game}/${c.rating_role}`
    const seen = complaints.get(key)
    if (seen) { seen.ids.push(c.id); continue }
    complaints.set(key, m
      ? { ids: [c.id], text: c.copy, by: name(m.author), game: m.game_id, role: m.role_id, target: { message: m.id } }
      : { ids: [c.id], text: c.copy, by: name(c.rating_user!), game: c.rating_game!, role: c.rating_role!, target: { owner: c.rating_user! } })
  }
  return {
    proposals: [
      ...gs.map((g): Proposal => ({ game: g.id, name: g.name, role: null, roles: rs.filter((r) => r.game_id === g.id && r.author === g.author && r.name).map((r) => r.name), by: name(g.author) })),
      ...alone.filter((r) => common.has(r.game_id)).map((r): Proposal => ({ game: r.game_id, name: `${common.get(r.game_id)}, ${r.name || 'sans nom'}`, role: r.id, roles: [], by: name(r.author) })),
    ],
    complaints: [...complaints.values()],
  }
}

/** Rend faux si quelque chose n'est pas passé. */
const all = async (calls: PromiseLike<{ error: unknown }>[]) => (await Promise.all(calls)).every((r) => !r.error)
export const decide = (db: Db, p: Proposal, decision: 'common' | 'hidden') =>
  all([p.role ? db.rpc('review_role', { game: p.game, role: p.role, decision }) : db.rpc('review_game', { game: p.game, decision })])
export async function settle(db: Db, c: Complaint, remove: boolean) {
  if (remove && !(await all(['message' in c.target ? db.rpc('hide_message', { message: c.target.message }) : db.rpc('clear_argument', { owner: c.target.owner, game: c.game, role: c.role })]))) return false
  return all(c.ids.map((report) => db.rpc('resolve_report', { report })))
}
export const setHidden = (db: Db, message: string, hide: boolean) => all([db.rpc('hide_message', { message, hide })])
