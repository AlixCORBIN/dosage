import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Account } from './Account'
import { useAccount } from './who'
import { amModerator, report as sendReport } from './debate'
import { Desk, Hottest } from './Talk'
import { GameList } from './GameList'
import { GameMap } from './GameMap'
import { Invite, Naming } from './Invite'
import { placeKey } from './average'
import { db } from './api'
import { useGuest } from './guest'
import { useMean } from './mean'
import { merge } from './ranking'
import { AXES, cheatSentence, fullName, newId, pickRates, zoneName, type Entry, type Game, type Point, type Rates, type Role } from './model'
import { ENTER, EXIT, SLIDE } from './motion'
import { START } from './seeds'
import { Guide, Sheet } from './Sheet'
import { localGames, useGames } from './store'
import { setTheme, useTheme } from './theme'
import { Debates, HowTo, Profile } from './Views'
import { People, pageOf } from './Voices'

/** Met le focus sur un élément qui n'existe pas encore : il apparaît au prochain rendu. */
const focusSoon = (selector: string, scroll = false) =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: !scroll }))
/** Sans la place pour trois colonnes, la fiche remplace la liste. */
const narrow = () => matchMedia('(max-width: 1239px)').matches
/** La fiche d'avant s'efface encore quand la nouvelle arrive : on vise la bonne. */
const sheetOf = (id: string) => `[data-sheet="${CSS.escape(id)}"]`
const rowOf = (id: string) => `[data-game="${CSS.escape(id)}"] .name`

type View = 'jeux' | 'debats' | 'profil' | 'guide'
const VIEWS: [View, string][] = [['jeux', 'Jeux'], ['debats', 'Débats'], ['profil', 'Profil'], ['guide', 'Guide']]
/** « jeux » montre la moyenne, « mien » le classement perso : même page. */
const mineFromHash = () => /^#mien(\/|$)/.test(location.hash)
const viewFromHash = (): View => VIEWS.find(([v]) => v === location.hash.slice(1).split('/')[0])?.[0] ?? 'jeux'
const hashParts = () => location.hash.slice(1).split('/').map((x) => { try { return decodeURIComponent(x) } catch { return x } })
const guestFromHash = () => { const [v, who] = hashParts(); return v === 'de' && who ? who : null }
/** Le jeu ouvert est dans l'adresse : il survit au rechargement et se partage. */
const openFromHash = () => {
  const parts = hashParts()
  // « de/pseudo/jeu/rôle » : le classement de quelqu'un.
  const [v, g, r] = parts[0] === 'de' ? [parts[0], ...parts.slice(2)] : parts
  return g ? { g, r: r ?? '' } : v ? null : START
}

const MEMBER = 'dosage.moi'

