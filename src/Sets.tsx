import type { ReactNode } from 'react'
import { AXES, CENTERS, RADIUS, SIZE, type Point } from './model'

export const LABELS: { text: string; at: Point; axis?: string; cheat?: string }[] = [
  { text: 'Micro', at: [112, 56], axis: 'micro', cheat: 'aimbot' },
  { text: 'Macro', at: [568, 56], axis: 'macro', cheat: 'IA parfaite' },
  { text: 'Méso', at: [340, 616], axis: 'meso', cheat: 'wallhack' },
  { text: 'Mi-acro', at: [340, 50] },
  { text: 'Mi-so', at: [104, 448] },
  { text: 'Ma-so', at: [576, 448] },
]

/** Le fond du schéma : trois ensembles translucides, plus clairs là où ils se croisent. */
export function Sets({ children }: { children?: ReactNode }) {
  return (
    <svg className="sets" viewBox={`0 0 ${SIZE[0]} ${SIZE[1]}`} aria-hidden="true">
      {AXES.map(({ id }) => <circle key={id} cx={CENTERS[id][0]} cy={CENTERS[id][1]} r={RADIUS - 1} style={{ fill: `var(--${id})`, stroke: `var(--${id})` }} />)}
      {LABELS.map((l) => (
        <text key={l.text} x={l.at[0]} y={l.at[1]} className={l.axis ? 'set' : 'cross'} style={l.axis ? { fill: `var(--${l.axis}-text)` } : undefined}>
          {l.text}
          {l.cheat && <tspan className="cheat" x={l.at[0]} dy="1.25em">{l.cheat}</tspan>}
        </text>
      ))}
      {children}
    </svg>
  )
}
