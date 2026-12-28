import { useCallback, useEffect, useState } from 'react'
import { EXPECTED, FAILED, RETURNING, auth, db } from './api'

export const HANDLE = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9_-]{3,24}$/
export type Status =
  /** Pas connecté. */ | 'out'
  /** Session en cours de lecture. */ | 'wait'
  /** Connecté, sans pseudo : rien ne s'enregistre encore. */ | 'new'
  | 'in'
export type Who = { uid: string; handle: string; hidden: boolean }

const DOWN = 'Le serveur ne répond pas. Réessaie dans un instant.'
const refusal = (code?: string) => (code === '23505' ? 'Ce pseudo est déjà pris.' : code === '23514' ? 'Ce pseudo n’est pas possible. Essaies-en un autre.' : DOWN)

/** Qui est connecté, sous quel pseudo. */
export function useAccount() {
  const [uid, setUid] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>(EXPECTED ? 'wait' : 'out')
  const [who, setWho] = useState<Who | null>(null)
  /** Pourquoi la connexion demandée n'a pas abouti. */
  const [trouble, setTrouble] = useState(FAILED)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    // Rien d'autre qu'un changement d'état ici : la bibliothèque attend la fin de cette fonction.
    const { data } = auth.onAuthStateChange((_, session) => {
      setUid(session?.user.id ?? null)
      if (!session) { setStatus('out'); setWho(null) }
    })
    if (RETURNING)
      // Sans le secret gardé par le navigateur d'origine, la bibliothèque ignore le code sans rien dire.
      void auth.initialize().then(() => auth.getSession()).then(({ data }) => {
        if (data.session) return
        setTrouble('La connexion n’a pas abouti. Ouvre le lien dans le navigateur où tu l’as demandé, ou recommence.')
        // Le code ne sert qu'une fois : il ne reste pas dans l'adresse.
        history.replaceState(null, '', location.pathname + location.hash)
      })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!uid) return
    let gone = false
    let timer = 0
    setStatus((s) => (s === 'in' && who?.uid === uid ? s : 'wait'))
    void db.from('profiles').select('handle, hidden').eq('user_id', uid).maybeSingle().then(({ data, error }: { data: { handle: string; hidden: boolean } | null; error: unknown }) => {
      if (gone) return
      if (error) { timer = window.setTimeout(() => setTries((n) => n + 1), Math.min(60000, 3000 * 2 ** tries)); return }
      setWho(data ? { uid, ...data } : null)
      setStatus(data ? 'in' : 'new')
    })
    return () => { gone = true; clearTimeout(timer) }
  }, [uid, tries])

  /** Chacune rend un message d'erreur, ou rien si tout va bien. */
  const create = useCallback(async (handle: string, hidden: boolean) => {
    if (!uid) return DOWN
    const { error } = await db.from('profiles').insert({ user_id: uid, handle, hidden })
    if (error) return refusal(error.code)
    setWho({ uid, handle, hidden })
    setStatus('in')
  }, [uid])
  const update = useCallback(async (patch: { handle?: string; hidden?: boolean }) => {
    const { data, error } = await db.from('profiles').update(patch).eq('user_id', uid).select('user_id')
    if (error) return refusal(error.code)
    if (!data.length) return DOWN
    setWho((w) => w && { ...w, ...patch })
  }, [uid])
  /** Ferme la session de ce navigateur seulement : le même compte sert ailleurs. */
  const leave = useCallback(async () => { await auth.signOut({ scope: 'local' }) }, [])
  const erase = useCallback(async () => {
    const { error } = await db.rpc('delete_account')
    if (error) return DOWN
  }, [])
  return { status, who, trouble, hush: useCallback(() => setTrouble(''), []), create, update, leave, erase }
}
