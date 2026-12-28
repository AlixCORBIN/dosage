import { useCallback, useEffect, useLayoutEffect, useState, type FormEvent } from 'react'
import { db } from './api'
import { slug, type Game } from './model'
import { decide, newMessageId, readDesk, readHot, readTalk, report, reword, say, setHidden, settle, threads, unsay, type Complaint, type Hot, type Message, type Proposal } from './debate'
import { holdTalk, pageOf } from './Voices'

const DAY = new Intl.DateTimeFormat('fr', { day: 'numeric', month: 'long' })
const HOUR = new Intl.DateTimeFormat('fr', { hour: '2-digit', minute: '2-digit' })
/** Aujourd'hui, l'heure suffit. */
const when = (iso: string) => { const d = new Date(iso); return d.toDateString() === new Date().toDateString() ? HOUR.format(d) : DAY.format(d) }

/** Un texte commencé survit à un changement de jeu. */
const drafts = new Map<string, { text: string; id: string }>()
const MAX = 2000

function Writer({ slot, label, action, first = '', focus, onSend, onStop }: { slot: string; label: string; action: string; first?: string; focus?: boolean; onSend: (text: string, id: string) => Promise<string | undefined>; onStop?: () => void }) {
  const [text, setText] = useState(() => drafts.get(slot)?.text ?? first)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const write = (t: string) => {
    setText(t)
    setError('')
    drafts.set(slot, { text: t, id: newMessageId() })
  }
  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim() || busy) return
    setBusy(true)
    const no = await onSend(text, drafts.get(slot)?.id ?? newMessageId())
    setBusy(false)
    if (no) return setError(no)
    drafts.delete(slot)
    setText('')
    onStop?.()
  }
  return (
    <form className="writer" onSubmit={(e) => void send(e)}>
      <label>{label}<textarea rows={3} maxLength={MAX} value={text} autoFocus={focus} readOnly={busy} onChange={(e) => write(e.target.value)} /></label>
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="line">
        <button type="submit" className="btn" disabled={busy || !text.trim()}>{action}</button>
        {onStop && <button type="button" className="link" onClick={() => { drafts.delete(slot); onStop() }}>Annuler</button>}
      </div>
    </form>
  )
}

type Props = { game: string; role: string; me: string | null; moderator: boolean; /** Pas encore de compte ou de pseudo. */ onJoin: () => void }

