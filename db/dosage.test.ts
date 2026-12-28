import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeEach, expect, it, describe } from 'vitest'
import { SEEDS } from '../src/seeds'

const sql = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8')
const [A, B, C, ANON, MOD] = [1, 2, 3, 4, 5].map((n) => `00000000-0000-4000-8000-00000000000${n}`)
/** Refus attendus : droit ou règle d'accès, et règle de table. */
const DENIED = '42501', BAD = '23514', TAKEN = '23505'

let db: PGlite
type Row = Record<string, any>
/** Joue une requête comme le ferait l'API : avec le rôle et l'identité de la personne. `null` : visiteur sans compte. */
const as = (who: string | null, q: string, args: unknown[] = []) =>
  db.transaction(async (t) => {
    await t.query(`select set_config('request.jwt.claims', $1, true)`, [who ? JSON.stringify({ sub: who }) : ''])
    await t.exec(`set local role ${who ? 'authenticated' : 'anon'}`)
    return (await t.query<Row>(q, args)) as { rows: Row[]; affectedRows?: number }
  })
const rows = async (who: string | null, q: string, args?: unknown[]) => (await as(who, q, args)).rows
const count = async (who: string | null, q: string, args?: unknown[]) => (await as(who, q, args)).affectedRows ?? 0
const code = (p: Promise<unknown>) => p.then(() => 'accepté', (e) => e.code)
const vote = (who: string, r: [number, number, number], game = 'osu', role = 'osu') =>
  as(who, `insert into dosage.ratings (user_id, game_id, role_id, micro, macro, meso) values ($1,$2,$3,$4,$5,$6)
    on conflict (user_id, game_id, role_id) do update set micro = excluded.micro, macro = excluded.macro, meso = excluded.meso`, [who, game, role, ...r])
const say = (who: string, body: string, game = 'osu', role = 'osu') =>
  as(who, `insert into dosage.messages (game_id, role_id, author, body) values ($1,$2,$3,$4) returning id`, [game, role, who, body]).then((r) => r.rows[0].id as string)
const mean = async (game = 'osu', role = 'osu') => (await rows(null, `select votes, micro, macro, meso, spread from dosage.averages where game_id = $1 and role_id = $2`, [game, role]))[0]
const propose = async (who: string, id: string) => {
  await as(who, `insert into dosage.games (id, name) values ($1, $1)`, [id])
  await as(who, `insert into dosage.roles (game_id, id) values ($1, $1)`, [id])
}

let blank: Blob | undefined
beforeEach(async () => {
  if (blank) { db = await PGlite.create({ loadDataDir: blank }); return }
  db = await PGlite.create()
  await db.exec(sql('supabase-imite.sql'))
  await db.exec(`set role installateur; ${sql('001_dosage.sql')} ${sql('002_depart.sql')} ${sql('002_depart.sql')} reset role;`)
  await db.exec(`insert into auth.users values ('${A}', false), ('${B}', false), ('${C}', false), ('${ANON}', true), ('${MOD}', false)`)
  for (const [u, h] of [[A, 'Ana'], [B, 'Bilal'], [C, 'Chloé'], [MOD, 'Modo']]) await as(u, `insert into dosage.profiles (handle) values ($1)`, [h])
  await db.exec(`insert into dosage.moderators values ('${MOD}')`)
  blank = await db.dumpDataDir('none')
}, 60000)

