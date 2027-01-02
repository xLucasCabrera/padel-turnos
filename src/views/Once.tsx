import { useEffect, useRef, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { COURTS, TIMES, WEEKDAYS, WEEKDAYS_LONG, actions, addDays, addMinutes, blockAt, fmtDay, fromIso, iso, money, normPhone, priceOn, slotAt, slotDate, stateNow, useStore, rememberCode, fmtCode, type Single } from '../store'
import { Sheet, buzz } from '../ui'
import { holidayOf } from '../club'
import { Barra, Resumen, Semana, Semanas, useSinTapar } from './horario'
import { useNow } from '../nexo/persist'
import { ClubLink } from './Club'
import { DemoPago, Procesando, quieto, usePago } from '../pago'
import { MeFields, fmtPhone, loadMe, nameIssue, phoneIssue, saveMe } from './Join'

/** NEXO-2 · Hasta cuándo se puede pedir un turno único. */
const AHEAD = 14
const long = (d: string) => `${WEEKDAYS_LONG[fromIso(d).getDay()]} ${fromIso(d).getDate()}`

/** Turno único: una fecha, un horario libre y tus datos. Lleva su código, para volver a verlo. Se paga entero y recién ahí queda registrado. */
export function Once({ court }: { court: string }) {
  const s = useStore(), now = useNow()
  const dates = Array.from({ length: AHEAD }, (_, i) => iso(addDays(now, i)))
  const isFree = (d: string, t: string) => slotDate(d, t) > now && !slotAt(s, court, d, t)
  const freeOn = (d: string) => TIMES.filter((t) => isFree(d, t)).length
  const [day, setDay] = useState('') // la fecha del horario elegido
  const [abierta, setAbierta] = useState('') // la fecha que se está mirando
  const [sem, setSem] = useState(0)
  const [time, setTime] = useState('')
  const [open, setOpen] = useState(false)
  const [tried, setTried] = useState(false)
  const [clash, setClash] = useState('')
  const [done, setDone] = useState<Single | null>(null)
  const [me] = useState(() => loadMe(s.bookings))
  const [name, setName] = useState(me.name)
  const [phone, setPhone] = useState(() => fmtPhone(me.phone))
  const date = dates.includes(day) ? day : ''
  const ok = !!date && !!time && isFree(date, time)
  const c = COURTS.find((x) => x.id === court)!, price = priceOn(s.settings, date || dates[0])

  // Al reservar, el foco pasa al ticket; al cerrar, vuelve a la página
  const ticket = useRef<HTMLHeadingElement>(null), page = useRef<HTMLDivElement>(null)
  useEffect(() => { if (done) ticket.current?.focus({ preventScroll: true }) }, [done])
  // Al cambiar de cancha se conserva el horario si en esa también está libre
  useEffect(() => { setClash(''); if (time && !isFree(day, time)) { setDay(''); setTime('') } }, [court]) // eslint-disable-line react-hooks/exhaustive-deps
  const semana = dates.slice(sem * 7, sem * 7 + 7), vista = semana.includes(abierta) ? abierta : semana.find((d) => freeOn(d)) ?? semana[0]
  const dias = semana.map((d) => ({ id: d, sub: d === dates[0] ? 'Hoy' : WEEKDAYS[fromIso(d).getDay()], title: String(fromIso(d).getDate()), time: ok && d === date ? time : undefined, full: !freeOn(d), label: long(d) }))
  const horas = TIMES.map((t) => { const f = isFree(vista, t); return { t, taken: !f, label: `${long(vista)} ${t}, ${f ? `libre, hasta ${addMinutes(t, 90)}` : slotDate(vista, t) <= now ? 'ya pasó' : blockAt(s.blocks, court, vista, t) ? 'cerrado' : 'ocupado'}` } })
  const elegida = ok && vista === date ? time : undefined, Long = (d: string) => long(d)[0].toUpperCase() + long(d).slice(1)
  useSinTapar(elegida)

  const { paying, pay, cancel } = usePago()
  const btn = useRef<HTMLButtonElement>(null)
  const save = () => {
    if (done || paying) return
    setTried(true)
    if (nameIssue(name) || phoneIssue(phone)) { requestAnimationFrame(() => document.querySelector<HTMLElement>('.sheet [aria-invalid="true"]')?.focus()); return }
    if (!ok) return taken()
    pay(btn.current, paid)
  }
  const taken = () => { setClash('Ese horario se acaba de ocupar. No se te cobró nada. Elegí otro: tus datos quedan cargados.'); setTime(''); setOpen(false); setTimeout(() => page.current?.focus({ preventScroll: true }), 350) }
  // Pago confirmado: último control de que siga libre (se mira lo guardado en este momento) y recién ahí se registra
  const paid = () => {
    if (slotDate(date, time) <= new Date() || slotAt(stateNow(), court, date, time)) return taken()
    const who = name.trim()
    saveMe({ name, phone })
    const x = actions.addSingle({ courtId: court, date, time, name: who, phone: normPhone(phone) ?? '', price, payment: { paidAt: new Date().toISOString(), method: 'mercadopago', amount: price, name: who } })
    rememberCode(x.code!); setDone(x)
    buzz([12, 70, 18])
  }
  const close = () => { cancel(); setOpen(false); if (done) setTimeout(() => { setDone(null); setDay(''); setTime(''); setTried(false); page.current?.focus({ preventScroll: true }) }, 350) }

  return <>
    <div ref={page} tabIndex={-1} className="el-foco">
      <Semanas value={sem} onPick={setSem} />
      <Semana label="Fecha" dias={dias} dia={vista} onDia={setAbierta} horas={horas} value={elegida}
        onHora={(t) => { setClash(''); if (elegida === t) { setDay(''); setTime('') } else { setAbierta(vista); setDay(vista); setTime(t) } }}
        aviso={clash && <p className="el-aviso" role="alert">{clash}</p>}
        resumen={<Resumen title="Tu turno, una sola vez" turnos={[ok ? { dia: Long(date), hora: time } : { dia: Long(vista) }]} nota={ok ? `${c.name}, de ${time} a ${addMinutes(time, 90)}` : `${c.name}. Tocá un horario, jugás una hora y media`} />} />
    </div>
    <Barra ready={ok} title={ok ? `${Long(date)} a las ${time}` : ''} detalle={`${money(price)} en un solo pago, ${c.name.toLowerCase()}`} onGo={() => setOpen(true)} />

    {done ? <Sheet open={open} onClose={close} title="¡Reservado!" footer={
      <a className="btn btn-primary btn-lg btn-block" href={`https://wa.me/?text=${encodeURIComponent(`¡Jugamos al pádel en Nexo 46! ${long(done.date)} a las ${done.time}, ${c.name}. El turno ya está pago. Código: ${fmtCode(done.code!)}.`)}`} target="_blank" rel="noreferrer"><MessageCircle size={20} /> Avisar por WhatsApp</a>}>
      <div className="r22-done">
        <div className="r22-tk"><h3 ref={ticket} tabIndex={-1} className="r22-tk-t"><span>{long(done.date)}</span> <span>{done.time}</span> <em><i>es tuyo.</i></em></h3><p className="r22-tk-s">{c.name} · a nombre de {done.name}</p></div>
        <dl className="mj1-next"><div><dt>Pagaste</dt><dd>{money(done.price)} <span>en un solo pago</span></dd></div><div><dt>Tu código</dt><dd>{fmtCode(done.code!)} <span>para volver a ver tu turno en Pagar</span></dd></div></dl>
        <p className="muted">¿No podés ir? <ClubLink text={`Hola, soy ${done.name}. Tengo un turno el ${fmtDay(done.date)} a las ${done.time} en la ${c.name} y no puedo ir.`}>Avisale al club por WhatsApp</ClubLink>.</p>
        <div className="r22-done-b"><button type="button" className="btn btn-ghost-dark btn-lg btn-block js-go-group" onClick={close}>Listo</button></div>
      </div>
    </Sheet> : <Sheet open={open && !!date && !!time} onClose={close} title="Reservá el turno" footer={
      <div className="book-foot"><div><strong>{money(price)} <span>el turno</span></strong><small>En un solo pago</small></div>
        <button ref={btn} className="btn btn-primary btn-lg" onClick={save} disabled={paying}>{paying ? <Procesando /> : 'Pagar y reservar'}</button></div>}>
      <div {...quieto(paying)}>
      <p className="sheet-summary">{c.name} · {date && long(date)} · {time}<small>Una sola vez, de {time} a {time && addMinutes(time, 90)}</small></p>
      {date && holidayOf(date) && <p className="r22-hol">Ese día es {holidayOf(date)}: <ClubLink text={`Hola, ¿el club abre el ${fmtDay(date)}? Quiero jugar ese día.`}>confirmá con el club que abre</ClubLink>.</p>}
      <form onSubmit={(e) => { e.preventDefault(); save() }}><MeFields name={name} phone={phone} setName={setName} setPhone={setPhone} tried={tried} hint="El turno queda registrado a tu nombre cuando se confirma el pago. Si cancelás, se pierde y no se devuelve la plata." /><button type="submit" hidden /></form>
      <DemoPago />
      </div>
    </Sheet>}
  </>
}