/** Le débat d'un rôle. */
export function Talk({ game, role, me, moderator, onJoin }: Props) {
  const [list, setList] = useState<Message[] | 'down' | null>(null)
  const [doing, setDoing] = useState<{ id: string; what: 'reply' | 'edit' | 'drop' } | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [all, setAll] = useState(false)
  const load = useCallback(() => readTalk(db, game, role).then((l) => l, () => 'down' as const), [game, role])
  useEffect(() => {
    let gone = false
    const go = () => void load().then((l) => { if (!gone) setList((old) => (l === 'down' && Array.isArray(old) ? old : l)) })
    go()
    const f = () => { if (!document.hidden) go() }
    document.addEventListener('visibilitychange', f)
    return () => { gone = true; document.removeEventListener('visibilitychange', f) }
  }, [load, me, moderator])
  const loaded = list !== null
  useLayoutEffect(holdTalk, [loaded])
  const after = async (no?: string) => { if (!no) { const l = await load(); if (l !== 'down') setList(l) } return no }
  const note = (id: string, text: string) => setNotes((n) => ({ ...n, [id]: text }))
  const slot = `${game}/${role}`
  const found = Array.isArray(list) ? threads(list) : []
  const shown = all ? found : found.slice(0, 5)

  const line = (m: Message & { to?: string | null }) => {
    const mine = m.author === me
    const now = doing?.id === m.id ? doing.what : null
    return (
      <div className="message" data-hidden={m.hidden || undefined}>
        <p className="by">{m.open ? <a href={pageOf(m.handle, `/${encodeURIComponent(game)}/${encodeURIComponent(role)}`)}>{m.handle}</a> : <b>{m.handle}</b>}{m.to && <span>à {m.to}</span>}<time dateTime={m.at}>{when(m.at)}{m.edited && ', modifié'}</time></p>
        {m.hidden && <p className="soft">Masqué par la modération. {mine ? 'Toi seul et la modération le voyez.' : 'Les autres ne le voient pas.'}</p>}
        {now === 'edit'
          ? <Writer slot={`edit ${m.id}`} label="Corriger ton message" action="Enregistrer" first={m.body} focus onSend={async (t) => after(await reword(db, m.id, t))} onStop={() => setDoing(null)} />
          : <p className="said">{m.body}</p>}
        {now === 'drop' && (
          <div className="line" role="group" aria-label="Supprimer ce message ?">
            <button type="button" className="btn" autoFocus onClick={async () => { const no = await after(await unsay(db, m.id)); setDoing(null); if (no) note(m.id, no) }}>Supprimer pour de bon</button>
            <button type="button" className="link" onClick={() => setDoing(null)}>Garder</button>
          </div>
        )}
        {!now && me && (
          <div className="line acts">
            {!m.hidden && <button type="button" className="link small" onClick={() => setDoing({ id: m.id, what: 'reply' })}>Répondre<span className="hidden"> à {m.handle}</span></button>}
            {mine && !m.hidden && <button type="button" className="link small" onClick={() => setDoing({ id: m.id, what: 'edit' })}>Corriger</button>}
            {mine && <button type="button" className="link small" onClick={() => setDoing({ id: m.id, what: 'drop' })}>Supprimer</button>}
            {!mine && !moderator && (notes[m.id] ? null : <button type="button" className="link small" onClick={async () => note(m.id, await report(db, me, { message_id: m.id }))}>Signaler<span className="hidden"> le message de {m.handle}</span></button>)}
            {!mine && moderator && <button type="button" className="link small" onClick={async () => { if (await setHidden(db, m.id, !m.hidden)) void after(); else note(m.id, 'Ça n’a pas marché. Réessaie.') }}>{m.hidden ? 'Rétablir' : 'Masquer'}</button>}
          </div>
        )}
        {notes[m.id] && <p className="soft" role="status">{notes[m.id]}</p>}
        {now === 'reply' && me && <Writer slot={`reply ${m.id}`} label={`Répondre à ${m.handle}`} action="Répondre" focus onSend={async (t, id) => after(await say(db, me, id, game, role, t, m.id))} onStop={() => setDoing(null)} />}
      </div>
    )
  }
  return (
    <div className="talk">
      <h3 tabIndex={-1}>Débat</h3>
      {list === 'down' && <p className="soft">Le débat ne se charge pas. Le serveur ne répond pas.</p>}
      {Array.isArray(list) && !list.length && <p className="soft">Personne n’a encore lancé le débat.</p>}
      {me
        ? <Writer key={slot} slot={slot} label="Ton message" action="Envoyer" onSend={async (t, id) => after(await say(db, me, id, game, role, t, null))} />
        : <button type="button" className="btn" onClick={onJoin}>{found.length ? 'Répondre' : 'Lancer le débat'}</button>}
      {found.length > 0 && (
        <ul>
          {shown.map((t) => (
            <li key={t.root.id}>
              {line(t.root)}
              {t.replies.length > 0 && <ul>{t.replies.map((r) => <li key={r.id}>{line(r)}</li>)}</ul>}
            </li>
          ))}
        </ul>
      )}
      {found.length > shown.length && <button type="button" className="link" onClick={() => setAll(true)}>Voir les {found.length} discussions</button>}
    </div>
  )
}

type Go = (gameId: string, roleId: string, focus?: string) => void
const nameOf = (games: Game[], game: string, role: string) => {
  const g = games.find((x) => x.id === game)
  const r = g?.roles.find((x) => x.id === role)
  return g && r ? (r.name ? `${g.name}, ${r.name}` : g.name) : null
}

