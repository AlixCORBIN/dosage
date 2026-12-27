import { motion } from 'motion/react'
import { entries, fullName, paint, playerRates, suggest, zoneKey, zoneName, type Entry, type Game, type Rates } from './model'
import { enterRow } from './motion'
import { CONTESTED, START, seedOf } from './seeds'

type Go = (gameId: string, roleId: string, focus?: string) => void

const Sample = ({ rates, who }: { rates: Rates; who: string }) => <span className="sample" style={paint(rates)}><b>{zoneName(rates)}</b>{who}</span>

export function Debates({ games, onGo }: { games: Game[]; onGo: Go }) {
  const list = entries(games).map((e) => {
    const model = seedOf(e.game.id)?.roles.find((r) => r.id === e.role.id)
    return { ...e, model, differs: !!model && zoneKey(model) !== zoneKey(e.role) }
  }).filter((e) => e.role.debated || e.differs)
  return (
    <section className="view">
      <h2>Tes débats</h2>
      <p>{list.length ? '' : 'Aucun pour l’instant. '}Ici arrivent les rôles marqués « À débattre », et ceux que tu as sortis de leur zone de départ.</p>
      {list.map((e) => (
        <article key={`${e.game.id}:${e.role.id}`}>
          <h3>{fullName(e)}</h3>
          <div className="duel">
            <Sample rates={e.role} who="Toi" />
            {e.model && (e.differs || paint(e.model).background !== paint(e.role).background) && <Sample rates={e.model} who="Départ" />}
          </div>
          <p>{e.role.why || 'Pas encore d’argument.'}</p>
          <button type="button" onClick={() => onGo(e.game.id, e.role.id, '.strip[data-open] textarea')}>{e.role.why ? 'Revoir ton argument' : 'Écrire un argument'}</button>
        </article>
      ))}
      <h2 className="second">Contre la vidéo</h2>
      <p>Le classement vient d’une vidéo de Cam. Pour ces jeux, les taux de départ ne suivent pas ce qui y est dit.</p>
      {CONTESTED.map((c) => (
        <article key={`${c.gameId}:${c.roleId}`}>
          <h3>{c.name}</h3>
          {c.videoZone && c.videoZone !== zoneName(c.rates) ? <p>Vidéo : <b>{c.videoZone}</b>. Ici : <b>{zoneName(c.rates)}</b>.</p> : <p>Ici : <b>{zoneName(c.rates)}</b>.</p>}
          <p>{c.verdict}</p>
          <button type="button" onClick={() => onGo(c.gameId, c.roleId)}>Ouvrir {c.name}</button>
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
        <button type="button" className="solid" onClick={() => onGo(START.g, START.r)}>Donner un avis</button>
      </section>
    )
  const me = playerRates(liked.map((e) => e.role))
  const s = suggest(all)
  const row = (e: Entry & { near: Entry }, i: number) => {
    return (
      <motion.li key={`${e.game.id}:${e.role.id}`} {...enterRow(i)}>
        <button type="button" onClick={() => onGo(e.game.id, e.role.id)}>
          <i style={{ background: paint(e.role).background }} />
          <span>{fullName(e)}<small>Proche de {fullName(e.near)}</small></span>
        </button>
      </motion.li>
    )
  }
  const yes = s.filter((e) => e.score >= 0.6).slice(0, 5)
  const no = s.filter((e) => e.score < -0.2).slice(-3).reverse()
  return (
    <section className="view">
      <div className="player" style={paint(me)}>
        <h2>Ta couleur de joueur</h2>
        <p>Micro {me.micro}, macro {me.macro}, méso {me.meso}. Moyenne de {liked.length > 1 ? `tes ${liked.length} places aimées` : 'ta place aimée'}.</p>
      </div>
      <h3>Devrait te plaire</h3>
      {yes.length ? <ul className="picks">{yes.map(row)}</ul> : <p>Aucun jeu du nuancier n’est assez proche de ceux que tu aimes.</p>}
      {no.length > 0 && <><h3>Sans doute pas pour toi</h3><ul className="picks">{no.map(row)}</ul></>}
    </section>
  )
}
