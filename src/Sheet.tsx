import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Dosers } from './Doser'
import { AXES, cheatSentence, newId, type Game, type Role, type Taste } from './model'
import { ENTER, EXIT, enterRow } from './motion'
import { debateOf, type Debate } from './seeds'
import { Talk } from './Talk'
import { Voices } from './Voices'
import { Zone } from './Zone'

const TASTES: [Taste, string][] = [[2, 'J’adore'], [1, 'J’aime bien'], [-1, 'Pas pour moi']]
const ORIGIN = { video: 'Cité dans la vidéo de Cam', proposition: 'Absent de la vidéo de Cam', commun: 'Proposé par la communauté', perso: 'Ajouté par toi' }

type Props = {
  g: Game
  role: Role
  saved: boolean
  /** Pseudo de la personne dont on lit la page. */
  guest?: string
  me: string | null
  moderator: boolean
  onJoin: () => void
  onReport?: (uid: string, game: string, role: string) => Promise<string>
  /** La moyenne de ce rôle, s'il est commun. */
  mean: Role | null
  /** Nombre de votes, si la vraie moyenne est arrivée. */
  votes: number | null
  onAgree?: (g: Game, mean: Role) => void
  onOpen: (gameId: string, roleId: string) => void
  onClose: () => void
  onPut: (g: Game) => void
  onDrop: (g: Game) => void
  onDropRole: (g: Game, roleId: string) => void
  onAddRole: (next: Game, text: string) => void
  onRole: (g: Game, roleId: string, patch: Partial<Role>) => void
  onGrab: (g: Game, roleId: string) => () => void
  onSettled: (back: () => void) => void
  /** Rend à ce rôle ses taux moyens. */
  onMean: (g: Game, role: Role) => void
  /** Présent quand on regarde la moyenne : elle ne se modifie pas. */
  onLocked?: () => void
}

