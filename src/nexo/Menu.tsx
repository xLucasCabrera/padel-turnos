import { CalendarDays, ChevronRight, Coffee, Dumbbell, Globe, House, LayoutDashboard, Menu as Rayas, X } from 'lucide-react'
import { useEffect, useRef, useState, type TouchEvent } from 'react'
import type { View } from '../App'
import logo from '../assets/logo-dark.webp'
import { CLUB, clubIg, clubWa } from '../club'
import type { Icono } from './Boton'
import { Instagram, Pala, WhatsApp } from './Iconos'
import './menu.css'

type Fila = [string, View]
/** Un lugar: con `filas` es un grupo de páginas; sin ellas, el nombre mismo es el link. */
type Lugar = { name: string; icono: Icono; a?: View; filas?: Fila[] }
const WEB: Lugar[] = [
  { name: 'Pádel', icono: Pala, filas: [['Canchas', 'home'], ['Reservar un turno', 'book'], ['Clases con profe', 'clases'], ['Pagar mi turno', 'pay']] },
  { name: 'Gimnasio', icono: Dumbbell, a: 'gimnasio' },
  { name: 'Confitería', icono: Coffee, a: 'confiteria' },
]
const PANEL: Lugar[] = [
  { name: 'Hoy', icono: CalendarDays, a: 'panel' },
  { name: 'Canchas', icono: Pala, a: 'admin' },
  { name: 'Gimnasio', icono: Dumbbell, a: 'adminGym' },
  { name: 'Confitería', icono: Coffee, a: 'adminBar' },
]

/** El menú lateral del celular. En la portada no va (Lucas, 29/12): ahí los accesos ya están en la página. En el Panel lleva
 *  de un panel a otro. Es un <dialog>: el foco queda adentro y se cierra con Escape, tocando afuera o deslizándolo. */
export function Menu({ view, go, panel, onPanel }: { view: View; go: (v: View) => void; panel: boolean; onPanel: () => void }) {
  const d = useRef<HTMLDialogElement>(null), [on, setOn] = useState(false), x0 = useRef<[number, number] | null>(null)
  const cerrar = () => d.current?.close()
  useEffect(() => { cerrar() }, [view])
  useEffect(() => {
    if (!on) return
    const m = matchMedia('(min-width: 900px)'), z = () => { if (m.matches) cerrar() }
    document.documentElement.classList.add('menu-on'); m.addEventListener('change', z)
    return () => { document.documentElement.classList.remove('menu-on'); m.removeEventListener('change', z) }
  }, [on])
  const ir = (v: View) => ({ type: 'button' as const, 'aria-current': v === view ? 'page' as const : undefined, onClick: () => { cerrar(); if (v !== view) go(v) } })
  const fin = (e: TouchEvent) => { const t = e.changedTouches[0], a = x0.current; x0.current = null; if (a && t.clientX - a[0] > 60 && Math.abs(t.clientY - a[1]) < 50) cerrar() }
  return <>
    <button type="button" className="mob-menu" aria-label="Abrir el menú" aria-haspopup="dialog" aria-expanded={on} onClick={() => { d.current?.showModal(); setOn(true) }}><Rayas size={26} aria-hidden /></button>
    <dialog ref={d} className="menu" aria-label="Menú" onClose={() => setOn(false)} onClick={(e) => { if (e.target === d.current) cerrar() }}
      onTouchStart={(e) => { x0.current = [e.touches[0].clientX, e.touches[0].clientY] }} onTouchEnd={fin}>
      <div className="menu-in">
        <header><img src={logo} alt="" width={100} height={44} /><button type="button" aria-label="Cerrar el menú" onClick={cerrar}><X size={26} aria-hidden /></button></header>
        <nav aria-label={panel ? 'Paneles' : 'Lugares'}>
          {(panel ? PANEL : WEB).map(({ name, icono: I, a, filas }) => a
            ? <button key={name} className="menu-lugar" {...ir(a)}><i aria-hidden><I size={22} /></i><span>{name}</span><ChevronRight size={20} aria-hidden /></button>
            : <section key={name} aria-label={name}><p className="menu-lugar"><i aria-hidden><I size={22} /></i><span>{name}</span></p>
              <ul>{filas!.map(([n, v]) => <li key={v}><button {...ir(v)}>{n}<ChevronRight size={18} aria-hidden /></button></li>)}</ul></section>)}
        </nav>
        <footer>
          {panel
            ? <button {...ir('inicio')}><Globe size={20} aria-hidden /> Ver la web</button>
            : <><button {...ir('inicio')}><House size={20} aria-hidden /> Inicio</button><button {...ir('panel')} onPointerDown={onPanel}><LayoutDashboard size={20} aria-hidden /> Panel</button>
              <div><p>{CLUB.address}<br />{CLUB.hours}</p>
                <a href={clubWa('Hola, tengo una consulta sobre Nexo 46.')} target="_blank" rel="noreferrer" aria-label="WhatsApp"><WhatsApp size={22} /></a>
                <a href={clubIg} target="_blank" rel="noreferrer" aria-label="Instagram"><Instagram size={22} /></a></div></>}
        </footer>
      </div>
    </dialog>
  </>
}
