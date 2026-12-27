import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Dosers } from './Doser'
import { AXES, cheatSentence, css, mix, slug, textOn, zoneName, type Game, type Role, type Taste } from './model'
import { ENTER, EXIT, enterRow } from './motion'
import { debateOf, seedOf, type Debate } from './seeds'

const TASTES: [Taste, string][] = [[2, 'J’adore'], [1, 'J’aime bien'], [-1, 'Pas pour moi']]
const ORIGIN = { video: 'Cité dans la vidéo', proposition: 'Proposition de départ', perso: 'Ajouté par toi' }

export type DeckProps = {
  games: Game[]
  open: Game | null
  roleId: string | null
  isSaved: (id: string) => boolean
  onOpen: (gameId: string, roleId: string) => void
  onClose: () => void
  onPut: (g: Game) => void
  onDrop: (g: Game) => void
  onRole: (g: Game, roleId: string, patch: Partial<Role>) => void
  onAdd: (name: string) => void
}

/** Le nuancier : une bande par jeu, un échantillon par rôle. */
export function Deck(p: DeckProps) {
  const [q, setQ] = useState('')
  const [own, setOwn] = useState(false)
  const needle = slug(q)
  const some = p.games.some((g) => p.isSaved(g.id))
  const list = p.games.filter((g) => (!own || !some || p.isSaved(g.id)) && slug(`${g.name} ${g.roles.map((r) => r.name).join(' ')}`).includes(needle))
  const exact = p.games.some((g) => slug(g.name) === needle)
  const add = () => { p.onAdd(q.trim()); setQ('') }
  return (
    <>
      <form className="find" onSubmit={(e) => { e.preventDefault(); if (needle && !exact) add(); else if (list[0]) p.onOpen(list[0].id, list[0].roles[0].id) }}>
        <input type="search" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} placeholder="Chercher ou ajouter un jeu" aria-label="Chercher ou ajouter un jeu" />
        {needle && !exact ? <button type="submit" className="solid">Ajouter ce jeu</button>
          : some && <button type="button" aria-pressed={own} onClick={() => setOwn(!own)}>Mes dosages</button>}
      </form>
      <ul className="deck">
        {list.map((g) => <Strip key={g.id} g={g} {...p} />)}
      </ul>
      {!list.length && <p className="quiet">Aucun jeu ne correspond.</p>}
    </>
  )
}

function Strip({ g, ...p }: DeckProps & { g: Game }) {
  const isOpen = p.open?.id === g.id
  const li = useRef<HTMLLIElement>(null)
  // Ouvert depuis le schéma, le jeu doit être visible dans la liste.
  useEffect(() => {
    if (!isOpen || !li.current) return
    const top = li.current.getBoundingClientRect().top
    if (top < 0 || top > innerHeight - 160) li.current.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [isOpen])
  return (
    <li className="strip" data-open={isOpen || undefined} ref={li}>
      <button type="button" className="name" aria-expanded={isOpen} onClick={() => (isOpen ? p.onClose() : p.onOpen(g.id, g.roles[0].id))}>
        <span title={g.name}>{g.name || 'Sans nom'}</span>
        <small>{g.origin !== 'perso' && p.isSaved(g.id) ? 'Modifié par toi' : ORIGIN[g.origin]}</small>
      </button>
      <div className="band">
        {g.roles.map((r) => {
          const c = mix(r)
          return (
            <button key={r.id} type="button" className="swatch" aria-pressed={isOpen && r.id === p.roleId} style={{ background: css(c), color: textOn(c) }} onClick={() => p.onOpen(g.id, r.id)}>
              <span>{r.name || zoneName(r)}</span>
            </button>
          )
        })}
      </div>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div className="sheet" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: ENTER }} exit={{ height: 0, opacity: 0, transition: EXIT }}>
            <Editor g={g} {...p} />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}

