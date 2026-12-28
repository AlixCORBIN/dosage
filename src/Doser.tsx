import { animate } from 'motion'
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { AXES, clampRate, type Rates } from './model'
import { reduced, rubber } from './motion'

type Props = { rates: Rates; model: Rates | null; onChange: (patch: Partial<Rates>) => void; onGrab: () => () => void; onSettled: (back: () => void) => void; onLocked?: () => void }

/** Trois taux. Tirer au-delà du bord étire la piste, comme un élastique. */
export function Dosers({ rates, model, onChange, onGrab, onSettled, onLocked }: Props) {
  return (
    <div className="dosers">
      {AXES.map((a) => (
        <Doser key={a.id} label={a.label} hint={a.hint} ink={`var(--${a.id})`} value={rates[a.id]} model={model?.[a.id] ?? null} onChange={(v) => onChange({ [a.id]: v })} onGrab={onGrab} onSettled={onSettled} onLocked={onLocked} />
      ))}
    </div>
  )
}

type DoserProps = Pick<Props, 'onGrab' | 'onSettled' | 'onLocked'> & { label: string; hint: string; ink: string; value: number; model: number | null; onChange: (v: number) => void }

function Doser({ label, hint, ink, value, model, onChange, onGrab, onSettled, onLocked }: DoserProps) {
  const track = useRef<HTMLDivElement>(null)
  const pull = useRef(0)
  const stretch = (over: number, side: 'left' | 'right') => {
    pull.current = over
    track.current!.style.transformOrigin = side
    track.current!.style.transform = over ? `scaleX(${1 + over / track.current!.offsetWidth})` : ''
  }
  const release = () => {
    const from = pull.current
    if (!from) return
    const side = track.current!.style.transformOrigin.startsWith('right') ? 'right' : 'left'
    if (reduced()) return stretch(0, side)
    animate(from, 0, { type: 'spring', duration: 0.32, bounce: 0.4, onUpdate: (v) => { if (track.current) stretch(v, side) } })
  }
  /** Geste en cours. Au doigt, il ne commence qu'après un mouvement horizontal : défiler la page ne change pas le taux. */
  const hold = useRef<{ x: number; before: number; back: () => void; live: boolean } | null>(null)
  const range = useRef<HTMLInputElement>(null)
  /** Une série d'appuis sur les flèches s'annule d'un coup. */
  const run = useRef<{ back: () => void; timer: number } | null>(null)
  const step = (v: number) => {
    if (onLocked) return onLocked()
    const back = run.current?.back ?? onGrab()
    clearTimeout(run.current?.timer)
    run.current = { back, timer: window.setTimeout(() => { run.current = null }, 600) }
    onChange(v)
    onSettled(back)
  }
  const written = useRef<() => void>(() => {})
  /** Valeur avant la saisie, rendue par Échap. */
  const first = useRef(value)
  const [typed, setTyped] = useState<string | null>(null)

  const follow = (x: number) => {
    // Mesuré sur la barre, pas sur la piste, qui est en train de s'étirer.
    const b = track.current!.parentElement!.getBoundingClientRect()
    const v = clampRate(((x - b.left) / b.width) * 100)
    if (v !== value) onChange(v)
    if (reduced()) return
    if (x > b.right) stretch(rubber(x - b.right, 24), 'left')
    else if (x < b.left) stretch(rubber(b.left - x, 24), 'right')
    else if (pull.current) stretch(0, 'left')
  }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return
    // La moyenne ne se règle pas : le geste ouvre l'invitation, une fois relâché.
    hold.current = { x: e.clientX, before: value, back: onLocked ?? onGrab(), live: !onLocked && e.pointerType !== 'touch' }
    if (!hold.current.live) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    range.current!.focus({ preventScroll: true })
    follow(e.clientX)
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const h = hold.current
    if (!h) return
    if (!h.live) {
      if (onLocked || Math.abs(e.clientX - h.x) < 8) return
      h.live = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    follow(e.clientX)
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const h = hold.current
    if (onLocked) { hold.current = null; if (h) onLocked(); return }
    if (h && !h.live) follow(e.clientX)
    if (h) onSettled(h.back)
    hold.current = null
    release()
  }
  const cancel = () => {
    if (hold.current?.live) onChange(hold.current.before)
    hold.current = null
    release()
  }
  return (
    <div className="doser" style={{ '--ink': ink, '--v': value } as CSSProperties}>
      <span className="word">{label}</span>
      <span className="hint">{model !== null && model !== value ? `Moyenne : ${model}` : hint}</span>
      <input
        className="exact"
        inputMode="numeric"
        tabIndex={-1}
        aria-label={`${label}, valeur exacte`}
        title="Écrire une valeur"
        value={typed ?? value}
        readOnly={!!onLocked}
        onClick={onLocked}
        onFocus={(e) => { if (onLocked) return; first.current = value; written.current = onGrab(); setTyped(String(value)); e.target.select() }}
        onBlur={() => { if (onLocked) return; setTyped(null); if (value !== first.current) onSettled(written.current) }}
        onKeyDown={(e) => {
          if (onLocked) return
          if (e.key === 'Escape') { written.current(); first.current = value }
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
        }}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, '').slice(0, 3)
          setTyped(t)
          if (t) onChange(clampRate(+t))
        }}
      />
      <div className="bar" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
        <span className="track" ref={track}><span className="fill" /></span>
        {model !== null && model !== value && <span className="model" style={{ left: `${model}%` }} />}
        <span className="thumb" />
        <input ref={range} type="range" min={0} max={100} value={value} aria-label={`${label}. ${hint}`} onChange={(e) => step(+e.target.value)} />
      </div>
    </div>
  )
}
