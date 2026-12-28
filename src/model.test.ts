import { describe, expect, it } from 'vitest'
import { AXES, CENTERS, RADIUS, cheatSentence, inside, nearestInside, playerRates, pointFor, ratesAt, ratesFrom, spread, suggest, zoneKey, zoneName, entries, type Point } from './model'
import initial from './data/classement-initial.json'
import { SEEDS } from './seeds'
import { combine, history, merge, parseSaved, type History } from './ranking'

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
  it('change peu les taux quand le jeton bouge peu', () => {
    for (const { role } of entries(SEEDS)) {
      const at = pointFor(role)
      expect(ratesFrom({ at, rates: role }, at)).toEqual({ micro: role.micro, macro: role.macro, meso: role.meso })
      for (const [dx, dy] of [[7, 0], [-7, 0], [0, 7], [0, -7]]) {
        const p: Point = [at[0] + dx, at[1] + dy]
        if (!inside(p)) continue
        const r = ratesFrom({ at, rates: role }, p)
        expect(zoneKey(r)).toBe(zoneKey(ratesAt(p)))
        if (zoneKey(r) === zoneKey(role)) for (const k of ['micro', 'macro', 'meso'] as const) expect(Math.abs(r[k] - role[k]), `${role.id} ${dx} ${dy} ${k}`).toBeLessThanOrEqual(20)
      }
    }
  })
  it('ramène un point extérieur dans un ensemble', () => {
    for (const p of [[0, 0], [680, 0], [340, 640], [0, 640]] as Point[]) expect(inside(nearestInside(p))).toBe(true)
  })
})

describe('zones', () => {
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

describe('ce qui est personnel', () => {
  const old = (g: string, patch: object) => JSON.stringify([{ ...SEEDS.find((x) => x.id === g)!, roles: SEEDS.find((x) => x.id === g)!.roles.map(({ common, ...r }, i) => (i ? r : { ...r, ...patch })) }])
  it('ne garde, d’un ancien enregistrement, que les rôles touchés', () => {
    const [lol] = parseSaved(old('league-of-legends', { micro: 12 }))
    expect(lol.roles.map((r) => [r.name, r.micro, r.own, r.common])).toEqual([['Top', 12, true, true]])
    expect(parseSaved(old('league-of-legends', {}))).toEqual([])
    expect(parseSaved(old('osu', { taste: 2 }))[0].roles[0]).toMatchObject({ taste: 2, own: false })
  })
  it('fait d’un rôle commun renommé un rôle à soi, et relit pareil ce qu’il a écrit', () => {
    const got = parseSaved(old('osu', { name: 'Mania', micro: 60 }))
    expect(got[0].roles).toMatchObject([{ id: 'osu-perso', name: 'Mania', micro: 60, own: true }])
    expect(parseSaved(JSON.stringify(got))).toEqual(got)
  })
  it('suit la moyenne là où on n’a pas voté', () => {
    const means = SEEDS.map((g) => ({ ...g, roles: g.roles.map((r) => ({ ...r, micro: 33 })) }))
    const saved = [...parseSaved(old('osu', { taste: 1 })), ...parseSaved(old('sekiro', { micro: 71 }))]
    const at = (id: string) => merge(saved, means).find((g) => g.id === id)!.roles[0]
    expect([at('osu').micro, at('osu').taste, at('sekiro').micro, at('2048').micro]).toEqual([33, 1, 71, 33])
  })
  it('reprend un classement par-dessus un autre', () => {
    const a = parseSaved(old('osu', { micro: 20 })), b = parseSaved(old('osu', { micro: 50 }))
    expect(combine(a, b)[0].roles[0].micro).toBe(50)
    expect(combine(a, parseSaved(old('sekiro', { micro: 50 }))).map((g) => g.id)).toEqual(['osu', 'sekiro'])
  })
})

describe('historique', () => {
  const start: History = { saved: [], past: [], future: [] }
  const rate = (key: string, micro: number, time = 0) => ({ do: 'change' as const, key, time, game: SEEDS[0].id, role: '', to: () => [{ ...SEEDS[0], roles: SEEDS[0].roles.map((r) => ({ ...r, micro, own: true })) }] })
  const reset = { do: 'change' as const, key: 'tout', time: 9e9, game: '', role: '', to: () => [] }
  const micro = (s: History) => s.saved[0]?.roles[0].micro

  it('annule un geste entier, puis une réinitialisation, et rétablit', () => {
    let s = [rate('geste a', 11), rate('geste a', 12, 5000), rate('geste b', 13), reset].reduce(history, start)
    expect(s.saved).toEqual([])
    const seen = [1, 2, 3].map(() => micro((s = history(s, { do: 'undo' }))))
    expect(seen).toEqual([13, 12, undefined])
    expect(micro(history(s, { do: 'redo' }))).toBe(12)
  })

  it('oublie ce qui était à rétablir après un nouveau changement', () => {
    const s = [rate('geste a', 11), { do: 'undo' as const }, rate('geste b', 14)].reduce(history, start)
    expect(s.future).toEqual([])
    expect(micro(history(s, { do: 'redo' }))).toBe(14)
  })
})
