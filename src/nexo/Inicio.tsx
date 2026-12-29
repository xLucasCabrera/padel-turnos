import { useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, ChevronRight } from 'lucide-react'
import noche from '../assets/noche.webp'
import jugadora from '../assets/capa-jugadora.webp'
import pala from '../assets/pala.webp'
import pelota from '../assets/pelota.webp'
import pesas from '../assets/capa-pesas.webp'
import gotas from '../assets/gotas.webp'
import tiza from '../assets/tiza.webp'
import clase from '../assets/clase.webp'
import claseCapa from '../assets/capa-clase.webp'
import sala from '../assets/sala.webp'
import amigos from '../assets/amigos.webp'
import cafe from '../assets/capa-cafe.webp'
import vapor from '../assets/capa-vapor.webp'
import { CLASSES, TIMES, classPrice, money, share, useStore } from '../store'
import type { View } from '../App'
import { ClubContact } from '../views/Club'
import { myTurn } from '../views/Home'
import { SLOTS, SLOT_MIN, useGym } from './gym'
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

/** Del primer turno al final del último: "8 a 23". */
const desdeHasta = (turnos: string[], min: number) => { const h = (t: string) => +t.slice(0, 2) + +t.slice(3) / 60; return `${h(turnos[0])} a ${h(turnos[turnos.length - 1]) + min / 60}` }

const Ir = ({ line, children, ...a }: { line?: boolean; children: ReactNode; href: string; onClick: (e: MouseEvent) => void }) =>
  <a className={`nx-cta${line ? ' is-line' : ''}`} {...a}><span>{children}</span><ArrowRight size={22} aria-hidden /></a>

/** Botón de la portada: no cambia de página, baja hasta la sección que lo muestra (Lucas, 29/12). */
const Baja = ({ a, line, children }: { a: string; line?: boolean; children: ReactNode }) =>
  <button type="button" className={`nx-cta${line ? ' is-line' : ''}`} onClick={() => {
    const s = document.getElementById(a); if (!s) return
    s.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    s.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  }}><span>{children}</span><ArrowDown size={20} aria-hidden /></button>

/* ───────── LANDING ─────────
 * Cada bloque hace una sola cosa (Lucas, 29/12): portada = ganas de venir; pádel = verte jugando; gimnasio = entrenar
 * sin amontonarse; confitería = quedarse un rato más; cierre = saber dónde y cuándo. Lo demás vive en la página de cada lugar. */
export default function Inicio({ go }: { go: (v: View, ref?: string) => void }) {
  const store = useStore(), g = useGym(), bar = useBar(), now = useNow()
  const root = useRef<HTMLDivElement>(null)
  useEscenas(root)
  useNexo(root)
  const mine = myTurn(store)
  const menores = CLASSES.some((c) => c.level === 'Menores'), cupo = Math.max(0, ...CLASSES.map((c) => c.capacity))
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
          <div className="ld-dos">
            <Baja a="ld-padel"><b>Canchas</b><small>Quiero jugar</small></Baja>
            {CLASSES.length > 0 && <Baja a="ld-clase" line><b>Clases</b><small>Quiero aprender</small></Baja>}
            <Baja a="ld-gym" line><b>Gym</b><small>Quiero entrenar</small></Baja>
          </div>
        </div>
        <Paso x={97.6} y={64} />
      </section>

      <section id="ld-padel" className="ld-padel" data-escena>
        <div className="ld-piso" aria-hidden><i /><i /><i /></div>
        <div className="ld-palas" data-centro data-capa role="img" aria-label="Cuatro palas se juntan alrededor de la pelota">
          {[1, 2, 3, 4].map((n) => <img key={n} className={`is-${n}`} src={pala} alt="" width={482} height={521} loading="lazy" decoding="async" />)}
          <Golpe de="junta" x={50} y={50} w={13} /><Paso x={50} y={50} />
        </div>
        <div className="ld-t">
          <h2 tabIndex={-1}><span>Armá el</span> <span>partido.</span></h2>
          <p>Reservá tu turno fijo, por ejemplo lunes, miércoles y viernes a las 20. O sacá un turno único en el horario que esté libre.</p>
          <dl className="ld-dato">
            <dt>{desdeHasta(TIMES, 90)}</dt><dd>todos los días, en turnos de una hora y media</dd>
            <dt>{money(share(store.settings))}</dt><dd>cada jugador, por turno</dd>
          </dl>
          <Ir {...link('home')}>Ver las canchas</Ir>
        </div>
        <span className="ld-cel"><Paso x={97.6} y={64} /></span><span className="ld-compu"><Paso x={48.5} y={99} /></span>
      </section>

      {CLASSES.length > 0 && <section id="ld-clase" className="ld-clase" data-escena>
        <h2 tabIndex={-1}><span>Aprendé</span> <span className="ld-sin">con profe.</span></h2>
        <div className="ld-aula">
          <img src={clase} alt="Un profe le corrige el golpe a un alumno en la cancha" width={900} height={964} loading="lazy" decoding="async" />
          <img className="ld-aula-capa" src={claseCapa} alt="" width={529} height={273} loading="lazy" decoding="async" />
          <i className="ld-centro" data-centro style={{ top: '48.1%' }} /><Golpe de="pala" x={85.3} y={48.1} w={15} /><Paso x={85.3} y={48.1} />
        </div>
        <div className="ld-t">
          <p>{menores ? 'Para arrancar, para mejorar tu juego y para chicos de 8 a 14 años.' : 'Para arrancar o para mejorar tu juego.'} Son grupos de {cupo} por cancha.</p>
          <dl className="ld-dato"><dt>{money(classPrice(store.settings))}</dt><dd>cada clase, una hora con profe</dd></dl>
          <Ir {...link('clases')}>Ver las clases</Ir>
        </div>
        <span className="ld-cel"><Paso x={97.6} y={80} /></span>
      </section>}

      <section id="ld-gym" className="ld-gym" data-escena>
        <div className="ld-sala" aria-hidden><img src={sala} alt="" width={948} height={720} loading="lazy" decoding="async" /></div>
        <h2 tabIndex={-1}><span>Entrená</span> <span className="ld-sin">sin hacer fila.</span></h2>
        <div className="ld-hombre"><i className="ld-centro" data-centro style={{ top: '74%' }} /><img className="ld-tiza" src={tiza} alt="" width={410} height={442} loading="lazy" decoding="async" /><img src={pesas} alt="Un hombre levanta una barra con discos" width={558} height={960} loading="lazy" decoding="async" /><Golpe de="disco" x={36.4} y={74} w={44.8} /><Paso x={36.4} y={74} /></div>
        <div className="ld-t">
          <dl className="ld-dato"><dt>{desdeHasta(SLOTS, SLOT_MIN)}</dt><dd>todos los días, en turnos de dos horas para {g.settings.capacity} personas</dd></dl>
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
          <div className="ld-dos">
            <Ir {...link('home')}><b>Canchas</b><small>Quiero jugar</small></Ir>
            {CLASSES.length > 0 && <Ir {...link('clases')} line><b>Clases</b><small>Quiero aprender</small></Ir>}
            <Ir {...link('gimnasio')} line><b>Gym</b><small>Quiero entrenar</small></Ir>
          </div>
        </div>
      </section>
    </div>
  )
}
