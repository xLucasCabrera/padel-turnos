import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import portada from '../assets/canchas-piso.webp'
import manana from '../assets/franja-manana.webp'
import tarde from '../assets/franja-tarde.webp'
import noche from '../assets/canchas-noche.webp'
import './horario.css'

/* La pantalla "Elegí tu horario" (30/12, aprobada por Lucas), en piezas sueltas. Ninguna lee el store: todo llega por props,
   así la misma pantalla sirve para la demo y para los turnos reales. Van adentro de un contenedor con las clases "nx el". */

const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Título, las dos modalidades justo debajo y qué es cada una. */
export function Cabeza({ once, setOnce, precio }: { once: boolean; setOnce: (v: boolean) => void; precio?: string }) {
  return (
    <header className="view-head el-cabeza">
      <img src={portada} alt="" width={1400} height={788} decoding="async" />
      <div className="el-ancho">
        <h1><span>Elegí tu</span> <span>horario</span></h1>
        <div className="el-modos" role="group" aria-label="Qué turno querés">
          <button type="button" aria-pressed={!once} aria-describedby="el-que-fijo" onClick={() => setOnce(false)}>Turno fijo</button>
          <button type="button" aria-pressed={once} aria-describedby="el-que-unico" onClick={() => setOnce(true)}>Turno único</button>
        </div>
        {/* Los dos textos ocupan el mismo lugar: al cambiar de uno a otro, lo de abajo no se mueve */}
        <div className="el-que">
          <p id="el-que-fijo" className={once ? '' : 'on'} aria-hidden={once}><b>Es tuyo todas las semanas.</b> Elegí un día y su horario, y sumá otro si juegan más veces. La cancha la sorteamos y va cambiando.</p>
          <p id="el-que-unico" className={once ? 'on' : ''} aria-hidden={!once}><b>Jugás una sola vez.</b> Elegí la cancha y tocá un horario libre de las próximas dos semanas.</p>
        </div>
        {precio && <p className="el-precio"><b>{precio}</b> {once ? 'el turno' : 'cada turno'} de una hora y media</p>}
      </div>
    </header>
  )
}

/** Qué pasa después de elegir. Reemplaza al "Cómo funciona" de la pantalla de Canchas (Lucas, 30/12). */
export function Pasos({ once, precio, horas, libera }: { once: boolean; precio: string; horas: number; libera: boolean }) {
  const pasos = once ? [
    ['Elegís y pagás', `${precio} por la cancha entera, en un solo pago.`],
    ['Queda a tu nombre', 'El turno se registra apenas se confirma el pago, a nombre de una sola persona.'],
    ['Venís a jugar', 'Si no podés venir, avisale antes al club.'],
  ] : [
    ['Pagás en el momento', `${precio} por la primera fecha, con la cancha entera, en un solo pago.`],
    ['Queda a tu nombre', 'El horario es tuyo todas las semanas. Lo reserva y lo paga una sola persona.'],
    ['Las demás fechas, de a una', `Entrás con tu código y pagás cada una hasta ${horas} h antes de jugar.${libera ? ' Si no se paga, se libera solo esa.' : ''}`],
  ]
  return (
    <section className="el-pasos" aria-labelledby="el-como">
      <h2 id="el-como">Cómo funciona</h2>
      <ol>{pasos.map(([t, d]) => <li key={t}><div><h3>{t}</h3><p>{d}</p></div></li>)}</ol>
    </section>
  )
}

/** Las canchas sobre su propia foto (solo turno único: en el fijo se sortea). */
export function Canchas({ list, value, onPick }: { list: { id: string; name: string }[]; value: string; onPick: (id: string) => void }) {
  return (
    <div className="el-canchas">
      <img src={portada} alt="" width={1400} height={788} decoding="async" />
      <div role="group" aria-label="Cancha">
        {list.map((c) => <button type="button" key={c.id} aria-pressed={value === c.id} onClick={() => onPick(c.id)}><b>{c.name}</b></button>)}
      </div>
    </div>
  )
}

/** Esta semana / La que viene. */
export function Semanas({ value, onPick }: { value: number; onPick: (n: number) => void }) {
  return (
    <div className="el-semanas" role="group" aria-label="Semana">
      {['Esta semana', 'La que viene'].map((t, i) => <button type="button" key={t} aria-pressed={value === i} onClick={() => onPick(i)}>{t}</button>)}
    </div>
  )
}

