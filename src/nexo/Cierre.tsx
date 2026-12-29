import logo from '../assets/logo-light.webp'
import canchas from '../assets/puerta-canchas.webp'
import verdes from '../assets/canchas-verdes.webp'
import fotoPesas from '../assets/puerta-gym.webp'
import fotoBar from '../assets/puerta-bar.webp'
import { ArrowRight } from 'lucide-react'
import { CLUB } from '../club'
import { ClubContact } from '../views/Club'
import { useNow } from './persist'

const LUGARES = [
  { hash: 'canchas', name: 'Canchas', foto: canchas }, { hash: 'gimnasio', name: 'Gimnasio', foto: fotoPesas }, { hash: 'confiteria', name: 'Confitería', foto: fotoBar },
]

/** Si a esta hora hay alguien en el club. Las horas salen de club.ts. */
export function Abierto({ now }: { now: Date }) {
  const [a, z] = CLUB.open, h = now.getHours(), si = h >= a && h < z
  return <p className={`nx-abierto${si ? ' is-si' : ''}`}><b>{si ? 'Abierto ahora' : 'Cerrado ahora'}</b><span>{si ? `Cerramos a las ${z}` : `Abrimos ${h < a ? '' : 'mañana '}a las ${a}`}</span></p>
}

/** El final de cada página: los otros dos lugares del club y cómo llegar. `en` es la página donde se está; en la portada no va. */
export function Cierre({ en }: { en?: string }) {
  const now = useNow()
  return <>
    {en && <nav className="nx-otros" aria-label="También en Nexo 46">{LUGARES.filter((l) => l.hash !== en).map((l) => (
      <a key={l.hash} href={`#${l.hash}`}><img src={l.foto} alt="" loading="lazy" /><strong>{l.name}<ArrowRight size={24} aria-hidden /></strong></a>))}</nav>}
    <footer className="nx-fin"><div><img src={logo} alt="Nexo 46" width={340} height={149} loading="lazy" /><section><Abierto now={now} /><ClubContact text="Hola, tengo una consulta sobre Nexo 46." /></section></div></footer>
  </>
}

/** Las tres canchas de noche: las luces se prenden de a una cuando la escena llega (.is-on, ver escena.ts). */
export const Luces = () => <div className="ld-luces" data-centro><div><img src={verdes} alt="Las tres canchas de noche, con las luces prendidas" width={1400} height={788} loading="lazy" decoding="async" /><i /><i /><i /></div></div>

/** Un lugar por raya. En el panel el lima es lo ocupado; con `free` (lo que ve la gente), lo libre. */
export function Meter({ n, of, free }: { n: number; of: number; free?: boolean }) {
  return <i className={`nx-meter${free ? ' is-free' : ''}`} aria-hidden>{Array.from({ length: of }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</i>
}
