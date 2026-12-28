import { motion } from 'motion/react'
import { AXES, SIZE, entries, fullName, playerRates, pointFor, suggest, zoneKey, zoneName, type Entry, type Game, type Role } from './model'
import { enterRow } from './motion'
import { CONTESTED, START } from './seeds'
import { Sets } from './Sets'
import { Zone } from './Zone'

type Go = (gameId: string, roleId: string, focus?: string) => void

export function Debates({ games, meanOf, onGo }: { games: Game[]; meanOf: (game: string, role: string) => Role | null; onGo: Go }) {
  const list = entries(games).map((e) => {
    const model = meanOf(e.game.id, e.role.id)
    return { ...e, model, differs: !!model && !!e.role.own && zoneKey(model) !== zoneKey(e.role) }
  }).filter((e) => e.role.debated || e.differs)
  return (
    <div className="page two">
      <section>
        <h2>Tes débats</h2>
        <p className="soft">{list.length ? '' : 'Aucun pour l’instant. '}Ici arrivent les rôles marqués « À débattre », et ceux que tu as sortis de leur zone moyenne.</p>
        {list.map((e) => (
          <article key={`${e.game.id}:${e.role.id}`}>
            <h3>{fullName(e)}</h3>
            <p className="places"><span>Toi <Zone rates={e.role} /></span>{e.model && e.differs && <span>Moyenne <Zone rates={e.model} /></span>}</p>
            {e.role.why && <p>{e.role.why}</p>}
            <button type="button" className="link" onClick={() => onGo(e.game.id, e.role.id, 'textarea')}>{e.role.why ? 'Revoir ton argument' : 'Écrire un argument'}</button>
          </article>
        ))}
      </section>
      <section>
        <h2>Contre la vidéo</h2>
        <p className="soft">Le classement vient d’une vidéo de Cam. Pour ces jeux, les premiers taux ne suivent pas ce qui y est dit.</p>
        {CONTESTED.map((c) => (
          <article key={`${c.gameId}:${c.roleId}`}>
            <h3>{c.name}</h3>
            <p className="places">{c.videoZone === zoneName(c.rates) ? <span>Même zone, d’autres taux <Zone rates={c.rates} /></span> : <>{c.videoZone && <span>Vidéo <b>{c.videoZone}</b></span>}<span>Ici <Zone rates={c.rates} /></span></>}</p>
            <p>{c.verdict}</p>
            <button type="button" className="link" onClick={() => onGo(c.gameId, c.roleId)}>Ouvrir {c.name}</button>
          </article>
        ))}
      </section>
    </div>
  )
}

export function Profile({ games, onGo }: { games: Game[]; onGo: Go }) {
  const all = entries(games)
  const rated = all.filter((e) => e.role.taste !== 0 && zoneKey(e.role))
  const liked = rated.filter((e) => e.role.taste > 0)
  if (rated.length < 3 || !liked.length)
    return (
      <div className="page two">
        <section>
          <h2>Ta place de joueur</h2>
          <p>Elle se calcule à partir de tes avis. Il en faut au moins trois, dont un jeu aimé. Tu en as {rated.length}.</p>
          <button type="button" className="btn solid" onClick={() => onGo(START.g, START.r)}>Donner un avis</button>
        </section>
        <Sets />
      </div>
    )
  const me = playerRates(liked.map((e) => e.role))
  const [x, y] = pointFor(me)
  const s = suggest(all)
  const row = (e: Entry & { near: Entry }, i: number) => (
    <motion.li key={`${e.game.id}:${e.role.id}`} {...enterRow(i)}>
      <button type="button" onClick={() => onGo(e.game.id, e.role.id)}>
        <span>{fullName(e)}<small>Proche de {fullName(e.near)}</small></span>
        <Zone rates={e.role} />
      </button>
    </motion.li>
  )
  const yes = s.filter((e) => e.score >= 0.6).slice(0, 5)
  const no = s.filter((e) => e.score < -0.2).slice(-3).reverse()
  return (
    <div className="page two me">
      <section>
        <h2>Ta place de joueur</h2>
        <p className="big"><Zone rates={me} /></p>
        <p>{AXES.map((a) => `${a.label} ${me[a.id]}`).join(', ')}. Moyenne de {liked.length > 1 ? `tes ${liked.length} places aimées` : 'ta place aimée'}.</p>
      </section>
      <section className="likes">
        <h3>Devrait te plaire</h3>
        {yes.length ? <ul className="picks">{yes.map(row)}</ul> : <p className="soft">Aucun jeu de la liste n’est assez proche de ceux que tu aimes.</p>}
        {no.length > 0 && <><h3>Sans doute pas pour toi</h3><ul className="picks">{no.map(row)}</ul></>}
      </section>
      <div className="map still">
        <Sets />
        <span className="token role" aria-current="true" data-side="right" style={{ left: `${(x / SIZE[0]) * 100}%`, top: `${(y / SIZE[1]) * 100}%` }}><span className="disc" /><span className="tag">Toi</span></span>
      </div>
    </div>
  )
}

