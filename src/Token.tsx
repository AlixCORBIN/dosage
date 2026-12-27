import { animate } from 'motion'
import { useLayoutEffect, useRef, type ComponentProps } from 'react'
import { SIZE, css, mix, textOn, type Point, type Rates } from './model'
import { MOVE, STRETCH, reduced } from './motion'

type Props = Omit<ComponentProps<'button'>, 'ref'> & {
  at: Point
  rates: Rates
  held: boolean
  kind: 'role' | 'game' | 'dot'
  label: string
  code: string
  current: boolean
  side?: 'left' | 'right'
}

/** Un jeton suit le doigt quand on le tient, sinon il rejoint sa place en courbe en s'étirant. */
export function Token({ at, rates, held, kind, label, code, current, side, ...rest }: Props) {
  const el = useRef<HTMLButtonElement>(null)
  const disc = useRef<HTMLSpanElement>(null)
  const pos = useRef<Point>(at)
  const [x, y] = at

  useLayoutEffect(() => {
    const set = (px: number, py: number) => {
      pos.current = [px, py]
      el.current!.style.left = `${(px / SIZE[0]) * 100}%`
      el.current!.style.top = `${(py / SIZE[1]) * 100}%`
    }
    const [x0, y0] = pos.current
    const [dx, dy] = [x - x0, y - y0]
    const dist = Math.hypot(dx, dy)
    disc.current!.style.transform = ''
    if (held || dist < 12 || reduced()) return set(x, y)
    // Point de contrôle décalé sur le côté : jamais de ligne droite.
    const [cx, cy] = [x0 + dx / 2 - dy * 0.22, y0 + dy / 2 + dx * 0.22]
    const run = animate(0, 1, {
      ...MOVE,
      onUpdate: (t) => {
        const u = 1 - t
        set(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y)
        const angle = Math.atan2(u * (cy - y0) + t * (y - cy), u * (cx - x0) + t * (x - cx))
        const s = STRETCH * Math.sin(Math.PI * t)
        disc.current!.style.transform = `rotate(${angle}rad) scale(${1 + s}, ${1 - s}) rotate(${-angle}rad)`
      },
      onComplete: () => { if (disc.current) disc.current.style.transform = '' },
    })
    return () => run.stop()
  }, [x, y, held])

  const color = mix(rates)
  return (
    <button ref={el} type="button" className={`token ${kind}`} data-side={side} data-held={held || undefined} aria-current={current || undefined} aria-label={label} {...rest}>
      <span className="disc" ref={disc} style={{ background: css(color) }} />
      {/* À côté du disque, pas dedans : le disque s'étire, le texte jamais. */}
      {kind === 'game' && <span className="code" style={{ color: textOn(color) }}>{code}</span>}
      <span className="tag" aria-hidden="true">{label}</span>
    </button>
  )
}
