export type Axis = 'micro' | 'macro' | 'meso'
export type Rates = Record<Axis, number>
export type Taste = 2 | 1 | -1 | 0
export type Role = Rates & { id: string; name: string; taste: Taste; why: string; debated: boolean; at?: Point }
export type Origin = 'video' | 'proposition' | 'perso'
export type Game = { id: string; name: string; origin: Origin; roles: Role[] }
export type Point = readonly [number, number]

export const AXES: { id: Axis; label: string; cheat: string; hint: string }[] = [
  { id: 'micro', label: 'Micro', cheat: 'un aimbot', hint: 'Exécution, précision, timing' },
  { id: 'macro', label: 'Macro', cheat: 'une IA qui calcule tout', hint: 'Trouver le meilleur choix' },
  { id: 'meso', label: 'Méso', cheat: 'un wallhack', hint: 'Information, bluff, hasard' },
]

/** Si aucun taux n'atteint ce minimum, le rôle n'est pas encore classé. */
export const THRESHOLD = 10
/** Règle de zone : un axe compte s'il atteint cette part de l'axe le plus fort. */
export const SHARE = 0.5

export const clampRate = (v: number) => Math.max(0, Math.min(100, Math.round(v) || 0))
export const pickRates = (r: Rates): Rates => ({ micro: r.micro, macro: r.macro, meso: r.meso })
export const activeAxes = (r: Rates) => {
  const top = Math.max(r.micro, r.macro, r.meso)
  return top < THRESHOLD ? [] : AXES.filter((a) => r[a.id] >= top * SHARE)
}
export const zoneKey = (r: Rates) => activeAxes(r).map((a) => a.id).join('+')

const ZONES: Record<string, string> = {
  '': 'À doser',
  micro: 'Micro',
  macro: 'Macro',
  meso: 'Méso',
  'micro+macro': 'Mi-acro',
  'micro+meso': 'Mi-so',
  'macro+meso': 'Ma-so',
  'micro+macro+meso': 'Centre',
}
export const zoneName = (r: Rates) => ZONES[zoneKey(r)]

export function cheatSentence(r: Rates, what: 'jeu' | 'rôle') {
  const c = activeAxes(r).map((a) => a.cheat)
  if (!c.length) return `Monter un taux à ${THRESHOLD} ou plus pour placer ce ${what}.`
  const list = c.length > 1 ? `${c.slice(0, -1).join(', ')} et ${c[c.length - 1]}` : c[0]
  return `${list[0].toUpperCase()}${list.slice(1)} ${c.length > 1 ? 'casseraient' : 'casserait'} ce ${what}.`
}

/* Couleur : trois encres superposées, comme à l'impression. */
type Rgb = readonly [number, number, number]
type Theme = 'light' | 'dark'
/** Une couleur par superposition possible, indexée par micro + 2 × macro + 4 × méso. */
type Palette = readonly Rgb[]
const multiply = (...inks: Rgb[]) => [0, 1, 2].map((i) => inks.reduce((v, c) => (v * c[i]) / 255, 255)) as unknown as Rgb
const [YELLOW, CYAN, PINK]: Rgb[] = [[255, 217, 26], [34, 180, 240], [255, 79, 163]]
export const PALETTES: Record<Theme, Palette> = {
  light: [multiply(), YELLOW, CYAN, multiply(YELLOW, CYAN), PINK, multiply(YELLOW, PINK), multiply(CYAN, PINK), multiply(YELLOW, CYAN, PINK)],
  // Sur papier noir, multiplier les encres donnerait du noir : chaque superposition a sa couleur.
  dark: [[27, 27, 27], [222, 178, 40], [46, 140, 196], [62, 146, 70], [214, 72, 134], [214, 92, 40], [112, 92, 200], [150, 142, 130]],
}
export const inkOf = (axis: Axis, theme: Theme) => PALETTES[theme][1 << AXES.findIndex((a) => a.id === axis)]
/** Part commune aux trois encres qu'on retire avant de mélanger : sans ça, tout ce qui est au centre vire au gris. */
const GREY = 0.85
/** Moyenne des superpositions, pondérée par la surface que chacune couvre dans la trame. */
export function mix(rates: Rates, theme: Theme = 'light'): [number, number, number] {
  const top = Math.max(rates.micro, rates.macro, rates.meso)
  const grey = Math.min(rates.micro, rates.macro, rates.meso) * GREY
  const cover = AXES.map(({ id }) => (top ? ((rates[id] - grey) * top) / (top - grey) / 100 : 0))
  const area = (k: number) => cover.reduce((s, c, i) => s * (k & (1 << i) ? c : 1 - c), 1)
  return [0, 1, 2].map((i) => Math.round(PALETTES[theme].reduce((s, c, k) => s + c[i] * area(k), 0))) as [number, number, number]
}
export const css = (c: readonly number[]) => `rgb(${c.join(' ')})`
const luminance = (c: readonly number[]) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** Noir ou blanc, selon ce qui se lit le mieux. */
export const textOn = (c: readonly number[]) => (luminance(c) > 0.179 ? '#000' : '#fff')
const both = (f: (t: Theme) => string) => `light-dark(${f('light')}, ${f('dark')})`
/** Fond et texte d'un échantillon ; le navigateur choisit selon le mode affiché. */
export const paint = (r: Rates) => ({ background: both((t) => css(mix(r, t))), color: both((t) => textOn(mix(r, t))) })
export const inkCss = (axis: Axis) => both((t) => css(inkOf(axis, t)))

