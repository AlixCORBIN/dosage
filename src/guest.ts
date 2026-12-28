import { useEffect, useState } from 'react'
import { db } from './api'
import { readGuest, type Guest } from './others'

/** La page de quelqu'un, relue à chaque changement de pseudo. */
export function useGuest(handle: string | null) {
  const [guest, setGuest] = useState<Guest | null>(null)
  useEffect(() => {
    if (!handle) return setGuest(null)
    let gone = false
    setGuest({ handle, state: 'wait', saved: [] })
    readGuest(db, handle).catch((): Guest => ({ handle, state: 'down', saved: [] })).then((g) => { if (!gone) setGuest(g) })
    return () => { gone = true }
  }, [handle])
  // Le temps d'un rendu, l'ancienne page serait montrée sous le nouveau nom.
  return handle && guest?.handle === handle ? guest : handle ? { handle, state: 'wait' as const, saved: [] } : null
}
