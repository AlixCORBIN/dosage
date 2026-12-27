import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { GameList } from './GameList'
import { GameMap } from './GameMap'
import { cheatSentence, fullName, newId, zoneName, type Game, type Point, type Rates } from './model'
import { ENTER, EXIT, SLIDE } from './motion'
import { START } from './seeds'
import { Guide, Sheet } from './Sheet'
import { useGames } from './store'
import { setTheme, useTheme } from './theme'
import { Debates, Profile } from './Views'

/** Met le focus sur un élément qui n'existe pas encore : il apparaît au prochain rendu. */
const focusSoon = (selector: string, scroll = false) =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: !scroll }))
/** Sans la place pour trois colonnes, la fiche remplace la liste. */
const narrow = () => matchMedia('(max-width: 1239px)').matches
/** La fiche d'avant s'efface encore quand la nouvelle arrive : on vise la bonne. */
const sheetOf = (id: string) => `[data-sheet="${CSS.escape(id)}"]`
const rowOf = (id: string) => `[data-game="${CSS.escape(id)}"] .name`

type View = 'jeux' | 'debats' | 'profil'
const VIEWS: [View, string][] = [['jeux', 'Jeux'], ['debats', 'Débats'], ['profil', 'Profil']]
const viewFromHash = (): View => VIEWS.find(([v]) => v === location.hash.slice(1).split('/')[0])?.[0] ?? 'jeux'
/** Le jeu ouvert est dans l'adresse : il survit au rechargement et se partage. */
const openFromHash = () => {
  const [v, g, r] = location.hash.slice(1).split('/').map((x) => { try { return decodeURIComponent(x) } catch { return x } })
  return g ? { g, r: r ?? '' } : v ? null : START
}

