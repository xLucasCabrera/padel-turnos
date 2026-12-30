import { Dentro } from './Boton'
import { useRef, useState } from 'react'
import { CalendarCheck, CalendarPlus, Check, Repeat2, X } from 'lucide-react'
import fondo from '../assets/gimnasio.webp'
import hombre from '../assets/capa-pesas.webp'
import './paginas.css'
import './horario.css'
import { WEEKDAYS, WEEKDAYS_LONG, WEEK_ORDER, addDays, fmtDay, fromIso, iso, money, normPhone } from '../store'
import { Sheet, buzz } from '../ui'
import { MeFields, loadMe, nameIssue, phoneIssue, saveMe } from '../views/Join'
import { ISSUE, SLOTS, SLOT_MIN, closedFor, daysText, firstDate, gym, heldUntil, holds, lastPass, myPlans, planText, rememberPlan, roomFor, slotEnd, slotStart, slotText, useGym, weekLeft, type Gym, type Plan } from './gym'
import { today, useNow } from './persist'
import { Notes, Sure, dayLabel, notify } from './bits'
import { Cierre, Meter } from './Cierre'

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

function Mio({ g, p, t, onEdit }: { g: Gym; p: Plan; t: string; onEdit: () => void }) {
  const pass = lastPass(g, p.phone), held = holds(g, p, t), paid = !!pass && pass.until >= t
  const shut = Array.from({ length: 7 }, (_, i) => iso(addDays(fromIso(t), i))).find((d) => p.days.includes(fromIso(d).getDay()) && g.settings.days.includes(fromIso(d).getDay()) && closedFor(g, d, p.slot))
  const leave = () => { const old = gym.leave(p.id); if (old) notify('Listo, liberaste tu lugar', () => { if (!gym.putPlan(old)) notify('No se pudo: ese lugar ya no está libre') }) }
  return (
    <li className={held ? '' : 'is-out'}>
      <span><strong>{planText(p)}</strong>
        <small>{!held ? 'Se venció y tu lugar quedó libre. Elegí de nuevo tu horario.' : paid ? `${p.name}, mes pago hasta el ${dia(pass.until)}` : `${p.name}, pagás el mes en la recepción. Te guardamos el lugar hasta el ${dia(heldUntil(g, p))}`}</small>
        {held && shut && <small className="is-red">El {dia(shut)} no abrimos en tu horario: {closedFor(g, shut, p.slot)}</small>}</span>
      <div className="gh-acts">
        {held && <button type="button" className="nx-btn" onClick={onEdit}><Repeat2 size={18} aria-hidden /> Cambiar</button>}
        {!paid && <Sure className="nx-btn is-quiet" yes={held ? '¿Dejar el lugar? Sí' : '¿Sacarlo? Sí'} onYes={leave}><X size={16} aria-hidden /> {held ? 'Dejar mi lugar' : 'Sacar'}</Sure>}
      </div>
    </li>
  )
}

