import { PGlite } from '@electric-sql/pglite'
import { PostgrestClient } from '@supabase/postgrest-js'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../src/api'
import { readMean } from '../src/average'
import type { Game, Role } from '../src/model'
import { SEEDS } from '../src/seeds'
import { merge } from '../src/ranking'
import { readGuest, readPeople, readVoices } from '../src/others'
import { pull, startSync, toRows, type SyncState } from '../src/sync'
import { restOver } from './api-imitee'

const sql = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8')
const [A, B] = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`)
let pg: PGlite
let blank: Blob | undefined
/** Réseau coupé quand c'est vrai. */
let cut = false
let calls: string[] = []
const client = (who: string | null) => {
  const over = restOver(pg, (t) => t || null)
  return new PostgrestClient('http://base/rest/v1', { schema: 'dosage', headers: who ? { Authorization: `Bearer ${who}` } : {}, fetch: async (i: RequestInfo | URL, o?: RequestInit) => {
    if (cut) throw new TypeError('fetch failed')
    calls.push(`${o?.method ?? 'GET'} ${String(i).split('/rest/v1/')[1].split('?')[0]}`)
    return over(i, o)
  } }) as unknown as Db
}
beforeEach(async () => {
  cut = false
  calls = []
  if (blank) { pg = await PGlite.create({ loadDataDir: blank }); return }
  pg = await PGlite.create()
  await pg.exec(sql('supabase-imite.sql'))
  await pg.exec(`set role installateur; ${sql('001_dosage.sql')} ${sql('002_depart.sql')} reset role; insert into auth.users values ('${A}', false), ('${B}', false); insert into dosage.profiles (user_id, handle) values ('${A}', 'Ana'), ('${B}', 'Bilal')`)
  blank = await pg.dumpDataDir('none')
}, 60000)

const role = (id: string, x: Partial<Role> = {}): Role => ({ id, name: '', micro: 0, macro: 0, meso: 0, taste: 0, why: '', debated: false, ...x })
const osu = (x: Partial<Role>): Game => ({ id: 'osu', name: 'osu!', origin: 'video', roles: [role('osu', { common: true, ...x })] })
const zork: Game = { id: 'abc123', name: 'Zork', origin: 'perso', roles: [role('r0', { name: 'Solo', macro: 80, own: true, at: [300.04, 200] }), role('r1', { name: 'Duo', own: true })] }
/** Un navigateur : son classement, et de quoi attendre que tout soit envoyé. */
const browser = async (who: string, cached: Parameters<typeof startSync>[0]['cached'] = null) => {
  const seen: { saved: Game[]; states: SyncState[]; refused: number } = { saved: cached?.saved ?? [], states: [], refused: 0 }
  const s = startSync({ db: client(who), uid: who, cached, wait: 0, onLoad: (l) => { seen.saved = l }, onState: (x, _, n) => { seen.states.push(x); seen.refused += n } })
  await s.flush()
  return { seen, s, save: async (l: Game[]) => { seen.saved = l; s.set(l); await s.flush() } }
}

describe('moyenne lue par le site', () => {
  it('donne le classement de départ, dans le même ordre', async () => {
    const m = await readMean(client(null))
    expect(m!.games).toEqual(SEEDS)
    expect(m!.votes.get('osu/osu')).toBe(0)
  })
  it('ajoute à la fin un jeu validé, sans taux tant que personne n’a voté', async () => {
    const a = await browser(A)
    await a.save([zork])
    await pg.exec(`update dosage.games set status = 'common' where id = 'abc123'; update dosage.roles set status = 'common' where game_id = 'abc123'`)
    const m = await readMean(client(null))
    expect(m!.games.at(-1)).toMatchObject({ name: 'Zork', origin: 'commun', roles: [{ name: 'Solo', macro: 80 }, { name: 'Duo', macro: 0 }] })
  })
})

describe('classement gardé dans le compte', () => {
  it('se retrouve à l’identique sur un autre appareil', async () => {
    const mine = [zork, osu({ micro: 40, macro: 70, own: true, taste: 2, why: 'mon avis', debated: true, at: [300, 250] })]
    const one = await browser(A)
    await one.save(mine)
    const two = await browser(A)
    expect(toRows(two.seen.saved)).toEqual(toRows(mine))
    const m = await readMean(client(null))
    expect(m!.votes.get('osu/osu')).toBe(1)
    const shown = merge(two.seen.saved, m!.games)
    expect(shown.find((g) => g.id === 'osu')!.roles[0]).toMatchObject({ micro: 40, macro: 70, why: 'mon avis', own: true })
    expect(shown[0]).toMatchObject({ name: 'Zork', origin: 'perso' })
    // Personne d'autre n'hérite de ce classement.
    expect((await browser(B)).seen.saved).toEqual([])
  })
  it('n’envoie que ce qui change', async () => {
    const a = await browser(A)
    await a.save([osu({ micro: 40, own: true })])
    calls = []
    await a.save([osu({ micro: 41, own: true })])
    expect(calls).toEqual(['POST ratings'])
    calls = []
    await a.save([osu({ micro: 41, own: true })])
    expect(calls).toEqual([])
  })
  it('garde un avis sans en faire un vote, et suit la moyenne', async () => {
    const a = await browser(A)
    await a.save([osu({ micro: 3, taste: 1 })])
    const m = await readMean(client(null))
    expect(m!.votes.get('osu/osu')).toBe(0)
    expect(merge(a.seen.saved, m!.games).find((g) => g.id === 'osu')!.roles[0]).toMatchObject({ micro: 100, taste: 1 })
  })
  it('renomme, retire un rôle, puis tout', async () => {
    const a = await browser(A)
    await a.save([zork, osu({ micro: 40, own: true })])
    await a.save([{ ...zork, name: 'Zork II', roles: [{ ...zork.roles[0], name: 'Seul' }] }, osu({ micro: 40, own: true })])
    expect(await pull(client(A), A)).toMatchObject([{ name: 'Zork II', roles: [{ name: 'Seul', macro: 80 }] }, { id: 'osu' }])
    await a.save([])
    expect(await pull(client(A), A)).toEqual([])
    // Annuler une réinitialisation remet tout, sous les mêmes identifiants.
    await a.save([zork, osu({ micro: 40, own: true })])
    expect(toRows(await pull(client(A), A))).toEqual(toRows([zork, osu({ micro: 40, own: true })]))
  })
  it('ajoute un rôle à un jeu commun', async () => {
    const a = await browser(A)
    await a.save([{ ...osu({}), roles: [role('rx', { name: 'Mania', micro: 60, own: true })] }])
    const m = await readMean(client(null))
    expect(merge((await browser(A)).seen.saved, m!.games).find((g) => g.id === 'osu')!.roles.map((r) => [r.name, r.micro, !!r.common])).toEqual([['', 100, true], ['Mania', 60, false]])
  })
  it('garde les changements hors ligne et les envoie à la visite suivante', async () => {
    const a = await browser(A)
    await a.save([osu({ micro: 40, own: true })])
    cut = true
    await a.save([osu({ micro: 55, own: true }), zork])
    expect(a.seen.states.at(-1)).toBe('late')
    expect(a.s.clean()).toBe(false)
    a.s.stop()
    cut = false
    // Entre-temps, un autre appareil a donné son avis sur un autre jeu.
    const other = await browser(A)
    await other.save([...other.seen.saved, { ...osu({}), id: 'sekiro', roles: [role('sekiro', { common: true, taste: 2 })] }])
    const back = await browser(A, { base: a.s.base(), saved: a.seen.saved })
    expect(back.s.clean()).toBe(true)
    expect(Object.keys(toRows(back.seen.saved).ratings).sort()).toEqual(['abc123/r0', 'osu/osu', 'sekiro/sekiro'])
    expect(toRows(back.seen.saved).ratings['osu/osu'].micro).toBe(55)
  })
  it('passe un refus sans bloquer le reste, et montre ce qui est enregistré', async () => {
    const a = await browser(A)
    await pg.exec(`update dosage.games set status = 'hidden' where id = 'sekiro'`)
    await a.save([osu({ micro: 40, own: true }), { ...osu({}), id: 'sekiro', roles: [role('sekiro', { common: true, own: true, micro: 50 })] }])
    expect(a.seen.refused).toBe(1)
    expect(a.seen.states.at(-1)).toBe('ok')
    expect(Object.keys(toRows(a.seen.saved).ratings)).toEqual(['osu/osu'])
  })
  it('attend quand la limite d’ajouts est atteinte', async () => {
    const a = await browser(A)
    const many = Array.from({ length: 31 }, (_, i): Game => ({ ...zork, id: `jeu${i}`, name: `Jeu ${i}`, roles: [role('r0', { own: true })] }))
    await a.save(many)
    expect(a.seen.states.at(-1)).toBe('slow')
    expect(a.s.clean()).toBe(false)
    a.s.stop()
  })
})

describe('pages des autres', () => {
  const anon = () => client(null)
  it('montre à un visiteur le classement, l’argument et les jeux proposés', async () => {
    await (await browser(A)).save([zork, osu({ micro: 40, own: true, why: 'trop de lecture' })])
    await (await browser(B)).save([osu({ micro: 90, own: true })])
    const g = await readGuest(anon(), 'Ana')
    expect(g.state).toBe('ok')
    expect(toRows(g.saved)).toEqual(toRows([zork, osu({ micro: 40, own: true, why: 'trop de lecture' })]))
    expect((await readVoices(anon(), 'osu', 'osu', null)).map((v) => [v.handle, v.rates?.micro, v.why])).toEqual([['Ana', 40, 'trop de lecture'], ['Bilal', 90, '']])
    expect((await readVoices(client(A), 'osu', 'osu', A)).map((v) => v.handle)).toEqual(['Bilal'])
    expect((await readPeople(anon(), null)).map((p) => p.handle)).toEqual(['Bilal', 'Ana'])
  })
  it('ne montre rien d’une page cachée, comme si elle n’existait pas', async () => {
    await (await browser(A)).save([osu({ micro: 40, own: true, why: 'secret' })])
    await pg.exec(`update dosage.profiles set hidden = true where handle = 'Ana'`)
    // Même quelqu'un qui a parlé dans un débat, donc dont le pseudo reste lisible, garde sa page fermée.
    await pg.exec(`insert into dosage.messages (game_id, role_id, author, body) values ('osu', 'osu', '${A}', 'salut')`)
    for (const c of [anon(), client(B)]) {
      expect(await readGuest(c, 'Ana')).toEqual({ handle: 'Ana', state: 'none', saved: [] })
      expect((await readGuest(c, 'Personne')).state).toBe('none')
      expect(await readVoices(c, 'osu', 'osu', null)).toEqual([])
      expect(await readPeople(c, null)).toEqual([])
    }
    expect((await readMean(anon()))!.votes.get('osu/osu')).toBe(1)
  })
})