export function App() {
  const account = useAccount()
  const { status, who } = account
  const mean = useMean()
  const store = useGames(mean.games, who?.uid ?? null, mean.refresh)
  const { put, drop, patchRole, isSaved, persisted } = store
  /** Classement commencé dans ce navigateur avant les comptes : il reste utilisable sans se connecter. */
  const [local, setLocal] = useState(() => { try { return !!localStorage.getItem(MEMBER) || localGames().length > 0 } catch { return false } })
  const member = status !== 'out' || local
  /** Le classement qu'on demande à voir. Le sien ne s'affiche qu'une fois chargé. */
  const [wanted, setWanted] = useState(mineFromHash)
  const usable = store.ready && (status === 'in' || (status === 'out' && local))
  /** La personne dont on regarde le classement. */
  const [visiting, setVisiting] = useState(guestFromHash)
  const guest = useGuest(visiting)
  const mine = wanted && usable && !visiting
  const loading = wanted && !visiting && !usable && (status === 'wait' || status === 'in')
  const [invited, setInvited] = useState(!!account.trouble)
  const [naming, setNaming] = useState(false)
  const theirs = useMemo(() => (guest?.state === 'ok' ? merge(guest.saved, mean.games) : null), [guest?.state, guest?.handle, mean.games])
  const games = mine ? store.games : theirs ?? mean.games
  const meanOf = (g: string, r: string) => mean.games.find((x) => x.id === g)?.roles.find((x) => x.id === r) ?? null
  const theme = useTheme()
  const [view, setView] = useState<View>(viewFromHash)
  const [sel, setSel] = useState<{ g: string; r: string } | null>(openFromHash)
  const [toast, setToast] = useState<{ id: number; text: string; action?: 'Annuler' | 'Rétablir' } | null>(null)
  const [hint, setHint] = useState<Rates | null>(null)
  const timer = useRef(0)
  const memberNow = useRef(member)
  memberNow.current = member
  useEffect(() => {
    const f = () => {
      setView(viewFromHash())
      setVisiting(guestFromHash())
      if (/^#(jeux|mien)/.test(location.hash)) {
        if (mineFromHash() && !memberNow.current) setInvited(true)
        setWanted(mineFromHash() && memberNow.current)
      }
      const at = openFromHash()
      if (at?.r) setSel(at)
    }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  useEffect(() => { if (account.trouble) setInvited(true) }, [account.trouble])
  useEffect(() => { if (!member) setWanted(false) }, [member])
  useEffect(() => { setNaming(status === 'new') }, [status])
  const fade = useCallback(() => setToast(null), [])
  const say = useCallback((text: string, action?: 'Annuler' | 'Rétablir') => {
    clearTimeout(timer.current)
    setToast({ id: Date.now(), text, action })
    timer.current = window.setTimeout(fade, action ? 10000 : 3500)
  }, [])
  const hold = () => clearTimeout(timer.current)
  const resume = () => { hold(); timer.current = window.setTimeout(fade, 4000) }
  /** Le bouton du message vise toujours le dernier geste : un geste de plus le retire. */
  const hush = () => { if (toast?.action) { clearTimeout(timer.current); fade() } }
  /** Annule ou rétablit un pas, et montre le jeu concerné. */
  const travel = (way: 'undo' | 'redo') => {
    const step = way === 'undo' ? store.last : store.next
    if (!mine || !step) return
    store[way]()
    if (step.game) setSel({ g: step.game, r: step.role })
    say(way === 'undo' ? 'Annulé' : 'Rétabli', way === 'undo' ? 'Rétablir' : 'Annuler')
    if (document.activeElement?.closest('.toast, .find')) focusSoon('.sheet h2')
  }
  /** Tous les réglages d'un même geste portent la même clé : ils s'annulent ensemble. */
  const gesture = useRef('')
  const grab = () => {
    const key = `geste ${newId()}`
    gesture.current = key
    return () => store.cancel(key)
  }
  const edit = (g: Game) => { hush(); put(`nom ${g.id}`, g) }
  const editRole = (g: Game, r: string, x: Partial<Role>) => {
    hush()
    patchRole('micro' in x || 'macro' in x || 'meso' in x ? gesture.current : `${Object.keys(x)} ${g.id} ${r}`, g, r, x)
  }

  const open = games.find((g) => g.id === sel?.g) ?? null
  const role = open ? (open.roles.find((r) => r.id === sel?.r) ?? open.roles[0]) : null
  const lastName = useRef(new Map<string, string>())
  if (open?.name.trim()) lastName.current.set(open.id, open.name)
  /** Un jeu ajouté et jamais nommé n'est pas gardé. */
  const leave = (next: string | null) => {
    if (!open || open.id === next || open.origin !== 'perso' || open.name.trim()) return
    // Nom effacé par erreur : on remet le dernier.
    const name = lastName.current.get(open.id)
    store.quiet((l) => l.flatMap((g) => (g.id !== open.id ? [g] : name ? [{ ...g, name }] : [])))
  }
  /** Passe de la moyenne à son classement, sur le même jeu. */
  const goMine = () => {
    setWanted(true)
    setVisiting(null)
    if (view !== 'jeux') { location.hash = 'mien'; setView('jeux') }
    if (usable) say('Te voilà dans ton classement')
  }
  const locked = () => (!member ? setInvited(true) : status === 'new' ? setNaming(true) : goMine())
  const [moderator, setModerator] = useState(false)
  useEffect(() => {
    setModerator(false)
    if (who) void amModerator(db, who.uid).then(setModerator)
  }, [who?.uid])
  const goMean = () => { leave(null); hush(); setWanted(false); setVisiting(null) }
  /** Première connexion terminée : on arrive dans son classement, avec celui du navigateur si on l'a demandé. */
  const [adopting, setAdopting] = useState(false)
  const start = async (handle: string, hidden: boolean, adopt: boolean) => {
    const no = await account.create(handle, hidden)
    if (no) return no
    setAdopting(adopt)
    setWanted(true)
  }
  const adopt = () => {
    store.adopt()
    try { localStorage.removeItem(MEMBER) } catch { /* Sans conséquence. */ }
    setLocal(false)
    setWanted(true)
    if (view !== 'jeux') { location.hash = 'mien'; setView('jeux') }
    say('Classement repris', 'Annuler')
  }
  useEffect(() => { if (adopting && status === 'in' && store.ready) { setAdopting(false); adopt() } }, [adopting, status, store.ready])
  const report = async (uid: string, game: string, r: string) => {
    return sendReport(db, who!.uid, { rating_user: uid, rating_game: game, rating_role: r })
  }
  const signOut = async () => {
    const clean = await store.finish()
    await account.leave()
    say(clean ? 'Déconnecté' : 'Déconnecté. Tes derniers changements partiront à ta prochaine connexion ici.')
  }
  const erase = async () => {
    const no = await account.erase()
    if (no) return no
    await store.finish(true)
    await account.leave()
    void mean.refresh()
    say('Compte supprimé')
  }
  useEffect(() => { if (store.sync.refused) say('Un changement a été refusé. Voici ce qui est enregistré.') }, [store.sync])
  /** Taux moyens d'un rôle, seulement s'il s'en écarte. */
  const average = (e: Entry) => {
    const m = (mine || theirs) && e.role.own ? meanOf(e.game.id, e.role.id) : null
    return m && AXES.some((a) => m[a.id] !== e.role[a.id]) ? m : null
  }
  const pick = (g: string, r: string, focus?: string) => {
    leave(g)
    if (!open && narrow() && view === 'jeux') listAt.current = scrollY
    setSel({ g, r })
    if (view !== 'jeux') {
      location.hash = here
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

  const place = open && role ? `/${encodeURIComponent(open.id)}/${encodeURIComponent(role.id)}` : ''
  const here = visiting ? pageOf(visiting) : wanted ? '#mien' : '#jeux'
  useEffect(() => {
    // Le jeu demandé n'existe peut-être que chez la personne : on attend sa page avant de toucher à l'adresse.
    if (view === 'jeux' && guest?.state !== 'wait') history.replaceState(null, '', here + place)
  }, [here, guest?.state, view, open?.id, role?.id])
  useEffect(() => { document.title = view === 'jeux' ? (visiting ? `${visiting}, Dosage` : mine ? 'Mon classement, Dosage' : 'Dosage') : `${VIEWS.find(([v]) => v === view)![1]}, Dosage` }, [view, mine, visiting])
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const field = (e.target as Element).closest?.<HTMLInputElement>('input:not([type="range"]), textarea')
    const typing = field && field.value !== ''
    const boxed = !!document.querySelector('dialog[open]')
    if (e.key === 'Escape' && open && !field && !boxed) {
      close()
    }
    if (boxed || typing || !(e.ctrlKey || e.metaKey)) return
    const k = e.key.toLowerCase()
    const way = k === 'y' || (k === 'z' && e.shiftKey) ? 'redo' : k === 'z' ? 'undo' : null
    if (!way) return
    e.preventDefault()
    travel(way)
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e)
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])
  const create = (name: string, rates: Rates, at?: Point) => {
    hush()
    const g: Game = { id: newId(), name, origin: 'perso', roles: [{ id: 'r0', name: '', ...rates, taste: 0, why: '', debated: false, own: true, at }] }
    put(`ajout ${g.id}`, g, 'r0')
    pick(g.id, 'r0')
    if (!name) return
    say(`${name} ajouté`, 'Annuler')
    focusSoon(`${sheetOf(g.id)} h2`)
  }
  const remove = (g: Game) => {
    drop(`geste ${newId()}`, g.id)
    if (g.origin !== 'perso') {
      focusSoon(`${sheetOf(g.id)} h2`)
      return say(`${g.name} remis à la moyenne, avis et textes compris`, 'Annuler')
    }
    setSel(null)
    say(`${g.name || 'Jeu'} supprimé`, 'Annuler')
    focusSoon('.find input')
  }
  const toMean = (g: Game, m: Role) => {
    patchRole(`geste ${newId()}`, g, m.id, { ...pickRates(m), at: undefined, own: false })
    say(`${m.name ? `${g.name}, ${m.name}` : g.name} : retour à la moyenne`, 'Annuler')
    focusSoon(`${sheetOf(g.id)} h2`)
  }
  /** Voter comme la moyenne : elle peut bouger ensuite, le vote reste. */
  const agree = (g: Game, m: Role) => {
    patchRole(`geste ${newId()}`, g, m.id, { ...pickRates(m), own: true })
    say('Ton vote est compté', 'Annuler')
    focusSoon(`${sheetOf(g.id)} h2`)
  }
  const resetAll = () => {
    store.reset()
    if (open?.origin === 'perso') setSel(null)
    say('Tout ton classement est revenu à la moyenne', 'Annuler')
    focusSoon('.find input')
  }
  const removeRole = (g: Game, id: string) => {
    const gone = g.roles.find((r) => r.id === id)!
    const roles = g.roles.filter((r) => r.id !== id)
    put(`geste ${newId()}`, { ...g, roles }, id)
    setSel({ g: g.id, r: roles[0].id })
    say(`${gone.name || 'Rôle'} retiré`, 'Annuler')
    focusSoon(`${sheetOf(g.id)} ${roles.length > 1 ? '.roles [aria-pressed="true"]' : 'h2'}`)
  }
  const addRole = (next: Game, text: string) => {
    put(`geste ${newId()}`, next)
    say(text, 'Annuler')
  }
  /** Depuis Débats et Profil : ces pages parlent de son classement. */
  const openMine = (g: string, r: string, focus?: string) => {
    setSel({ g, r })
    if (!member) return setInvited(true)
    if (status === 'new') return setNaming(true)
    setWanted(true)
    setVisiting(null)
    location.hash = `mien/${encodeURIComponent(g)}/${encodeURIComponent(r)}`
    setView('jeux')
    focusSoon(`${sheetOf(g)} ${focus ?? 'h2'}`, !!focus)
  }
  const target = role?.name || open?.name || 'le jeton'
  const named = (usable ? store.games : mean.games).filter((g) => g.name.trim())
  const help = hint
    ? `${zoneName(hint)}. ${cheatSentence(hint, 'jeu')}`
    : guest ? { wait: `Le classement de ${guest.handle} se charge…`, ok: 'Le rond transparent montre la moyenne.', none: 'Cette page n’existe pas, ou elle est cachée. Voici la moyenne.', down: 'Le serveur ne répond pas. Voici le classement de départ.' }[guest.state]
    : loading ? (mean.state === 'down' ? 'Le serveur ne répond pas. Ton classement s’affichera dès son retour.' : 'Ton classement se charge…')
    : !mine ? { live: 'La moyenne de tous les classements.', wait: 'Le classement de départ, le temps que la moyenne arrive.', down: 'La moyenne ne répond pas. Voici le classement de départ.' }[mean.state]
    : open && role && average({ game: open, role }) ? 'Le rond transparent montre la moyenne.'
    : open ? `Glisser ${target} sur le schéma change ses taux.` : 'Choisir un jeton, ou une zone vide pour y placer un jeu.'

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <header>
          <h1>Dosage</h1>
          <nav aria-label="Vues">
            {VIEWS.map(([v, t]) => (
              <a key={v} href={v === 'jeux' ? here : `#${v}`} onClick={(e) => { if (v !== view) leave(null); else { e.preventDefault(); if (v === 'jeux' && narrow()) close() } }} aria-current={v === view ? 'page' : undefined}>
                {t}
                {v === view && <motion.span layoutId="underline" className="underline" transition={SLIDE} />}
              </a>
            ))}
          </nav>
          {status === 'out' && <button type="button" className="btn enter" onClick={() => setInvited(true)}>Se connecter</button>}
          <button type="button" className="theme" aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'} title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><span /></button>
        </header>
        {!persisted && <p className="warn" role="alert">Le navigateur refuse l’enregistrement. Les changements seront perdus à la fermeture.</p>}
        {persisted && who && (store.sync.state === 'late' || store.sync.state === 'slow') && <p className="warn" role="status">{store.sync.state === 'slow' ? 'Tu as ajouté beaucoup de jeux aujourd’hui. La suite partira plus tard, elle est gardée ici.' : 'Le serveur ne répond pas. Tes changements sont gardés ici et partiront dès que possible.'}</p>}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.main key={view} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0, transition: ENTER, transitionEnd: { transform: 'none' } }} exit={{ opacity: 0, x: -24, transition: EXIT }}>
            {view === 'jeux' && (
              <div className="board" data-open={open ? '' : undefined}>
                <GameList theirs={!!theirs} games={games} open={open} isSaved={mine ? isSaved : theirs ? (id) => guest!.saved.some((g) => g.id === id) : () => false} average={average} onReset={mine ? resetAll : undefined} onOpen={pick} onAdd={(n) => (mine ? create(n, { micro: 0, macro: 0, meso: 0 }) : locked())} />
                <section className="stage" aria-label="Schéma">
                  <div className="modes">
                    {mine && <button type="button" className="step" aria-label="Annuler le dernier changement" title="Annuler (Ctrl+Z)" disabled={!store.last} onClick={() => travel('undo')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4" /></svg></button>}
                    <div className="segmented" role="group" aria-label="Classement affiché">
                      <button type="button" aria-pressed={!wanted && !visiting} onClick={goMean}>Moyenne</button>
                      <button type="button" aria-pressed={wanted && !visiting} onClick={() => { if (!wanted || visiting) locked() }}>Mon classement</button>
                    </div>
                    {mine && <button type="button" className="step" aria-label="Rétablir" title="Rétablir (Ctrl+Maj+Z)" disabled={!store.next} onClick={() => travel('redo')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h4" /></svg></button>}
                  </div>
                  {theirs && <h2 className="whose">Classement de {guest!.handle}</h2>}
                  <GameMap
                    games={games}
                    average={average}
                    onLocked={mine ? undefined : locked}
                    open={open}
                    roleId={role?.id ?? null}
                    onOpen={pick}
                    onHint={setHint}
                    onGrab={grab}
                    onRates={(e, r) => editRole(e.game, e.role.id, r)}
                    onMoved={(e, r) => say(`${fullName(e) || 'Jeu'} : ${zoneName(r)}`, 'Annuler')}
                    onCreate={(r, at) => create('', r, at)}
                  />
                  <p className="howto" data-off={toast ? '' : undefined}>{help}</p>
                </section>
                <section className="pane" aria-label="Fiche" ref={pane}>
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div key={open?.id ?? ''} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: ENTER }} exit={{ opacity: 0, transition: EXIT }}>
                      {open && role
                        ? <Sheet g={open} role={role} guest={theirs ? guest!.handle : undefined} me={who?.uid ?? null} moderator={moderator} onJoin={() => (status === 'new' ? setNaming(true) : setInvited(true))} onReport={who ? report : undefined} mean={meanOf(open.id, role.id)} votes={mean.state === 'live' ? (mean.votes.get(placeKey(open.id, role.id)) ?? 0) : null} onAgree={mine && who ? agree : undefined} saved={mine && isSaved(open.id)} onOpen={pick} onClose={close} onPut={edit} onDrop={remove} onDropRole={removeRole} onAddRole={addRole} onRole={editRole} onGrab={grab} onSettled={hush} onMean={toMean} onLocked={mine ? undefined : locked} />
                        : <Guide />}
                    </motion.div>
                  </AnimatePresence>
                </section>
              </div>
            )}
            {view === 'debats' && <>
              <Hottest games={mean.games} spread={mean.spread} onGo={pick} />
              <Debates games={named} meanOf={meanOf} onGo={member ? openMine : pick} />
              <People me={who?.uid ?? null} />
            </>}
            {view === 'profil' && <>
              <Profile games={named} onGo={openMine} />
              <Account status={status} who={who} local={who ? localGames().length : 0} onSignIn={() => (status === 'new' ? setNaming(true) : setInvited(true))} onUpdate={account.update} onAdopt={adopt} onLeave={() => void signOut()} onErase={erase} />
              {moderator && <Desk games={mean.games} onChanged={() => void mean.refresh()} onGo={pick} />}
            </>}
            {view === 'guide' && <HowTo onStart={locked} />}
          </motion.main>
        </AnimatePresence>
      </div>
      {invited && status === 'out' && <Invite back={`#mien${place}`} trouble={account.trouble} local={localGames().length} onClose={() => { setInvited(false); account.hush() }} />}
      {naming && status === 'new' && <Naming local={localGames().length} onCreate={start} onLeave={() => void account.leave()} onClose={() => setNaming(false)} />}
      <div role="status">
        <AnimatePresence mode="popLayout">
          {toast && (
            <motion.div key={toast.id} className="toast" onPointerEnter={hold} onPointerLeave={resume} onFocus={hold} onBlur={resume} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1, transition: ENTER }} exit={{ opacity: 0, scale: 0.95, transition: EXIT }}>
              <span>{toast.text}</span>
              {toast.action && <button type="button" onClick={() => travel(toast.action === 'Annuler' ? 'undo' : 'redo')}>{toast.action}</button>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}
