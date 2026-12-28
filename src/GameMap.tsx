import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { SIZE, cheatSentence, fullName, inside, nearestInside, pickRates, pointFor, ratesAt, ratesFrom, spread, zoneKey, zoneName, type Entry, type Game, type Point, type Rates } from './model'
import { rubber } from './motion'
import { LABELS, Sets } from './Sets'
import { Token, type Side } from './Token'

type Props = {
  games: Game[]
  /** Taux moyens des rôles déplacés, montrés en transparence. */
  average?: (e: Entry) => Rates | null
  /** La moyenne ne se modifie pas : appelé à chaque tentative. */
  onLocked?: () => void
  open: Game | null
  roleId: string | null
  onOpen: (gameId: string, roleId: string) => void
  onRates: (e: Entry, patch: Rates & { at: Point }) => void
  /** Début d'un geste : rend la fonction qui l'annule. */
  onGrab: (e: Entry) => () => void
  /** Geste terminé, avec les taux d'arrivée. */
  onMoved: (e: Entry, rates: Rates, back: () => void) => void
  /** Zone vide survolée, quand aucun jeu n'est ouvert. */
  onHint: (rates: Rates | null) => void
  onCreate: (rates: Rates, at: Point) => void
}

/** Largeur approchée d'un nom, en pixels. */
const wide = (s: string) => Math.min(184, s.length * 7 + 6)
type Box = readonly [number, number, number, number]
const boxFor = (side: Side, [x, y]: Point, r: number, w: number): Box =>
  side === 'right' ? [x + r + 3, y - 9, x + r + 3 + w, y + 9]
  : side === 'left' ? [x - r - 3 - w, y - 9, x - r - 3, y + 9]
  : side === 'bottom' ? [x - w / 2, y + r + 1, x + w / 2, y + r + 19]
  : [x - w / 2, y - r - 19, x + w / 2, y - r - 1]
const hits = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
const key = (e: Entry) => `${e.game.id}:${e.role.id}`

