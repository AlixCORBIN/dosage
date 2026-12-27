import { animate } from 'motion'
import { useRef, type CSSProperties } from 'react'
import { AXES, inkCss, type Rates } from './model'
import { reduced, rubber } from './motion'

type Props = { rates: Rates; model: Rates | null; onChange: (patch: Partial<Rates>) => void }

/** Trois taux. Le mot s'élargit avec sa valeur ; tirer au-delà du bord étire la barre, jamais le texte. */
export function Dosers({ rates, model, onChange }: Props) {
  return (
    <div className="dosers">
      {AXES.map((a) => (
        <Doser key={a.id} label={a.label} hint={a.hint} ink={inkCss(a.id)} value={rates[a.id]} model={model?.[a.id] ?? null} onChange={(v) => onChange({ [a.id]: v })} />
      ))}
    </div>
  )
}

function Doser({ label, hint, ink, value, model, onChange }: { label: string; hint: string; ink: string; value: number; model: number | null; onChange: (v: number) => void }) {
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
    animate(from, 0, { type: 'spring', stiffness: 420, damping: 18, onUpdate: (v) => { if (track.current) stretch(v, side) } })
  }
  return (
    <div className="doser" style={{ '--ink': ink, '--v': value } as CSSProperties}>
      <div className="bar">
        <span className="track" ref={track}><span className="fill" /></span>
        <span className="word" aria-hidden="true">{label}</span>
        <output aria-hidden="true">{value}</output>
        {/* Le même texte en noir, visible seulement là où l’encre passe dessous. */}
        <span className="inked" aria-hidden="true"><span className="word">{label}</span><output>{value}</output></span>
        {model !== null && model !== value && <span className="model" style={{ left: `${model}%` }} title={`Départ : ${model}`} />}
        <input
          type="range"
          min={0}
          max={100}
          value={value}
          aria-label={`${label}. ${hint}`}
          onChange={(e) => onChange(+e.target.value)}
          onPointerMove={(e) => {
            if (!e.buttons || reduced()) return
            // Mesuré sur le parent : la piste elle-même est en train de s'étirer.
            const b = track.current!.parentElement!.getBoundingClientRect()
            if (e.clientX > b.right) stretch(rubber(e.clientX - b.right, 24), 'left')
            else if (e.clientX < b.left) stretch(rubber(b.left - e.clientX, 24), 'right')
            else if (pull.current) stretch(0, 'left')
          }}
          onPointerUp={release}
          onPointerCancel={release}
        />
      </div>
      <p>{hint}</p>
    </div>
  )
}
