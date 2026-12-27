import { activeAxes, zoneName, type Rates } from './model'

/** Le nom de la zone, précédé des ensembles qui comptent. */
export const Zone = ({ rates }: { rates: Rates }) => (
  <span className="zone">
    {activeAxes(rates).length > 0 && <span aria-hidden="true">{activeAxes(rates).map((a) => <i key={a.id} style={{ background: `var(--${a.id})` }} />)}</span>}
    {zoneName(rates)}
  </span>
)
