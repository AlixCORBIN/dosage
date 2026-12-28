import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { db } from './api'
import { AXES, pickRates, type Game, type Role } from './model'
import { combine, history, merge, parseGames, parseSaved, type History } from './ranking'
import { startSync, type Rows, type SyncState } from './sync'

/** Classement gardé dans ce navigateur, sans compte. */
const KEY = 'dosage.v1'
/** Copie du classement d'un compte, avec ce que le serveur en connaît : rien ne se perd hors ligne. */
const ACCOUNT = 'dosage.compte'

const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const forget = (key: string) => { try { localStorage.removeItem(key) } catch { /* Rien à effacer. */ } }
export const localGames = () => parseSaved(read(KEY))
type Kept = { uid: string; base: Rows; saved: Game[] }
const keptFor = (uid: string): Kept | null => {
  try {
    const k = JSON.parse(read(ACCOUNT) ?? 'null') as Kept | null
    return k?.uid === uid && k.base?.games && k.base.roles && k.base.ratings ? { ...k, saved: parseGames(k.saved) } : null
  } catch { return null }
}

/** Le classement perso, et tout ce qu'il faut pour revenir en arrière. `uid` : le compte où il est gardé, sinon ce navigateur. */
export function useGames(means: Game[], uid: string | null, onSent: () => void) {
  const [state, send] = useReducer(history, null, (): History => ({ saved: uid ? [] : localGames(), past: [], future: [] }))
  const { saved, past, future } = state
  const [persisted, setPersisted] = useState(true)
  const [sync, setSync] = useState<{ state: SyncState; refused: number }>({ state: 'wait', refused: 0 })
  /** À qui est le classement chargé. Tant que ce n'est pas la bonne personne, rien ne s'écrit. */
  const [owner, setOwner] = useState<string | null | undefined>(uid ? undefined : null)
  const runner = useRef<ReturnType<typeof startSync> | null>(null)
  const sent = useRef(onSent)
  sent.current = onSent
  /** Vrai entre l'import du classement local et son arrivée sur le serveur. */
  const importing = useRef(false)

  const keep = useRef(() => {})
  keep.current = () => {
    if (owner === undefined || owner !== uid) return
    try {
      if (!uid) localStorage.setItem(KEY, JSON.stringify(saved))
      else if (runner.current) localStorage.setItem(ACCOUNT, JSON.stringify({ uid, base: runner.current.base(), saved } satisfies Kept))
      setPersisted(true)
    } catch { setPersisted(false) }
  }
  useEffect(() => {
    if (!uid) {
      setOwner(null)
      if (owner !== null) send({ do: 'load', saved: localGames() })
      return
    }
    const cached = keptFor(uid)
    setSync({ state: 'wait', refused: 0 })
    const load = (l: Game[]) => { send({ do: 'load', saved: l }); setOwner(uid) }
    if (cached) load(cached.saved)
    const s = (runner.current = startSync({
      db, uid, cached,
      onLoad: load,
      onState: (state, some, refused) => {
        setSync({ state, refused })
        keep.current()
        if (state === 'ok' && importing.current) { importing.current = false; forget(KEY) }
        if (some) sent.current()
      },
    }))
    const f = () => { if (!document.hidden) void s.refresh() }
    addEventListener('online', f)
    document.addEventListener('visibilitychange', f)
    return () => {
      s.stop()
      runner.current = null
      removeEventListener('online', f)
      document.removeEventListener('visibilitychange', f)
    }
  }, [uid])
  useEffect(() => {
    if (uid && owner === uid) runner.current?.set(saved)
    const t = setTimeout(() => keep.current(), 120)
    return () => clearTimeout(t)
  }, [saved, owner, uid])
  // Une modification juste avant la fermeture de l'onglet ne doit pas se perdre.
  useEffect(() => {
    const f = () => keep.current()
    addEventListener('pagehide', f)
    return () => removeEventListener('pagehide', f)
  }, [])
  const games = useMemo(() => merge(saved, means), [saved, means])

  const change = useCallback((key: string, game: string, role: string, to: (l: Game[]) => Game[]) => send({ do: 'change', to, key, time: Date.now(), game, role }), [])
  const put = useCallback((key: string, g: Game, role = '') => change(key, g.id, role, (l) => (l.some((x) => x.id === g.id) ? l.map((x) => (x.id === g.id ? g : x)) : [g, ...l])), [])
  /** Retire un jeu ajouté, ou rend ses taux moyens à un autre. */
  const drop = useCallback((key: string, id: string) => change(key, id, '', (l) => l.filter((x) => x.id !== id)), [])
  const reset = useCallback(() => change('tout', '', '', () => []), [])
  const patchRole = useCallback((key: string, game: Game, roleId: string, patch: Partial<Role>) => change(key, game.id, roleId, (l) => {
    const shown = game.roles.find((r) => r.id === roleId)!
    const before = l.find((x) => x.id === game.id)
    const was = before?.roles.find((r) => r.id === roleId)
    // Un rôle qui suivait la moyenne part des taux affichés, pas de ceux d'un vieil enregistrement.
    const from = was?.own ? was : { ...shown, ...was, ...pickRates(shown) }
    const next: Role = { ...from, ...patch, own: patch.own ?? (AXES.some((a) => a.id in patch) || !!from.own) }
    if (!before) return [{ ...game, roles: [next] }, ...l]
    const roles = was ? before.roles.map((r) => (r.id === roleId ? next : r)) : [...before.roles, next]
    return l.map((x) => (x.id === game.id ? { ...x, roles } : x))
  }), [])
  /** Retouche sans pas d'historique : un jeu jamais nommé qu'on quitte. */
  const quiet = useCallback((to: (l: Game[]) => Game[]) => send({ do: 'quiet', to }), [])
  const undo = useCallback(() => send({ do: 'undo' }), [])
  const redo = useCallback(() => send({ do: 'redo' }), [])
  const cancel = useCallback((key: string) => send({ do: 'cancel', key }), [])
  const isSaved = useCallback((id: string) => saved.some((g) => g.id === id), [saved])
  /** Reprend dans le compte le classement gardé par ce navigateur. */
  const adopt = useCallback(() => {
    const mine = localGames()
    if (!mine.length) return
    importing.current = true
    change(`import ${Date.now()}`, '', '', (l) => combine(l, mine))
  }, [])
  /** Avant de se déconnecter : envoie ce qui reste. Si tout est arrivé, rien ne reste dans ce navigateur. */
  const finish = useCallback(async (gone = false) => {
    const s = runner.current
    if (!gone && s) { s.set(saved); await s.flush() }
    const clean = gone || !s || s.clean()
    if (clean) { s?.stop(); runner.current = null; forget(ACCOUNT) }
    return clean
  }, [saved])
  return { games, put, drop, reset, patchRole, quiet, undo, redo, cancel, isSaved, adopt, finish, persisted, sync, ready: owner !== undefined && owner === uid, last: past.at(-1), next: future.at(-1) }
}
