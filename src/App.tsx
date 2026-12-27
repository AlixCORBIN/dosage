import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Deck } from './Deck'
import { GameMap } from './GameMap'
import { cheatSentence, fullName, newId, zoneName, type Game, type Point, type Rates } from './model'
import { ENTER, EXIT, SLIDE } from './motion'
import { focusSoon, stickyBottom } from './page'
import { START } from './seeds'
import { useGames } from './store'
import { setTheme, useTheme } from './theme'
import { Debates, Profile } from './Views'

type View = 'jeux' | 'debats' | 'profil'
const VIEWS: [View, string][] = [['jeux', 'Jeux'], ['debats', 'Débats'], ['profil', 'Profil']]
const viewFromHash = (): View => VIEWS.find(([v]) => v === location.hash.slice(1).split('/')[0])?.[0] ?? 'jeux'
/** Le jeu ouvert est dans l'adresse : il survit au rechargement et se partage. */
const openFromHash = () => {
  const [v, g, r] = location.hash.slice(1).split('/').map((x) => { try { return decodeURIComponent(x) } catch { return x } })
  return g ? { g, r: r ?? '' } : v ? null : START
}

export function App() {
  const { games, put, drop, patchRole, checkpoint, isSaved, persisted } = useGames()
  const theme = useTheme()
  const [view, setView] = useState<View>(viewFromHash)
  const [sel, setSel] = useState<{ g: string; r: string } | null>(openFromHash)
  const [toast, setToast] = useState<{ id: number; text: string; undo?: () => void } | null>(null)
  const [hint, setHint] = useState<Rates | null>(null)
  const timer = useRef(0)
  const lastUndo = useRef<(() => void) | null>(null)

  useEffect(() => {
    const f = () => setView(viewFromHash())
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  const say = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current)
    setToast({ id: Date.now(), text, undo })
    lastUndo.current = undo ?? null
    timer.current = window.setTimeout(() => setToast(null), undo ? 10000 : 3500)
  }, [])
  const hold = () => clearTimeout(timer.current)
  const resume = () => { hold(); timer.current = window.setTimeout(() => setToast(null), 4000) }
  const undo = useCallback(() => {
    lastUndo.current?.()
    lastUndo.current = null
    setToast(null)
  }, [])

  const open = games.find((g) => g.id === sel?.g) ?? null
  const role = open ? (open.roles.find((r) => r.id === sel?.r) ?? open.roles[0]) : null
  /** Un jeu ajouté puis laissé sans nom n'est pas gardé. */
  const leave = (next: string | null) => {
    if (open && open.id !== next && open.origin === 'perso' && !open.name.trim()) drop(open.id)
  }
  const pick = (g: string, r: string, focus = '.strip[data-open] .name') => {
    leave(g)
    setSel({ g, r })
    if (view === 'jeux') return
    location.hash = 'jeux'
    setView('jeux')
    focusSoon(focus)
  }
  const close = () => {
    if (!open) return
    leave(null)
    setSel(null)
  }

  useEffect(() => {
    if (view === 'jeux') history.replaceState(null, '', open && role ? `#jeux/${encodeURIComponent(open.id)}/${encodeURIComponent(role.id)}` : '#jeux')
  }, [view, open?.id, role?.id])
  useEffect(() => { document.title = view === 'jeux' ? 'Dosage' : `${VIEWS.find(([v]) => v === view)![1]}, Dosage` }, [view])
  // Un élément qui reçoit le focus ne doit pas se retrouver sous le schéma ou la recherche, qui restent fixes.
  useLayoutEffect(() => {
    const set = () => { document.documentElement.style.scrollPaddingTop = `${stickyBottom() + 12}px` }
    set()
    addEventListener('resize', set)
    return () => removeEventListener('resize', set)
  }, [view])
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const typing = (e.target as Element).closest?.('input:not([type="range"]), textarea')
    if (e.key === 'Escape' && open && !typing) {
      const id = open.id
      close()
      focusSoon(`[data-game="${id}"] .name`)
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
    say(`${name} ajouté`, () => { drop(g.id); setSel(null) })
    focusSoon('.strip[data-open] .name')
  }
  const remove = (g: Game) => {
    const back = checkpoint(g.id)
    drop(g.id)
    if (g.origin !== 'perso') return say(`${g.name} remis au départ, avis et textes compris`, back)
    setSel(null)
    say(`${g.name || 'Jeu'} supprimé`, () => { back(); setSel({ g: g.id, r: g.roles[0].id }) })
    focusSoon('.find input')
  }
  const removeRole = (g: Game, id: string) => {
    const back = checkpoint(g.id)
    const roles = g.roles.filter((r) => r.id !== id)
    put({ ...g, roles })
    setSel({ g: g.id, r: roles[0].id })
    say(`${g.roles.find((r) => r.id === id)!.name || 'Rôle'} retiré`, () => { back(); setSel({ g: g.id, r: id }) })
    focusSoon('.strip[data-open] .swatch[aria-pressed="true"]')
  }
  const target = role?.name || open?.name || 'le jeton'
  const help = hint
    ? `${zoneName(hint)}. ${cheatSentence(hint, 'jeu')}`
    : open ? `Glisser ${target} sur le schéma, ou régler ses taux.` : 'Toucher un jeton pour l’ouvrir, ou une zone vide pour y placer un jeu.'

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <header>
          <h1>Dosage</h1>
          <p>Quelle triche casserait ce jeu ?</p>
        </header>
        <main>
        <section className="stage" aria-label="Schéma">
          <GameMap
            games={games}
            open={open}
            roleId={role?.id ?? null}
            onOpen={pick}
            onClose={close}
            onHint={setHint}
            onGrab={(e) => checkpoint(e.game.id)}
            onRates={(e, r) => patchRole(e.game, e.role.id, r)}
            onMoved={(e, r, back) => say(`${fullName(e) || 'Jeu'} : ${zoneName(r)}`, back)}
            onCreate={(r, at) => create('', r, at)}
          />
          {view === 'jeux' && <p className="howto">{help}{!open && !hint && <span className="wide"> Les jeux divisés par rôle montrent leurs jetons une fois ouverts.</span>}</p>}
        </section>
        <section className="side" aria-label="Classement">
          <nav aria-label="Vues">
            {VIEWS.map(([v, t]) => (
              <a key={v} href={`#${v}`} aria-current={v === view ? 'page' : undefined}>
                {t}
                {v === view && <motion.span layoutId="underline" className="underline" transition={SLIDE} />}
              </a>
            ))}
            <button type="button" className="theme" aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'} title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><span /></button>
          </nav>
          {!persisted && <p className="warn" role="alert">Le navigateur refuse l’enregistrement. Les changements seront perdus à la fermeture.</p>}
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={view} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0, transition: ENTER }} exit={{ opacity: 0, x: -24, transition: EXIT }}>
              {view === 'jeux' && <Deck games={games} open={open} roleId={role?.id ?? null} isSaved={isSaved} onOpen={pick} onClose={close} onPut={put} onDrop={remove} onDropRole={removeRole} onRole={(g, r, x) => patchRole(g, r, x)} onAdd={(n) => create(n, { micro: 0, macro: 0, meso: 0 })} />}
              {view === 'debats' && <Debates games={games} onGo={pick} />}
              {view === 'profil' && <Profile games={games} onGo={pick} />}
            </motion.div>
          </AnimatePresence>
        </section>
        </main>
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