export default function Gimnasio() {
  const g = useGym(), now = useNow(), t = today(now)
  const [days, setDays] = useState<number[]>([])
  const [slot, setSlot] = useState<string | null>(null)
  const [edit, setEdit] = useState<Plan | null>(null)
  const [done, setDone] = useState<Plan | null>(null)
  const [me] = useState(() => loadMe())
  const [name, setName] = useState(me.name), [phone, setPhone] = useState(me.phone)
  const okAt = useRef(0) // doble toque en Guardar: el segundo no cae en Listo
  const [tried, setTried] = useState(false), [err, setErr] = useState('')
  const nameRef = useRef<HTMLInputElement>(null), phoneRef = useRef<HTMLInputElement>(null), pick = useRef<HTMLElement>(null)
  const mine = myPlans(g), open = days.filter((d) => g.settings.days.includes(d))
  const first = slot && open.length ? firstDate(g, open, slot, now) : null
  const paid = lastPass(g, phone), covered = !!paid && paid.until >= t

  const change = (p: Plan) => { setEdit(p); setDays(p.days); pick.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }) }
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTried(true)
    if (!slot || done) return
    if (edit) {
      const bad = gym.move(edit.id, open, slot); if (bad) { setErr(ISSUE[bad]); return }
      setSlot(null); setEdit(null); setDays([]); notify('Listo, cambiaste tu horario', () => { if (!gym.putPlan(edit)) notify('No se pudo: tu lugar anterior ya no está libre') }); buzz(12); window.scrollTo({ top: 0 }); return
    }
    if (nameIssue(name)) return nameRef.current?.focus()
    if (phoneIssue(phone)) return phoneRef.current?.focus()
    const r = gym.join({ days: open, slot, name: name.trim(), phone: normPhone(phone) ?? phone.trim(), by: 'web' })
    if ('issue' in r) { setErr(r.issue === 'dup' ? 'Con ese WhatsApp ya hay un horario guardado. Para cambiarlo, avisale al club.' : ISSUE[r.issue]); return }
    saveMe({ name, phone }); rememberPlan(r.plan.id); okAt.current = Date.now(); setDone(r.plan); setErr(''); buzz([12, 40, 12])
  }
  const close = () => { setSlot(null); if (done) setDays([]) }

  return (
    <div className="nx nx-pub">
      <header className="pg-hero is-gym">
        <img className="pg-fondo" src={fondo} alt="" width={1280} height={960} />
        <h1>Gimnasio</h1><img className="pg-capa" src={hombre} alt="" width={558} height={960} />
        <p>Elegís tus días y tu horario, y ese lugar es tuyo todo el mes. Hasta {g.settings.capacity} personas por turno.</p>
      </header>

      {mine.length > 0 && <section className="nx-mine gh-mio" aria-label="Tu horario"><h2>Tu horario</h2><ul>{mine.map((p) => <Mio key={p.id} g={g} p={p} t={t} onEdit={() => change(p)} />)}</ul></section>}

      <section className="nx-price gh-precio" aria-label="Precio">
        <div><small>Por mes</small><b>{money(g.settings.priceMonth)}</b></div>
        <p>Se paga en la recepción, con tarjeta o como te quede cómodo. El precio es el mismo, elijas los días que elijas.</p>
      </section>

      <section className="nx-sec gh-elegir" ref={pick}>
        {edit && <p className="gh-edit"><span>Estás cambiando tu horario de {daysText(edit.days)}, de {slotText(edit.slot)}.</span><button type="button" className="nx-btn is-quiet" onClick={() => { setEdit(null); setDays([]) }}>No cambiar</button></p>}
        <h2>¿Qué días venís?</h2>
        <div className="nx-days gh-dias" role="group" aria-label="Días de la semana">
          {WEEK_ORDER.map((d) => { const off = !g.settings.days.includes(d); return <button key={d} type="button" disabled={off} aria-pressed={open.includes(d)} aria-label={`${WEEKDAYS_LONG[d]}${off ? ', no abre' : ''}`} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}><b>{WEEKDAYS[d]}</b></button> })}
        </div>
      </section>

      <section className="nx-sec">
        <h2>¿En qué horario?</h2>
        <p className="gh-guia" aria-live="polite">{open.length ? `Lugares libres ${open.length === 7 ? 'todos los días' : open.length > 3 && !daysText(open).includes(',') ? `de ${daysText(open)}` : `los ${daysText(open)}`}.` : 'Primero elegí tus días y te mostramos dónde hay lugar.'}</p>
        <ul className="nx-slots">
          {SLOTS.map((s) => {
            const left = roomFor(g, open, s, edit?.id), full = open.filter((d) => weekLeft(g, d, s, edit?.id) < 1), same = edit?.slot === s && open.length === edit.days.length && open.every((d) => edit.days.includes(d))
            const off = !open.length || left < 1 || same
            const semana = g.settings.days.map((d) => weekLeft(g, d, s)), hi = Math.max(...semana), lo = Math.min(...semana)
            const say = !open.length ? (hi < 1 ? 'Completo' : lo === hi ? `${hi} lugares libres` : `Hasta ${hi} lugares, según el día`) : same ? 'Tu horario de ahora' : left < 1 ? (full.length === open.length ? 'Completo' : `Completo ${full.length === 1 ? 'el' : 'los'} ${daysText(full)}`) : left <= 3 ? (left === 1 ? 'Queda 1 lugar' : `Quedan ${left} lugares`) : `${left} lugares libres`
            return (
              <li key={s}><button type="button" className={`nx-slot${same ? ' is-mine' : ''}${!off && left <= 3 ? ' is-few' : ''}`} disabled={off} onClick={() => { setDone(null); setErr(''); setTried(false); setSlot(s) }}>
                <span className="nx-slot-h"><b>{s.slice(0, 2)}</b><small>a {slotEnd(s).slice(0, 2)} h</small></span>
                <span className="nx-slot-t"><strong>{say}</strong>{open.length > 0 && !same && <Meter free n={g.settings.capacity - left} of={g.settings.capacity} />}</span>
              </button></li>
            )
          })}
        </ul>
      </section>

      <Sheet open={!!slot} onClose={close} title={done ? 'Tu lugar está guardado' : edit ? 'Cambiar mi horario' : 'Guardar mi lugar'}>
        <div className="nx nx-sheet">
          {slot && !done && (
            <form onSubmit={submit} noValidate>
              <p className="nx-when gh-when"><b>{daysText(open)}</b><b>{slotText(slot)} h</b></p>
              {first && <p className="gh-desde">{edit ? 'Vale desde' : 'Empezás'} {first === t ? 'hoy' : `el ${dia(first)}`}.</p>}
              {!edit && <MeFields name={name} phone={phone} setName={(v) => { setName(v); setErr('') }} setPhone={(v) => { setPhone(v); setErr('') }} tried={tried} nameRef={nameRef} phoneRef={phoneRef} />}
              {err && <p className="nx-err" role="alert">{err}</p>}
              {!err && roomFor(g, open, slot, edit?.id) < 1 && <p className="nx-err" role="alert">{ISSUE.full}</p>}
              <button type="submit" className="nx-cta"><Dentro icono={CalendarCheck} flecha={false}>{edit ? 'Cambiar horario' : 'Guardar mi lugar'}</Dentro>{!edit && <b>{covered ? 'Mes pago' : money(g.settings.priceMonth)}</b>}</button>
              {!edit && !covered && <p className="gh-nota">Ahora no pagás nada. El mes se paga en la recepción, el primer día que venís.</p>}
            </form>
          )}
          {slot && done && (
            <div className="nx-ok" onClickCapture={(e) => { if (Date.now() - okAt.current < 450) { e.preventDefault(); e.stopPropagation() } }}>
              <p className="nx-when gh-when"><b>{daysText(done.days)}</b><b>{slotText(done.slot)} h</b></p>
              <p>{done.name}, te esperamos {dayLabel(done.first) === fmtDay(done.first) ? `el ${dia(done.first)}` : dayLabel(done.first).toLowerCase()}. {covered ? 'Tenés el mes pago.' : `${done.first === t ? 'Hoy' : 'Ese día'} pagás el mes en la recepción: ${money(g.settings.priceMonth)}. Si no venís a pagarlo, el lugar se libera.`}</p>
              <button type="button" className="nx-btn is-wide" onClick={() => calendar(done)}><CalendarPlus size={18} aria-hidden /> Agregar a mi calendario</button>
              <button type="button" className="nx-cta" onClick={() => { close(); window.scrollTo({ top: 0 }) }}><Dentro icono={Check} flecha={false}>Listo</Dentro></button>
            </div>
          )}
        </div>
      </Sheet>
      <Cierre en="gimnasio" />
      <Notes />
    </div>
  )
}
