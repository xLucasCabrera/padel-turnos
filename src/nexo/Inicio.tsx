import letras from '../assets/letras-nexo46.webp'
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUpRight, ChevronRight, MapPin } from 'lucide-react'
import monte from '../assets/monte.webp'
import noche from '../assets/noche.webp'
import jugadora from '../assets/capa-jugadora.webp'
import tresCanchas from '../assets/canchas-piso.webp'
import pala from '../assets/pala.webp'
import pelota from '../assets/pelota.webp'
import pesas from '../assets/capa-pesas.webp'
import gotas from '../assets/gotas.webp'
import tiza from '../assets/tiza.webp'
import clase from '../assets/clase.webp'
import sala from '../assets/sala.webp'
import amigos from '../assets/amigos.webp'
import cafe from '../assets/capa-taza.webp'
import medialuna from '../assets/capa-medialuna.webp'
import vapor from '../assets/capa-vapor.webp'
import fCanchas from '../assets/acceso-canchas.webp'
import fClases from '../assets/acceso-clases.webp'
import fGym from '../assets/acceso-gym.webp'
import { CLASSES, TIMES, classPrice, money, useStore } from '../store'
import type { View } from '../App'
import { myTurn } from '../turno'
import { SLOTS, SLOT_MIN, daysText, useGym } from './gym'
import { useBar } from './bar'
import { useNow } from './persist'
import { Corte } from './Boton'
import { Instagram, WhatsApp } from './Iconos'
import { CLUB, clubIg, clubWa } from '../club'
import { irA } from './ir'
import { useNexo } from './linea'
import { Abierto, Luces } from './Cierre'
import { useEscenas } from './escena'
import { cuadro, GOLPE_PALA, MIGAS, ONDA_CAFE, useDestello, useOnda, useSalpica } from './onda'
import './inicio.css'
import './paginas.css' // acá, para que baje siempre antes que las hojas propias de Gimnasio y Confitería, que la pisan

/** Punto por donde pasa la línea lima (ver linea.ts), en % de la caja que lo contiene. */
/** `rebota`: la pelota pega en la paleta y vuelve; `sale`: la escupe la medialuna (linea.ts). */
const Paso = ({ x, y, como }: { x: number; y: number; como?: 'rebota' | 'sale' }) => <i data-paso data-como={como} aria-hidden style={{ left: `${x}%`, top: `${y}%` }} />
/** Lo que se enciende cuando llega la pelota: el aro del disco, el café. `w` es el ancho, en % de la foto. */
const Golpe = ({ de, x, y, w }: { de: string; x: number; y: number; w: number }) => <i data-golpe className={`ld-golpe is-${de}`} aria-hidden style={{ left: `${x}%`, top: `${y}%`, width: `${w}%` }} />

/** La luz suave que larga la pelota cuando llega al medio de las cuatro palas (Lucas, 29/12). */
const Destello = () => <i data-golpe className="ld-golpe is-junta" aria-hidden style={{ left: '50%', top: '50%', width: '96%' }}><b /><em /></i>

/** Del primer turno al final del último: "8 a 23". */
const desdeHasta = (turnos: string[], min: number) => { const h = (t: string) => +t.slice(0, 2) + +t.slice(3) / 60; return `${h(turnos[0])} a ${h(turnos[turnos.length - 1]) + min / 60}` }

const Ir = ({ children, ...a }: { children: ReactNode; href: string; onClick: (e: MouseEvent) => void }) =>
  <a className="nx-ir" {...a}><Corte>{children}</Corte></a>

/** Botón de la portada: no cambia de página, baja hasta la sección que lo muestra (Lucas, 29/12). */
const Baja = ({ a, foto, ve, name, children }: { a: string; foto: string; ve: string; name: string; children: ReactNode }) =>
  <button type="button" onClick={() => irA(a)}><i aria-hidden><img src={foto} alt="" width={480} height={580} style={{ objectPosition: ve }} /></i><span><ArrowDown strokeWidth={2.8} aria-hidden /><b>{name}</b><small>{children}</small></span></button>

/** Cómo encontrar al club: manda «Cómo llegar», donde termina la línea de la pelota; los otros dos van sin caja (Lucas, 29/12). */
const Contacto = () => <address className="ld-contacto"><i data-paso className="ld-baja" aria-hidden />
  <a className="ld-ir" href={CLUB.mapUrl} target="_blank" rel="noreferrer"><i className="ld-pin" aria-hidden><Paso x={50} y={-34} /><MapPin size={28} /></i><span><b>Cómo llegar</b><small>{CLUB.address}</small></span><ArrowUpRight size={28} strokeWidth={2.4} aria-hidden /></a>
  <a href={clubWa('Hola, tengo una consulta sobre Nexo 46.')} target="_blank" rel="noreferrer"><WhatsApp size={28} /><span><b>Escribinos</b><small>{CLUB.whatsapp}</small></span></a>
  <a href={clubIg} target="_blank" rel="noreferrer"><Instagram size={28} /><span><b>Instagram</b><small>@{CLUB.instagram}</small></span></a>
</address>

