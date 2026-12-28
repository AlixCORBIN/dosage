import { useEffect, useRef, type ReactNode } from 'react'

/** Fenêtre au-dessus de la page. `children` reçoit de quoi la fermer. */
export function Box({ title, onClose, children }: { title: string; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current!.showModal() }, [])
  // Un texte sélectionné à la souris peut finir dehors : seul un clic commencé dehors ferme.
  const outside = useRef(false)
  return (
    <dialog className="invite-box" ref={box} aria-labelledby="box-title" onClose={onClose} onPointerDown={(e) => { outside.current = e.target === e.currentTarget }} onClick={(e) => { if (outside.current && e.target === e.currentTarget) e.currentTarget.close() }}>
      <div>
        <h2 id="box-title">{title}</h2>
        {children(() => box.current!.close())}
      </div>
    </dialog>
  )
}
