import { useEffect, useRef } from 'react'

/** Affichée quand on essaie de modifier la moyenne sans avoir de classement à soi. */
export function Invite({ onStart, onClose }: { onStart: () => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current!.showModal() }, [])
  return (
    <dialog className="invite-box" ref={box} aria-labelledby="invite" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
      <div>
        <h2 id="invite">Fais ton propre classement et débats avec les autres</h2>
        <p>Ici, c’est la moyenne de tous. Elle ne se modifie pas à la main.</p>
        <p>Les comptes ouvrent bientôt. En attendant, ton classement se garde dans ce navigateur.</p>
        <div className="line">
          <button type="button" className="btn solid" autoFocus onClick={onStart}>Commencer mon classement</button>
          <button type="button" className="btn" onClick={() => box.current!.close()}>Plus tard</button>
        </div>
        <a href="#guide" onClick={() => box.current!.close()}>Comment ça marche</a>
      </div>
    </dialog>
  )
}
