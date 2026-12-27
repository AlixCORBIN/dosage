export type Axis = 'micro' | 'macro' | 'meso'
export type Rates = Record<Axis, number>
export type Taste = 2 | 1 | -1 | 0
export type Role = Rates & { id: string; name: string; taste: Taste; why: string; debated: boolean }
export type Origin = 'video' | 'proposition' | 'perso'
export type Game = { id: string; name: string; origin: Origin; roles: Role[] }
export type Point = readonly [number, number]

export const AXES: { id: Axis; label: string; cheat: string; hint: string }[] = [
  { id: 'micro', label: 'Micro', cheat: 'un aimbot', hint: 'Exécution, précision, timing' },
  { id: 'macro', label: 'Macro', cheat: 'une IA qui calcule tout', hint: 'Trouver le meilleur choix' },
  { id: 'meso', label: 'Méso', cheat: 'un wallhack', hint: 'Information, bluff, hasard' },
]

/** En dessous de ce taux, un axe ne compte pas dans la zone. */
export const THRESHOLD = 10

export const clampRate = (v: number) => Math.max(0, Math.min(100, Math.round(v) || 0))
export const pickRates = (r: Rates): Rates => ({ micro: r.micro, macro: r.macro, meso: r.meso })
export const activeAxes = (r: Rates) => AXES.filter((a) => r[a.id] >= THRESHOLD)
export const zoneKey = (r: Rates) => activeAxes(r).map((a) => a.id).join('+')

const ZONES: Record<string, string> = {
  '': 'À doser',
  micro: 'Micro',
  macro: 'Macro',
  meso: 'Méso',
  'micro+macro': 'Mi-acro',
  'micro+meso': 'Mi-so',
  'macro+meso': 'Ma-so',
  'micro+macro+meso': 'Les trois',
}
export const zoneName = (r: Rates) => ZONES[zoneKey(r)]

export function cheatSentence(r: Rates, what: 'jeu' | 'rôle') {
  const c = activeAxes(r).map((a) => a.cheat)
  if (!c.length) return `Monter un taux à ${THRESHOLD} ou plus pour placer ce ${what}.`
  const list = c.length > 1 ? `${c.slice(0, -1).join(', ')} et ${c[c.length - 1]}` : c[0]
  return `${list[0].toUpperCase()}${list.slice(1)} ${c.length > 1 ? 'casseraient' : 'casserait'} ce ${what}.`
}

/* Couleur : trois encres superposées, comme à l'impression. */
export const INKS: Record<Axis, readonly [number, number, number]> = {
  micro: [255, 217, 26],
  macro: [34, 180, 240],
  meso: [255, 79, 163],
}
/** Part commune aux trois encres qu'on retire avant de mélanger : sans ça, tout ce qui est au centre vire au gris. */
const GREY = 0.7
export function mix(rates: Rates): [number, number, number] {
  const top = Math.max(rates.micro, rates.macro, rates.meso)
  const grey = Math.min(rates.micro, rates.macro, rates.meso) * GREY
  const vivid = (v: number) => (top ? ((v - grey) * top) / (top - grey) : 0)
  const r: Rates = { micro: vivid(rates.micro), macro: vivid(rates.macro), meso: vivid(rates.meso) }
  return [0, 1, 2].map((i) =>
    Math.round(AXES.reduce((acc, { id }) => acc * (1 - (r[id] / 100) * (1 - INKS[id][i] / 255)), 255)),
  ) as [number, number, number]
}
export const css = (c: readonly number[]) => `rgb(${c.join(' ')})`
const luminance = (c: readonly number[]) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** Noir ou blanc, selon ce qui se lit le mieux. */
export const textOn = (c: readonly number[]) => (luminance(c) > 0.179 ? '#000' : '#fff')

/* Schéma : trois cercles dans un repère de 680 par 640. */
export const SIZE = [680, 640] as const
export const RADIUS = 190
export const CENTERS: Record<Axis, Point> = { micro: [255, 252], macro: [425, 252], meso: [340, 399] }
/** Place d'un rôle qui n'est encore dans aucun ensemble. */
export const PARKING: Point = [110, 560]
const FULL_DEPTH = 150

const depth = (p: Point, a: Axis) => RADIUS - Math.hypot(p[0] - CENTERS[a][0], p[1] - CENTERS[a][1])
const rawRate = (p: Point, a: Axis) => {
  const d = depth(p, a)
  return d <= 0 ? 0 : Math.min(100, THRESHOLD + ((100 - THRESHOLD) * d) / FULL_DEPTH)
}
const rawRates = (p: Point): Rates => ({
  micro: rawRate(p, 'micro'),
  macro: rawRate(p, 'macro'),
  meso: rawRate(p, 'meso'),
})
/** Comme un sélecteur de couleur : plus on va au cœur d'un cercle, plus son taux monte. */
export const ratesAt = (p: Point): Rates => {
  const r = rawRates(p)
  return { micro: clampRate(r.micro), macro: clampRate(r.macro), meso: clampRate(r.meso) }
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

/** Meilleure position pour ces taux, sans sortir de leur zone. */
export function pointFor(r: Rates): Point {
  const zone = zoneKey(r)
  if (!zone) return PARKING
  // Un axe sous le seuil est traité comme nul : il ne tire pas le jeton vers son cercle.
  const goal: Rates = { micro: 0, macro: 0, meso: 0 }
  for (const a of activeAxes(r)) goal[a.id] = r[a.id]
  let best = GRID[zone][0]
  let cost = Infinity
  for (const p of GRID[zone]) {
    const c = gap(rawRates(p), goal)
    if (c < cost) [best, cost] = [p, c]
  }
  for (let step = 4; step > 0.2; step /= 2)
    for (let moved = true; moved; ) {
      moved = false
      for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const p: Point = [best[0] + dx, best[1] + dy]
        const c = gap(rawRates(p), goal)
        if (c < cost - 1e-6 && zoneKey(ratesAt(p)) === zone) [best, cost, moved] = [p, c, true]
      }
    }
  return best
}

/** Écarte les jetons qui se recouvrent en les gardant dans leur zone. */
export function spread<T extends { rates: Rates; room: number }>(items: T[]): (T & { at: Point })[] {
  const placed: { at: Point; room: number }[] = []
  return items.map((it) => {
    const ideal = pointFor(it.rates)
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
  return all
    .filter((e) => e.role.taste === 0 && zoneKey(e.role))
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

export const slug = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