describe('moyenne', () => {
  it('part du classement de départ, à l’identique du site', async () => {
    const all = await rows(null, `select game_id, role_id, micro, macro, meso, votes from dosage.averages order by 1, 2`)
    const want = SEEDS.flatMap((g) => g.roles.map((r) => ({ game_id: g.id, role_id: r.id, micro: r.micro, macro: r.macro, meso: r.meso, votes: 0 })))
    const key = (r: Row) => `${r.game_id}/${r.role_id}`
    expect(all.map((r) => ({ ...r })).sort((a, b) => key(a).localeCompare(key(b)))).toEqual(want.sort((a, b) => key(a).localeCompare(key(b))))
  })

  it('pèse le départ comme cinq votes, et suit chaque vote', async () => {
    // osu! part à 100 / 0 / 0. (500 + 40 + 60) / 7 = 85,7 et (0 + 70 + 0) / 7 = 10
    await vote(A, [40, 70, 0])
    await vote(B, [60, 0, 0])
    expect(await mean()).toEqual({ votes: 2, micro: 86, macro: 10, meso: 0, spread: null })
    await vote(A, [100, 0, 0])
    expect(await mean()).toMatchObject({ votes: 2, micro: 94, macro: 0 })
    await as(A, `delete from dosage.ratings where user_id = $1`, [A])
    expect(await mean()).toMatchObject({ votes: 1, micro: 93 })
  })

  it('ne compte pas un avis sans vote, et compte une page cachée', async () => {
    await as(A, `insert into dosage.ratings (game_id, role_id, taste, why) values ('osu', 'osu', 2, 'super')`)
    expect((await mean()).votes).toBe(0)
    await vote(B, [50, 0, 0])
    await as(B, `update dosage.profiles set hidden = true where user_id = $1`, [B])
    expect((await mean()).votes).toBe(1)
  })

  it('mesure le désaccord à partir de trois votes', async () => {
    await vote(A, [100, 0, 0]); await vote(B, [100, 0, 0]); await vote(C, [10, 0, 0])
    expect((await mean()).spread).toBe(42)
  })
})

describe('visiteurs et comptes anonymes', () => {
  it('lisent, mais n’écrivent nulle part', async () => {
    const msg = await say(A, 'bonjour')
    await vote(A, [50, 0, 0])
    const writes = [
      `insert into dosage.profiles (user_id, handle) values ('${ANON}', 'Fantome')`,
      `insert into dosage.games (id, name, author) values ('x', 'x', null)`,
      `insert into dosage.roles (game_id, id, name, author) values ('osu', 'x', 'x', null)`,
      `insert into dosage.ratings (user_id, game_id, role_id, micro, macro, meso) values ('${ANON}', 'osu', 'osu', 0, 100, 0)`,
      `insert into dosage.messages (game_id, role_id, author, body) values ('osu', 'osu', '${ANON}', 'spam')`,
      `insert into dosage.reports (reporter, message_id) values ('${ANON}', '${msg}')`,
      `select dosage.review_game('osu', 'hidden')`,
      `select dosage.hide_message('${msg}')`,
    ]
    for (const who of [null, ANON]) {
      expect((await rows(who, `select 1 from dosage.averages`)).length).toBe(36)
      expect((await rows(who, `select body from dosage.messages`)).length).toBe(1)
      expect((await rows(who, `select 1 from dosage.ratings`)).length).toBe(1)
      for (const q of writes) expect(await code(as(who, q)), `${who} ${q}`).toBe(DENIED)
    }
    expect(await code(as(null, `select dosage.delete_account()`))).toBe(DENIED)
  })

  it('un compte anonyme déjà passé par un profil reste bloqué', async () => {
    await vote(A, [50, 0, 0])
    await db.exec(`update auth.users set is_anonymous = true where id = '${A}'`)
    expect(await code(vote(A, [10, 0, 0]))).toBe(DENIED)
    expect(await count(A, `update dosage.ratings set micro = 10`)).toBe(0)
    expect(await count(A, `delete from dosage.ratings`)).toBe(0)
    expect(await count(A, `update dosage.profiles set handle = 'Autre'`)).toBe(0)
  })
})

