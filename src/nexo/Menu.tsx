import { ChevronRight, LayoutDashboard, Menu as Rayas, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { View } from '../App'
import { CLUB, clubIg, clubWa } from '../club'
import { Instagram, WhatsApp } from './Iconos'
import './menu.css'

const PAGINAS: [string, View][] = [['Inicio', 'inicio'], ['Canchas', 'home'], ['Reservar', 'book'], ['Clases', 'clases'], ['Pagar mi turno', 'pay'], ['Gimnasio', 'gimnasio'], ['Confitería', 'confiteria']]

/** El menú del celular. Es un <dialog>: el foco queda adentro y se cierra con Escape o con el atrás del teléfono. */
export function Menu({ view, go, onPanel }: { view: View; go: (v: View) => void; onPanel: () => void }) {
  const d = useRef<HTMLDialogElement>(null), [on, setOn] = useState(false)
  const cerrar = () => d.current?.close()
  useEffect(() => { cerrar() }, [view])
  useEffect(() => {
    if (!on) return
    const m = matchMedia('(min-width: 900px)'), z = () => { if (m.matches) cerrar() }
    document.documentElement.classList.add('menu-on'); m.addEventListener('change', z)
    return () => { document.documentElement.classList.remove('menu-on'); m.removeEventListener('change', z) }
  }, [on])
  const ir = (v: View) => { cerrar(); go(v) }
  return <>
    <button type="button" className="mob-menu" aria-label="Abrir el menú" aria-haspopup="dialog" aria-expanded={on} onClick={() => { d.current?.showModal(); setOn(true) }}><Rayas size={26} aria-hidden /></button>
    <dialog ref={d} className="menu" aria-label="Menú" onClose={() => setOn(false)}>
      <button type="button" className="menu-x" aria-label="Cerrar el menú" onClick={cerrar}><X size={26} aria-hidden /></button>
      <nav aria-label="Páginas"><ul>{PAGINAS.map(([n, v]) => <li key={v}><button type="button" aria-current={v === view ? 'page' : undefined} onClick={() => ir(v)}>{n}<ChevronRight size={22} aria-hidden /></button></li>)}</ul></nav>
      <div className="menu-pie">
        <button type="button" onPointerDown={onPanel} onClick={() => ir('panel')}><LayoutDashboard size={20} aria-hidden /> Panel del club</button>
        <a href={clubWa('Hola, tengo una consulta sobre Nexo 46.')} target="_blank" rel="noreferrer" aria-label="WhatsApp"><WhatsApp size={22} /></a>
        <a href={clubIg} target="_blank" rel="noreferrer" aria-label="Instagram"><Instagram size={22} /></a>
        <p>{CLUB.address}. {CLUB.hours}.</p>
      </div>
    </dialog>
  </>
}
