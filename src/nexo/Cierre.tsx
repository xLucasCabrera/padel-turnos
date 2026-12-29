import logo from '../assets/logo-light.webp'
import canchas from '../assets/canchas-noche.webp'
import verdes from '../assets/canchas-verdes.webp'
import fotoPesas from '../assets/gimnasio-pesas.webp'
import fotoBar from '../assets/confiteria.webp'
import { ClubContact } from '../views/Club'

const LUGARES = [
  { hash: 'canchas', name: 'Canchas', foto: canchas }, { hash: 'gimnasio', name: 'Gimnasio', foto: fotoPesas }, { hash: 'confiteria', name: 'Confitería', foto: fotoBar },
]

/** El final de cada página: los otros dos lugares del club y cómo llegar. `en` es la página donde se está; en la portada no va. */
export function Cierre({ en }: { en?: string }) {
  return <>
    {en && <nav className="nx-otros" aria-label="También en Nexo 46">{LUGARES.filter((l) => l.hash !== en).map((l) => (
      <a key={l.hash} href={`#${l.hash}`}><img src={l.foto} alt="" loading="lazy" /><strong>{l.name}</strong></a>))}</nav>}
    <footer className="nx-fin"><div><img src={logo} alt="Nexo 46" width={340} height={149} loading="lazy" /><ClubContact text="Hola, tengo una consulta sobre Nexo 46." /></div></footer>
  </>
}

/** Las tres canchas de noche: las luces se prenden de a una cuando la escena llega (.is-on, ver escena.ts). */
export const Luces = () => <div className="ld-luces" data-centro><div><img src={verdes} alt="Las tres canchas de noche, con las luces prendidas" width={1400} height={788} loading="lazy" decoding="async" /><i /><i /><i /></div></div>

/** Un lugar por raya. En el panel el lima es lo ocupado; con `free` (lo que ve la gente), lo libre. */
export function Meter({ n, of, free }: { n: number; of: number; free?: boolean }) {
  return <i className={`nx-meter${free ? ' is-free' : ''}`} aria-hidden>{Array.from({ length: of }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</i>
}