export type Dia = { id: string; /** lo grande: "Lun" o "31" */ title: string; /** arriba, chico: "Jue" */ sub?: string; /** el horario que ya tiene elegido */ time?: string; /** en lugar del horario elegido, un dato del día */ extra?: string; full?: boolean; /** para el lector de pantalla */ label: string }
export type Hora = { t: string; taken: boolean; label: string; /** una aclaración corta debajo de la hora */ note?: string }

const PARTES = [
  { name: 'Mañana', foto: manana, es: (t: string) => t < '13:00' },
  { name: 'Tarde', foto: tarde, es: (t: string) => t >= '13:00' && t < '18:00' },
  { name: 'Noche', foto: noche, es: (t: string) => t >= '18:00' },
]
const corta = (t: string) => t.replace(/^0/, '').replace(':00', '')
const fin = (t: string, min = 90) => { const [h, m] = t.split(':').map(Number), x = h * 60 + m + min; return `${String((x / 60) | 0).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` }

/** Los días como pestañas. El tocado sigue en papel claro hacia lo de abajo. */
export function Dias({ dias, dia, onDia, label }: { dias: Dia[]; dia: string; onDia: (id: string) => void; label: string }) {
  return (
  <div className="el-dias" role="group" aria-label={label}>
    {dias.map((d) => (
      <button type="button" key={d.id} className="el-dia" aria-current={d.id === dia} disabled={d.full && !d.time && d.id !== dia}
        aria-label={`${d.label}${d.time ? `, elegiste ${d.time}` : ''}${d.full ? ', completo' : ''}`} onClick={() => onDia(d.id)}>
        {d.sub && <small>{d.sub}</small>}<b>{d.title}</b>{(d.time || d.extra || !d.sub) && <span>{d.time ?? d.extra}</span>}
      </button>
    ))}
  </div>
  )
}

