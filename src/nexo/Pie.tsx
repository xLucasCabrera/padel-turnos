import logo from '../assets/logo-dark.webp'
import { Clock, MapPin } from 'lucide-react'
import type { MouseEvent } from 'react'
import type { View } from '../App'
import { CLUB, clubIg, clubWa } from '../club'
import { daysText, useGym } from './gym'
import { useNow } from './persist'
import { Instagram, WhatsApp } from './Iconos'
import './pie.css'

type L = [string, View]
const COLUMNAS: [string, L[]][] = [
  ['Pádel', [['Reservar un turno', 'book'], ['Clases con profe', 'clases'], ['Pagar mi turno', 'pay']]],
  ['El club', [['Gimnasio', 'gimnasio'], ['Confitería', 'confiteria'], ['Panel del club', 'panel']]],
]

/** El pie de todas las páginas públicas (lo pone App.tsx). */
export function Pie({ go }: { go: (v: View) => void }) {
  const dias = useGym().settings.days
  const now = useNow(), [a, z] = CLUB.open, h = now.getHours(), si = h >= a && h < z
  const link = (v: View) => ({ href: `#${v}`, onClick: (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(v) } })
  return (
    <footer className="pie">
      <div className="pie-in">
        <div className="pie-marca">
          <a {...link('inicio')} aria-label="Nexo 46, ir al inicio"><img src={logo} alt="" width={100} height={44} loading="lazy" /></a>
          <p>Pádel, gimnasio y confitería en un mismo lugar.</p>
        </div>
        {COLUMNAS.map(([t, ls]) => <nav key={t} aria-label={t}><h2>{t}</h2><ul>{ls.map(([n, v]) => <li key={v}><a {...link(v)}>{n}</a></li>)}</ul></nav>)}
        <div className="pie-club">
          <h2>Visitanos</h2>
          <address>
            <a href={CLUB.mapUrl} target="_blank" rel="noreferrer"><MapPin size={20} aria-hidden />{CLUB.address}</a>
            <a href={clubWa('Hola, tengo una consulta sobre Nexo 46.')} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${CLUB.whatsapp}`}><WhatsApp size={20} />{CLUB.whatsapp}</a>
            <a href={clubIg} target="_blank" rel="noreferrer" aria-label={`Instagram ${CLUB.instagram}`}><Instagram size={20} />@{CLUB.instagram}</a>
          </address>
          <p><Clock size={20} aria-hidden /><span>{CLUB.hours} <b className={si ? 'is-si' : ''}>{si ? 'Abierto ahora' : 'Cerrado ahora'}</b>{dias.length < 7 && <><br />Gimnasio: {daysText(dias)}</>}</span></p>
        </div>
      </div>
      <div className="pie-fin"><p>© {now.getFullYear()} {CLUB.name}</p>{CLUB.example && <p>Precios, dirección y contacto de ejemplo.</p>}</div>
    </footer>
  )
}
