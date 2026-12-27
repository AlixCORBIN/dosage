import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Deck } from './Deck'
import { GameMap } from './GameMap'
import { fullName, newId, zoneName, type Game, type Point, type Rates } from './model'
import { ENTER, EXIT, SLIDE } from './motion'
import { START } from './seeds'
import { useGames } from './store'
import { setTheme, useTheme } from './theme'
import { Debates, Profile } from './Views'

type View = 'jeux' | 'debats' | 'profil'
const VIEWS: [View, string][] = [['jeux', 'Jeux'], ['debats', 'Débats'], ['profil', 'Profil']]
const viewFromHash = (): View => VIEWS.find(([v]) => v === location.hash.slice(1))?.[0] ?? 'jeux'

export function App() {
  const { games, put, drop, patchRole, isSaved, persisted } = useGames()
  const theme = useTheme()
  const [view, setView] = useState<View>(viewFromHash)
  const [sel, setSel] = useState<{ g: string; r: string } | null>(START)
  const [toast, setToast] = useState<{ id: number; text: string; undo?: () => void } | null>(null)
  const timer = useRef(0)

  useEffect(() => {
    const f = () => setView(viewFromHash())
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  const say = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current)
    setToast({ id: Date.now(), text, undo })
    timer.current = window.setTimeout(() => setToast(null), undo ? 7000 : 3500)
  }, [])

  const open = games.find((g) => g.id === sel?.g) ?? null
  const role = open ? (open.roles.find((r) => r.id === sel?.r) ?? open.roles[0]) : null
  const pick = (g: string, r: string) => {
    setSel({ g, r })
    if (view !== 'jeux') location.hash = 'jeux'
  }
  const create = (name: string, rates: Rates, at?: Point) => {
    const g: Game = { id: newId(), name, origin: 'perso', roles: [{ id: 'r0', name: '', ...rates, taste: 0, why: '', debated: false, at }] }
    put(g)
    pick(g.id, 'r0')
  }
  const remove = (g: Game) => {
    drop(g.id)
    if (g.origin === 'perso') setSel(null)
    say(g.origin === 'perso' ? `${g.name || 'Jeu'} supprimé` : `${g.name} remis à ses taux de départ`, () => put(g))
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <header>
          <h1>Dosage</h1>
          <p>Quelle triche casserait ce jeu ?</p>
        </header>
        <main className="stage" aria-label="Schéma">
          <GameMap
            games={games}
            open={open}
            roleId={role?.id ?? null}
            isSaved={isSaved}
            onOpen={pick}
            onClose={() => setSel(null)}
            onRates={(e, r) => patchRole(e.game, e.role.id, r)}
            onMoved={(e, before) => say(`${fullName(e) || 'Jeu'} déplacé`, () => patchRole(e.game, e.role.id, before))}
            onCreate={(r, at) => create('', r, at)}
          />
          <p className="howto">{open ? `Glisser ${role?.name || open.name || 'le jeton'} sur le schéma, ou régler ses taux. Actuellement : ${zoneName(role!)}.` : 'Toucher un jeton pour l’ouvrir, ou une zone libre pour y placer un nouveau jeu.'}</p>
        </main>
        <aside>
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
              {view === 'jeux' && <Deck games={games} open={open} roleId={role?.id ?? null} isSaved={isSaved} onOpen={pick} onClose={() => setSel(null)} onPut={put} onDrop={remove} onRole={(g, r, x) => patchRole(g, r, x)} onAdd={(n) => create(n, { micro: 0, macro: 0, meso: 0 })} />}
              {view === 'debats' && <Debates games={games} onGo={pick} />}
              {view === 'profil' && <Profile games={games} onGo={pick} />}
            </motion.div>
          </AnimatePresence>
        </aside>
      </div>
      <div role="status">
        <AnimatePresence mode="popLayout">
          {toast && (
            <motion.div key={toast.id} className="toast" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1, transition: ENTER }} exit={{ opacity: 0, scale: 0.95, transition: EXIT }}>
              <span>{toast.text}</span>
              {toast.undo && <button type="button" onClick={() => { toast.undo!(); setToast(null) }}>Annuler</button>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}