function Editor({ g, ...p }: DeckProps & { g: Game }) {
  const role = g.roles.find((r) => r.id === p.roleId) ?? g.roles[0]
  const seed = seedOf(g.id)
  const model = seed?.roles.find((r) => r.id === role.id) ?? null
  const debate = debateOf(g.id, role.id)
  const split = g.roles.length > 1 || role.name !== ''
  const roleInput = useRef<HTMLInputElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const [focusRole, setFocusRole] = useState(false)
  useEffect(() => { if (!g.name) nameInput.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => { if (focusRole) { roleInput.current?.focus(); setFocusRole(false) } }, [focusRole, role.id])
  const patch = (x: Partial<Role>) => p.onRole(g, role.id, x)
  const addRole = () => {
    const id = `r${crypto.randomUUID().slice(0, 8)}`
    const first = g.roles.length === 1 && !g.roles[0].name
    // Premier découpage : le jeu entier devient le premier rôle, à nommer.
    if (first) p.onPut({ ...g, roles: [{ ...role, name: 'Rôle 1' }, { ...role, id, name: 'Rôle 2', taste: 0, why: '', debated: false }] })
    else p.onPut({ ...g, roles: [...g.roles, { ...role, id, name: `Rôle ${g.roles.length + 1}`, taste: 0, why: '', debated: false }] })
    p.onOpen(g.id, first ? role.id : id)
    setFocusRole(true)
  }
  const removeRole = () => {
    const rest = g.roles.filter((r) => r.id !== role.id)
    p.onPut({ ...g, roles: rest })
    p.onOpen(g.id, rest[0].id)
  }
  return (
    <div className="editor">
      <div className="verdict">
        <strong>{zoneName(role)}</strong>
        <p>{cheatSentence(role, split ? 'rôle' : 'jeu')}</p>
      </div>
      <Dosers rates={role} model={model} onChange={patch} />
      {(g.origin === 'perso' || split) && (
        <div className="names">
          {g.origin === 'perso' && <label>Nom du jeu<input ref={nameInput} value={g.name} maxLength={80} onChange={(e) => p.onPut({ ...g, name: e.target.value })} /></label>}
          {split && <label>Rôle, poste ou mode<input ref={roleInput} value={role.name} maxLength={40} onFocus={(e) => e.target.select()} onChange={(e) => patch({ name: e.target.value })} /></label>}
        </div>
      )}
      <div className="line" role="group" aria-label="Ton avis">
        {TASTES.map(([v, t]) => <button key={v} type="button" aria-pressed={role.taste === v} onClick={() => patch({ taste: role.taste === v ? 0 : v })}>{t}</button>)}
      </div>
      <label className="why">Pourquoi cette place
        <textarea value={role.why} maxLength={1000} rows={2} onChange={(e) => patch({ why: e.target.value })} />
      </label>
      {debate && <Arguments key={role.id} d={debate} />}
      <div className="line">
        <button type="button" aria-pressed={role.debated} onClick={() => patch({ debated: !role.debated })}>À débattre</button>
        <button type="button" onClick={addRole}>{split ? 'Ajouter un rôle' : 'Diviser par rôle'}</button>
        {g.roles.length > 1 && <button type="button" onClick={removeRole}>Retirer ce rôle</button>}
        {p.isSaved(g.id) && <button type="button" onClick={() => p.onDrop(g)}>{seed ? 'Revenir au départ' : 'Supprimer ce jeu'}</button>}
      </div>
    </div>
  )
}

/** Le débat qui a donné les taux de départ : une voix pour, une voix contre, par axe. */
function Arguments({ d }: { d: Debate }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="arguments">
      <p><b>Verdict de départ.</b> {d.verdict}</p>
      <button type="button" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? 'Replier le débat' : 'Lire le débat'}</button>
      <AnimatePresence initial={false}>
        {shown && (
          <motion.div className="sheet" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: ENTER }} exit={{ height: 0, opacity: 0, transition: EXIT }}>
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
