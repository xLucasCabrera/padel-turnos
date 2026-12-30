import { useEffect, type ReactNode, type Ref } from 'react'
import { CalendarCheck, Check, ChevronRight, Lock, Moon, Repeat2, Sun, Sunrise } from 'lucide-react'
import foto from '../assets/canchas-piso.webp'
import { COURTS, TIMES, addMinutes, fmtDay, money } from '../store'
import { CourtArt } from '../courtart'
import { reduced } from '../ui'
import './elegir.css'

/* Las piezas de "Elegí tu horario": las mismas para turno fijo y turno único.
   Una sola regla para lo elegido en toda la pantalla: ficha clara con filo lima (como los días del Gimnasio). */

const techada = (id: string) => /techada/i.test(COURTS.find((c) => c.id === id)!.kind)
const num = (id: string) => id.replace(/\D/g, '')

/** Los horarios, agrupados por momento del día. */
const PARTS = [
  { name: 'Mañana', luz: 'manana', Icon: Sunrise, times: TIMES.filter((t) => t < '13:00') },
  { name: 'Tarde', luz: 'tarde', Icon: Sun, times: TIMES.filter((t) => t >= '13:00' && t < '18:00') },
  { name: 'Noche', luz: 'noche', Icon: Moon, times: TIMES.filter((t) => t >= '18:00') },
].filter((p) => p.times.length)

/** En el celular, el horario recién elegido no queda debajo de la barra Continuar. */
export function useSinTapar(elegido: string | undefined) {
  useEffect(() => {
    if (!elegido) return
    const id = window.setTimeout(() => {
      const h = document.querySelector('.el-h[aria-pressed="true"]'), barra = document.querySelector('.el-barra.show')
      const tapa = h && barra && matchMedia('(max-width: 899px)').matches ? h.getBoundingClientRect().bottom - barra.getBoundingClientRect().top + 16 : 0
      if (tapa > 0) window.scrollBy({ top: tapa, behavior: reduced() ? 'auto' : 'smooth' })
    }, 320)
    return () => clearTimeout(id)
  }, [elegido])
}

/** Título, las dos modalidades y qué es cada una (Lucas, 30/12: justo debajo del título, con su explicación). */
export function Cabeza({ once, setOnce }: { once: boolean; setOnce: (v: boolean) => void }) {
  return (
    <header className="view-head el-cabeza">
      <img src={foto} alt="" width={1400} height={788} decoding="async" />
      <div className="el-ancho">
        <h1>Elegí tu horario</h1>
        <div className="el-modos" role="group" aria-label="Qué turno querés">
          <button type="button" aria-pressed={!once} aria-describedby="el-que-fijo" onClick={() => setOnce(false)}><Repeat2 size={22} aria-hidden />Turno fijo</button>
          <button type="button" aria-pressed={once} aria-describedby="el-que-unico" onClick={() => setOnce(true)}><CalendarCheck size={22} aria-hidden />Turno único</button>
        </div>
        {/* Los dos textos ocupan el mismo lugar: al cambiar de uno a otro, lo de abajo no se mueve */}
        <div className="el-que">
          <p id="el-que-fijo" className={once ? '' : 'on'} aria-hidden={once}><b>Es tuyo todas las semanas.</b> Elegís uno o varios días y ese horario queda para tu grupo. La cancha la sorteamos nosotros y va cambiando semana a semana.</p>
          <p id="el-que-unico" className={once ? 'on' : ''} aria-hidden={!once}><b>Jugás una sola vez.</b> Elegís una fecha de las próximas dos semanas y un horario que esté libre. Se paga entero al reservar.</p>
        </div>
      </div>
    </header>
  )
}

/** Un paso: título, una aclaración corta y lo que se elige. */
export function Paso({ title, note, children, headRef }: { title: string; note?: string; children: ReactNode; headRef?: Ref<HTMLHeadingElement> }) {
  return (
    <section className="el-paso" data-anim>
      <h2 ref={headRef} tabIndex={headRef ? -1 : undefined}>{title}{note && <> <small>{note}</small></>}</h2>
      {children}
    </section>
  )
}

