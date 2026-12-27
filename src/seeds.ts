import type { Game, Origin } from './model'

type Raw = [name: string, micro: number, macro: number, meso: number]
const game = (id: string, name: string, origin: Origin, roles: Raw[]): Game => ({
  id,
  name,
  origin,
  roles: roles.map(([n, micro, macro, meso], i) => ({
    id: `r${i}`, name: n, micro, macro, meso, taste: 0, why: '', debated: false,
  })),
})
const video = (id: string, name: string, micro: number, macro: number, meso: number) =>
  game(id, name, 'video', [['', micro, macro, meso]])

/** « video » : la zone vient de la vidéo de Cam, les taux sont estimés. « proposition » : tout est à débattre. */
export const SEEDS: Game[] = [
  game('league-of-legends', 'League of Legends', 'proposition', [
    ['Top', 65, 60, 35], ['Jungle', 35, 75, 75], ['Mid', 75, 55, 50], ['ADC', 90, 40, 25], ['Support', 45, 55, 80],
  ]),
  game('valorant', 'Valorant', 'proposition', [
    ['Duelliste', 90, 15, 45], ['Initiateur', 55, 45, 80], ['Contrôleur', 50, 75, 60], ['Sentinelle', 50, 60, 75],
  ]),
  game('overwatch', 'Overwatch', 'proposition', [['Tank', 45, 65, 55], ['DPS', 90, 25, 40], ['Soutien', 50, 60, 50]]),
  video('osu', 'osu!', 95, 0, 0),
  video('ghostrunner', 'Ghostrunner', 90, 0, 0),
  video('hill-climb-racing', 'Hill Climb Racing', 85, 0, 0),
  video('superhot', 'Superhot', 80, 0, 0),
  video('2048', '2048', 0, 90, 0),
  video('among-us', 'Among Us', 0, 0, 90),
  video('trackmania', 'Trackmania', 85, 55, 0),
  video('sekiro', 'Sekiro', 85, 35, 0),
  video('doom-eternal', 'Doom Eternal', 75, 55, 0),
  video('8-ball-pool', '8 Ball Pool', 65, 65, 0),
  video('mario-kart-8', 'Mario Kart 8', 55, 0, 70),
  video('splitgate-2', 'Splitgate 2', 80, 0, 45),
  video('chivalry-2', 'Chivalry 2', 65, 0, 60),
  video('fc-24', 'FC 24', 65, 0, 55),
  video('hearthstone', 'Hearthstone', 0, 65, 65),
  video('pokemon', 'Pokémon compétitif', 0, 60, 75),
  video('teamfight-tactics', 'Teamfight Tactics', 0, 75, 50),
  video('counter-strike', 'Counter-Strike', 95, 15, 45),
  video('rocket-league', 'Rocket League', 90, 15, 15),
  video('apex-legends', 'Apex Legends', 60, 60, 60),
]
export const seedOf = (id: string) => SEEDS.find((g) => g.id === id)