describe('une personne connectée', () => {
  it('ne touche pas au classement d’une autre', async () => {
    await vote(A, [50, 0, 0])
    expect(await count(B, `update dosage.ratings set micro = 10`)).toBe(0)
    expect(await count(B, `delete from dosage.ratings`)).toBe(0)
    expect(await code(as(B, `insert into dosage.ratings (user_id, game_id, role_id) values ($1, 'superhot', 'superhot')`, [A]))).toBe(DENIED)
    await vote(B, [60, 0, 0])
    expect(await code(as(B, `update dosage.ratings set user_id = $1, game_id = 'superhot', role_id = 'superhot'`, [A]))).toBe(DENIED)
    expect((await rows(A, `select micro from dosage.ratings where user_id = $1`, [A]))[0].micro).toBe(50)
  })

  it('ne triche pas sur les colonnes protégées', async () => {
    for (const q of [
      `insert into dosage.games (id, name, status) values ('x', 'x', 'common')`,
      `insert into dosage.roles (game_id, id, micro, macro, meso) values ('osu', 'x', 1, 1, 1)`,
      `update dosage.roles set micro = 0`,
      `update dosage.games set status = 'hidden'`,
      `insert into dosage.moderators values ('${A}')`,
      `update dosage.messages set hidden_at = null`,
      `update dosage.ratings set updated_at = now()`,
      `select * from dosage_private.activity`,
      `delete from dosage.profiles`,
      `truncate dosage.ratings`,
    ]) expect(await code(as(A, q)), q).toBe(DENIED)
    expect(await count(A, `update dosage.games set name = 'pris' where id = 'osu'`)).toBe(0)
    expect(await count(A, `delete from dosage.games where id = 'osu'`)).toBe(0)
  })

  it('ne peut pas envoyer de valeurs impossibles', async () => {
    expect(await code(vote(A, [101, 0, 0]))).toBe(BAD)
    expect(await code(vote(A, [-1, 50, 0]))).toBe(BAD)
    expect(await code(vote(A, [5, 5, 5]))).toBe(BAD)
    expect(await code(as(A, `insert into dosage.ratings (game_id, role_id, micro) values ('osu', 'osu', 50)`))).toBe(BAD)
    expect(await code(as(A, `insert into dosage.ratings (game_id, role_id, x, y) values ('osu', 'osu', 'NaN', 1)`))).toBe(BAD)
    expect(await code(say(A, '   '))).toBe(BAD)
    expect(await code(say(A, 'x'.repeat(2001)))).toBe(BAD)
  })

  it('choisit un pseudo libre et correct', async () => {
    expect(await code(as(A, `update dosage.profiles set handle = 'BILAL'`))).toBe(TAKEN)
    expect(await code(as(A, `update dosage.profiles set handle = 'a b'`))).toBe(BAD)
    expect(await code(as(A, `update dosage.profiles set handle = 'Admin'`))).toBe(BAD)
    expect(await count(A, `update dosage.profiles set handle = 'Ana-2'`)).toBe(1)
  })

  it('cache sa page, mais garde son pseudo à côté de ses messages', async () => {
    await vote(A, [50, 0, 0])
    await as(A, `update dosage.profiles set hidden = true where user_id = $1`, [A])
    for (const who of [null, B, MOD]) expect(await rows(who, `select 1 from dosage.ratings where user_id = $1`, [A])).toEqual([])
    expect(await rows(B, `select handle from dosage.profiles where user_id = $1`, [A])).toEqual([])
    expect((await rows(A, `select 1 from dosage.ratings`)).length).toBe(1)
    await say(A, 'coucou')
    expect(await rows(null, `select handle from dosage.profiles where user_id = $1`, [A])).toEqual([{ handle: 'Ana' }])
    expect(await rows(null, `select 1 from dosage.ratings where user_id = $1`, [A])).toEqual([])
  })
})

describe('jeux proposés', () => {
  it('restent chez leur auteur jusqu’à validation', async () => {
    await propose(A, 'tetris')
    await vote(A, [30, 90, 0], 'tetris', 'tetris')
    expect(await mean('tetris', 'tetris')).toBeUndefined()
    expect(await code(vote(B, [30, 90, 0], 'tetris', 'tetris'))).toBe(DENIED)
    expect(await code(say(A, 'débat', 'tetris', 'tetris'))).toBe(DENIED)
    expect(await code(as(B, `insert into dosage.roles (game_id, id) values ('tetris', 'intrus')`))).toBe(DENIED)
    expect(await count(B, `update dosage.games set name = 'pris' where id = 'tetris'`)).toBe(0)
    expect((await rows(null, `select 1 from dosage.games where id = 'tetris'`)).length).toBe(1)
    await as(A, `update dosage.profiles set hidden = true where user_id = $1`, [A])
    expect(await rows(null, `select 1 from dosage.games where id = 'tetris'`)).toEqual([])
    expect(await rows(null, `select 1 from dosage.roles where game_id = 'tetris'`)).toEqual([])

    expect(await code(as(A, `select dosage.review_game('tetris', 'common')`))).toBe(DENIED)
    await as(MOD, `select dosage.review_game('tetris', 'common')`)
    expect(await mean('tetris', 'tetris')).toMatchObject({ votes: 1, micro: 30, macro: 90, meso: 0 })
    await vote(B, [50, 70, 0], 'tetris', 'tetris')
    expect(await mean('tetris', 'tetris')).toMatchObject({ votes: 2, micro: 40, macro: 80 })
    expect(await count(A, `delete from dosage.games where id = 'tetris'`)).toBe(0)
  })

  it('un rôle ajouté à un jeu commun ne compte qu’une fois validé', async () => {
    await as(A, `insert into dosage.roles (game_id, id, name) values ('osu', 'mania', 'Mania')`)
    await vote(A, [80, 0, 0], 'osu', 'mania')
    expect(await mean('osu', 'mania')).toBeUndefined()
    await as(MOD, `select dosage.review_role('osu', 'mania', 'common')`)
    expect(await mean('osu', 'mania')).toMatchObject({ votes: 1, micro: 80 })
  })

  it('un jeu masqué disparaît pour les autres', async () => {
    await propose(A, 'insulte')
    await vote(A, [30, 0, 0], 'insulte', 'insulte')
    await as(MOD, `select dosage.review_game('insulte', 'hidden')`)
    for (const t of ['games where id', 'roles where game_id', 'ratings where game_id']) expect(await rows(B, `select 1 from dosage.${t} = 'insulte'`), t).toEqual([])
    expect(await count(A, `update dosage.games set name = 'encore' where id = 'insulte'`)).toBe(0)
  })
})

