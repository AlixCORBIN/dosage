import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Halftone } from './Halftone'
import { AXES, SIZE, clampRate, fullName, inside, nearestInside, pickRates, ratesAt, spread, zoneName, type Entry, type Game, type Point, type Rates } from './model'
import { rubber } from './motion'
import { Token } from './Token'

type Props = {
  games: Game[]
  open: Game | null
  roleId: string | null
  onOpen: (gameId: string, roleId: string) => void
  onClose: () => void
  onRates: (e: Entry, patch: Rates & { at: Point }) => void
  /** Appelé une fois le geste terminé, avec les taux d'avant. */
  onMoved: (e: Entry, before: Rates) => void
  onCreate: (rates: Rates, at: Point) => void
  isSaved: (id: string) => boolean
}

const LABELS: { text: string; at: Point; axis?: 'micro' | 'macro' | 'meso' }[] = [
  { text: 'Micro', at: [112, 62], axis: 'micro' },
  { text: 'Macro', at: [568, 62], axis: 'macro' },
  { text: 'Méso', at: [340, 618], axis: 'meso' },
  { text: 'Mi-acro', at: [340, 62] },
  { text: 'Mi-so', at: [92, 440] },
  { text: 'Ma-so', at: [588, 440] },
]
const code = (e: Entry) => {
  const s = e.role.name || e.game.name || '?'
  const words = s.replace(/\(.*?\)/g, '').split(/[\s-]+/).filter(Boolean)
  return words.length > 1 && !e.role.name ? words.map((w) => (/^\d+$/.test(w) ? w : w[0])).join('').slice(0, 3).toUpperCase() : /^\d+$/.test(s) ? s.slice(0, 4) : s.slice(0, 3)
}
const key = (e: Entry) => `${e.game.id}:${e.role.id}`

