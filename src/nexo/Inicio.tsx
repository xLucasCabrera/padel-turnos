import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { ArrowRight, ChevronRight } from 'lucide-react'
import remate from '../assets/foto-remate.webp'
import amigos from '../assets/pagar-amigos.webp'
import pesas from '../assets/gimnasio-pesas.webp'
import cafe from '../assets/confiteria.webp'
import noche from '../assets/panel-semana.webp'
import { CLASSES, classPrice, money, share, useStore } from '../store'
import type { View } from '../App'
import { ClubContact } from '../views/Club'
import { freeBoard, myTurn } from '../views/Home'
import { useGym } from './gym'
import { useBar } from './bar'
import { useNow } from './persist'
import { useNexo } from './linea'

/** Punto por donde pasa la línea lima (ver linea.ts), en % de la caja que lo contiene. */
const Paso = ({ x, y }: { x: number; y: number }) => <i data-paso aria-hidden style={{ left: `${x}%`, top: `${y}%` }} />
/** Lo que se enciende cuando llega la pelota: el aro del disco, el café. `w` es el ancho, en % de la foto. */
const Golpe = ({ de, x, y, w }: { de: string; x: number; y: number; w: number }) => <i data-golpe className={`ld-golpe is-${de}`} aria-hidden style={{ left: `${x}%`, top: `${y}%`, width: `${w}%` }} />

const Ir = ({ line, children, ...a }: { line?: boolean; children: ReactNode; href: string; onClick: (e: MouseEvent) => void }) =>
  <a className={`nx-cta${line ? ' is-line' : ''}`} {...a}><span>{children}</span><ArrowRight size={22} aria-hidden /></a>

/* ───────── LANDING ─────────
 * Cada bloque hace una sola cosa (Lucas, 29/12): portada = ganas de venir; pádel = verte jugando; gimnasio = entrenar
 * sin amontonarse; confitería = quedarse un rato más; cierre = saber dónde y cuándo. Lo demás vive en la página de cada lugar. */
