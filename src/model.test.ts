import { describe, expect, it } from 'vitest'
import { cheatSentence, inside, mix, nearestInside, playerRates, pointFor, ratesAt, spread, suggest, zoneKey, zoneName, entries, type Point } from './model'
import { SEEDS } from './seeds'
import { parseSaved } from './store'

describe('schéma', () => {
  it('garde un jeton là où on le pose', () => {
    for (let x = 80; x < 610; x += 23)
      for (let y = 80; y < 580; y += 23) {
        const p: Point = [x, y]
        if (!inside(p)) continue
        const r = ratesAt(p)
        if (Math.max(r.micro, r.macro, r.meso) === 100) continue // cœur saturé : plusieurs points donnent les mêmes taux
        const back = pointFor(r)
        // Dans une zone à un seul axe, seule la distance au centre est connue.
        if (zoneKey(r).includes('+')) expect(Math.hypot(back[0] - x, back[1] - y), `${p}`).toBeLessThan(4)
        expect(zoneKey(ratesAt(back))).toBe(zoneKey(r))
      }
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
    expect(zoneName({ micro: 90, macro: 9, meso: 0 })).toBe('Micro')
    expect(zoneName({ micro: 0, macro: 60, meso: 60 })).toBe('Ma-so')
    expect(zoneName({ micro: 0, macro: 0, meso: 0 })).toBe('À doser')
  })
  it('écrit la phrase de triche', () => {
    expect(cheatSentence({ micro: 80, macro: 0, meso: 40 }, 'rôle')).toBe('Un aimbot et un wallhack casseraient ce rôle.')
    expect(cheatSentence({ micro: 80, macro: 0, meso: 0 }, 'jeu')).toBe('Un aimbot casserait ce jeu.')
  })
  it('superpose les encres', () => {
    expect(mix({ micro: 0, macro: 0, meso: 0 })).toEqual([255, 255, 255])
    expect(mix({ micro: 100, macro: 0, meso: 0 })).toEqual([255, 217, 26])
  })
})

describe('profil', () => {
  it('propose ce qui ressemble aux jeux aimés', () => {
    const games = structuredClone(SEEDS)
    games.find((g) => g.id === 'osu')!.roles[0].taste = 2
    games.find((g) => g.id === 'among-us')!.roles[0].taste = -1
    const s = suggest(entries(games))
    expect(['ghostrunner', 'hill-climb-racing', 'superhot']).toContain(s[0].game.id)
    expect(s.at(-1)!.score).toBeLessThan(0.01)
    expect(playerRates([games.find((g) => g.id === 'osu')!.roles[0]])).toEqual({ micro: 95, macro: 0, meso: 0 })
  })
})

describe('sauvegarde', () => {
  it('résiste à des données abîmées', () => {
    expect(parseSaved('{oops')).toEqual([])
    expect(parseSaved('[{"id":"a"},null]')).toEqual([])
    expect(parseSaved('[{"id":"a","name":"X","roles":[{"micro":400}]}]')[0].roles[0].micro).toBe(100)
  })
})
