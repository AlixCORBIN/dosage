import { useState, type FormEvent } from 'react'
import { HANDLE, type Status, type Who } from './who'
import { Box } from './Box'
import { pageOf } from './Voices'

type Props = {
  status: Status
  who: Who | null
  /** Jeux gardés dans ce navigateur, hors du compte. */
  local: number
  onSignIn: () => void
  onUpdate: (patch: { handle?: string; hidden?: boolean }) => Promise<string | undefined>
  onAdopt: () => void
  onLeave: () => void
  onErase: () => Promise<string | undefined>
}

/** Le compte, en bas de la page Profil. */
export function Account({ status, who, local, onSignIn, onUpdate, onAdopt, onLeave, onErase }: Props) {
  const [handle, setHandle] = useState<string | null>(null)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)
  if (status === 'wait') return <div className="page"><section><h2>Ton compte</h2><p className="soft">Connexion en cours…</p></section></div>
  if (!who)
    return (
      <div className="page"><section>
        <h2>Ton compte</h2>
        <p>{status === 'new' ? 'Il ne te manque qu’un pseudo.' : 'Connecte-toi pour que ton classement compte dans la moyenne et te suive partout.'}</p>
        <button type="button" className="btn solid" onClick={onSignIn}>{status === 'new' ? 'Choisir mon pseudo' : 'Me connecter'}</button>
      </section></div>
    )
  const share = async () => {
    const link = `${location.origin}${location.pathname}${pageOf(who.handle)}`
    try { await navigator.clipboard.writeText(link); setNote({ text: 'Lien copié', bad: false }) } catch { setNote({ text: link, bad: false }) }
  }
  const save = async (patch: { handle?: string; hidden?: boolean }, text: string) => {
    setBusy(true)
    const no = await onUpdate(patch)
    setBusy(false)
    setNote({ text: no ?? text, bad: !!no })
    if (!no && patch.handle) setHandle(null)
  }
  const rename = (e: FormEvent) => {
    e.preventDefault()
    if (handle === null || handle === who.handle) return
    if (!HANDLE.test(handle)) return setNote({ text: 'Entre 3 et 24 caractères : lettres, chiffres, tiret ou tiret bas.', bad: true })
    void save({ handle }, 'Pseudo changé')
  }
  return (
    <div className="page">
      <section className="account">
        <h2>Ton compte</h2>
        <form className="mail" onSubmit={rename}>
          <label>Pseudo<input value={handle ?? who.handle} maxLength={24} autoComplete="nickname" spellCheck={false} onChange={(e) => { setHandle(e.target.value.trim()); setNote(null) }} /></label>
          <button type="submit" className="btn" disabled={busy || handle === null || handle === who.handle}>Changer</button>
        </form>
        <label className="check"><input type="checkbox" checked={!who.hidden} disabled={busy} onChange={(e) => void save({ hidden: !e.target.checked }, e.target.checked ? 'Ton classement est visible par tous' : 'Ton classement est caché')} />Tout le monde peut lire mon classement et mes arguments</label>
        <p className="soft">Même caché, ton classement compte dans la moyenne.</p>
        {!who.hidden && <div className="line"><button type="button" className="btn" onClick={() => void share()}>Copier le lien de ma page</button><a href={pageOf(who.handle)}>Voir ma page</a></div>}
        <p role="status" className={note?.bad ? 'bad' : undefined}>{note?.text}</p>
        {local > 0 && <button type="button" className="btn" onClick={onAdopt}>Reprendre le classement de ce navigateur ({local})</button>}
        <div className="line">
          <button type="button" className="btn" onClick={onLeave}>Me déconnecter</button>
          <button type="button" className="link" onClick={() => { setFailed(''); setAsking(true) }}>Supprimer mon compte</button>
        </div>
      </section>
      {asking && (
        <Box title="Supprimer ton compte Dosage ?" onClose={() => setAsking(false)}>
          {(close) => <>
            <p>Ton classement, tes arguments et tes jeux proposés seront effacés pour de bon. Les jeux déjà acceptés dans la liste commune restent, sans ton nom.</p>
            <p>Ta connexion sert aussi à alixcorbin.com : elle n’est pas supprimée.</p>
            {failed && <p className="bad" role="alert">{failed}</p>}
            <div className="line">
              <button type="button" className="btn solid" disabled={busy} onClick={async () => { setBusy(true); const no = await onErase(); setBusy(false); if (no) setFailed(no) }}>Supprimer pour de bon</button>
              <button type="button" className="btn" autoFocus onClick={close}>Garder mon compte</button>
            </div>
          </>}
        </Box>
      )}
    </div>
  )
}
