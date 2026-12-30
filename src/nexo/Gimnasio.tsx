import { useRef, useState } from 'react'
import { ArrowRight, CalendarPlus } from 'lucide-react'
import cabeza from '../assets/gym-cabeza.webp'
import manana from '../assets/gym-manana.webp'
import tarde from '../assets/gym-tarde.webp'
import noche from '../assets/gym-noche.webp'
import { WEEKDAYS, WEEKDAYS_LONG, WEEK_ORDER, addDays, fmtDay, fromIso, iso, money, normPhone } from '../store'
import { Sheet, buzz } from '../ui'
import { MeFields, loadMe, nameIssue, phoneIssue, saveMe } from '../views/Join'
import { Barra, Hilo, useSinTapar } from '../views/horario'
import '../views/clases.css'
import { GRACE, ISSUE, SLOTS, SLOT_MIN, cap1, closedFor, daysText, firstDate, gym, heldUntil, holds, lastPass, myPlans, rememberPlan, roomFor, slotEnd, slotStart, slotText, useGym, weekLeft, type Gym, type Plan } from './gym'
import { today, useNow } from './persist'
import { Notes, Sure, dayLabel, notify } from './bits'
import { Cierre } from './Cierre'
import './gimnasio.css'

/** El horario como evento que se repite todas las semanas en el calendario del celular. */
function calendar(p: Plan) {
  const z = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const a = slotStart(p.first, p.slot), b = new Date(+a + SLOT_MIN * 60_000)
  // En hora local, sin zona: así el día de la semana no se corre
  const l = (d: Date) => `${iso(d).replace(/-/g, '')}T${String(d.getHours()).padStart(2, '0')}0000`
  const by = p.days.map((d) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(',')
  const url = URL.createObjectURL(new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nexo 46//Gimnasio//ES', 'BEGIN:VEVENT', `UID:${p.id}@nexo46`, `DTSTAMP:${z(new Date())}`, `DTSTART:${l(a)}`, `DTEND:${l(b)}`, `RRULE:FREQ=WEEKLY;BYDAY=${by}`, 'SUMMARY:Gimnasio en Nexo 46', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')], { type: 'text/calendar' }))
  const e = document.createElement('a'); e.href = url; e.download = 'gimnasio-nexo46.ics'; e.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
}
const dia = (d: string) => `${WEEKDAYS_LONG[fromIso(d).getDay()]} ${fromIso(d).getDate()}/${fromIso(d).getMonth() + 1}`


/** Los días en corto, para el tamaño gigante: "Lunes", "Mar y Jue", "Lun Mié Vie", "Lunes a viernes", "Todos los días". */
function cortos(days: number[]) {
  const l = WEEK_ORDER.filter((d) => days.includes(d)), largo = cap1(daysText(l))
  return l.length === 1 || !/,| y /.test(largo) ? largo : l.map((d) => WEEKDAYS[d]).join(l.length === 2 ? ' y ' : ' ')
}
const FRANJAS = [
  { name: 'Mañana', foto: manana, es: (s: string) => s < '12:00' },
  { name: 'Tarde', foto: tarde, es: (s: string) => s >= '12:00' && s < '18:00' },
  { name: 'Noche', foto: noche, es: (s: string) => s >= '18:00' },
]
/** Después de guardar o cambiar, se ve el lugar ya guardado. */
const verMio = () => window.setTimeout(() => document.querySelector('.gy-mio')?.scrollIntoView({ block: 'center' }), 60)
const suave = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

/** El lugar que ya tiene esta persona, con lo que falta pagar y cómo cambiarlo. */
function Mio({ g, p, t, onEdit }: { g: Gym; p: Plan; t: string; onEdit: () => void }) {
  const pass = lastPass(g, p.phone), held = holds(g, p, t), paid = !!pass && pass.until >= t
  const shut = Array.from({ length: 7 }, (_, i) => iso(addDays(fromIso(t), i))).find((d) => p.days.includes(fromIso(d).getDay()) && g.settings.days.includes(fromIso(d).getDay()) && closedFor(g, d, p.slot))
  const leave = () => { const old = gym.leave(p.id); if (old) notify('Listo, liberaste tu lugar', () => { if (!gym.putPlan(old)) notify('No se pudo: ese lugar ya no está libre') }) }
  return (
    <li className={held ? '' : 'is-out'}>
      <strong><span>{cortos(p.days)}</span> <em>{slotText(p.slot)}</em></strong>
      <p>{!held ? 'Se venció y tu lugar quedó libre. Elegí de nuevo tu horario acá abajo.' : paid ? `${p.name}, mes pago hasta el ${dia(pass.until)}.` : `${p.name}, pagás el mes en la recepción. Te guardamos el lugar hasta el ${dia(heldUntil(g, p))}.`}</p>
      {held && shut && <p className="gy-cierra">El {dia(shut)} no abrimos en tu horario: {closedFor(g, shut, p.slot)}</p>}
      <div className="gy-acciones">
        {held && <button type="button" onClick={onEdit}>Cambiar horario</button>}
        {!paid && <Sure className="gy-dejar" yes={held ? '¿Dejar el lugar? Sí' : '¿Sacarlo? Sí'} onYes={leave}>{held ? 'Dejar mi lugar' : 'Sacar'}</Sure>}
      </div>
    </li>
  )
}

/** Días y horario en grande, sobre papel claro. Igual en la pantalla y en la hoja. */
const Elegido = ({ days, slot }: { days: number[]; slot: string | null }) => {
  const d = cortos(days)
  return (
    <p className={`gy-elegido${d.length > 15 ? ' is-largo' : ''}`}>
      <b key={d} className={d ? '' : 'falta'}>{d || 'Tus días'}</b>
      <em key={slot} className={slot ? '' : 'falta'}>{slot ? slotText(slot) : 'y tu horario'}</em>
    </p>
  )
}

export default function Gimnasio() {
  const g = useGym(), now = useNow(), t = today(now)
  const [days, setDays] = useState<number[]>([])
  const [slot, setSlot] = useState<string | null>(null)
  const [ficha, setFicha] = useState(false)
  const [edit, setEdit] = useState<Plan | null>(null)
  const [done, setDone] = useState<Plan | null>(null)
  const [me] = useState(() => loadMe())
  const [name, setName] = useState(me.name), [phone, setPhone] = useState(me.phone)
  const okAt = useRef(0) // doble toque en Guardar: el segundo no cae en Listo
  const [tried, setTried] = useState(false), [err, setErr] = useState('')
  const nameRef = useRef<HTMLInputElement>(null), phoneRef = useRef<HTMLInputElement>(null), caja = useRef<HTMLElement>(null)
  const mine = myPlans(g), open = days.filter((d) => g.settings.days.includes(d)), precio = money(g.settings.priceMonth)
  const same = !!edit && edit.slot === slot && open.length === edit.days.length && open.every((d) => edit.days.includes(d))
  const hay = !!slot && open.length > 0 && roomFor(g, open, slot, edit?.id) > 0
  const first = hay ? firstDate(g, open, slot, now) : null
  const paid = lastPass(g, phone), covered = !!paid && paid.until >= t
  useSinTapar(hay ? slot : undefined)

  const limpiar = () => { setDays([]); setSlot(null); setEdit(null) }
  const change = (p: Plan) => { setEdit(p); setDays(p.days); setSlot(p.slot); caja.current?.scrollIntoView({ behavior: suave(), block: 'start' }) }
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTried(true)
    if (!slot || done || !ficha) return
    if (edit) {
      const bad = gym.move(edit.id, open, slot); if (bad) { setErr(ISSUE[bad]); return }
      setFicha(false); limpiar(); notify('Listo, cambiaste tu horario', () => { if (!gym.putPlan(edit)) notify('No se pudo: tu lugar anterior ya no está libre') }); buzz(12); verMio(); return
    }
    if (nameIssue(name)) return nameRef.current?.focus()
    if (phoneIssue(phone)) return phoneRef.current?.focus()
    const r = gym.join({ days: open, slot, name: name.trim(), phone: normPhone(phone) ?? phone.trim(), by: 'web' })
    if ('issue' in r) { setErr(r.issue === 'dup' ? 'Con ese WhatsApp ya hay un horario guardado. Para cambiarlo, avisale al club.' : ISSUE[r.issue]); return }
    saveMe({ name, phone }); rememberPlan(r.plan.id); okAt.current = Date.now(); setDone(r.plan); setErr(''); buzz([12, 40, 12])
  }
  const close = () => { setFicha(false); if (done) { limpiar(); verMio() } }

  return (
    <div className="nx el gy">
      <header className="view-head el-cabeza">
        <img src={cabeza} alt="" width={1280} height={960} decoding="async" />
        <div className="el-ancho">
          <h1>Gimnasio</h1>
          <p className="gy-que"><b>Tu lugar, todo el mes.</b> Elegís tus días y tu horario, y venís siempre a la misma hora. Hasta {g.settings.capacity} personas por turno.</p>
          <p className="el-precio"><b>{precio}</b> por mes, los días que quieras</p>
        </div>
      </header>

      {mine.length > 0 && <section className="gy-mio" aria-label="Tu lugar"><h2>Tu lugar</h2><ul>{mine.map((p) => <Mio key={p.id} g={g} p={p} t={t} onEdit={() => change(p)} />)}</ul></section>}

      <section className="el-semana gy-semana" ref={caja} aria-label="Elegí tus días y tu horario">
        {edit && <p className="gy-edit"><span>Estás cambiando tu horario.</span><button type="button" onClick={limpiar}>Dejarlo como estaba</button></p>}
        <h2 className="gy-pide">¿Qué días venís?</h2>
        <div className="el-dias" role="group" aria-label="Días de la semana, podés elegir varios">
          {WEEK_ORDER.map((d) => {
            const on = open.includes(d), no = !g.settings.days.includes(d), lleno = !no && !on && !!slot && weekLeft(g, d, slot, edit?.id) < 1
            return <button key={d} type="button" className="el-dia" aria-pressed={on} disabled={no || lleno} aria-label={`${WEEKDAYS_LONG[d]}${no ? ', no abre' : lleno ? `, completo de ${slotText(slot!)}` : ''}`}
              onClick={() => setDays(on ? open.filter((x) => x !== d) : [...open, d])}><b>{WEEKDAYS[d]}</b>{lleno && <span>lleno</span>}</button>
          })}
        </div>
        <div className="el-resumen" aria-live="polite">
          <div><h2>{edit ? 'Tu horario nuevo' : 'Tu horario'}</h2><Elegido days={open} slot={slot} /></div>
          <p className="gy-nota">{!open.length ? (slot ? 'Ahora tocá los días que venís.' : 'Tocá los días que venís. Pueden ser los que quieras, al mismo precio.')
            : !slot ? 'Ahora elegí el horario. Es el mismo todos tus días.'
            : !hay ? 'Ese horario se llenó. Elegí otro.' : same ? 'Este es el que ya tenés. Cambiá los días o el horario.'
            : first ? `${edit ? 'Vale desde' : 'Empezás'} ${first === t ? 'hoy' : `el ${dia(first)}`}. El lugar es tuyo todas las semanas.` : 'Ese horario no tiene fechas abiertas por ahora. Elegí otro.'}</p>
        </div>
        <div className="el-franjas">
          {FRANJAS.map((f, i) => {
            const hs = SLOTS.filter(f.es)
            return (
              <div key={f.name} className={`el-franja is-${i}`} role="group" aria-label={f.name}>
                <img src={f.foto} alt="" width={1100} height={670} decoding="async" />
                <h2>{f.name} <small>de {+hs[0].slice(0, 2)} a {+slotEnd(hs[hs.length - 1]).slice(0, 2)}</small></h2>
                <div className="el-horas" style={{ '--c': hs.length } as React.CSSProperties}>
                  {hs.map((s, k) => {
                    const left = open.length ? roomFor(g, open, s, edit?.id) : Math.max(...g.settings.days.map((d) => weekLeft(g, d, s, edit?.id)), 0)
                    const llenos = open.filter((d) => weekLeft(g, d, s, edit?.id) < 1), off = left < 1
                    const nota = off ? (llenos.length === 1 && open.length > 1 ? `${WEEKDAYS[llenos[0]].toLowerCase()} lleno` : 'completo') : !open.length ? '' : left === 1 ? 'queda 1' : left <= 3 ? `quedan ${left}` : `${left} lugares`
                    const dice = off ? (llenos.length && open.length > 1 ? `completo ${llenos.length === 1 ? 'el' : 'los'} ${daysText(llenos)}` : 'completo') : open.length ? `${left} ${left === 1 ? 'lugar libre' : 'lugares libres'}` : ''
                    return (
                      <button type="button" key={s} className={`el-h${!off && open.length && left <= 3 ? ' is-pocos' : ''}`} style={{ '--i': i * 3 + k } as React.CSSProperties} disabled={off} aria-pressed={!off && slot === s} aria-label={`De ${slotText(s)}${dice ? `, ${dice}` : ''}`}
                        onClick={() => setSlot(slot === s ? null : s)}><b>{slotText(s)}</b>{nota && <small>{nota}</small>}</button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        {hay && <Hilo caja={caja} a='.el-h[aria-pressed="true"]' clave={`${[...open].sort().join('')}${slot}`} />}
      </section>

      <section className="el-pasos" aria-labelledby="gy-como">
        <h2 id="gy-como">Cómo funciona</h2>
        <ol>
          <li><div><h3>Guardás tu lugar</h3><p>Dejás tu nombre y tu WhatsApp. En la web no pagás nada.</p></div></li>
          <li><div><h3>Pagás en la recepción</h3><p>{precio} el primer día que venís, con tarjeta o en efectivo. Si no venís a pagarlo, el lugar se libera.</p></div></li>
          <li><div><h3>Es tuyo todo el mes</h3><p>Los mismos días, a la misma hora. Cuando se cumple el mes tenés {GRACE} días para renovar sin perder el lugar.</p></div></li>
        </ol>
      </section>

      <Barra ready={hay && !!first && !same && !ficha} title={hay ? `${cortos(open)}, ${slotText(slot!).replace(/ /g, '\u00a0')}` : ''} detalle={edit ? 'Tu horario nuevo' : `${precio} por mes`} onGo={() => { setDone(null); setErr(''); setTried(false); setFicha(true) }} />

      <Sheet open={ficha} onClose={close} title={done ? 'Tu lugar está guardado' : edit ? 'Cambiar mi horario' : 'Guardar mi lugar'} className="clh gy-ficha" footer={!done
        ? <button type="submit" form="gy-anotar" className="clh-ir"><b>{edit ? 'Cambiar horario' : 'Guardar mi lugar'}</b><i>{edit ? <ArrowRight size={28} aria-hidden /> : covered ? 'Mes pago' : precio}</i></button>
        : <div onClickCapture={(e) => { if (Date.now() - okAt.current < 450) { e.preventDefault(); e.stopPropagation() } }}>
            <button type="button" className="clh-ir" onClick={() => calendar(done)}><b>A mi calendario</b><i aria-hidden><CalendarPlus size={28} /></i></button>
            <button type="button" className="clh-otro" onClick={close}><span>Listo</span></button>
          </div>}>
        <div className="gy-tarjeta" role={done ? 'status' : undefined}>
          <img src={tarde} alt="" />
          <Elegido days={done?.days ?? open} slot={done?.slot ?? slot} />
          <p>{done ? <>{done.name}, te esperamos {dayLabel(done.first) === fmtDay(done.first) ? `el ${dia(done.first)}` : dayLabel(done.first).toLowerCase()}.</> : first ? <>{edit ? 'Vale desde' : 'Empezás'} {first === t ? 'hoy' : `el ${dia(first)}`}.</> : null}</p>
        </div>
        {!done && (
          <form id="gy-anotar" onSubmit={submit} noValidate>
            {!edit && <MeFields name={name} phone={phone} setName={(v) => { setName(v); setErr('') }} setPhone={(v) => { setPhone(v); setErr('') }} tried={tried} nameRef={nameRef} phoneRef={phoneRef} />}
            {(err || !hay) && <p className="gy-err" role="alert">{err || ISSUE.full}</p>}
            <p className="gy-pago">{edit ? 'Tu lugar de antes queda libre para otra persona.' : covered ? 'Ya tenés el mes pago.' : 'Ahora no pagás nada. El mes se paga en la recepción, el primer día que venís.'}</p>
          </form>
        )}
        {done && <p className="gy-pago">{covered ? 'Tenés el mes pago.' : `${done.first === t ? 'Hoy' : 'Ese día'} pagás el mes en la recepción: ${precio}. Si no venís a pagarlo, el lugar se libera.`}</p>}
      </Sheet>
      <Cierre en="gimnasio" />
      <Notes />
    </div>
  )
}