export function Canchas({ court, onPick }: { court: string; onPick: (id: string) => void }) {
  return (
    <div className="el-canchas" role="group" aria-label="Cancha">
      {COURTS.map((c) => (
        <button type="button" key={c.id} aria-pressed={court === c.id} aria-label={`${c.name}, ${c.kind.toLowerCase()}`} onClick={() => onPick(c.id)}>
          <CourtArt techada={techada(c.id)} label={num(c.id)} />
          <span>{c.kind}</span>
        </button>
      ))}
    </div>
  )
}

export type Hora = { t: string; taken: boolean; label: string; /** en vez de "a 09:30" */ note?: string }
/** Los horarios, pintados sobre el césped: una franja por momento del día, con su luz. La del horario elegido se prende en verde
 *  y la pelota cae encima. Los que ya pasaron hoy no vienen en la lista y dejan su lugar vacío, sin estirar al resto. */
export function Horas({ list, value, onPick, label }: { list: Hora[]; value?: string; onPick: (t: string) => void; label: string }) {
  return (
    <div className="el-horas" role="group" aria-label={label}>
      {PARTS.map((p) => {
        const hs = list.filter((x) => p.times.includes(x.t))
        return hs.length > 0 && (
          <div key={p.name} className={`el-cesped is-${p.luz} ${hs.some((x) => !x.taken && x.t === value) ? 'on' : ''}`} role="group" aria-label={p.name}>
            <h3 aria-hidden><p.Icon size={18} />{p.name}</h3>
            <div className={`el-fila is-${p.times.length}`}>
              {hs.map(({ t, taken, label, note }) => (
                <button type="button" key={t} className="el-h" disabled={taken} aria-pressed={!taken && value === t} aria-label={label} onClick={() => onPick(t)}>
                  <b>{t}</b>
                  {!taken && value === t && <i className="el-bola" aria-hidden />}
                  <small>{taken ? <><Lock size={12} aria-hidden /> Ocupado</> : value === t ? <><Check size={14} strokeWidth={3} aria-hidden /> Elegido</> : note ?? `a ${addMinutes(t, 90)}`}</small>
                </button>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Lo que llevás elegido: barra fija abajo en el celular, ficha al costado en la compu. */
export function Barra({ court, ready, wait, title, corto, when, pago, price, onGo }: { /** sin cancha: turno fijo, se sortea en cada fecha */ court?: string; ready: boolean; wait: string; title: string; /** el mismo dato en un renglón, para la barra del celular */ corto?: string; when: string; /** qué cubre ese precio */ pago: string; price: number; onGo: () => void }) {
  return (
    <div className={`el-barra ${ready ? 'show' : ''}`}>
      <CourtArt techada={!!court && techada(court)} label={court ? num(court) : undefined} />
      <div>
        {!ready && <p>{wait}</p>}
        {ready && <strong>{corto && corto !== title ? <><span className="el-pc">{title}</span><span className="el-cel">{corto}</span></> : title}</strong>}
        <small className="el-pc">{court ? `${COURTS.find((c) => c.id === court)!.name}, ${when}` : `${when[0].toUpperCase()}${when.slice(1)}, en cancha a sortear`}</small>
        <small className="el-cel">{money(price)} {pago}</small>
        <span className="el-precio"><b>{money(price)}</b> {pago}</span>
      </div>
      <button type="button" className="el-ir" onClick={onGo} disabled={!ready}>Continuar<ChevronRight size={22} strokeWidth={2.5} aria-hidden /></button>
    </div>
  )
}

/** El mes de un turno fijo: cada fecha con la cancha que le toca. La usan la confirmación, el alta del Panel y la ficha del grupo. */
export function Mes({ dates, title = 'Ya quedan en la agenda' }: { dates: { date: string; time: string; court: string }[]; title?: string }) {
  if (!dates.length) return null
  return (
    <section className="el-mes">
      <h4>{title}</h4>
      <ol>{dates.map((d) => <li key={d.date + d.time}><b>{fmtDay(d.date)}</b><span>{d.time}</span><em>{d.court}</em></li>)}</ol>
    </section>
  )
}