/** La fiche du jeu ouvert. */
export function Sheet({ g, role, ...p }: Props) {
  const model = p.mean
  const debate = debateOf(g.id, role.id)
  const split = g.roles.length > 1 || role.name !== ''
  const mine = g.origin === 'perso'
  const roleInput = useRef<HTMLInputElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const [focusRole, setFocusRole] = useState(false)
  useEffect(() => { if (!g.name) nameInput.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => { if (focusRole) { roleInput.current?.focus(); setFocusRole(false) } }, [focusRole, role.id])
  const differs = !!model && AXES.some((a) => model[a.id] !== role[a.id])
  const patch = (x: Partial<Role>) => p.onRole(g, role.id, x)
  const addRole = () => {
    const id = `r${newId().slice(0, 8)}`
    let n = g.roles.length + 1
    while (g.roles.some((r) => r.name === `Rôle ${n}`)) n++
    const whole = g.roles.length === 1 && !g.roles[0].name
    const first = whole && !role.common
    if (whole && role.common) n = 1
    // Un jeu commun garde sa place d'ensemble : les rôles s'y ajoutent.
    const next = { ...role, id, taste: 0 as Taste, why: '', debated: false, common: undefined, own: true }
    // Premier découpage : le jeu entier devient le premier rôle, à nommer.
    if (first) p.onAddRole({ ...g, roles: [{ ...role, name: 'Rôle 1' }, { ...next, name: 'Rôle 2' }] }, `${g.name || 'Jeu'} divisé en 2 rôles`)
    else p.onAddRole({ ...g, roles: [...g.roles, { ...next, name: `Rôle ${n}` }] }, 'Rôle ajouté')
    p.onOpen(g.id, first ? role.id : id)
    setFocusRole(true)
  }
  return (
    <div className="sheet" data-sheet={g.id}>
      <div className="title">
        <div>
          <h2 tabIndex={-1}>{g.name || 'Sans nom'}</h2>
          <p className="soft">{mine && p.guest ? `Ajouté par ${p.guest}` : ORIGIN[g.origin]}</p>
        </div>
        <button type="button" className="close" onClick={p.onClose}>
          <svg className="cross-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18" /></svg>
          <svg className="back-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5 7 12l7 7" /></svg>
          <span className="hidden">Fermer {g.name || 'ce jeu'}</span>
          <span className="back">Tous les jeux</span>
        </button>
      </div>
      {mine && !p.onLocked && <label>Nom du jeu<input ref={nameInput} value={g.name} maxLength={80} placeholder="Sans nom, il ne sera pas gardé" onChange={(e) => p.onPut({ ...g, name: e.target.value })} /></label>}
      {g.roles.length > 1 && (
        <div className="roles" role="group" aria-label="Rôles">
          {g.roles.map((r) => <button key={r.id} type="button" aria-pressed={r.id === role.id} onClick={() => p.onOpen(g.id, r.id)}>{r.name || (r.common ? 'Jeu entier' : 'Sans nom')}</button>)}
        </div>
      )}
      <div className="verdict">
        <strong><Zone rates={role} /></strong>
        <p>{cheatSentence(role, split ? 'rôle' : 'jeu')}</p>
      </div>
      <Dosers key={`${g.id}:${role.id}`} rates={role} model={model} onChange={(x) => patch({ ...x, at: undefined })} onGrab={() => p.onGrab(g, role.id)} onSettled={p.onSettled} onLocked={p.onLocked} />
      {model && p.votes !== null && <p className="soft">{p.votes ? `${p.votes} vote${p.votes > 1 ? 's' : ''} dans la moyenne.` : 'Personne n’a encore voté ici.'}</p>}
      {!p.onLocked && model && (role.own
        ? <button type="button" className="btn mean-btn" onClick={() => p.onMean(g, model)}>{differs ? 'Revenir à la moyenne' : 'Retirer mon vote'}</button>
        : p.onAgree && <button type="button" className="btn mean-btn" onClick={() => p.onAgree!(g, model)}>Je suis d’accord avec la moyenne</button>)}
      {p.guest && (role.why || role.taste !== 0) && (
        <div className="theirs">
          <h3>L’avis de {p.guest}</h3>
          {role.taste !== 0 && <p className="soft">{{ [2]: 'Adore ce jeu', [1]: 'Aime bien ce jeu', [-1]: 'N’aime pas trop ce jeu' }[role.taste]}</p>}
          {role.why && <p className="said">{role.why}</p>}
        </div>
      )}
      {p.onLocked ? (
        <div className="invite">
          <h3>Pas d’accord ?</h3>
          <p>{p.guest ? `C’est le classement de ${p.guest}.` : 'La moyenne ne se modifie pas.'} Place {split ? 'ce rôle' : 'ce jeu'} où tu veux dans ton propre classement.</p>
          <button type="button" className="btn solid" onClick={p.onLocked}>Faire mon classement</button>
        </div>
      ) : <>
      <div className="segmented" role="group" aria-label="Ton avis">
        {TASTES.map(([v, t]) => <button key={v} type="button" aria-pressed={role.taste === v} onClick={() => patch({ taste: role.taste === v ? 0 : v })}>{t}</button>)}
      </div>
      <div className="why">
        <label>Ton argument pour cette place
          <textarea value={role.why} maxLength={1000} rows={3} onChange={(e) => patch({ why: e.target.value })} />
        </label>
        <label className="check"><input type="checkbox" checked={role.debated} onChange={(e) => patch({ debated: e.target.checked })} />À débattre</label>
      </div>
      </>}
      {role.common && <Voices key={`${g.id}/${role.id}`} game={g.id} role={role.id} me={p.me} except={p.guest} onReport={p.onReport} />}
      {role.common && p.votes !== null && <Talk key={`debat ${g.id}/${role.id}`} game={g.id} role={role.id} me={p.me} moderator={p.moderator} onJoin={p.onJoin} />}
      {debate && <Arguments key={role.id} d={debate} />}
      {!p.onLocked && <div className="manage">
        {split && !role.common && <label>Nom du rôle<input ref={roleInput} value={role.name} maxLength={40} onFocus={(e) => e.target.select()} onChange={(e) => patch({ name: e.target.value })} /></label>}
        <div className="line">
          <button type="button" className="btn" onClick={addRole}>{split ? 'Ajouter un rôle' : 'Diviser par rôle'}</button>
          {g.roles.length > 1 && !role.common && <button type="button" className="link" onClick={() => p.onDropRole(g, role.id)}>Retirer {role.name || 'ce rôle'}</button>}
          {p.saved && <button type="button" className="link" onClick={() => p.onDrop(g)}>{!mine ? 'Tout effacer pour ce jeu' : 'Supprimer ce jeu'}</button>}
        </div>
      </div>}
    </div>
  )
}

/** Le débat qui a donné les taux de départ : une voix pour, une voix contre, par axe. */
function Arguments({ d }: { d: Debate }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="arguments">
      <h3>D’où viennent ces taux</h3>
      <p>{d.verdict}</p>
      <button type="button" className="link" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? 'Replier le débat' : 'Lire le débat'}</button>
      <AnimatePresence initial={false}>
        {shown && (
          <motion.div className="fold" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: ENTER }} exit={{ height: 0, opacity: 0, transition: EXIT }}>
            {AXES.map((a, i) => {
              const x = d.axes[a.id]
              return (
                <motion.section key={a.id} {...enterRow(i)}>
                  <h4>{a.label}, {x.retenu} retenu</h4>
                  <p><b>Pour, {x.pour.score}.</b> {x.pour.argument}</p>
                  <p><b>Contre, {x.contre.score}.</b> {x.contre.argument}</p>
                </motion.section>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Aucun jeu ouvert : ce que veulent dire les trois ensembles. */
export const Guide = () => (
  <div className="sheet guide">
    <h2>Quelle triche casserait ce jeu ?</h2>
    <p>Plus une triche gâche un jeu, plus le jeu repose sur ce qu’elle remplace.</p>
    <dl>
      {AXES.map((a) => (
        <div key={a.id}>
          <dt><i style={{ background: `var(--${a.id})` }} />{a.label}</dt>
          <dd>{a.hint}. {a.cheat[0].toUpperCase() + a.cheat.slice(1)} le casserait.</dd>
        </div>
      ))}
    </dl>
    <p>Choisis un jeu dans la liste ou sur le schéma. <a href="#guide">Lire le guide</a></p>
    <p className="soft">Les jeux divisés par rôle montrent leurs jetons une fois ouverts.</p>
  </div>
)