export function App() {
  const { games, put, drop, patchRole, putRole, beforeMove, checkpoint, isSaved, persisted } = useGames()
  const theme = useTheme()
  const [view, setView] = useState<View>(viewFromHash)
  const [sel, setSel] = useState<{ g: string; r: string } | null>(openFromHash)
  const [toast, setToast] = useState<{ id: number; text: string; undo?: () => void } | null>(null)
  const [hint, setHint] = useState<Rates | null>(null)
  const timer = useRef(0)
  const lastUndo = useRef<(() => void) | null>(null)
  /** Vrai si l'annulation remet un jeu entier : elle effacerait ce qui est modifié après elle. */
  const whole = useRef(false)

  useEffect(() => {
    const f = () => {
      setView(viewFromHash())
      const at = openFromHash()
      if (at?.r) setSel(at)
    }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  // Une fois le message parti, Ctrl+Z ne doit plus rien annuler par surprise.
  const fade = useCallback(() => { lastUndo.current = null; setToast(null) }, [])
  const say = useCallback((text: string, undo?: () => void, all = false) => {
    clearTimeout(timer.current)
    whole.current = all
    setToast({ id: Date.now(), text, undo })
    lastUndo.current = undo ?? null
    timer.current = window.setTimeout(fade, undo ? 10000 : 3500)
  }, [])
  const hold = () => clearTimeout(timer.current)
  const resume = () => { hold(); timer.current = window.setTimeout(fade, 4000) }
  const undo = useCallback(() => {
    clearTimeout(timer.current)
    lastUndo.current?.()
    fade()
    // Le bouton Annuler disparaît : le focus revient sur le jeu concerné.
    if (document.activeElement?.closest('.toast, .find')) focusSoon('.sheet h2')
  }, [])
  /** Réglage d'une barre : annulable avec Ctrl+Z, sans message. */
  const arm = (back: () => void) => {
    clearTimeout(timer.current)
    setToast(null)
    whole.current = false
    lastUndo.current = back
    timer.current = window.setTimeout(fade, 10000)
  }

  const touched = () => { if (whole.current && lastUndo.current) { clearTimeout(timer.current); fade() } }
  const edit = (g: Game) => { touched(); put(g) }
  const editRole: typeof patchRole = (g, r, x) => { touched(); patchRole(g, r, x) }

  const open = games.find((g) => g.id === sel?.g) ?? null
  const role = open ? (open.roles.find((r) => r.id === sel?.r) ?? open.roles[0]) : null
  const lastName = useRef(new Map<string, string>())
  if (open?.name.trim()) lastName.current.set(open.id, open.name)
  /** Un jeu ajouté et jamais nommé n'est pas gardé. */
  const leave = (next: string | null) => {
    if (!open || open.id === next || open.origin !== 'perso' || open.name.trim()) return
    // Nom effacé par erreur : on remet le dernier.
    const name = lastName.current.get(open.id)
    if (name) put({ ...open, name })
    else drop(open.id)
  }
  const pick = (g: string, r: string, focus?: string) => {
    leave(g)
    if (!open && narrow() && view === 'jeux') listAt.current = scrollY
    setSel({ g, r })
    if (view !== 'jeux') {
      location.hash = 'jeux'
      setView('jeux')
      focusSoon(`${sheetOf(g)} ${focus ?? 'h2'}`, !!focus)
    } else if (!open && narrow() && document.activeElement?.closest('.list')) focusSoon(`${sheetOf(g)} h2`)
  }
  /** Où en était la liste quand la fiche a pris sa place. */
  const listAt = useRef(0)
  const close = () => {
    if (!open) return
    leave(null)
    setSel(null)
    if (!document.activeElement?.closest('.map')) focusSoon(rowOf(open.id))
  }
  useLayoutEffect(() => {
    history.scrollRestoration = 'manual'
    if (narrow() && view === 'jeux') scrollTo({ top: open ? 0 : listAt.current, behavior: 'instant' })
  }, [!open])
  useLayoutEffect(() => { scrollTo({ top: 0, behavior: 'instant' }) }, [view])
  const pane = useRef<HTMLElement>(null)
  useLayoutEffect(() => { pane.current?.scrollTo({ top: 0, behavior: 'instant' }) }, [open?.id])

  useEffect(() => {
    if (view === 'jeux') history.replaceState(null, '', open && role ? `#jeux/${encodeURIComponent(open.id)}/${encodeURIComponent(role.id)}` : '#jeux')
  }, [view, open?.id, role?.id])
  useEffect(() => { document.title = view === 'jeux' ? 'Dosage' : `${VIEWS.find(([v]) => v === view)![1]}, Dosage` }, [view])
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const field = (e.target as Element).closest?.<HTMLInputElement>('input:not([type="range"]), textarea')
    const typing = field && field.value !== ''
    if (e.key === 'Escape' && open && !field) {
      close()
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing && lastUndo.current) {
      e.preventDefault()
      undo()
    }
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e)
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])
  const create = (name: string, rates: Rates, at?: Point) => {
    const g: Game = { id: newId(), name, origin: 'perso', roles: [{ id: 'r0', name: '', ...rates, taste: 0, why: '', debated: false, at }] }
    put(g)
    pick(g.id, 'r0')
    if (!name) return
    say(`${name} ajouté`, () => { drop(g.id); setSel(null) }, true)
    focusSoon(`${sheetOf(g.id)} h2`)
  }
  const remove = (g: Game) => {
    const back = checkpoint(g.id)
    drop(g.id)
    if (g.origin !== 'perso') {
      focusSoon(`${sheetOf(g.id)} h2`)
      return say(`${g.name} remis au départ, avis et textes compris`, back, true)
    }
    setSel(null)
    say(`${g.name || 'Jeu'} supprimé`, () => { back(); setSel({ g: g.id, r: g.roles[0].id }) })
    focusSoon('.find input')
  }
  const removeRole = (g: Game, id: string) => {
    const at = g.roles.findIndex((r) => r.id === id)
    const gone = g.roles[at]
    const roles = g.roles.filter((r) => r.id !== id)
    put({ ...g, roles })
    setSel({ g: g.id, r: roles[0].id })
    say(`${gone.name || 'Rôle'} retiré`, () => { putRole(g.id, gone, at); setSel({ g: g.id, r: id }) })
    focusSoon(`${sheetOf(g.id)} ${roles.length > 1 ? '.roles [aria-pressed="true"]' : 'h2'}`)
  }
  const addRole = (next: Game, text: string) => {
    const back = checkpoint(next.id)
    put(next)
    say(text, back, true)
  }
  const target = role?.name || open?.name || 'le jeton'
  const named = games.filter((g) => g.name.trim())
  const help = hint
    ? `${zoneName(hint)}. ${cheatSentence(hint, 'jeu')}`
    : open ? `Glisser ${target} sur le schéma change ses taux.` : 'Choisir un jeton, ou une zone vide pour y placer un jeu.'

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <header>
          <h1>Dosage</h1>
          <nav aria-label="Vues">
            {VIEWS.map(([v, t]) => (
              <a key={v} href={`#${v}`} onClick={(e) => { if (v !== view) leave(null); else { e.preventDefault(); if (v === 'jeux' && narrow()) close() } }} aria-current={v === view ? 'page' : undefined}>
                {t}
                {v === view && <motion.span layoutId="underline" className="underline" transition={SLIDE} />}
              </a>
            ))}
          </nav>
          <button type="button" className="theme" aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'} title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><span /></button>
        </header>
        {!persisted && <p className="warn" role="alert">Le navigateur refuse l’enregistrement. Les changements seront perdus à la fermeture.</p>}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.main key={view} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0, transition: ENTER, transitionEnd: { transform: 'none' } }} exit={{ opacity: 0, x: -24, transition: EXIT }}>
            {view === 'jeux' && (
              <div className="board" data-open={open ? '' : undefined}>
                <GameList games={games} open={open} isSaved={isSaved} onOpen={pick} onAdd={(n) => create(n, { micro: 0, macro: 0, meso: 0 })} />
                <section className="stage" aria-label="Schéma">
                  <GameMap
                    games={games}
                    open={open}
                    roleId={role?.id ?? null}
                    onOpen={pick}
                    onHint={setHint}
                    onGrab={(e) => beforeMove(e.game, e.role.id)}
                    onRates={(e, r) => editRole(e.game, e.role.id, r)}
                    onMoved={(e, r, back) => say(`${fullName(e) || 'Jeu'} : ${zoneName(r)}`, back)}
                    onCreate={(r, at) => create('', r, at)}
                  />
                  <p className="howto" data-off={toast ? '' : undefined}>{help}</p>
                </section>
                <section className="pane" aria-label="Fiche" ref={pane}>
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div key={open?.id ?? ''} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: ENTER }} exit={{ opacity: 0, transition: EXIT }}>
                      {open && role
                        ? <Sheet g={open} role={role} saved={isSaved(open.id)} onOpen={pick} onClose={close} onPut={edit} onDrop={remove} onDropRole={removeRole} onAddRole={addRole} onRole={editRole} onGrab={beforeMove} onSettled={arm} />
                        : <Guide />}
                    </motion.div>
                  </AnimatePresence>
                </section>
              </div>
            )}
            {view === 'debats' && <Debates games={named} onGo={pick} />}
            {view === 'profil' && <Profile games={named} onGo={pick} />}
          </motion.main>
        </AnimatePresence>
      </div>
      <div role="status">
        <AnimatePresence mode="popLayout">
          {toast && (
            <motion.div key={toast.id} className="toast" onPointerEnter={hold} onPointerLeave={resume} onFocus={hold} onBlur={resume} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1, transition: ENTER }} exit={{ opacity: 0, scale: 0.95, transition: EXIT }}>
              <span>{toast.text}</span>
              {toast.undo && <button type="button" onClick={undo}>Annuler</button>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}