/* Schéma : trois cercles dans un repère de 680 par 640. */
export const SIZE = [680, 640] as const
export const RADIUS = 190
export const CENTERS: Record<Axis, Point> = { micro: [255, 252], macro: [425, 252], meso: [340, 399] }
/** Place d'un rôle qui n'est encore dans aucun ensemble. */
export const PARKING: Point = [110, 560]
/** Profondeur dans un cercle à partir de laquelle son taux est au maximum. */
const FULL_DEPTH = 110
/** Distance au bord d'un cercle au-delà de laquelle son taux tombe à zéro. */
const FALLOFF = 60

const depth = (p: Point, a: Axis) => RADIUS - Math.hypot(p[0] - CENTERS[a][0], p[1] - CENTERS[a][1])
/**
 * Le cercle le plus proche donne la force, les autres une part de cette force.
 * Cette part vaut SHARE pile sur le bord d'un cercle : être dans un cercle et
 * compter dans la zone, c'est la même chose.
 */
function rawRates(p: Point): Rates {
  const d = { micro: depth(p, 'micro'), macro: depth(p, 'macro'), meso: depth(p, 'meso') }
  const deepest = Math.max(d.micro, d.macro, d.meso)
  if (deepest <= 0) return { micro: 0, macro: 0, meso: 0 }
  const top = Math.min(100, THRESHOLD + ((100 - THRESHOLD) * deepest) / FULL_DEPTH)
  const rate = (v: number) => top * (v >= 0 ? SHARE + ((1 - SHARE) * v) / deepest : SHARE * Math.max(0, 1 + v / FALLOFF))
  return { micro: rate(d.micro), macro: rate(d.macro), meso: rate(d.meso) }
}
/** Comme un sélecteur de couleur : plus on va au cœur d'un cercle, plus son taux monte. */
export function ratesAt(p: Point): Rates {
  const raw = rawRates(p)
  const top = clampRate(Math.max(raw.micro, raw.macro, raw.meso))
  // L'arrondi ne doit pas faire changer de zone un point proche d'un bord.
  const round = (a: Axis) => {
    const limit = top * SHARE
    return depth(p, a) >= 0 ? Math.max(Math.ceil(limit), clampRate(raw[a])) : Math.max(0, Math.min(Math.ceil(limit) - 1, clampRate(raw[a])))
  }
  return { micro: round('micro'), macro: round('macro'), meso: round('meso') }
}
export const inside = (p: Point) => AXES.some((a) => depth(p, a.id) > 0)

/** Point du schéma le plus proche de p, avec une marge à l'intérieur. */
export function nearestInside(p: Point): Point {
  if (inside(p)) return p
  const a = AXES.reduce((x, y) => (depth(p, y.id) > depth(p, x.id) ? y : x)).id
  const [cx, cy] = CENTERS[a]
  const k = (RADIUS - 2) / Math.hypot(p[0] - cx, p[1] - cy)
  return [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k]
}

const GRID: Record<string, Point[]> = {}
for (let x = 68; x <= 612; x += 8)
  for (let y = 64; y <= 588; y += 8) {
    const k = zoneKey(ratesAt([x, y]))
    if (k) (GRID[k] ??= []).push([x, y])
  }
const gap = (a: Rates, b: Rates) => Math.hypot(a.micro - b.micro, a.macro - b.macro, a.meso - b.meso)