/** Où ça discute, et où les votes s'opposent le plus. */
export function Hottest({ games, spread, onGo }: { games: Game[]; spread: Map<string, number>; onGo: Go }) {
  const [hot, setHot] = useState<Hot[] | 'down' | null>(null)
  useEffect(() => {
    let gone = false
    readHot(db).then((h) => { if (!gone) setHot(h) }, () => { if (!gone) setHot('down') })
    return () => { gone = true }
  }, [])
  const split = [...spread].filter(([, s]) => s >= 15).sort((a, b) => b[1] - a[1]).slice(0, 8)
  const row = (game: string, role: string, small: string) => {
    const name = nameOf(games, game, role)
    return name && <li key={`${game}/${role}`}><button type="button" onClick={() => onGo(game, role, '.talk h3')}><span>{name}<small>{small}</small></span></button></li>
  }
  return (
    <div className="page two">
      <section>
        <h2>Débats en cours</h2>
        {hot === null ? <p className="soft">Chargement…</p>
          : hot === 'down' ? <p>Le serveur ne répond pas. Réessaie dans un instant.</p>
          : hot.length ? <ul className="picks">{hot.map((h) => row(h.game, h.role, `${h.count} message${h.count > 1 ? 's' : ''}, dernier ${when(h.last)}`))}</ul>
          : <p className="soft">Aucun pour l’instant. Ouvre un jeu et lance le premier.</p>}
      </section>
      <section>
        <h2>Places les plus disputées</h2>
        {split.length ? <ul className="picks">{split.map(([k, s]) => { const [g, r] = k.split('/'); return row(g, r, `Les votes s’écartent d’environ ${s} points`) })}</ul>
          : <p className="soft">Elles apparaîtront quand au moins trois votes s’opposeront sur un même jeu.</p>}
      </section>
    </div>
  )
}

/** Le bureau de modération, en bas de Profil. */
export function Desk({ games, onChanged, onGo }: { games: Game[]; onChanged: () => void; onGo: Go }) {
  const [desk, setDesk] = useState<Awaited<ReturnType<typeof readDesk>> | 'down' | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const load = () => readDesk(db).then(setDesk, () => setDesk('down'))
  useEffect(() => { void load() }, [])
  const act = async (go: () => Promise<boolean>, text: string) => {
    setBusy(true)
    const ok = await go().catch(() => false)
    setNote(ok ? text : 'Ça n’a pas marché. Réessaie.')
    await load()
    setBusy(false)
    if (ok) onChanged()
  }
  const twin = (p: Proposal) => !p.role && games.find((g) => slug(g.name) === slug(p.name))
  const place = (c: Complaint) => nameOf(games, c.game, c.role)
  return (
    <div className="page two desk">
      <section>
        <h2>Jeux proposés</h2>
        <p className="soft">Un jeu que tu n’acceptes pas reste sur la page de son auteur. Masquer le retire partout, même de cette page.</p>
        <p role="status">{note}</p>
        {desk === 'down' && <p>Le serveur ne répond pas. Réessaie dans un instant.</p>}
        {desk && desk !== 'down' && !desk.proposals.length && <p className="soft">Rien à regarder.</p>}
        {desk && desk !== 'down' && desk.proposals.map((p) => (
          <article key={`${p.game}/${p.role}`}>
            <h3>{p.name}</h3>
            <p className="soft">Proposé par {p.by}{p.roles.length ? `. Rôles : ${p.roles.join(', ')}` : ''}</p>
            {twin(p) && <p>Un jeu du même nom est déjà dans la liste commune.</p>}
            <div className="line">
              <button type="button" className="btn" disabled={busy} onClick={() => void act(() => decide(db, p, 'common'), `${p.name} ajouté à la liste commune`)}>Ajouter à la liste commune</button>
              <button type="button" className="link" disabled={busy} onClick={() => void act(() => decide(db, p, 'hidden'), `${p.name} masqué`)}>Masquer</button>
            </div>
          </article>
        ))}
      </section>
      <section>
        <h2>Signalements</h2>
        {desk && desk !== 'down' && !desk.complaints.length && <p className="soft">Aucun en attente.</p>}
        {desk && desk !== 'down' && desk.complaints.map((c) => (
          <article key={c.ids[0]}>
            <h3>{'message' in c.target ? 'Message' : 'Argument'} de {c.by}</h3>
            <p className="soft">{c.ids.length > 1 ? `Signalé ${c.ids.length} fois` : 'Signalé une fois'}{place(c) ? `, sur ${place(c)}` : ''}</p>
            <p className="said">{c.text}</p>
            <div className="line">
              <button type="button" className="btn" disabled={busy} onClick={() => void act(() => settle(db, c, true), 'message' in c.target ? 'Message masqué' : 'Argument effacé')}>{'message' in c.target ? 'Masquer le message' : 'Effacer l’argument'}</button>
              <button type="button" className="link" disabled={busy} onClick={() => void act(() => settle(db, c, false), 'Signalement classé')}>Laisser</button>
              {place(c) && <button type="button" className="link" onClick={() => onGo(c.game, c.role, '.talk h3')}>Voir le débat</button>}
            </div>
          </article>
        ))}
      </section>
    </div>
  )
}
