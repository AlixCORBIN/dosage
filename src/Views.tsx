import { css, entries, fullName, mix, playerRates, suggest, textOn, zoneKey, zoneName, type Entry, type Game, type Rates } from './model'
import { seedOf } from './seeds'

type Go = (gameId: string, roleId: string) => void

const Sample = ({ rates, who }: { rates: Rates; who: string }) => {
  const c = mix(rates)
  return <span className="sample" style={{ background: css(c), color: textOn(c) }}><b>{zoneName(rates)}</b>{who}</span>
}

export function Debates({ games, onGo }: { games: Game[]; onGo: Go }) {
  const list = entries(games).map((e) => {
    const model = seedOf(e.game.id)?.roles.find((r) => r.id === e.role.id)
    return { ...e, model, differs: !!model && zoneKey(model) !== zoneKey(e.role) }
  }).filter((e) => e.role.debated || e.differs)
  return (
    <section className="view">
      <h2>{list.length ? `${list.length} ${list.length > 1 ? 'places' : 'place'} à débattre` : 'Rien à débattre'}</h2>
      <p>Les rôles marqués « À débattre », et ceux que tu as sortis de leur zone de départ.</p>
      {list.map((e) => (
        <article key={`${e.game.id}:${e.role.id}`}>
          <h3>{fullName(e)}</h3>
          <div className="duel">
            <Sample rates={e.role} who="Toi" />
            {e.model && (e.differs || css(mix(e.model)) !== css(mix(e.role))) && <Sample rates={e.model} who={e.game.origin === 'video' ? 'Vidéo' : 'Départ'} />}
          </div>
          <p>{e.role.why || 'Pas encore d’argument.'}</p>
          <button type="button" onClick={() => onGo(e.game.id, e.role.id)}>{e.role.why ? 'Revoir la place' : 'Écrire un argument'}</button>
        </article>
      ))}
    </section>
  )
}

export function Profile({ games, onGo }: { games: Game[]; onGo: Go }) {
  const all = entries(games)
  const rated = all.filter((e) => e.role.taste !== 0 && zoneKey(e.role))
  const liked = rated.filter((e) => e.role.taste > 0)
  if (rated.length < 3 || !liked.length)
    return (
      <section className="view">
        <h2>Ta couleur de joueur</h2>
        <p>Elle se mélange à partir de tes avis. Il en faut au moins trois, dont un jeu aimé. Tu en as {rated.length}.</p>
        <button type="button" className="solid" onClick={() => onGo('league-of-legends', 'r0')}>Donner un avis</button>
      </section>
    )
  const me = playerRates(liked.map((e) => e.role))
  const c = mix(me)
  const s = suggest(all)
  const row = (e: Entry & { near: Entry }) => {
    const k = mix(e.role)
    return (
      <li key={`${e.game.id}:${e.role.id}`}>
        <button type="button" onClick={() => onGo(e.game.id, e.role.id)}>
          <i style={{ background: css(k) }} />
          <span>{fullName(e)}<small>Proche de {fullName(e.near)}</small></span>
        </button>
      </li>
    )
  }
  const yes = s.filter((e) => e.score >= 0.6).slice(0, 5)
  const no = s.filter((e) => e.score < -0.2).slice(-3).reverse()
  return (
    <section className="view">
      <div className="player" style={{ background: css(c), color: textOn(c) }}>
        <h2>Ta couleur de joueur</h2>
        <p>Micro {me.micro}, macro {me.macro}, méso {me.meso}. Moyenne de {liked.length > 1 ? `tes ${liked.length} places aimées` : 'ta place aimée'}.</p>
      </div>
      <h3>Devrait te plaire</h3>
      {yes.length ? <ul className="picks">{yes.map(row)}</ul> : <p>Aucun jeu du nuancier n’est assez proche de ceux que tu aimes.</p>}
      {no.length > 0 && <><h3>Sans doute pas pour toi</h3><ul className="picks">{no.map(row)}</ul></>}
    </section>
  )
}
