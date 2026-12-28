import { PGlite } from '@electric-sql/pglite'
import { PostgrestClient } from '@supabase/postgrest-js'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../src/api'
import { amModerator, decide, newMessageId, readDesk, readHot, readTalk, report, reword, say, setHidden, settle, threads, unsay, type Message } from '../src/debate'
import { restOver } from './api-imitee'

const sql = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8')
const [A, B, MOD] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`)
let pg: PGlite
let blank: Blob | undefined
const db = (who: string | null) => new PostgrestClient('http://base/rest/v1', { schema: 'dosage', headers: who ? { Authorization: `Bearer ${who}` } : {}, fetch: restOver(pg, (t) => t || null) }) as unknown as Db
beforeEach(async () => {
  if (blank) { pg = await PGlite.create({ loadDataDir: blank }); return }
  pg = await PGlite.create()
  await pg.exec(sql('supabase-imite.sql'))
  await pg.exec(`set role installateur; ${sql('001_dosage.sql')} ${sql('002_depart.sql')} reset role;
    insert into auth.users values ('${A}', false), ('${B}', false), ('${MOD}', false);
    insert into dosage.profiles (user_id, handle, hidden) values ('${A}', 'Ana', false), ('${B}', 'Bilal', true), ('${MOD}', 'Modo', false);
    insert into dosage.moderators values ('${MOD}')`)
  blank = await pg.dumpDataDir('none')
}, 60000)
const post = async (who: string, body: string, to: string | null = null, game = 'osu') => { const id = newMessageId(); expect(await say(db(who), who, id, game, game, body, to)).toBeUndefined(); return (await readTalk(db(who), game, game)).at(-1)!.id }

describe('débat', () => {
  it('se lit sans compte, dans l’ordre, avec le pseudo même d’une page cachée', async () => {
    const a = await post(A, '  La main d’abord. ')
    const b = await post(B, 'Non, la lecture.', a)
    await post(A, 'Prouve-le.', b)
    const t = threads(await readTalk(db(null), 'osu', 'osu'))
    expect(t).toHaveLength(1)
    expect([t[0].root.handle, t[0].root.body, t[0].root.open]).toEqual(['Ana', 'La main d’abord.', true])
    expect(t[0].replies.map((r) => [r.handle, r.open, r.to])).toEqual([['Bilal', false, null], ['Ana', true, 'Bilal']])
    expect(await readHot(db(null))).toMatchObject([{ game: 'osu', role: 'osu', count: 3 }])
  })
  it('ne double pas un message renvoyé après une coupure', async () => {
    const id = newMessageId()
    for (let i = 0; i < 2; i++) expect(await say(db(A), A, id, 'osu', 'osu', 'une fois', null)).toBeUndefined()
    expect(await readTalk(db(null), 'osu', 'osu')).toHaveLength(1)
  })
  it('garde les réponses quand le premier message part, et refuse de toucher à celui d’un autre', async () => {
    const a = await post(A, 'premier')
    const b = await post(B, 'réponse', a)
    expect(await reword(db(B), b, 'réponse corrigée')).toBeUndefined()
    await unsay(db(B), a)
    await reword(db(B), a, 'piraté')
    expect((await readTalk(db(null), 'osu', 'osu')).map((m) => [m.body, m.edited])).toEqual([['premier', false], ['réponse corrigée', true]])
    await unsay(db(A), a)
    expect(threads(await readTalk(db(null), 'osu', 'osu')).map((t) => t.root.body)).toEqual(['réponse corrigée'])
  })
  it('freine après dix messages en dix minutes', async () => {
    for (let i = 0; i < 10; i++) await post(A, `m${i}`)
    expect(await say(db(A), A, newMessageId(), 'osu', 'osu', 'de trop', null)).toMatch(/^Trop de messages/)
  })
  it('range les fils sans boucler, le plus récent devant', () => {
    const m = (id: string, replyTo: string | null, at: string): Message => ({ id, replyTo, at, author: id, handle: id, open: true, body: id, edited: false, hidden: false })
    const t = threads([m('a', null, '1'), m('b', null, '2'), m('c', 'a', '3'), m('d', 'parti', '4')])
    expect(t.map((x) => [x.root.id, x.replies.map((r) => r.id)])).toEqual([['d', []], ['a', ['c']], ['b', []]])
    expect(threads([m('x', 'y', '1'), m('y', 'x', '2')]).length).toBeLessThanOrEqual(2)
  })
})

describe('modération', () => {
  it('n’ouvre son bureau qu’aux modérateurs', async () => {
    expect([await amModerator(db(MOD), MOD), await amModerator(db(A), A)]).toEqual([true, false])
    const a = await post(A, 'bonjour')
    expect(await setHidden(db(B), a, true)).toBe(false)
    expect((await readTalk(db(null), 'osu', 'osu')).length).toBe(1)
  })
  it('réunit les signalements d’un même message, le masque et les classe', async () => {
    const a = await post(A, 'insulte')
    expect(await report(db(B), B, { message_id: a })).toMatch(/^Signalé/)
    expect(await report(db(B), B, { message_id: a })).toMatch(/déjà/)
    await report(db(MOD), MOD, { message_id: a })
    await reword(db(A), a, 'texte innocent')
    const { complaints: [c, ...rest] } = await readDesk(db(MOD))
    expect(rest).toEqual([])
    expect(c).toMatchObject({ text: 'insulte', by: 'Ana', game: 'osu', role: 'osu' })
    expect(c.ids).toHaveLength(2)
    expect(await settle(db(MOD), c, true)).toBe(true)
    expect((await readDesk(db(MOD))).complaints).toEqual([])
    expect(await readTalk(db(null), 'osu', 'osu')).toEqual([])
    expect(await readHot(db(MOD))).toEqual([])
    expect((await readTalk(db(A), 'osu', 'osu'))[0].hidden).toBe(true)
  })
  it('efface un argument signalé sans retirer le vote', async () => {
    await pg.exec(`insert into dosage.ratings (user_id, game_id, role_id, micro, macro, meso, why) values ('${A}', 'osu', 'osu', 50, 0, 0, 'méchant')`)
    await report(db(B), B, { rating_user: A, rating_game: 'osu', rating_role: 'osu' })
    const { complaints: [c] } = await readDesk(db(MOD))
    expect(c).toMatchObject({ text: 'méchant', by: 'Ana' })
    expect(await settle(db(MOD), c, true)).toBe(true)
    expect((await pg.query(`select micro, why from dosage.ratings`)).rows).toEqual([{ micro: 50, why: '' }])
  })
  it('valide un jeu avec ses rôles, et un rôle seul', async () => {
    await pg.exec(`insert into dosage.games (id, name, author) values ('zork', 'Zork', '${A}');
      insert into dosage.roles (game_id, id, name, author) values ('zork', 'r0', 'Solo', '${A}'), ('osu', 'rx', 'Mania', '${B}')`)
    const { proposals } = await readDesk(db(MOD))
    expect(proposals).toMatchObject([{ game: 'zork', role: null, roles: ['Solo'], by: 'Ana' }, { game: 'osu', role: 'rx', name: 'osu!, Mania', by: 'Bilal' }])
    expect(await decide(db(A), proposals[0], 'common')).toBe(false)
    for (const p of proposals) expect(await decide(db(MOD), p, 'common')).toBe(true)
    expect((await readDesk(db(MOD))).proposals).toEqual([])
    expect((await pg.query(`select id from dosage.roles where id in ('r0', 'rx') and status = 'common'`)).rows).toHaveLength(2)
  })
})
