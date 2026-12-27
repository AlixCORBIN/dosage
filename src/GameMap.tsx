import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Halftone } from './Halftone'
import { SIZE, cheatSentence, clampRate, fullName, inside, nearestInside, pickRates, ratesAt, spread, zoneKey, zoneName, type Entry, type Game, type Point, type Rates } from './model'
import { rubber } from './motion'
import { Token } from './Token'

type Props = {
  games: Game[]
  open: Game | null
  roleId: string | null
  onOpen: (gameId: string, roleId: string) => void
  onClose: () => void
  onRates: (e: Entry, patch: Rates & { at: Point }) => void
  /** Début d'un geste : rend la fonction qui l'annule. */
  onGrab: (e: Entry) => () => void
  /** Geste terminé, avec les taux d'arrivée. */
  onMoved: (e: Entry, rates: Rates, back: () => void) => void
  /** Zone vide survolée, quand aucun jeu n'est ouvert. */
  onHint: (rates: Rates | null) => void
  onCreate: (rates: Rates, at: Point) => void
}

const LABELS: { text: string; at: Point; axis?: 'micro' | 'macro' | 'meso'; cheat?: string }[] = [
  { text: 'Micro', at: [112, 48], axis: 'micro', cheat: 'aimbot' },
  { text: 'Macro', at: [568, 48], axis: 'macro', cheat: 'IA parfaite' },
  { text: 'Méso', at: [340, 618], axis: 'meso', cheat: 'wallhack' },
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

export function GameMap({ games, open, roleId, onOpen, onClose, onGrab, onRates, onMoved, onCreate, onHint }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const hinted = useRef('')
  const grab = useRef<{ entry: Entry; rates: Rates; back: () => void; start: Point; moved: boolean } | null>(null)
  const swallow = useRef(false)
  const nudged = useRef<{ key: string; back: () => void; timer: number } | null>(null)
  const [stop, setStop] = useState('')
  const [drag, setDrag] = useState<{ key: string; at: Point } | null>(null)
  const [width, setWidth] = useState<number>(SIZE[0])
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  /** Les jetons ne rétrécissent pas autant que le schéma : l'écart se compte en pixels réels. */
  const room = (map: number, px: number) => Math.max(map, (px * SIZE[0]) / width)
  const dragging = drag !== null

  const layout = useMemo(() => {
    const mine = (open?.roles ?? []).map((role) => ({ game: open!, role }))
    const rest = games
      // Les jeux divisés par rôle n'apparaissent qu'une fois ouverts : quinze jetons de plus noieraient le schéma.
      .filter((g) => g.id !== open?.id && g.roles.length === 1)
      .flatMap((game) => game.roles.map((role) => ({ game, role })))
    return spread([
      ...mine.map((entry) => ({ entry, rates: pickRates(entry.role), rest: entry.role.at, room: room(46, 36), kind: 'role' as const })),
      ...rest.map((entry) => ({ entry, rates: pickRates(entry.role), rest: entry.role.at, room: open ? 18 : room(38, Math.min(30, width * 0.09)), kind: open ? ('dot' as const) : ('game' as const) })),
    ])
  // Pendant un geste, les autres jetons ne bougent pas : inutile de tout replacer à chaque image.
  }, [dragging ? null : games, open?.id, width])
  const items = layout.map((i) => {
    const k = key(i.entry)
    if (drag?.key !== k) return { ...i, key: k }
    const live = open?.roles.find((r) => r.id === i.entry.role.id)
    return { ...i, key: k, at: drag.at, rates: live ? pickRates(live) : i.rates }
  })

  const toMap = (e: { clientX: number; clientY: number }): Point => {
    const b = box.current!.getBoundingClientRect()
    return [((e.clientX - b.left) / b.width) * SIZE[0], ((e.clientY - b.top) / b.height) * SIZE[1]]
  }
  const down = (entry: Entry) => (e: PointerEvent<HTMLButtonElement>) => {
    swallow.current = false
    // Au doigt, seul le jeu ouvert se déplace : faire défiler la page ne doit rien changer.
    if (e.button || (e.pointerType === 'touch' && entry.game.id !== open?.id)) return
    grab.current = { entry, rates: pickRates(entry.role), back: onGrab(entry), start: toMap(e), moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    const g = grab.current
    if (!g) return
    const p = toMap(e)
    if (!g.moved) {
      // En pixels réels : un doigt tremble plus qu'une souris.
      const slack = (e.pointerType === 'touch' ? 10 : 4) * (SIZE[0] / width)
      if (Math.hypot(p[0] - g.start[0], p[1] - g.start[1]) < slack) return
      g.moved = true
      onOpen(g.entry.game.id, g.entry.role.id)
    }
    const edge = nearestInside(p)
    const over = Math.hypot(p[0] - edge[0], p[1] - edge[1])
    const k = over ? rubber(over) / over : 0
    setDrag({ key: key(g.entry), at: [edge[0] + (p[0] - edge[0]) * k, edge[1] + (p[1] - edge[1]) * k] })
    g.rates = ratesAt(edge)
    onRates(g.entry, { ...g.rates, at: edge })
  }
  const up = () => {
    const g = grab.current
    grab.current = null
    if (!g?.moved) return
    swallow.current = true
    setDrag(null)
    onMoved(g.entry, g.rates, g.back)
  }
  // Un geste interrompu par le système ne garde rien.
  const cancel = () => {
    const g = grab.current
    grab.current = null
    if (!g?.moved) return
    setDrag(null)
    g.back()
  }
  const nudge = (entry: Entry) => (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!d) return
    e.preventDefault()
    const here = items.find((i) => i.key === key(entry))!
    // Jeu fermé, les flèches passent d'un jeton à l'autre. Jeu ouvert, elles déplacent son jeton.
    if (here.kind !== 'role') {
      const ahead = items
        .map((i) => ({ i, along: (i.at[0] - here.at[0]) * d[0] + (i.at[1] - here.at[1]) * d[1], off: Math.abs((i.at[0] - here.at[0]) * d[1]) + Math.abs((i.at[1] - here.at[1]) * d[0]) }))
        .filter((x) => x.along > 1)
        .sort((a, b) => a.along + 2 * a.off - (b.along + 2 * b.off))[0]
      if (!ahead) return
      setStop(ahead.i.key)
      box.current!.querySelector<HTMLElement>(`[data-key="${CSS.escape(ahead.i.key)}"]`)?.focus()
      return
    }
    const step = e.shiftKey ? 24 : 6
    onOpen(entry.game.id, entry.role.id)
    const at = nearestInside([here.at[0] + d[0] * step, here.at[1] + d[1] * step])
    const back = nudged.current?.key === here.key ? nudged.current.back : onGrab(entry)
    clearTimeout(nudged.current?.timer)
    // Une série d'appuis compte pour un seul déplacement, annoncé et annulable à la fin.
    nudged.current = { key: here.key, back, timer: window.setTimeout(() => { nudged.current = null; onMoved(entry, ratesAt(at), back) }, 600) }
    onRates(entry, { ...ratesAt(at), at })
  }

  const active = open?.roles.find((r) => r.id === roleId) ?? null
  const shape = items.filter((i) => i.kind === 'role')
  const mid = shape.reduce((s, i) => [s[0] + i.at[0] / shape.length, s[1] + i.at[1] / shape.length], [0, 0])
  const ring = [...shape].sort((a, b) => Math.atan2(a.at[1] - mid[1], a.at[0] - mid[0]) - Math.atan2(b.at[1] - mid[1], b.at[0] - mid[0]))

  // Un seul arrêt de tabulation pour tout le schéma.
  const tabStop = (items.find((i) => i.kind === 'role' && i.entry.role.id === roleId) ?? items.find((i) => i.key === stop) ?? items[0])?.key

  // L'étiquette va vers l'extérieur du groupe, sauf si un autre rôle s'y trouve déjà.
  const sideFor = (at: Point): 'left' | 'right' => {
    const out = at[0] < mid[0] ? -1 : 1
    const taken = (s: number) => shape.some(({ at: o }) => o !== at && Math.abs(o[1] - at[1]) < 32 && (o[0] - at[0]) * s > 0 && (o[0] - at[0]) * s < 110)
    return (taken(out) && !taken(-out) ? -out : out) < 0 ? 'left' : 'right'
  }

  return (
    <div
      className="map"
      data-open={open ? '' : undefined}
      role="group"
      aria-label={open ? 'Jetons. Les flèches déplacent le jeton choisi.' : 'Jetons. Les flèches passent de l’un à l’autre, Entrée ouvre.'}
      ref={box}
      onPointerMove={(e) => {
        if (open || e.pointerType === 'touch') return
        const p = (e.target as Element).closest('.token') ? null : toMap(e)
        const r = p && inside(p) ? ratesAt(p) : null
        const zone = r ? zoneKey(r) : ''
        if (zone === hinted.current) return
        hinted.current = zone
        onHint(r)
      }}
      onPointerLeave={() => { hinted.current = ''; onHint(null) }}
      onClick={(e) => {
        if ((e.target as Element).closest('.token')) return
        const p = toMap(e)
        if (open) {
          // Au doigt, les petits repères sont trop serrés pour être visés : on ouvre le plus proche.
          const near = items
            .filter((i) => i.kind === 'dot')
            .map((i) => ({ i, d: (Math.hypot(i.at[0] - p[0], i.at[1] - p[1]) * width) / SIZE[0] }))
            .sort((a, b) => a.d - b.d)[0]
          if (near && near.d < 22 && matchMedia('(max-width: 1080px)').matches) return onOpen(near.i.entry.game.id, near.i.entry.role.id)
        }
        if (!inside(p)) return onClose()
        // Jeu ouvert, un clic dans le vide ne change rien : on déplace en glissant.
        if (open) return
        hinted.current = ''
        onHint(null)
        onCreate(ratesAt(p), p)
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
        {LABELS.map((l) => l.cheat && <text key={l.cheat} x={l.at[0]} y={l.at[1] + 24} className="cheat">{l.cheat}</text>)}
        {ring.length > 1 && !drag && <polygon key={open?.id} className="web" points={ring.map((i) => i.at.join(',')).join(' ')} />}
      </svg>
      {items.map((i) => (
        <Token
          key={i.key}
          data-key={i.key}
          tabIndex={i.key === tabStop ? 0 : -1}
          at={i.at}
          rates={i.rates}
          kind={i.kind}
          held={drag?.key === i.key}
          current={i.kind === 'role' && i.entry.role.id === roleId}
          label={i.kind === 'role' ? i.entry.role.name || i.entry.game.name || 'Sans nom' : fullName(i.entry) || 'Sans nom'}
          code={code(i.entry)}
          side={i.kind === 'role' && shape.length > 1 ? sideFor(i.at) : undefined}
          title={`${zoneName(i.rates)}. ${cheatSentence(i.rates, i.entry.role.name ? 'rôle' : 'jeu')}`}
          onPointerDown={down(i.entry)}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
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
