import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'

/** Adresse et clé publiques : c'est la base qui décide de ce que chacun peut lire et écrire. */
const URL_API = import.meta.env.VITE_API_URL ?? 'https://api.alixcorbin.com'
const KEY = import.meta.env.VITE_API_KEY ?? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qa2JoZ213eWxsZXRtZG1zbXlsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4NzQ2MzYsImV4cCI6MjA5MjQ1MDYzNn0.Vp6CfEi3dtUL1Z1h8kYkrCAXBMlBuSogocffaKE_9tw'
const SESSION = 'dosage.session'
const BACK = 'dosage.retour'

/* Retour de Discord, de Google ou de l'e-mail : à lire avant que quoi que ce soit ne touche à l'adresse. */
const query = new URLSearchParams(location.search)
const fragment = new URLSearchParams(location.hash.slice(1))
const failed = query.get('error') ?? fragment.get('error')
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
/** Une connexion est en cours, ou ce navigateur en garde une. */
export const EXPECTED = query.has('code') || !!read(SESSION)
/** Ce qui a empêché la connexion demandée d'aboutir. */
export const FAILED = failed ? (failed === 'access_denied' && !(query.get('error_code') ?? fragment.get('error_code')) ? 'Connexion annulée.' : 'Ce lien ne marche plus. Demande-en un autre.') : ''
export const RETURNING = query.has('code')
if (RETURNING || failed) {
  const back = read(BACK)
  try { localStorage.removeItem(BACK) } catch { /* Rien à nettoyer. */ }
  if (failed) query.forEach((_, k) => k.startsWith('error') && query.delete(k))
  const kept = RETURNING ? location.search : ''
  history.replaceState(null, '', `${location.pathname}${kept}${/^#mien/.test(back ?? '') ? back : ''}`)
}

export const auth = new AuthClient({
  url: `${URL_API}/auth/v1`,
  headers: { apikey: KEY },
  storageKey: SESSION,
  flowType: 'pkce',
  detectSessionInUrl: true,
  persistSession: true,
  autoRefreshToken: true,
})

export type Db = Pick<PostgrestClient<any, any, any>, 'from' | 'rpc'>
export const db: Db = new PostgrestClient(`${URL_API}/rest/v1`, {
  schema: 'dosage',
  headers: { apikey: KEY },
  fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
    const token = (await auth.getSession()).data.session?.access_token
    const headers = new Headers(init?.headers)
    if (token) headers.set('Authorization', `Bearer ${token}`)
    return fetch(input, { ...init, headers })
  },
}) as unknown as Db

/** Où revenir après la connexion : le classement perso, sur le jeu qu'on regardait. */
export const comeBackTo = (hash: string) => { try { localStorage.setItem(BACK, hash) } catch { /* On reviendra à l'accueil. */ } }
const redirectTo = () => `${location.origin}${location.pathname}`
export const signInWith = (provider: 'discord' | 'google') => auth.signInWithOAuth({ provider, options: { redirectTo: redirectTo() } })
export const sendLink = (email: string) => auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } })
