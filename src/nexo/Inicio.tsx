import { useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { ArrowRight, ChevronRight } from 'lucide-react'
import noche from '../assets/noche.webp'
import jugadora from '../assets/capa-jugadora.webp'
import pala from '../assets/pala.webp'
import pelota from '../assets/pelota.webp'
import pesas from '../assets/capa-pesas.webp'
import gotas from '../assets/gotas.webp'
import tiza from '../assets/tiza.webp'
import sala from '../assets/sala.webp'
import amigos from '../assets/amigos.webp'
import cafe from '../assets/capa-cafe.webp'
import vapor from '../assets/capa-vapor.webp'
import { CLASSES, classPrice, money, share, useStore } from '../store'
import type { View } from '../App'
import { ClubContact } from '../views/Club'
import { freeBoard, myTurn } from '../views/Home'
import { SLOTS, slotEnd, useGym } from './gym'
import { useBar } from './bar'
import { useNow } from './persist'
import { useNexo } from './linea'
import { Abierto, Luces } from './Cierre'
import { useEscenas } from './escena'
import './inicio.css'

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
  useEscenas(root)
  useNexo(root)
  const mine = myTurn(store)
  const free = freeBoard(store.bookings, store.singles).filter((s) => s.courtId)
  const wd = now.getDay(), soon = [...free].sort((a, b) => ((a.wd - wd + 6) % 7) - ((b.wd - wd + 6) % 7)).slice(0, 3)
  const carta = ['cafe', 'tost', 'cerv'].map((id) => bar.products.find((p) => p.id === id && p.on)).filter((p) => !!p)
  const menu = carta.length === 3 ? carta : bar.products.filter((p) => p.on).slice(0, 3)

  useLayoutEffect(() => { const id = requestAnimationFrame(() => root.current?.classList.add('is-in')); return () => cancelAnimationFrame(id) }, [])

  // Las fotos de más abajo se bajan apenas se terminó de abrir: ninguna escena espera su foto cuando llega la pelota
  useEffect(() => {
    const ya = () => root.current?.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; i.decode?.().catch(() => {}) })
    const id = window.setTimeout(ya, 700)
    return () => clearTimeout(id)
  }, [])

  const link = (v: View, ref?: string) => ({
    href: `#${ref ? `${v}-${ref}` : v === 'home' ? 'canchas' : v}`,
    onClick: (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(v, ref) },
  })

  return (
    <div ref={root} className="nx ld">
      <div className="ld-linea" aria-hidden><div><svg><path /></svg></div></div>
      <div className="ld-bola" aria-hidden><i><img src={pelota} alt="" width={384} height={24} /></i></div>

      <section className="ld-hero" data-escena>
        <div className="ld-noche" data-capa aria-hidden><img src={noche} alt="" width={900} height={1210} /></div>
        <h1><span className="ld-atras" data-capa><span>Nos</span> <span>vemos</span></span> <span className="ld-en">en <b>Nexo 46</b></span></h1>
        <div className="ld-jug" data-capa><img src={jugadora} alt="" width={692} height={900} {...{ fetchpriority: 'high' }} /><img className="ld-gotas" src={gotas} alt="" width={900} height={900} /><Golpe de="saque" x={39.5} y={5} w={9} /><Paso x={39.5} y={5} /></div>
        <div className="ld-t">
          <p>Pádel, gimnasio y confitería.</p>
          {mine && <a className={`r22-mine ${mine.late ? 'is-late' : ''}`} {...link('pay', mine.code)}><span><b>{mine.group}</b> · {mine.when} · <em>{mine.st}</em></span><ChevronRight size={18} aria-hidden /></a>}
          <div className="ld-dos"><Ir {...link('home')}><b>Canchas</b><small>Quiero jugar</small></Ir><Ir {...link('gimnasio')} line><b>Gym</b><small>Quiero entrenar</small></Ir></div>
        </div>
        <Paso x={97.6} y={64} />
      </section>

      <section className="ld-padel" data-escena>
        <div className="ld-piso" aria-hidden><i /><i /><i /></div>
        <div className="ld-palas" data-centro data-capa role="img" aria-label="Cuatro palas se juntan alrededor de la pelota">
          {[1, 2, 3, 4].map((n) => <img key={n} className={`is-${n}`} src={pala} alt="" width={482} height={521} loading="lazy" decoding="async" />)}
          <Golpe de="junta" x={50} y={50} w={13} /><Paso x={50} y={50} />
        </div>
        <div className="ld-t">
          <h2><span>Armá el</span> <span>partido.</span></h2>
          <p>Reservá tu turno fijo, por ejemplo lunes, miércoles y viernes a las 20. O sacá un turno único en el horario que esté libre.</p>
          {soon.length > 0 && <div className="ld-libres"><h3>Libres todas las semanas</h3><ul>{soon.map((s) => (
            <li key={s.wd}><a {...link('book', `${s.courtId}-${s.wd}-${s.time.replace(':', '')}`)}><span>{s.day.charAt(0) + s.day.slice(1).toLowerCase()}</span><b aria-label={s.time}>{[...s.time].map((c, i) => <i key={i} aria-hidden className={c === ':' ? 'is-dos' : ''}><i>{c}</i></i>)}</b><ChevronRight size={22} aria-hidden /></a></li>))}</ul></div>}
          <p className="ld-dato"><b>{money(share(store.settings))}</b><span>cada uno, una hora y media</span></p>
          <Ir {...link('home')}>Ver las canchas</Ir>
          {CLASSES.length > 0 && <a className="ld-mas" {...link('clases')}><span><b>¿Nunca jugaste?</b> Clases con profe, {money(classPrice(store.settings))}</span><ChevronRight size={20} aria-hidden /></a>}
        </div>
        <span className="ld-cel"><Paso x={97.6} y={64} /></span><span className="ld-compu"><Paso x={48.5} y={99} /></span>
      </section>

      <section className="ld-gym" data-escena>
        <div className="ld-sala" aria-hidden><img src={sala} alt="" width={948} height={720} loading="lazy" decoding="async" /></div>
        <h2><span>Entrená</span> <span className="ld-sin">sin hacer fila.</span></h2>
        <div className="ld-hombre"><i className="ld-centro" data-centro style={{ top: '74%' }} /><img className="ld-tiza" src={tiza} alt="" width={410} height={442} loading="lazy" decoding="async" /><img src={pesas} alt="Un hombre levanta una barra con discos" width={558} height={960} loading="lazy" decoding="async" /><Golpe de="disco" x={36.4} y={74} w={44.8} /><Paso x={36.4} y={74} /></div>
        <div className="ld-t">
          <p>{SLOTS.length} turnos por día, de dos horas. Hasta {g.settings.capacity} personas en cada uno.</p>
          <div className="ld-barra" role="img" aria-label={`Los turnos empiezan a las ${SLOTS.map((s) => +s.slice(0, 2)).join(', ')}. El último termina a las ${+slotEnd(SLOTS[SLOTS.length - 1]).slice(0, 2)}`}>
            <i />{SLOTS.map((s, n) => <b key={s} style={{ ["--n" as string]: n }}><span>{+s.slice(0, 2)}</span></b>)}
          </div>
          <Ir {...link('gimnasio')}>Sacar turno</Ir>
        </div>
        <span className="ld-cel"><Paso x={97.6} y={84} /></span>
      </section>

      <section className="ld-bar" data-escena>
        <div className="ld-mesa">
          <span className="ld-cel"><Paso x={52} y={3} /></span>
          <img className="ld-amigos" src={amigos} alt="Cuatro amigos se ríen después del partido" width={900} height={826} loading="lazy" decoding="async" /><i className="ld-apagado" aria-hidden />
          <h2><span>El tercer</span> <span>tiempo.</span></h2>
          <div className="ld-taza"><div className="ld-sube" data-capa><img src={cafe} alt="Un café y una medialuna" width={704} height={493} loading="lazy" decoding="async" /><i className="ld-vapor" aria-hidden><img src={vapor} alt="" loading="lazy" /><img src={vapor} alt="" loading="lazy" /></i></div><i className="ld-centro" data-centro style={{ top: '41%' }} /><Golpe de="cafe" x={30.2} y={41} w={25} /><Paso x={30.2} y={41} /></div>
        </div>
        <div className="ld-t ld-carta">
          <span className="ld-cel"><Paso x={97.6} y={9} /></span>
          <div className="ld-ticket">
            <p>Después de jugar o entrenar, quedate a tomar algo.</p>
            <ul>{menu.map((p) => <li key={p.id}><span>{p.name}</span><i aria-hidden /><b>{money(p.price)}</b></li>)}</ul>
            <a className="ld-mas" {...link('confiteria')}><b>Ver la carta</b><ChevronRight size={20} aria-hidden /></a>
          </div>
        </div>
        <Paso x={97.6} y={90} />
      </section>

      <section className="ld-fin" data-escena=".3">
        <Luces />
        <div className="ld-t">
          <Paso x={1.6} y={36} />
          <h2>Estamos acá.</h2>
          <Abierto now={now} />
          <ClubContact text="Hola, tengo una consulta sobre Nexo 46." />
          <div className="ld-dos"><Ir {...link('home')}><b>Canchas</b><small>Quiero jugar</small></Ir><Ir {...link('gimnasio')} line><b>Gym</b><small>Quiero entrenar</small></Ir></div>
        </div>
      </section>
    </div>
  )
}