export default function Inicio({ go }: { go: (v: View, ref?: string) => void }) {
  const store = useStore(), g = useGym(), bar = useBar(), now = useNow()
  const root = useRef<HTMLDivElement>(null)
  useNexo(root)
  const mine = myTurn(store)
  const free = freeBoard(store.bookings, store.singles).filter((s) => s.courtId)
  const wd = now.getDay(), soon = [...free].sort((a, b) => ((a.wd - wd + 6) % 7) - ((b.wd - wd + 6) % 7)).slice(0, 3)
  const carta = ['cafe', 'tost', 'cerv'].map((id) => bar.products.find((p) => p.id === id && p.on)).filter((p) => !!p)
  const menu = carta.length === 3 ? carta : bar.products.filter((p) => p.on).slice(0, 3)

  useLayoutEffect(() => { const id = requestAnimationFrame(() => root.current?.classList.add('is-in')); return () => cancelAnimationFrame(id) }, [])

  const link = (v: View, ref?: string) => ({
    href: `#${ref ? `${v}-${ref}` : v === 'home' ? 'canchas' : v}`,
    onClick: (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(v, ref) },
  })

  return (
    <div ref={root} className="nx ld">
      <svg className="ld-linea" aria-hidden><path /><path className="ld-estela" /><g><g className="ld-pelota"><circle r="9" /><path d="M-8 -4C-2 -3 -2 3 -8 4M8 -4C2 -3 2 3 8 4" /></g></g></svg>

      <section className="ld-hero">
        <div className="ld-foto"><img src={remate} alt="" width={780} height={978} {...{ fetchpriority: 'high' }} decoding="async" /><Golpe de="saque" x={43.9} y={9.5} w={9} /><Paso x={43.9} y={9.5} /><Paso x={62} y={26} /></div>
        <div className="ld-t">
          <h1><span>Nos</span> <span>vemos</span> <span className="ld-en">en <b>Nexo 46</b></span></h1>
          <p>Pádel, gimnasio y confitería.</p>
          {mine && <a className={`r22-mine ${mine.late ? 'is-late' : ''}`} {...link('pay', mine.code)}><span><b>{mine.group}</b> · {mine.when} · <em>{mine.st}</em></span><ChevronRight size={18} aria-hidden /></a>}
          <div className="ld-dos"><Ir {...link('home')}><b>Canchas</b><small>Quiero jugar</small></Ir><Ir {...link('gimnasio')} line><b>Gym</b><small>Quiero entrenar</small></Ir></div>
        </div>
        <Paso x={97.6} y={64} />
      </section>

      <section className="ld-padel">
        <div className="ld-foto"><img src={amigos} alt="Cuatro amigos se ríen y juntan las palas en la cancha" width={640} height={464} loading="lazy" decoding="async" /></div>
        <div className="ld-t">
          <h2>Armá el partido.</h2>
          <p>Reservá tu turno fijo, por ejemplo lunes, miércoles y viernes a las 20. O sacá un turno único en el horario que esté libre.</p>
          <p className="ld-dato">Una hora y media de cancha, {money(share(store.settings))} cada uno.</p>
          {soon.length > 0 && <div className="ld-libres"><h3>Libres para tu grupo, todas las semanas</h3><ul>{soon.map((s) => (
            <li key={s.wd}><a {...link('book', `${s.courtId}-${s.wd}-${s.time.replace(':', '')}`)}><span>{s.day.charAt(0) + s.day.slice(1).toLowerCase()}</span><b>{s.time}</b></a></li>))}</ul></div>}
          <Ir {...link('home')}>Ver las canchas</Ir>
          {CLASSES.length > 0 && <a className="ld-mas" {...link('clases')}><span><b>¿Nunca jugaste?</b> Clases con profe, {money(classPrice(store.settings))}</span><ChevronRight size={20} aria-hidden /></a>}
        </div>
      </section>

      <section className="ld-gym">
        <Paso x={97.6} y={-5.5} /><span className="ld-cel"><Paso x={2.3} y={2} /><Paso x={2.3} y={38} /></span><span className="ld-compu"><Paso x={51} y={-1} /><Paso x={51} y={36} /></span>
        <div className="ld-foto"><img src={pesas} alt="Un hombre levanta una barra con discos" width={1280} height={960} loading="lazy" decoding="async" /><Golpe de="disco" x={71.95} y={70.7} w={19} /><Paso x={71.95} y={70.7} /></div>
        <div className="ld-t">
          <h2>Entrená sin hacer fila.</h2>
          <p>Turnos de dos horas para {g.settings.capacity} personas, no más.</p>
          <Ir {...link('gimnasio')}>Sacar turno</Ir>
        </div>
        <span className="ld-cel"><Paso x={97.6} y={70} /></span>
      </section>

      <section className="ld-bar">
        <Paso x={97.6} y={3} />
        <div className="ld-foto"><div><img src={cafe} alt="Un café y una medialuna sobre la barra" width={1280} height={960} loading="lazy" decoding="async" /><Golpe de="cafe" x={63.6} y={52.6} w={15} /><Paso x={64} y={57} /></div></div>
        <div className="ld-t">
          <h2>El tercer tiempo.</h2>
          <p>Después de jugar o entrenar, quedate a tomar algo.</p>
          <ul>{menu.map((p) => <li key={p.id}><span>{p.name}</span><b>{money(p.price)}</b></li>)}</ul>
          <a className="ld-mas" {...link('confiteria')}><b>Ver la carta</b><ChevronRight size={20} aria-hidden /></a>
        </div>
      </section>

      <section className="ld-fin">
        <Paso x={2.3} y={73} />
        <img src={noche} alt="" width={820} height={461} loading="lazy" decoding="async" />
        <div className="ld-t">
          <h2>Estamos acá.</h2>
          <ClubContact text="Hola, tengo una consulta sobre Nexo 46." />
        </div>
      </section>
    </div>
  )
}
