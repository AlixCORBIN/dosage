import { useState, type FormEvent } from 'react'
import { HANDLE } from './who'
import { comeBackTo, sendLink, signInWith } from './api'
import { Box } from './Box'

const plural = (n: number) => `${n} ${n > 1 ? 'jeux' : 'jeu'}`

/** Affichée quand on essaie de modifier la moyenne sans être connecté. */
export function Invite({ back, trouble, local, onClose }: { back: string; trouble: string; local: number; onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState('')
  const [error, setError] = useState(trouble)
  const [busy, setBusy] = useState(false)
  const attempt = async (go: () => Promise<{ error: { status?: number } | null }>, done?: () => void) => {
    setBusy(true)
    setError('')
    comeBackTo(back)
    const { error } = await go().catch(() => ({ error: {} as { status?: number } }))
    setBusy(false)
    if (error) return setError(error.status === 429 ? 'Trop de demandes. Attends une minute avant de recommencer.' : 'La connexion ne répond pas. Réessaie dans un instant.')
    done?.()
  }
  const link = (e: FormEvent) => { e.preventDefault(); void attempt(() => sendLink(email.trim()), () => setSent(email.trim())) }
  return (
    <Box title="Connecte-toi pour faire ton propre classement et débattre avec les autres" onClose={onClose}>
      {(close) => <>
        <p>Ici, c’est la moyenne de tous. Une fois connecté, ton classement compte dedans et te suit sur tous tes appareils.</p>
        {local > 0 && <p>Tu pourras y reprendre le classement gardé dans ce navigateur ({plural(local)}).</p>}
        {error && <p className="bad" role="alert">{error}</p>}
        {sent ? <p role="status">Lien envoyé à {sent}. Ouvre-le dans ce navigateur. Pense à regarder les indésirables.</p> : <>
          <div className="line wide">
            <button type="button" className="btn solid" autoFocus disabled={busy} onClick={() => void attempt(() => signInWith('discord'))}>Continuer avec Discord</button>
            <button type="button" className="btn solid" disabled={busy} onClick={() => void attempt(() => signInWith('google'))}>Continuer avec Google</button>
          </div>
          <form className="mail" onSubmit={link}>
            <label>Ou par e-mail<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <button type="submit" className="btn" disabled={busy}>Recevoir un lien</button>
          </form>
        </>}
        <div className="line">
          <button type="button" className="link" onClick={close}>{sent ? 'Fermer' : 'Plus tard'}</button>
          <a href="#guide" onClick={close}>Comment ça marche</a>
        </div>
      </>}
    </Box>
  )
}

/** Première connexion : un pseudo, et ce que les autres verront. */
export function Naming({ local, onCreate, onLeave, onClose }: { local: number; onCreate: (handle: string, hidden: boolean, adopt: boolean) => Promise<string | undefined>; onLeave: () => void; onClose: () => void }) {
  const [handle, setHandle] = useState('')
  const [open, setOpen] = useState(true)
  const [adopt, setAdopt] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!HANDLE.test(handle)) return setError('Entre 3 et 24 caractères : lettres, chiffres, tiret ou tiret bas.')
    setBusy(true)
    const no = await onCreate(handle, !open, adopt && local > 0)
    if (no) { setBusy(false); setError(no) }
  }
  return (
    <Box title="Choisis ton pseudo" onClose={onClose}>
      {() => (
        <form className="naming" onSubmit={(e) => void submit(e)}>
          <label>Pseudo<input value={handle} autoFocus maxLength={24} autoComplete="nickname" spellCheck={false} aria-describedby="handle-help" aria-invalid={!!error} onChange={(e) => { setHandle(e.target.value.trim()); setError('') }} /></label>
          <p id="handle-help" className={error ? 'bad' : 'soft'} role={error ? 'alert' : undefined}>{error || 'C’est le seul nom que les autres verront. Tu pourras le changer.'}</p>
          <label className="check"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} />Tout le monde peut lire mon classement et mes arguments</label>
          {local > 0 && <label className="check"><input type="checkbox" checked={adopt} onChange={(e) => setAdopt(e.target.checked)} />Reprendre le classement de ce navigateur ({plural(local)})</label>}
          <div className="line">
            <button type="submit" className="btn solid" disabled={busy}>Commencer mon classement</button>
            <button type="button" className="link" onClick={onLeave}>Me déconnecter</button>
          </div>
        </form>
      )}
    </Box>
  )
}
