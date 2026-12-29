import { Dentro } from './Boton'
import { useRef, useState } from 'react'
import { CalendarCheck, CalendarPlus, Check, X } from 'lucide-react'
import fondo from '../assets/gimnasio.webp'
import hombre from '../assets/capa-pesas.webp'
import './paginas.css'
import { WEEKDAYS, addDays, fmtDay, fromIso, iso, money, normPhone } from '../store'
import { Sheet, buzz } from '../ui'
import { MeFields, loadMe, nameIssue, phoneIssue, saveMe } from '../views/Join'
import { ISSUE, SLOTS, SLOT_MIN, bookIssue, closedFor, gym, leftAt, myVisits, passOn, rememberVisit, slotEnd, slotOverAt, slotStart, slotText, useGym, type Visit } from './gym'
import { today, useNow } from './persist'
import { Notes, Sure, dayLabel, notify, plural } from './bits'
import { Cierre, Meter } from './Cierre'

/** El turno como evento para el calendario del celular. */
function calendar(v: Visit) {
  const z = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const a = slotStart(v.date, v.slot), b = new Date(+a + SLOT_MIN * 60_000)
  const url = URL.createObjectURL(new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nexo 46//Gimnasio//ES', 'BEGIN:VEVENT', `UID:${v.id}@nexo46`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(a)}`, `DTEND:${z(b)}`, 'SUMMARY:Gimnasio en Nexo 46', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')], { type: 'text/calendar' }))
  const l = document.createElement('a'); l.href = url; l.download = 'gimnasio-nexo46.ics'; l.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export default function Gimnasio() {
  const g = useGym(), now = useNow(), t = today(now)
  const days = Array.from({ length: 14 }, (_, i) => iso(addDays(fromIso(t), i)))
  const usable = (d: string) => SLOTS.some((s) => slotStart(d, s) > now && !closedFor(g, d, s))
  const [picked, setPicked] = useState<string | null>(null)
  const date = picked && picked >= t ? picked : days.find(usable) ?? t
  const [slot, setSlot] = useState<string | null>(null)
  const [on, setOn] = useState(t) // el día queda fijo al abrir la hoja: si el turno empieza en el medio, no salta a otro
  const [done, setDone] = useState<Visit | null>(null)
  const [me] = useState(() => loadMe())
  const [name, setName] = useState(me.name), [phone, setPhone] = useState(me.phone)
  const okAt = useRef(0) // doble toque en Reservar: el segundo no cae en Listo
  const [tried, setTried] = useState(false), [err, setErr] = useState('')
  const nameRef = useRef<HTMLInputElement>(null), phoneRef = useRef<HTMLInputElement>(null)
  const mine = myVisits(g, now)
  const mineAt = (s: string) => mine.find((v) => v.date === date && v.slot === s)

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTried(true)
    if (!slot || done) return
    if (nameIssue(name)) return nameRef.current?.focus()
    if (phoneIssue(phone)) return phoneRef.current?.focus()
    const r = gym.book({ date: on, slot, name: name.trim(), phone: normPhone(phone) ?? phone.trim(), by: 'web' })
    if ('issue' in r) { setErr(ISSUE[r.issue]); return }
    saveMe({ name, phone }); rememberVisit(r.visit.id); okAt.current = Date.now(); setDone(r.visit); setErr(''); buzz([12, 40, 12])
  }
  const cancel = (v: Visit) => { const old = gym.drop(v.id); if (old) notify('Listo, liberaste tu lugar', () => { if (!gym.putBack(old)) notify('No se pudo: ese lugar ya no está libre') }); else notify('Ese turno ya cambió: avisale al club') }
  const conviene = Math.floor(g.settings.priceMonth / (g.settings.priceTurn || 1)) + 1 // desde esta cantidad el mes sale menos que pagar turnos sueltos
  const has = passOn(g, phone, on)

  return (
    <div className="nx nx-pub">
      <header className="pg-hero is-gym">
        <img className="pg-fondo" src={fondo} alt="" width={1280} height={960} />
        <h1>Gimnasio</h1><img className="pg-capa" src={hombre} alt="" width={558} height={960} />
        <p>Turnos de 2 horas, hasta {g.settings.capacity} personas.</p>
      </header>

      {mine.length > 0 && (
        <section className="nx-mine" aria-label="Tus turnos">
          <h2>Tus turnos</h2>
          <ul>{mine.map((v) => {
            const started = slotStart(v.date, v.slot) <= now, shut = closedFor(g, v.date, v.slot)
            return <li key={v.id}><span><strong>{dayLabel(v.date)} de {slotText(v.slot)}</strong><small className={shut ? 'is-red' : ''}>{shut ? `El club cerró este turno: ${shut}` : started ? 'Empezó' : v.pay ? 'Ya está pago. Si no podés venir, avisale al club' : v.name}</small></span>
              {!started && !v.pay && <Sure className="nx-btn is-quiet" yes="¿Cancelar? Sí" onYes={() => cancel(v)}><X size={16} aria-hidden /> Cancelar</Sure>}</li>
          })}</ul>
        </section>
      )}

      <section className="nx-sec">
        <h2>Elegí el día</h2>
        <div className="nx-days" role="group" aria-label="Día">
          {days.map((d) => {
            const x = fromIso(d), off = !usable(d), why = off && SLOTS.some((s) => slotStart(d, s) > now && closedFor(g, d, s)) // cerrado: se puede tocar para ver el motivo
            return <button key={d} type="button" aria-pressed={d === date} disabled={off && !why} className={off ? 'is-off' : ''} onClick={() => setPicked(d)} aria-label={`${fmtDay(d)}${off ? ', sin turnos' : ''}`}><small>{d === t ? 'Hoy' : WEEKDAYS[x.getDay()]}</small><b>{x.getDate()}</b></button>
          })}
        </div>
      </section>

      <section className="nx-sec">
        <h2>{dayLabel(date)}, elegí el horario</h2>
        <ul className="nx-slots" key={date}>
          {SLOTS.filter((s) => !slotOverAt(date, s, now)).map((s) => {
            const left = leftAt(g, date, s), closed = closedFor(g, date, s), started = slotStart(date, s) <= now, my = mineAt(s)
            const off = !!closed || started || left === 0 || !!my
            const say = my ? (closed ? `Tenías lugar. ${closed}` : 'Tenés tu lugar') : closed ? closed : started ? 'Ya empezó' : left === 0 ? 'Completo' : left <= 3 ? `${left === 1 ? 'Queda' : 'Quedan'} ${plural(left, 'lugar', 'lugares')}` : `${left} lugares libres`
            return (
              <li key={s}><button type="button" className={`nx-slot${my ? ' is-mine' : ''}${!off && left <= 3 ? ' is-few' : ''}`} disabled={off} onClick={() => { setDone(null); setErr(''); setTried(false); setOn(date); setSlot(s) }}>
                <span className="nx-slot-h"><b>{s.slice(0, 2)}</b><small>a {slotEnd(s).slice(0, 2)} h</small></span>
                <span className="nx-slot-t"><strong>{my && <Check size={18} aria-hidden />}{say}</strong>{!closed && <Meter free n={g.settings.capacity - left} of={g.settings.capacity} />}</span>
              </button></li>
            )
          })}
        </ul>
        {SLOTS.every((s) => slotOverAt(date, s, now)) && <p className="nx-empty">Por hoy no quedan turnos. Elegí otro día.</p>}
      </section>

      <section className="nx-price" aria-label="Precios">
        <div><small>Por turno</small><b>{money(g.settings.priceTurn)}</b></div>
        <div><small>Por mes</small><b>{money(g.settings.priceMonth)}</b></div>
        <p>{conviene > 1 && conviene < 31 && <><strong>Desde {conviene} veces por mes, te conviene el mes.</strong> </>}Pagás en la recepción cuando venís.</p>
      </section>

      <Sheet open={!!slot} onClose={() => setSlot(null)} title={done ? 'Tu lugar está reservado' : 'Reservar lugar'}>
        <div className="nx nx-sheet">
          {slot && !done && (
            <form onSubmit={submit} noValidate>
              <p className="nx-when"><b>{dayLabel(on)}{dayLabel(on) !== fmtDay(on) && <small>{fmtDay(on)}</small>}</b><b>{slotText(slot)} h</b></p>
              <MeFields name={name} phone={phone} setName={(v) => { setName(v); setErr('') }} setPhone={(v) => { setPhone(v); setErr('') }} tried={tried} nameRef={nameRef} phoneRef={phoneRef} />
              {err && <p className="nx-err" role="alert">{err}</p>}
              <button type="submit" className="nx-cta"><Dentro icono={CalendarCheck} flecha={false}>Reservar mi lugar</Dentro><b>{has ? 'Mes pago' : money(g.settings.priceTurn)}</b></button>
              {!err && bookIssue(g, on, slot, '', 'web', now) && <p className="nx-err" role="alert">{ISSUE[bookIssue(g, on, slot, '', 'web', now)!]}</p>}
            </form>
          )}
          {slot && done && (
            <div className="nx-ok" onClickCapture={(e) => { if (Date.now() - okAt.current < 450) { e.preventDefault(); e.stopPropagation() } }}>
              <p className="nx-when"><b>{dayLabel(done.date)}<small>{fmtDay(done.date)}</small></b><b>{slotText(done.slot)} h</b></p>
              <p>{done.name}, te esperamos. {passOn(g, done.phone, done.date) ? 'Tenés el mes pago.' : `Pagás ${money(done.price)} en la recepción.`} Si no podés venir, cancelá desde esta pantalla y otro usa tu lugar.</p>
              <button type="button" className="nx-btn is-wide" onClick={() => calendar(done)}><CalendarPlus size={18} aria-hidden /> Agregar a mi calendario</button>
              <button type="button" className="nx-cta" onClick={() => setSlot(null)}><Dentro icono={Check} flecha={false}>Listo</Dentro></button>
            </div>
          )}
        </div>
      </Sheet>
      <Cierre en="gimnasio" />
      <Notes />
    </div>
  )
}