/* ───────── LANDING ─────────
 * Cada bloque hace una sola cosa (Lucas, 29/12): portada = ganas de venir; pádel = verte jugando; gimnasio = entrenar
 * sin amontonarse; confitería = quedarse un rato más; cierre = saber dónde y cuándo. Lo demás vive en la página de cada lugar. */
/** El resplandor del hilo, igual al del aro de la pesa: ancho y opacidad de cada trazo, de afuera hacia adentro. */
const BRILLO = [[33, .01], [30, .014], [27, .018], [24, .022], [21, .028], [18, .034], [15, .04], [12, .046], [9, .05], [6, .05]]

/** La portada hace su entrada una sola vez: al volver de otra pantalla ya está armada. */
let yaEntro = false

export default function Inicio({ go }: { go: (v: View, ref?: string) => void }) {
  const store = useStore(), g = useGym(), bar = useBar(), now = useNow()
  const root = useRef<HTMLDivElement>(null)
  const [vuelta] = useState(yaEntro)
  useEffect(() => { yaEntro = true }, [])
  useEscenas(root)
  const onda = useRef<HTMLCanvasElement>(null)
  useOnda(onda, ONDA_CAFE)
  const ondaPala = useRef<HTMLCanvasElement>(null)
  useSalpica(ondaPala, GOLPE_PALA)
  const migas = useRef<HTMLCanvasElement>(null)
  useSalpica(migas, MIGAS)
  useDestello(root)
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
    href: `#${ref ? `${v}-${ref}` : v}`,
    onClick: (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(v, ref) },
  })

  return (
    <div ref={root} className={`nx ld${vuelta ? ' is-in is-vuelta' : ''}`}>
      <div className="ld-linea" aria-hidden><div><svg>{BRILLO.map(([w, o]) => <path key={w} strokeWidth={w} strokeOpacity={o} />)}<path className="ld-hilo" /></svg></div></div>
      <div className="ld-bola" aria-hidden><i><img src={pelota} alt="" width={384} height={24} /></i></div>

      <section className="ld-hero" data-escena>
        <div className="ld-noche" data-capa aria-hidden><img src={noche} alt="" width={900} height={1210} /></div>
        <img className="ld-monte" data-capa src={monte} alt="" aria-hidden width={1300} height={525} />
        <h1><span className="ld-atras" data-capa><span>Nos</span> <span>vemos</span></span> <span className="ld-en"><span className="ld-y">en</span> <b><img src={letras} alt="Nexo 46" width={899} height={164} /></b></span></h1>
        <div className="ld-jug" data-capa><img src={jugadora} alt="" width={692} height={900} {...{ fetchpriority: 'high' }} /><img className="ld-gotas" src={gotas} alt="" width={900} height={900} /><Golpe de="saque" x={39.5} y={5} w={9} /><Paso x={39.5} y={5} /></div>
        <div className="ld-t">
          <p className="ld-tres"><span>Pádel</span><i aria-hidden /><span>gimnasio</span><i aria-hidden /><span>confitería</span></p>
          {mine && <a className={`r22-mine ${mine.late ? 'is-late' : ''}`} {...link('pay', mine.code)}><span><b>Tu turno</b> · {mine.when} · <em>{mine.st}</em></span><ChevronRight size={18} aria-hidden /></a>}
          <div className="ld-dos">
            <Baja a="ld-padel" foto={fCanchas} ve="50% 30%" name="Canchas">Quiero jugar</Baja>
            {CLASSES.length > 0 && <Baja a="ld-clase" foto={fClases} ve="22% 0" name="Clases">Quiero aprender</Baja>}
            <Baja a="ld-gym" foto={fGym} ve="0% 0" name="Gym">Quiero entrenar</Baja>
          </div>
        </div>
        <Paso x={97.6} y={64} /><span className="ld-cel"><Paso x={97.6} y={98} /></span>
      </section>

      <section id="ld-padel" className="ld-padel" data-escena>
        <div className="ld-piso" aria-hidden />
        <div className="ld-tras" aria-hidden><img src={tresCanchas} alt="" width={1400} height={788} loading="lazy" decoding="async" /></div>
        <div className="ld-palas" data-centro data-capa role="img" aria-label="Cuatro palas se juntan alrededor de la pelota">
          {[1, 2, 3, 4].map((n) => <img key={n} className={`is-${n}`} src={pala} alt="" width={482} height={521} loading="lazy" decoding="async" />)}
          <Destello /><Paso x={50} y={50} />
        </div>
        <div className="ld-t">
          <h2><span>Armá el</span> <span>partido.</span></h2>
          <p>Con turno fijo, la cancha es de ustedes todas las semanas. ¿Es por una vez? Elegí un horario libre.</p>
          <dl className="ld-dato">
            <dt>{desdeHasta(TIMES, 90)}</dt><dd>todos los días, en turnos de una hora y media</dd>
            <dt>{money(store.settings.pricePerSlot)}</dt><dd>el turno de cancha, en un solo pago</dd>
          </dl>
          <Ir {...link('book')}>Reservar turno</Ir>
        </div>
        <span className="ld-cel"><Paso x={97.6} y={64} /></span><span className="ld-compu"><Paso x={48.5} y={99} /></span>
      </section>

      {CLASSES.length > 0 && <section id="ld-clase" className="ld-clase" data-escena>
        <h2><span>Aprendé</span> <span className="ld-sin">con profe.</span></h2>
        <div className="ld-aula">
          <img src={clase} alt="Una alumna le pega a la pelota y el profe la mira sonriendo" width={1000} height={1169} loading="lazy" decoding="async" /><canvas ref={ondaPala} className="ld-onda" style={cuadro(GOLPE_PALA)} aria-hidden />
          <i className="ld-centro" data-centro style={{ top: '43.7%' }} /><Golpe de="pala" x={62.6} y={43.7} w={13} /><Paso x={62.6} y={43.7} como="rebota" />
        </div>
        <div className="ld-t">
          <p>Vení aunque nunca hayas agarrado una paleta: son {cupo} por cancha, con un profe. Hay niveles para mejorar tu juego{menores ? ' y clases para chicos de 8\u00a0a\u00a014\u00a0años' : ''}.</p>
          <dl className="ld-dato"><dt>{money(classPrice(store.settings))}</dt><dd>cada clase, una hora y media con profe</dd></dl>
          <Ir {...link('clases')}>Ver las clases</Ir>
        </div>
        <span className="ld-cel"><Paso x={97.6} y={80} /></span>
      </section>}

      <section id="ld-gym" className="ld-gym" data-escena>
        <div className="ld-sala" aria-hidden><img src={sala} alt="" width={948} height={720} loading="lazy" decoding="async" /></div>
        <h2><span>Entrená</span> <span className="ld-sin">con lugar.</span></h2>
        <div className="ld-hombre"><i className="ld-centro" data-centro style={{ top: '74%' }} /><img className="ld-tiza" src={tiza} alt="" width={410} height={442} loading="lazy" decoding="async" /><img src={pesas} alt="Un hombre levanta una barra con discos" width={558} height={960} loading="lazy" decoding="async" /><Golpe de="disco" x={36.4} y={74} w={44.8} /><Paso x={36.4} y={74} /></div>
        <div className="ld-t">
          <dl className="ld-dato"><dt>{desdeHasta(SLOTS, SLOT_MIN)}</dt><dd>{/ a /.test(daysText(g.settings.days)) ? 'de ' : ''}{daysText(g.settings.days)}. Reservás dos horas y entrenan {g.settings.capacity} como máximo</dd></dl>
          <Ir {...link('gimnasio')}>Elegir mi horario</Ir>
        </div>
        <span className="ld-cel"><Paso x={97.6} y={81} /><Paso x={97.6} y={95} /></span>
      </section>

      <section className="ld-bar" data-escena>
        <div className="ld-mesa">
          <span className="ld-cel"><Paso x={52} y={9} /></span>
          <img className="ld-amigos" src={amigos} alt="Cuatro amigos se ríen después del partido" width={900} height={826} loading="lazy" decoding="async" /><i className="ld-apagado" aria-hidden />
          <h2><span>El tercer</span> <span>tiempo.</span><i data-golpe className="ld-golpe is-letras" aria-hidden /></h2>
          <div className="ld-taza"><div className="ld-sube" data-capa><img src={cafe} alt="Un café y una medialuna" width={704} height={493} loading="lazy" decoding="async" /><img className="ld-medialuna" src={medialuna} alt="" width={312} height={217} loading="lazy" decoding="async" /><canvas ref={migas} className="ld-onda" style={cuadro(MIGAS)} aria-hidden /><canvas ref={onda} className="ld-onda" style={cuadro(ONDA_CAFE)} aria-hidden /><i className="ld-vapor" aria-hidden><img src={vapor} alt="" loading="lazy" /><img src={vapor} alt="" loading="lazy" /></i></div><i className="ld-centro" data-centro style={{ top: '41%' }} /><Golpe de="cafe" x={30.2} y={41} w={25} /><Paso x={30.2} y={41} /><Paso x={31} y={76} /><Paso x={63} y={80.5} /><Golpe de="boca" x={85.5} y={85.4} w={6} /><Paso x={85.5} y={85.4} como="sale" /></div>
        </div>
        <div className="ld-t ld-carta">
          <span className="ld-cel"><Paso x={97.6} y={9} /></span>
          <div className="ld-ticket">
            <p>Quedate a tomar algo: todavía falta discutir ese último punto.</p>
            <ul>{menu.map((p) => <li key={p.id}><span>{p.name}</span><i aria-hidden /><b>{money(p.price)}</b></li>)}</ul>
            <Ir {...link('confiteria')}>Ver la carta</Ir>
          </div>
        </div>
        <Paso x={97.6} y={90} />
      </section>

      <section className="ld-fin" data-escena=".3">
        <Luces />
        <div className="ld-t">
          <Paso x={1.6} y={30} />
          <h2>Estamos acá.</h2>
          <Abierto now={now} />
          <Contacto />
        </div>
      </section>
    </div>
  )
}
