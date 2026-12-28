import type { PGlite } from '@electric-sql/pglite'

/**
 * Imite l'API de Supabase devant une base de test : seulement les requêtes que le site envoie.
 * Les règles d'accès, elles, sont les vraies : chaque requête passe avec le rôle et l'identité de la personne.
 */
const name = (s: string) => { if (!/^[a-z_]+$/.test(s)) throw new Error(`colonne ${s}`); return `"${s}"` }

export const restOver = (db: PGlite, whoIs: (token: string) => string | null) => async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const req = new Request(input, init)
  const url = new URL(req.url)
  const table = url.pathname.split('/rest/v1/')[1]
  const who = whoIs(req.headers.get('authorization')?.replace('Bearer ', '') ?? '')
  const args: unknown[] = []
  const arg = (v: unknown) => `$${args.push(v)}`
  const where = [...url.searchParams].filter(([k]) => !['select', 'order', 'on_conflict', 'columns', 'limit'].includes(k)).map(([k, v]) => {
    if (v.startsWith('eq.')) return `${name(k)}::text = ${arg(v.slice(3))}`
    if (v === 'is.null') return `${name(k)} is null`
    if (v.startsWith('in.(')) return `${name(k)}::text = any(${arg(v.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/g, '')))}::text[])`
    throw new Error(`filtre ${v}`)
  })
  const filter = where.length ? ` where ${where.join(' and ')}` : ''
  const select = (url.searchParams.get('select') ?? '').split(',').filter(Boolean).map((c) => name(c.trim())).join(', ')
  const back = select ? ` returning ${select}` : ''
  const prefer = req.headers.get('prefer') ?? ''
  let q = ''
  if (table.startsWith('rpc/')) {
    const given = Object.entries(JSON.parse((await req.text()) || '{}') as Record<string, unknown>)
    q = `select dosage.${name(table.slice(4))}(${given.map(([k, v]) => `${name(k)} => ${arg(v)}`)})`
  }
  else if (req.method === 'GET') {
    const order = url.searchParams.get('order')?.split(',').map((o) => `${name(o.split('.')[0])}${o.includes('.desc') ? ' desc' : ''}`).join(', ')
    q = `select ${select} from dosage.${name(table)}${filter}${order ? ` order by ${order}` : ''}${url.searchParams.has('limit') ? ` limit ${Number(url.searchParams.get('limit'))}` : ''}`
  } else if (req.method === 'POST') {
    const body = await req.json()
    const list: Record<string, unknown>[] = Array.isArray(body) ? body : [body]
    const cols = Object.keys(list[0])
    const conflict = url.searchParams.get('on_conflict')?.split(',').map(name).join(', ')
    q = `insert into dosage.${name(table)} (${cols.map(name)}) values ${list.map((r) => `(${cols.map((c) => arg(r[c]))})`)}`
    if (prefer.includes('ignore-duplicates')) q += ` on conflict (${conflict}) do nothing`
    if (prefer.includes('merge-duplicates')) q += ` on conflict (${conflict}) do update set ${cols.map((c) => `${name(c)} = excluded.${name(c)}`)}`
    q += back
  } else if (req.method === 'PATCH') q = `update dosage.${name(table)} set ${Object.entries(await req.json()).map(([k, v]) => `${name(k)} = ${arg(v)}`)}${filter}${back}`
  else if (req.method === 'DELETE') q = `delete from dosage.${name(table)}${filter}${back}`
  try {
    const rows = await db.transaction(async (t) => {
      await t.query(`select set_config('request.jwt.claims', $1, true)`, [who ? JSON.stringify({ sub: who }) : ''])
      await t.exec(`set local role ${who ? 'authenticated' : 'anon'}`)
      return (await t.query(q, args)).rows
    })
    return Response.json(rows, { status: req.method === 'POST' ? 201 : 200 })
  } catch (e) {
    const { code, message, hint } = e as { code: string; message: string; hint?: string }
    return Response.json({ code, message, hint: hint ?? null, details: null }, { status: code === '42501' ? (who ? 403 : 401) : /^23/.test(code) ? 409 : 400 })
  }
}