describe('débats', () => {
  it('chacun corrige et supprime ses messages, pas ceux des autres', async () => {
    const id = await say(A, 'premier')
    expect(await count(B, `update dosage.messages set body = 'faux'`)).toBe(0)
    expect(await count(B, `delete from dosage.messages`)).toBe(0)
    expect(await code(as(B, `insert into dosage.messages (game_id, role_id, author, body) values ('osu', 'osu', $1, 'faux')`, [A]))).toBe(DENIED)
    expect(await count(A, `update dosage.messages set body = 'corrigé'`)).toBe(1)
    expect((await rows(null, `select body, edited_at from dosage.messages`))[0]).toMatchObject({ body: 'corrigé', edited_at: expect.any(Date) })
    await as(B, `insert into dosage.messages (game_id, role_id, reply_to, body) values ('osu', 'osu', $1, 'réponse')`, [id])
    expect(await code(as(B, `insert into dosage.messages (game_id, role_id, reply_to, body) values ('superhot', 'superhot', $1, 'ailleurs')`, [id]))).toBe('23503')
    await as(A, `delete from dosage.messages where id = $1`, [id])
    expect(await rows(null, `select body, reply_to from dosage.messages`)).toEqual([{ body: 'réponse', reply_to: null }])
  })

  it('un message masqué ne se lit plus et ne se corrige plus', async () => {
    const id = await say(A, 'insulte')
    expect(await code(as(B, `select dosage.hide_message($1)`, [id]))).toBe(DENIED)
    await as(MOD, `select dosage.hide_message($1)`, [id])
    expect(await rows(B, `select 1 from dosage.messages`)).toEqual([])
    expect(await code(as(B, `insert into dosage.reports (message_id) values ($1)`, [id]))).toBe(DENIED)
    expect(await count(A, `update dosage.messages set body = 'encore'`)).toBe(0)
    expect((await rows(MOD, `select 1 from dosage.messages`)).length).toBe(1)
    await as(MOD, `select dosage.hide_message($1, false)`, [id])
    expect((await rows(B, `select 1 from dosage.messages`)).length).toBe(1)
  })

  it('freine le spam, même en supprimant ses messages', async () => {
    for (let i = 0; i < 10; i++) await as(A, `delete from dosage.messages where id = $1`, [await say(A, `n${i}`)])
    expect(await code(say(A, 'de trop'))).toBe('P0001')
    await say(B, 'pas concerné')
    await db.exec(`update dosage_private.activity set at = at - interval '11 minutes'`)
    await say(A, 'plus tard')
    await db.exec(`insert into dosage_private.activity select '${A}', 'message', now() - interval '1 hour' from generate_series(1, 89)`)
    expect(await code(say(A, 'plus de 100 dans la journée'))).toBe('P0001')
  })
})

