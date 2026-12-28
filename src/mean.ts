import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from './api'
import { readMean, type Mean } from './average'
import { SEEDS } from './seeds'

/** La moyenne de tous. Le classement de départ s'affiche en attendant, ou si le serveur ne répond pas. */
export function useMean() {
  const [mean, setMean] = useState<Mean>({ games: SEEDS, votes: new Map(), spread: new Map(), state: 'wait' })
  const last = useRef(0)
  const refresh = useCallback(async () => {
    last.current = Date.now()
    const got = await readMean(db).catch(() => null)
    setMean((m) => (got ? { ...got, state: 'live' } : m.state === 'live' ? m : { ...m, state: 'down' }))
  }, [])
  useEffect(() => {
    void refresh()
    const f = () => { if (!document.hidden && Date.now() - last.current > 60000) void refresh() }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])
  return { ...mean, refresh }
}
