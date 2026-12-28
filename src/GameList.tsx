import { useEffect, useMemo, useRef, useState } from 'react'
import { AXES, slug, type Axis, type Entry, type Game, type Rates } from './model'
import { seedOf } from './seeds'

type Props = {
  games: Game[]
  open: Game | null
  isSaved: (id: string) => boolean
  onOpen: (gameId: string, roleId: string) => void
  onAdd: (name: string) => void
  /** Taux moyens d'un jeu à un seul rôle, s'il s'en écarte. */
  average: (e: Entry) => Rates | null
  onReset?: () => void
}
type Sort = 'name' | Axis

/** Un avis ou un argument ne change pas la place du jeu. */
const movedFromSeed = (g: Game) => {
  const seed = seedOf(g.id)
  const shape = (x: Game) => JSON.stringify(x.roles.map((r) => [r.name, r.micro, r.macro, r.meso]))
  return !!seed && shape(seed) !== shape(g)
}
const top = (g: Game, a: Axis) => Math.max(...g.roles.map((r) => r[a]))

/** Tous les jeux, leurs trois taux alignés pour se comparer d'un coup d'œil. */
export function GameList({ games, open, isSaved, onOpen, onAdd, average, onReset }: Props) {
  const [q, setQ] = useState('')
  const [own, setOwn] = useState(false)
  const [sort, setSort] = useState<Sort>('name')
  const box = useRef<HTMLDivElement>(null)
  const needle = slug(q)
  const some = games.some((g) => isSaved(g.id))
  const exact = games.some((g) => slug(g.name) === needle)
  // Trié à l'ouverture et au changement de tri : une ligne ne saute pas pendant qu'on règle ses taux.
  const rank = useMemo(() => {
    const by = [...games].sort((a, b) => (sort === 'name' ? 0 : top(b, sort) - top(a, sort)) || a.name.localeCompare(b.name, 'fr', { numeric: true }))
    return new Map(by.map((g, i) => [g.id, i]))
  }, [sort, games.length, open?.id])
  const list = games
    .filter((g) => (needle || !own || !some || isSaved(g.id)) && slug(`${g.name} ${g.roles.map((r) => r.name).join(' ')}`).includes(needle))
    .sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1))
  const add = () => { onAdd(q.trim()); setQ('') }

  // Le jeu ouvert depuis le schéma se montre dans la liste. Elle défile seule, la page ne bouge pas.
  useEffect(() => {
    const row = open && box.current?.querySelector<HTMLElement>(`[data-game="${CSS.escape(open.id)}"]`)
    if (!row || !row.offsetHeight || getComputedStyle(box.current!).overflowY !== 'auto') return
    const [b, r] = [box.current!.getBoundingClientRect(), row.getBoundingClientRect()]
    if (r.top < b.top + 44) box.current!.scrollTop += r.top - b.top - 44
    else if (r.bottom > b.bottom) box.current!.scrollTop += r.bottom - b.bottom + 8
  }, [open?.id, sort])

  const head = (id: Sort, label: string) => (
    <th key={id} scope="col" aria-sort={sort === id ? (id === 'name' ? 'ascending' : 'descending') : undefined}>
      <button type="button" title={id === 'name' ? 'Trier par nom' : `Trier par taux de ${label.toLowerCase()}`} onClick={() => setSort(id)}>
        {label}<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>
      </button>
    </th>
  )
  return (
    <section className="list" aria-label="Jeux">
      <form className="find" onSubmit={(e) => { e.preventDefault(); if (list[0] && needle) onOpen(list[0].id, list[0].roles[0].id); else if (needle) add() }}>
        <input type="search" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} placeholder="Chercher ou ajouter" aria-label="Chercher ou ajouter un jeu" />
        {some && !needle && <button type="button" className="btn" aria-pressed={own} onClick={() => setOwn(!own)}>Les miens</button>}
      </form>
      <div className="rows" ref={box}>
        {list.length > 0 && (
          <table>
            <thead><tr>{head('name', 'Jeu')}{AXES.map((a) => head(a.id, a.label))}</tr></thead>
            <tbody>
              {list.map((g) => (
                <tr key={g.id} data-game={g.id} data-open={open?.id === g.id || undefined}>
                  <th scope="row">
                    <button type="button" className="name" aria-pressed={open?.id === g.id} onClick={() => onOpen(g.id, g.roles[0].id)}>
                      <span title={g.name}>{g.name || 'Sans nom'}</span>
                      {(g.roles.length > 1 || movedFromSeed(g)) && <small>{[g.roles.length > 1 && `${g.roles.length} rôles`, movedFromSeed(g) && 'modifié'].filter(Boolean).join(', ')}</small>}
                    </button>
                  </th>
                  {AXES.map((a) => <Rate key={a.id} axis={a.id} values={g.roles.map((r) => r[a.id])} mean={g.roles.length === 1 ? average({ game: g, role: g.roles[0] })?.[a.id] : undefined} />)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {onReset && some && !needle && <div className="add"><button type="button" className="link" onClick={onReset}>Réinitialiser tout mon classement</button></div>}
        {needle && !exact && (
          <div className="add">
            <p>{list.length ? 'Pas dans la liste ?' : 'Ce jeu n’est pas encore classé.'}</p>
            <button type="button" className={list.length ? 'btn' : 'btn solid'} onClick={add}>Ajouter « {q.trim()} »</button>
          </div>
        )}
      </div>
    </section>
  )
}

/** Un seul rôle : une barre. Plusieurs : un repère par rôle, et l'étendue écrite au-dessus. */
function Rate({ axis, values, mean }: { axis: Axis; values: number[]; mean?: number }) {
  const [lo, hi] = [Math.min(...values), Math.max(...values)]
  return (
    <td style={{ '--ink': `var(--${axis})` } as React.CSSProperties}>
      <span className="num">{lo === hi ? lo : `${lo} à ${hi}`}</span>
      <span className="mini" aria-hidden="true">
        {mean !== undefined && mean !== lo && <i className="mean" style={{ left: `${mean}%` }} />}
        {values.length === 1 ? <i className="len" style={{ width: `${lo}%` }} /> : values.map((v, i) => <i key={i} className="tick" style={{ left: `${v}%` }} />)}
      </span>
    </td>
  )
}