describe('signalements', () => {
  it('gardent le texte d’origine et ne sont lus que par la modération', async () => {
    const id = await say(A, 'méchant')
    await as(B, `insert into dosage.reports (message_id, reason) values ($1, 'insulte')`, [id])
    expect(await code(as(B, `insert into dosage.reports (message_id) values ($1)`, [id]))).toBe(TAKEN)
    await as(A, `update dosage.messages set body = 'gentil'`)
    for (const who of [A, B]) expect(await rows(who, `select 1 from dosage.reports`)).toEqual([])
    const [r] = await rows(MOD, `select id, copy, resolved_at from dosage.reports`)
    expect(r).toMatchObject({ copy: 'méchant', resolved_at: null })
    expect(await code(as(B, `select dosage.resolve_report($1)`, [r.id]))).toBe(DENIED)
    await as(MOD, `select dosage.resolve_report($1)`, [r.id])
    expect((await rows(MOD, `select resolved_at from dosage.reports`))[0].resolved_at).not.toBeNull()
  })

  it('visent aussi un argument, que la modération efface sans toucher au vote', async () => {
    await vote(A, [50, 0, 0])
    await as(A, `update dosage.ratings set why = 'méchant'`)
    await as(B, `insert into dosage.reports (rating_user, rating_game, rating_role) values ($1, 'osu', 'osu')`, [A])
    expect(await code(as(B, `select dosage.clear_argument($1, 'osu', 'osu')`, [A]))).toBe(DENIED)
    await as(MOD, `select dosage.clear_argument($1, 'osu', 'osu')`, [A])
    expect(await rows(B, `select why, micro from dosage.ratings`)).toEqual([{ why: '', micro: 50 }])
    expect((await rows(MOD, `select copy from dosage.reports`))[0].copy).toBe('méchant')
  })
})

describe('suppression du compte', () => {
  it('efface tout sur Dosage, sauf un jeu devenu commun, et garde la connexion', async () => {
    await propose(A, 'brouillon'); await propose(A, 'tetris')
    await vote(A, [30, 90, 0], 'tetris', 'tetris'); await vote(A, [30, 0, 0]); await vote(B, [30, 0, 0])
    await as(MOD, `select dosage.review_game('tetris', 'common')`)
    await as(B, `insert into dosage.messages (game_id, role_id, reply_to, body) values ('osu', 'osu', $1, 'réponse')`, [await say(A, 'adieu')])
    await as(A, `select dosage.delete_account()`)
    const left = async (q: string) => (await db.query<Row>(q)).rows
    expect(await left(`select 1 from dosage.profiles where user_id = '${A}'`)).toEqual([])
    expect(await left(`select body from dosage.messages`)).toEqual([{ body: 'réponse' }])
    expect(await left(`select user_id from dosage.ratings`)).toEqual([{ user_id: B }])
    expect(await left(`select id, author from dosage.games where id in ('brouillon', 'tetris')`)).toEqual([{ id: 'tetris', author: null }])
    expect((await left(`select 1 from auth.users where id = '${A}'`)).length).toBe(1)
    await as(A, `insert into dosage.profiles (handle) values ('Ana')`)
  })

  it('supprimer la connexion elle-même marche aussi', async () => {
    await propose(A, 'brouillon'); await vote(A, [30, 0, 0]); await say(A, 'adieu')
    await db.exec(`delete from auth.users where id = '${A}'`)
    expect((await db.query(`select 1 from dosage.ratings union all select 1 from dosage.messages union all select 1 from dosage.games where author is not null`)).rows).toEqual([])
  })
})

it('chaque table a ses règles, et aucune fonction n’est ouverte aux visiteurs', async () => {
  const q = async (s: string) => (await db.query<Row>(s)).rows
  expect(await q(`select relname from pg_class c join pg_namespace n on n.oid = relnamespace where nspname like 'dosage%' and relkind = 'r' and not relrowsecurity`)).toEqual([])
  expect(await q(`select proname from pg_proc p join pg_namespace n on n.oid = pronamespace where nspname = 'dosage' and has_function_privilege('anon', p.oid, 'execute')`)).toEqual([])
  expect(await q(`select proname from pg_proc p join pg_namespace n on n.oid = pronamespace where nspname like 'dosage%' and prosecdef and not coalesce(proconfig::text, '') like '%search_path=%'`)).toEqual([])
  // Même version majeure que le serveur.
  expect((await q(`select version() v`))[0].v).toMatch(/PostgreSQL 17/)
})