/** El hilo que baja del día tocado (o de cada uno, si son varios) y la pelota que cae en lo elegido. Va adentro de una caja con position: relative. */
export function Hilo({ caja, a, clave, centro }: { caja: RefObject<HTMLElement>; /** selector de adónde cae */ a: string; /** cambia cuando cambia lo elegido: vuelve a caer */ clave: string; /** cae en el centro y no en la esquina */ centro?: boolean }) {
  const [hilo, setHilo] = useState<{ d: string[]; x: number; y: number } | null>(null)
  // useEffect y no useLayoutEffect: la caja es el padre y su ref recién está puesta después
  useEffect(() => {
    const el = caja.current
    if (!el) return
    // Con offset y no con getBoundingClientRect: así no molesta la entrada animada
    const lugar = (e: HTMLElement) => {
      let x = 0, y = 0
      for (let n: HTMLElement | null = e; n && n !== el; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop }
      return { x, y, w: e.offsetWidth, h: e.offsetHeight }
    }
    const medir = () => {
      // En Reservar y Clases hay un solo día abierto; en Gimnasio pueden ser varios y de cada uno baja su hilo
      const dias = [...el.querySelectorAll<HTMLElement>('.el-dia:is([aria-current="true"], [aria-pressed="true"])')], fin = el.querySelector<HTMLElement>(a)
      if (!dias.length || !fin) return setHilo(null)
      const b = lugar(fin), x = centro ? b.x + b.w / 2 : b.x + b.w - 7, y = centro ? b.y + b.h / 2 : b.y + 2
      const d = dias.map((e) => {
        const de = lugar(e), x0 = de.x + de.w / 2, y0 = de.y + de.h - 6, h = y - y0
        return `M${x0} ${y0} C${x0} ${y0 + h * 0.45} ${x + (innerWidth > 899 ? 60 : x > x0 ? 26 : -26)} ${y - h * 0.55} ${x} ${y}`
      })
      setHilo((v) => (v?.d.join() === d.join() ? v : { d, x, y }))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [caja, a, clave, centro])
  return hilo && (
    <div className="el-hilo" key={clave} aria-hidden>
      <svg>{[[12, 0.14], [7, 0.22], [3, 1]].flatMap(([w, o]) => hilo.d.map((d, i) => <path key={`${w}-${i}`} pathLength={1} d={d} strokeWidth={w} opacity={o} />))}</svg>
      <i style={{ left: hilo.x, top: hilo.y }} />
    </div>
  )
}

/** Los días como pestañas y, debajo, solo los horarios del día abierto. El hilo baja del día y la pelota cae en la hora. */
export function Semana({ dias, dia, onDia, horas, value, onHora, label, aviso, resumen }: {
  dias: Dia[]; dia: string; onDia: (id: string) => void
  horas: Hora[]; value?: string; onHora: (t: string) => void
  /** "Días de la semana" o "Fecha" */ label: string; aviso?: ReactNode; /** va entre los días y los horarios (Lucas, 30/12) */ resumen?: ReactNode
}) {
  const caja = useRef<HTMLElement>(null)
  const nombre = dias.find((d) => d.id === dia)?.label ?? ''
  return (
    <section className="el-semana" ref={caja} aria-label={label}>
      {aviso}
      <Dias dias={dias} dia={dia} onDia={onDia} label={label} />
      {resumen}
      <div className="el-franjas">
        {PARTES.map((p, i) => {
          const hs = horas.filter((h) => p.es(h.t)), sig = horas.find((h) => PARTES[i + 1]?.es(h.t))
          return hs.length > 0 && (
            <div key={p.name} className={`el-franja is-${i}`} role="group" aria-label={`${p.name}, ${nombre}`}>
              <img src={p.foto} alt="" width={1400} height={788} decoding="async" />
              <h2>{p.name} <small>de {corta(hs[0].t)} a {corta(sig?.t ?? fin(hs.at(-1)!.t))}</small></h2>
              <div className="el-horas" key={dia} style={{ '--c': hs.length } as React.CSSProperties}>
                {hs.map((h, k) => (
                  <button type="button" key={h.t} className="el-h" style={{ '--i': i * 3 + k } as React.CSSProperties} disabled={h.taken} aria-pressed={!h.taken && value === h.t} aria-label={h.label} onClick={() => onHora(h.t)}>
                    <b>{h.t}</b>{h.note && !h.taken && <small>{h.note}</small>}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      {value && <Hilo caja={caja} a='.el-h[aria-pressed="true"]' clave={dia + value} />}
    </section>
  )
}

/** Lo que llevás elegido, en grande, justo debajo de los días. El día abierto ya figura con su lugar para la hora: así, al
 *  elegirla, se completa sin empujar los horarios que la persona está tocando. */
export function Resumen({ title, turnos, nota, fechas }: {
  title: string; turnos: { dia: string; /** sin hora: es el día abierto y falta elegirla */ hora?: string }[]
  nota: ReactNode; /** las próximas fechas, con su cancha */ fechas?: { fecha: string; dia: string; cancha: string }[]
}) {
  return (
    <section className="el-resumen" aria-live="polite">
      <div>
        <h2>{title}</h2>
        <ul className={turnos.length > 2 ? 'is-muchos' : ''}>{turnos.map((t) => <li key={t.dia} className={t.hora ? '' : 'falta'}>{t.dia} {t.hora ? <em key={t.hora}>{t.hora}</em> : <em aria-label="falta la hora">--:--</em>}</li>)}</ul>
      </div>
      <div className="el-mas">
        <p>{nota}</p>
        {!!fechas?.length && <ol>{fechas.map((f) => <li key={f.fecha}><b>{f.fecha}</b><small>{f.dia}</small><small>{f.cancha}</small></li>)}</ol>}
      </div>
    </section>
  )
}

/** Barra fija de abajo: aparece cuando ya hay un turno elegido. */
export function Barra({ ready, title, detalle, onGo }: { ready: boolean; title: string; detalle: string; onGo: () => void }) {
  return (
    <div className={`el-barra ${ready ? 'show' : ''}`}>
      <div><strong>{title}</strong><small>{detalle}</small></div>
      <button type="button" className="el-ir" onClick={onGo} disabled={!ready}>Continuar</button>
    </div>
  )
}

/** En el celular, el horario recién elegido no queda debajo de la barra Continuar. */
export function useSinTapar(elegido: string | undefined) {
  useEffect(() => {
    if (!elegido) return
    const id = window.setTimeout(() => {
      const h = document.querySelector('.el-h[aria-pressed="true"]'), barra = document.querySelector('.el-barra.show')
      const tapa = h && barra ? h.getBoundingClientRect().bottom - barra.getBoundingClientRect().top + 16 : 0
      if (tapa > 0) window.scrollBy({ top: tapa, behavior: reducido() ? 'auto' : 'smooth' })
    }, 320)
    return () => clearTimeout(id)
  }, [elegido])
}