/** L'équilibre entre les axes compte plus que leur force : trois taux moyens et égaux vont au centre. */
function misfit(a: Rates, b: Rates) {
  const [ta, tb] = [Math.max(a.micro, a.macro, a.meso) || 1, Math.max(b.micro, b.macro, b.meso) || 1]
  return 100 * Math.hypot(a.micro / ta - b.micro / tb, a.macro / ta - b.macro / tb, a.meso / ta - b.meso / tb) + 0.25 * Math.abs(ta - tb)
}

/** Meilleure position pour ces taux, sans sortir de leur zone. */
export function pointFor(r: Rates): Point {
  const zone = zoneKey(r)
  if (!zone) return PARKING
  // Affiner depuis plusieurs départs : le coût a des creux secondaires.
  const starts = GRID[zone].map((p) => ({ p, c: misfit(rawRates(p), r) })).sort((x, y) => x.c - y.c).slice(0, 8)
  let best = starts[0]
  for (let { p, c } of starts) {
    for (let step = 4; step > 0.2; step /= 2)
      for (let moved = true; moved; ) {
        moved = false
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const q: Point = [p[0] + dx * step, p[1] + dy * step]
          const cost = misfit(rawRates(q), r)
          if (cost < c - 1e-6 && zoneKey(ratesAt(q)) === zone) [p, c, moved] = [q, cost, true]
        }
      }
    if (c < best.c) best = { p, c }
  }
  return best.p
}

/** Plusieurs points du schéma peuvent donner les mêmes taux : on garde celui où le jeton a été posé. */
const restingPoint = (r: Rates, at?: Point): Point => {
  if (!at) return pointFor(r)
  const there = ratesAt(at)
  return gap(there, r) < 0.5 ? at : pointFor(r)
}

/** Écarte les jetons qui se recouvrent en les gardant dans leur zone. */
export function spread<T extends { rates: Rates; room: number; rest?: Point }>(items: T[]): (T & { at: Point })[] {
  const placed: { at: Point; room: number }[] = []
  return items.map((it) => {
    const ideal = restingPoint(it.rates, it.rest)
    const free = (p: Point) =>
      placed.every((o) => Math.hypot(p[0] - o.at[0], p[1] - o.at[1]) >= (it.room + o.room) / 2)
    let at = ideal
    if (!free(ideal)) {
      let d = Infinity
      const zone = zoneKey(it.rates)
      const pool = zone ? GRID[zone] : [0, 1, 2, 3, 4, 5].map((i): Point => [PARKING[0] - 40 + (i % 3) * 44, PARKING[1] + Math.floor(i / 3) * 44])
      for (const p of pool) {
        const c = Math.hypot(p[0] - ideal[0], p[1] - ideal[1])
        if (c < d && free(p)) [at, d] = [p, c]
      }
    }
    placed.push({ at, room: it.room })
    return { ...it, at }
  })
}

/* Profil */
export type Entry = { game: Game; role: Role }
export const entries = (games: Game[]): Entry[] => games.flatMap((game) => game.roles.map((role) => ({ game, role })))
export const fullName = ({ game, role }: Entry) => (role.name ? `${game.name}, ${role.name}` : game.name)

export function playerRates(liked: Role[]): Rates {
  const w = liked.reduce((s, r) => s + r.taste, 0)
  const avg = (a: Axis) => (w ? clampRate(liked.reduce((s, r) => s + r[a] * r.taste, 0) / w) : 0)
  return { micro: avg('micro'), macro: avg('macro'), meso: avg('meso') }
}

/** Note les rôles sans avis selon la proximité de leurs taux avec ceux déjà notés. */
export function suggest(all: Entry[]) {
  const rated = all.filter((e) => e.role.taste !== 0 && zoneKey(e.role))
  const known = new Set(rated.map((e) => e.game.id))
  return all
    .filter((e) => !known.has(e.game.id) && zoneKey(e.role))
    .map((e) => {
      let sum = 0
      let weight = 0
      let near = rated[0]
      let min = Infinity
      for (const r of rated) {
        const d = gap(e.role, r.role)
        const w = Math.exp(-((d / 35) ** 2))
        sum += w * r.role.taste
        weight += w
        if (d < min) [near, min] = [r, d]
      }
      return { ...e, near, score: weight > 0.15 ? (sum / weight) * Math.min(1, weight) : 0 }
    })
    .sort((a, b) => b.score - a.score)
}

/** crypto.randomUUID n'existe pas en HTTP simple, getRandomValues si. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

export const slug = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