export function GameMap({ games, average, onLocked, open, roleId, onOpen, onGrab, onRates, onMoved, onCreate, onHint }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const hinted = useRef('')
  const grab = useRef<{ entry: Entry; from: { at: Point; rates: Rates }; rates: Rates; back: () => void; start: Point; moved: boolean } | null>(null)
  const swallow = useRef(false)
  const nudged = useRef<{ key: string; from: { at: Point; rates: Rates }; back: () => void; timer: number } | null>(null)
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
      ...mine.map((entry) => ({ entry, rates: pickRates(entry.role), rest: entry.role.at, room: room(32, 28), kind: 'role' as const })),
      ...rest.map((entry) => ({ entry, rates: pickRates(entry.role), rest: entry.role.at, room: room(open ? 16 : 22, 16), kind: open ? ('dot' as const) : ('game' as const) })),
    ])
  // Pendant un geste, les autres jetons ne bougent pas : inutile de tout replacer à chaque image.
  }, [dragging ? null : games, open?.id, width])

  /** Un nom n'est écrit que s'il ne recouvre ni un jeton, ni un autre nom. Ceux du jeu ouvert le sont toujours, sauf sur téléphone. */
  const sides = useMemo(() => {
    const k = width / SIZE[0]
    const px = layout.map((i): Point => [i.at[0] * k, i.at[1] * k])
    const now = (e: Entry) => e.role.id === roleId && e.game.id === open?.id
    const size = (i: (typeof layout)[number]) => (now(i.entry) ? 17 : i.kind === 'role' ? 11 : 7)
    const taken: Box[] = px.map(([x, y], n) => { const r = size(layout[n]) + 1; return [x - r, y - r, x + r, y + r] })
    // Les noms des ensembles comptent aussi. Mêmes tailles que dans styles.css.
    const [big, small] = matchMedia('(max-width: 960px)').matches ? [34, 26] : [27, 17]
    for (const l of LABELS) {
      const size = (l.axis ? big : small) * k
      const half = Math.max(l.text.length * size * 0.29, (l.cheat?.length ?? 0) * small * k * 0.27)
      const [x, y] = [l.at[0] * k, l.at[1] * k]
      taken.push([x - half, y - size, x + half, y + (l.cheat ? size * 1.2 : 4)])
    }
    return new Map(layout.map((i, n) => ({ i, n })).sort((a, b) => Number(now(a.i.entry)) - Number(now(b.i.entry))).flatMap(({ i, n }): [string, Side][] => {
      if (i.kind === 'dot') return []
      const w = wide(i.kind === 'role' ? i.entry.role.name || i.entry.game.name : fullName(i.entry))
      const tries = (['right', 'left', 'bottom', 'top'] as const).map((side) => {
        const box = boxFor(side, px[n], size(i), w)
        const out = box[0] < -8 || box[2] > width + 8
        return { side, box, bad: taken.reduce((s, t, m) => s + (m !== n && hits(box, t) ? (layout[m]?.kind === 'dot' ? 0.2 : 1) : 0), out ? 9 : 0) }
      }).sort((a, b) => a.bad - b.bad)
      if (tries[0].bad >= 1 && !(i.kind === 'role' && (now(i.entry) || width > 450))) return []
      taken.push(tries[0].box)
      return [[key(i.entry), tries[0].side]]
    }))
  }, [layout, width, roleId])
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
    const rates = pickRates(entry.role)
    grab.current = { entry, from: { at: items.find((i) => i.key === key(entry))!.at, rates }, rates, back: onLocked ?? onGrab(entry), start: toMap(e), moved: false }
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
      if (onLocked) return
      onOpen(g.entry.game.id, g.entry.role.id)
    }
    // L'invitation s'ouvre une fois le doigt levé, sinon elle apparaît sous lui.
    if (onLocked) return
    // Le jeton garde sa place sous le doigt, même attrapé par le bord.
    const q: Point = [p[0] + g.from.at[0] - g.start[0], p[1] + g.from.at[1] - g.start[1]]
    const edge = nearestInside(q)
    const over = Math.hypot(q[0] - edge[0], q[1] - edge[1])
    const k = over ? rubber(over) / over : 0
    setDrag({ key: key(g.entry), at: [edge[0] + (q[0] - edge[0]) * k, edge[1] + (q[1] - edge[1]) * k] })
    g.rates = ratesFrom(g.from, edge)
    onRates(g.entry, { ...g.rates, at: edge })
  }
  const up = () => {
    const g = grab.current
    grab.current = null
    if (!g?.moved) return
    swallow.current = true
    if (onLocked) return onLocked()
    setDrag(null)
    onMoved(g.entry, g.rates, g.back)
  }
  // Un geste interrompu par le système ne garde rien.
  const cancel = () => {
    const g = grab.current
    grab.current = null
    if (!g?.moved || onLocked) return
    setDrag(null)
    g.back()
  }
  const nudge = (entry: Entry) => (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!d) return
    e.preventDefault()
    const here = items.find((i) => i.key === key(entry))!
    // Jeu fermé, les flèches passent d'un jeton à l'autre. Jeu ouvert, elles déplacent son jeton.
    if (here.kind !== 'role' || onLocked) {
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
    const run = nudged.current?.key === here.key ? nudged.current : null
    const from = run?.from ?? { at: here.at, rates: here.rates }
    const back = run?.back ?? onGrab(entry)
    const rates = ratesFrom(from, at)
    clearTimeout(nudged.current?.timer)
    // Une série d'appuis compte pour un seul déplacement, annoncé et annulable à la fin.
    nudged.current = { key: here.key, from, back, timer: window.setTimeout(() => { nudged.current = null; onMoved(entry, rates, back) }, 600) }
    onRates(entry, { ...rates, at })
  }

  // Ce que la moyenne dit des rôles déplacés : un rond vide, relié au jeton.
  const ghosts = items.flatMap((i) => {
    const mean = i.kind === 'dot' ? null : average?.(i.entry)
    if (!mean) return []
    const at = pointFor(mean)
    return Math.hypot(at[0] - i.at[0], at[1] - i.at[1]) < 14 ? [] : [{ key: i.key, at, to: i.at }]
  })
  const shape = items.filter((i) => i.kind === 'role')
  const mid = shape.reduce((s, i) => [s[0] + i.at[0] / shape.length, s[1] + i.at[1] / shape.length], [0, 0])
  const ring = [...shape].sort((a, b) => Math.atan2(a.at[1] - mid[1], a.at[0] - mid[0]) - Math.atan2(b.at[1] - mid[1], b.at[0] - mid[0]))

  // Un seul arrêt de tabulation pour tout le schéma.
  const tabStop = (items.find((i) => i.kind === 'role' && i.entry.role.id === roleId) ?? items.find((i) => i.key === stop) ?? items[0])?.key

  return (
    <div
      className="map"
      data-open={open ? '' : undefined}
      data-locked={onLocked ? '' : undefined}
      role="group"
      aria-label={open && !onLocked ? 'Jetons. Les flèches déplacent le jeton choisi.' : 'Jetons. Les flèches passent de l’un à l’autre, Entrée ouvre.'}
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
        // Au doigt, les jetons sont trop serrés pour être visés un par un : on ouvre le plus proche.
        if (matchMedia('(pointer: coarse), (max-width: 719px)').matches) {
          const near = items
            .filter((i) => i.kind !== 'role')
            .map((i) => ({ i, d: (Math.hypot(i.at[0] - p[0], i.at[1] - p[1]) * width) / SIZE[0] }))
            .sort((a, b) => a.d - b.d)[0]
          if (near && near.d < 22) return onOpen(near.i.entry.game.id, near.i.entry.role.id)
        }
        // Jeu ouvert, un clic dans le vide ne change rien : on déplace en glissant.
        if (open || !inside(p)) return
        if (onLocked) return onLocked()
        hinted.current = ''
        onHint(null)
        onCreate(ratesAt(p), p)
      }}
    >
      <Sets>{ghosts.map((g) => <g key={g.key} className="ghost"><line x1={g.at[0]} y1={g.at[1]} x2={g.to[0]} y2={g.to[1]} /><circle cx={g.at[0]} cy={g.at[1]} r="9" /></g>)}{ring.length > 1 && !drag && <polygon key={open?.id} className="web" points={ring.map((i) => i.at.join(',')).join(' ')} />}</Sets>
      {items.map((i) => (
        <Token
          key={i.key}
          data-key={i.key}
          tabIndex={i.key === tabStop ? 0 : -1}
          at={i.at}
          kind={i.kind}
          held={drag?.key === i.key}
          current={i.kind === 'role' && i.entry.role.id === roleId}
          label={i.kind === 'role' ? i.entry.role.name || i.entry.game.name || 'Sans nom' : fullName(i.entry) || 'Sans nom'}
          side={sides.get(i.key)}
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
