import { describe, expect, it } from 'vitest'
import { AXES, CENTERS, PALETTES, RADIUS, cheatSentence, inside, mix, nearestInside, playerRates, pointFor, ratesAt, spread, suggest, textOn, zoneKey, zoneName, entries, type Point } from './model'
import initial from './data/classement-initial.json'
import { SEEDS } from './seeds'
import { parseSaved } from './store'

const circlesAt = (p: Point) => AXES.filter((a) => Math.hypot(p[0] - CENTERS[a.id][0], p[1] - CENTERS[a.id][1]) <= RADIUS).map((a) => a.id).join('+')

describe('schéma', () => {
  it('garde un jeton là où on le pose, et retrouve ses taux sans la position', () => {
    for (let x = 80; x < 610; x += 23)
      for (let y = 80; y < 580; y += 23) {
        const p: Point = [x, y]
        if (!inside(p)) continue
        const r = ratesAt(p)
        expect(spread([{ rates: r, room: 40, rest: p }])[0].at).toEqual(p)
        const back = ratesAt(pointFor(r))
        expect(zoneKey(back), `${p}`).toBe(zoneKey(r))
        for (const k of ['micro', 'macro', 'meso'] as const) expect(Math.abs(back[k] - r[k]), `${p} ${k}`).toBeLessThanOrEqual(8) // la force pèse 4 fois moins que l'équilibre, l'arrondi se voit donc sur elle
      }
  })
  it('met dans la zone tous les ensembles qui contiennent le point', () => {
    for (let x = 70; x < 612; x += 5)
      for (let y = 66; y < 588; y += 5)
        if (inside([x, y])) expect(zoneKey(ratesAt([x, y]))).toBe(circlesAt([x, y]))
  })
  it('place chaque repère dans sa zone, même après écartement', () => {
    const all = spread(entries(SEEDS).map(({ role }) => ({ rates: role, room: 34 })))
    for (const i of all) expect(zoneKey(ratesAt(i.at))).toBe(zoneKey(i.rates))
  })
  it('ramène un point extérieur dans un ensemble', () => {
    for (const p of [[0, 0], [680, 0], [340, 640], [0, 640]] as Point[]) expect(inside(nearestInside(p))).toBe(true)
  })
})

describe('zones et couleurs', () => {
  it('nomme les zones de la vidéo', () => {
    expect(zoneName({ micro: 90, macro: 44, meso: 0 })).toBe('Micro')
    expect(zoneName({ micro: 0, macro: 60, meso: 60 })).toBe('Ma-so')
    expect(zoneName({ micro: 0, macro: 0, meso: 0 })).toBe('À doser')
  })
  it('retrouve les zones écrites dans le classement du débat', () => {
    for (const g of initial.jeux) for (const r of g.roles) expect(zoneName({ micro: r.mi, macro: r.ma, meso: r.me }), `${g.name} ${r.name}`).toBe(r.zone)
  })
  it('écrit la phrase de triche', () => {
    expect(cheatSentence({ micro: 80, macro: 30, meso: 40 }, 'rôle')).toBe('Un aimbot et un wallhack casseraient ce rôle.')
    expect(cheatSentence({ micro: 80, macro: 0, meso: 0 }, 'jeu')).toBe('Un aimbot casserait ce jeu.')
  })
  it('superpose les encres', () => {
    expect(mix({ micro: 0, macro: 0, meso: 0 })).toEqual([255, 255, 255])
    expect(mix({ micro: 100, macro: 0, meso: 0 })).toEqual([255, 217, 26])
  })
  it('garde les superpositions distinctes et le texte lisible dans les deux modes', () => {
    const lum = (c: readonly number[]) => c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0)
    for (const colors of Object.values(PALETTES)) {
      colors.forEach((a, i) => colors.slice(i + 1).forEach((b) => expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(60)))
      for (const c of colors) expect(textOn(c) === '#000' ? (lum(c) + 0.05) / 0.05 : 1.05 / (lum(c) + 0.05)).toBeGreaterThan(4.5)
    }
  })
})

describe('profil', () => {
  it('propose ce qui ressemble aux jeux aimés', () => {
    const games = structuredClone(SEEDS)
    games.find((g) => g.id === 'osu')!.roles[0].taste = 2
    games.find((g) => g.id === 'among-us')!.roles[0].taste = -1
    const s = suggest(entries(games))
    expect(zoneName(s[0].role)).toBe('Micro')
    expect(s.at(-1)!.score).toBeLessThan(0.01)
    expect(playerRates([games.find((g) => g.id === 'osu')!.roles[0]])).toEqual({ micro: 100, macro: 0, meso: 0 })
  })
})

describe('sauvegarde', () => {
  it('résiste à des données abîmées', () => {
    expect(parseSaved('{oops')).toEqual([])
    expect(parseSaved('[{"id":"a"},null]')).toEqual([])
    expect(parseSaved('[{"id":"a","name":"X","roles":[{"micro":400}]}]')[0].roles[0].micro).toBe(100)
  })
})