export function GameMap({ games, open, roleId, onOpen, onClose, onRates, onMoved, onCreate, isSaved }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const grab = useRef<{ entry: Entry; before: Rates; start: Point; moved: boolean } | null>(null)
  const swallow = useRef(false)
  const [drag, setDrag] = useState<{ key: string; at: Point } | null>(null)

  const layout = useMemo(() => {
    const mine = (open?.roles ?? []).map((role) => ({ game: open!, role }))
    const rest = games
      // Les repères divisés par rôle n'apparaissent qu'une fois ouverts : quinze jetons de plus noieraient le schéma.
      .filter((g) => g.id !== open?.id && (g.roles.length === 1 || isSaved(g.id)))
      .flatMap((game) => game.roles.map((role) => ({ game, role })))
    return spread([
      ...mine.map((entry) => ({ entry, rates: pickRates(entry.role), rest: entry.role.at, room: 46, kind: 'role' as const })),
      ...rest.map((entry) => ({ entry, rates: pickRates(entry.role), rest: entry.role.at, room: open ? 18 : 38, kind: open ? ('dot' as const) : ('game' as const) })),
    ])
  }, [games, open, isSaved])
  // Pendant un geste, les autres jetons ne bougent pas.
  const frozen = useRef(layout)
  if (!drag) frozen.current = layout
  const items = layout.map((i) => {
    const k = key(i.entry)
    const old = drag && frozen.current.find((f) => key(f.entry) === k)
    return { ...i, key: k, at: drag?.key === k ? drag.at : (old?.at ?? i.at) }
  })

  const toMap = (e: { clientX: number; clientY: number }): Point => {
    const b = box.current!.getBoundingClientRect()
    return [((e.clientX - b.left) / b.width) * SIZE[0], ((e.clientY - b.top) / b.height) * SIZE[1]]
  }
  const down = (entry: Entry) => (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button) return
    swallow.current = false
    grab.current = { entry, before: pickRates(entry.role), start: toMap(e), moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    const g = grab.current
    if (!g) return
    const p = toMap(e)
    if (!g.moved) {
      if (Math.hypot(p[0] - g.start[0], p[1] - g.start[1]) < 5) return
      g.moved = true
      onOpen(g.entry.game.id, g.entry.role.id)
    }
    const edge = nearestInside(p)
    const over = Math.hypot(p[0] - edge[0], p[1] - edge[1])
    const k = over ? rubber(over) / over : 0
    setDrag({ key: key(g.entry), at: [edge[0] + (p[0] - edge[0]) * k, edge[1] + (p[1] - edge[1]) * k] })
    onRates(g.entry, { ...ratesAt(edge), at: edge })
  }
  const up = () => {
    const g = grab.current
    grab.current = null
    if (!g?.moved) return
    swallow.current = true
    setDrag(null)
    onMoved(g.entry, g.before)
  }
  const nudge = (entry: Entry) => (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!d) return
    e.preventDefault()
    const from = items.find((i) => i.key === key(entry))!.at
    const step = e.shiftKey ? 24 : 6
    onOpen(entry.game.id, entry.role.id)
    const at = nearestInside([from[0] + d[0] * step, from[1] + d[1] * step])
    onRates(entry, { ...ratesAt(at), at })
  }

  const active = open?.roles.find((r) => r.id === roleId) ?? null
  const shape = items.filter((i) => i.kind === 'role')
  const mid = shape.reduce((s, i) => [s[0] + i.at[0] / shape.length, s[1] + i.at[1] / shape.length], [0, 0])
  const ring = [...shape].sort((a, b) => Math.atan2(a.at[1] - mid[1], a.at[0] - mid[0]) - Math.atan2(b.at[1] - mid[1], b.at[0] - mid[0]))

  // L'étiquette va vers l'extérieur du groupe, sauf si un autre rôle s'y trouve déjà.
  const sideFor = (at: Point): 'left' | 'right' => {
    const out = at[0] < mid[0] ? -1 : 1
    const taken = (s: number) => shape.some(({ at: o }) => o !== at && Math.abs(o[1] - at[1]) < 32 && (o[0] - at[0]) * s > 0 && (o[0] - at[0]) * s < 110)
    return (taken(out) && !taken(-out) ? -out : out) < 0 ? 'left' : 'right'
  }

  return (
    <div
      className="map"
      ref={box}
      onClick={(e) => {
        if ((e.target as Element).closest('.token')) return
        const p = toMap(e)
        if (!inside(p)) return onClose()
        const r = ratesAt(p)
        if (open && active) {
          const entry = { game: open, role: active }
          onRates(entry, { ...r, at: p })
          onMoved(entry, pickRates(active))
        } else onCreate(r, p)
      }}
    >
      <Halftone />
      <svg viewBox={`0 0 ${SIZE[0]} ${SIZE[1]}`} aria-hidden="true">
        {LABELS.map((l) => {
          const w = l.axis && active ? 75 + active[l.axis] * 0.75 : 100
          return (
            <text key={l.text} x={l.at[0]} y={l.at[1]} className={l.axis ? 'set' : 'cross'} style={l.axis ? { fontStretch: `${clampRate(w) === w ? w : Math.min(150, w)}%` } : undefined}>
              {l.text}
            </text>
          )
        })}
        {ring.length > 1 && !drag && <polygon key={open?.id} className="web" points={ring.map((i) => i.at.join(',')).join(' ')} />}
      </svg>
      {items.map((i) => (
        <Token
          key={i.key}
          at={i.at}
          rates={i.rates}
          kind={i.kind}
          held={drag?.key === i.key}
          current={i.kind === 'role' && i.entry.role.id === roleId}
          label={i.kind === 'role' ? i.entry.role.name || i.entry.game.name || 'Sans nom' : fullName(i.entry) || 'Sans nom'}
          code={code(i.entry)}
          side={i.kind === 'role' && shape.length > 1 ? sideFor(i.at) : undefined}
          title={AXES.map((a) => `${a.label} ${i.rates[a.id]}`).join(', ') + `, ${zoneName(i.rates)}`}
          onPointerDown={down(i.entry)}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={nudge(i.entry)}
          onClick={() => {
            if (swallow.current) { swallow.current = false; return }
            onOpen(i.entry.game.id, i.entry.role.id)
          }}
        />
      ))}
    </div>
  )
}