/** Le mode d'emploi, dans l'ordre où on en a besoin. */
export const HowTo = ({ onStart }: { onStart: () => void }) => (
  <div className="page guide-page">
    <h2>Comment ça marche</h2>
    <ol>
      <li>
        <h3>Regarde la moyenne</h3>
        <p>L’accueil montre la place de chaque jeu selon la moyenne de tous les classements. Personne ne peut la modifier à la main. Le classement de départ y pèse comme cinq votes.</p>
      </li>
      <li>
        <h3>Connecte-toi</h3>
        <p>Avec Discord, Google ou un lien reçu par e-mail, sans mot de passe à inventer. Tu choisis un pseudo : c’est le seul nom que les autres verront. Tu peux cacher ton classement, ou supprimer ton compte, depuis Profil.</p>
      </li>
      <li>
        <h3>Fais ton classement</h3>
        <p>Dans « Mon classement », glisse un jeton sur le schéma ou règle ses trois taux. Le rond transparent te rappelle l’avis de tous. Chaque place choisie compte comme un vote, et « Je suis d’accord » vote comme la moyenne. Un jeu se joue autrement selon le poste ? Divise-le par rôle.</p>
      </li>
      <li>
        <h3>Change d’avis</h3>
        <p>« Revenir à la moyenne » rend ses taux au rôle ouvert. Ctrl+Z annule, Ctrl+Maj+Z rétablit, même après une réinitialisation. L’historique repart de zéro quand tu fermes la page.</p>
      </li>
      <li>
        <h3>Débats</h3>
        <p>Sous chaque jeu, tu lis l’avis des autres et tu peux leur répondre. Leur pseudo mène à leur classement. L’onglet Débats montre où ça discute, et tes rôles marqués « À débattre ». Un message déplacé ? Signale-le.</p>
      </li>
    </ol>
    <button type="button" className="btn solid" onClick={onStart}>Faire mon classement</button>
    <section className="data">
      <h2>Tes données</h2>
      <p>Dosage garde ton pseudo, ton classement, tes avis, tes arguments, tes messages et tes signalements. Les messages des débats sont publics. Ton classement et tes arguments aussi, sauf si tu les caches dans Profil.</p>
      <p>Ton adresse e-mail sert seulement à te connecter et n’est jamais montrée. Discord et Google envoient aussi ton nom et ta photo : Dosage ne les utilise pas. Cette connexion est la même que sur alixcorbin.com.</p>
      <p>Tout est sur le serveur d’Alix, derrière Cloudflare. Pas de publicité ni de mesure d’audience. Supprimer ton compte dans Profil efface ce que Dosage garde sur toi, sauf les jeux déjà acceptés dans la liste commune, qui restent sans ton nom. Ta connexion à alixcorbin.com n’est pas supprimée.</p>
    </section>
  </div>
)
