import { useEffect, useLayoutEffect, useState } from 'react'
import { db } from './api'
import { readPeople, readVoices, type Voice } from './others'
import { Zone } from './Zone'

export const pageOf = (handle: string, at = '') => `#de/${encodeURIComponent(handle)}${at}`

/** Venu lire le débat : il reste en haut quand ce qui le précède finit d'arriver. */
export const holdTalk = () => { const at = document.activeElement; if (at?.matches('.talk h3')) at.scrollIntoView({ block: 'start', behavior: 'instant' }) }

/** Ce que les autres pensent de la place de ce rôle. */
export function Voices({ game, role, me, except, onReport }: { game: string; role: string; me: string | null; /** Personne dont on lit déjà la page. */ except?: string; onReport?: (uid: string, game: string, role: string) => Promise<string> }) {
  const [list, setList] = useState<Voice[] | null>(null)
  const [all, setAll] = useState(false)
  const [notes, setNotes] = useState<Record<string, string>>({})
  useEffect(() => {
    let gone = false
    readVoices(db, game, role, me).then((l) => { if (!gone) setList(l) }, () => {})
    return () => { gone = true }
  }, [game, role, me])
  useLayoutEffect(holdTalk, [list])
  const shown = list?.filter((v) => v.handle !== except)
  if (!shown?.length) return null
  return (
    <div className="voices">
      <h3>Ce qu’en disent les autres</h3>
      <ul>
        {(all ? shown : shown.slice(0, 5)).map((v) => (
          <li key={v.uid}>
            <p className="places"><a href={pageOf(v.handle, `/${encodeURIComponent(game)}/${encodeURIComponent(role)}`)}>{v.handle}</a>{v.rates && <Zone rates={v.rates} />}</p>
            {v.why && <p className="said">{v.why}</p>}
            {v.why && onReport && (notes[v.uid]
              ? <p className="soft" role="status">{notes[v.uid]}</p>
              : <button type="button" className="link small" onClick={async () => { const t = await onReport(v.uid, game, role); setNotes((n) => ({ ...n, [v.uid]: t })) }}>Signaler<span className="hidden"> l’argument de {v.handle}</span></button>)}
          </li>
        ))}
      </ul>
      {shown.length > 5 && !all && <button type="button" className="link" onClick={() => setAll(true)}>Voir les {shown.length} avis</button>}
    </div>
  )
}

/** Les classements ouverts à tous. */
export function People({ me }: { me: string | null }) {
  const [list, setList] = useState<{ uid: string; handle: string }[] | 'down' | null>(null)
  useEffect(() => {
    let gone = false
    readPeople(db, me).then((l) => { if (!gone) setList(l) }, () => { if (!gone) setList('down') })
    return () => { gone = true }
  }, [me])
  return (
    <div className="page">
      <section>
        <h2>Les classements des autres</h2>
        {list === null ? <p className="soft">Chargement…</p>
          : list === 'down' ? <p>Le serveur ne répond pas. Réessaie dans un instant.</p>
          : list.length ? <ul className="people">{list.map((p) => <li key={p.uid}><a className="btn" href={pageOf(p.handle)}>{p.handle}</a></li>)}</ul>
          : <p className="soft">{me ? 'Personne d’autre n’a' : 'Personne n’a'} encore de classement visible.</p>}
      </section>
    </div>
  )
}
