import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRightLeft, Ban, Banknote, CalendarPlus, Check, ChevronLeft, ChevronRight, Copy, CreditCard, Download, Lock, MessageCircle, Minus, RotateCcw, Trash2, Undo2, X } from 'lucide-react'
import {
  monthOf, futurePaid, scheduleText, canReschedule, FALTAS, reglaFaltas, losDias, absencesWith, canMarkAbsent, markAbsent, classEnd,
  paymentGroups, monthName, titular, turnStatus, timeOn, COURTS, TIMES, WEEKDAYS, WEEKDAYS_LONG, WEEK_ORDER, actions, addDays, addMinutes, blockText, fmtDay, fromIso, iso, money, payKey, playerAt, slotAt,
  slotDate, useStore, CLASSES, classKey, blockAt, classPrice, classPriceOn, waitlistFor, oweOn, priceOn, missingParts, allOccurrencesInWeek, blockHits, cashOut, classById, countText, courtOn, creditsOf, dayCount, goneBookings, normPhone, owedOf, slotLive, freeLane, courtOfLane, voidPays,
  type Block, type BlockHit, type FixedBooking, type PayRef, type Payment, type ClassSlot, type Single,
} from '../store'
import { MoneyInput, Sheet, initials, shieldTaps, waLink } from '../ui'
import { cobrarCon } from '../undo'
import { joinUrl } from './Pay'
import { Mes } from './elegir'
import { CambiarFecha } from './CambiarFecha'
import { useEdgeFade, useMob } from './AdminLists'

const courtName = (id: string) => COURTS.find((c) => c.id === id)!.name
const todayIso = () => iso(new Date())

/** Confirmación en dos toques que un doble toque no atraviesa: el "Sí" aparece donde estaba el dedo,
 *  así que recién acepta el toque pasado medio segundo. Si no se confirma, vuelve solo. */
export function ConfirmButton({ className = 'icon-btn', label, yes, onConfirm, children }: { className?: string; label?: string; yes: string; onConfirm: () => void; children: ReactNode }) {
  const [asking, setAsking] = useState(false)
  const armed = useRef(false)
  useEffect(() => {
    if (!asking) return
    armed.current = false
    const arm = setTimeout(() => { armed.current = true }, 500)
    const back = setTimeout(() => setAsking(false), 6000)
    return () => { clearTimeout(arm); clearTimeout(back) }
  }, [asking])
  return asking
    ? <button className="btn btn-sm btn-due confirm-yes" autoFocus onBlur={() => setAsking(false)} onClick={() => { if (!armed.current) return; setAsking(false); onConfirm() }}>{yes}</button>
    : <button className={className} aria-label={label} onClick={() => setAsking(true)}>{children}</button>
}

/* ───────────── Agenda: turnos fijos, sueltos y bloqueos ───────────── */
export type Focus = { date: string; open?: string }
export function Agenda({ ws, start = null, focus }: { ws: Date; start?: 'single' | 'block' | null; focus?: Focus | null }) {
  const store = useStore()
  // Con los suspendidos: la fila lo dice en vez de desaparecer
  const occ = useMemo(() => store.bookings.flatMap((b) => allOccurrencesInWeek(b, ws).map((date) => ({ b, date }))), [store.bookings, store.moved, iso(ws)]) // eslint-disable-line react-hooks/exhaustive-deps
  const { payments, singles, blocks } = store
  const [sheet, setSheet] = useState<'single' | 'block' | null>(start)
  // MJ3-operacion · ficha de un turno fijo o de una clase, abierta desde su renglón
  const [open, setOpen] = useState<{ b: FixedBooking; date: string } | { k: ClassSlot; date: string } | { s: Single } | { bl: Block } | null>(() => {
    // "Ver" desde el buscador o desde una deuda abre directo la ficha
    if (!focus?.open) return null
    const s = store.singles.find((x) => x.id === focus.open); if (s) return { s }
    const b = store.bookings.find((x) => x.id === focus.open); if (b) return { b, date: focus.date }
    const k = CLASSES.find((x) => x.id === focus.open); return k ? { k, date: focus.date } : null
  })
  const mob = useMob()
  const [more, setMore] = useState('') // PM2-1 día con la lista entera a la vista (celular)
  // Día elegido: hoy si cae en la semana mostrada; si no, toda la semana
  const days = WEEK_ORDER.map((wd) => iso(addDays(ws, (wd + 6) % 7)))
  const [pick, setPick] = useState<string>(focus?.date ?? '')
  const day = pick === 'all' || days.includes(pick) ? pick : days.includes(todayIso()) ? todayIso() : 'all'
  // El día elegido queda a la vista en la fila de días (en celular la fila se desliza de costado)
  const daysRow = useEdgeFade<HTMLDivElement>() // PR6-06 degradé del lado donde siguen los días
  useEffect(() => {
    const row = daysRow.current, on = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!row || !on) return
    /* PR9-06 Si el día elegido no se ve entero, la tira se acomoda con el día anterior como primer botón entero (y una
     * franja desvanecida del que sigue antes): ya no queda un botón cortado a la mitad ("UE 10") al abrir la Agenda. */
    const chips = [...row.children] as HTMLElement[], i = chips.indexOf(on), x0 = row.getBoundingClientRect().left - row.scrollLeft
    const pos = (c: HTMLElement) => c.getBoundingClientRect().left - x0
    const pad = parseFloat(getComputedStyle(row).scrollPaddingLeft) || 0
    const left = pos(on), right = left + on.offsetWidth
    if (left < row.scrollLeft + pad || right > row.scrollLeft + row.clientWidth - 40) row.scrollLeft = i <= 1 ? 0 : pos(chips[i - 1]) - pad
  }, [day])
  const isOff = (c: string, d: string, t: string) => !!blockAt(blocks, c, d, t)

  return (
    <section className="agenda">
      <div className="agenda-actions">
        <button className="btn btn-primary" onClick={() => setSheet('single')}><CalendarPlus size={18} /> Turno suelto</button>
        <button className="btn btn-ghost-dark" onClick={() => setSheet('block')}><Ban size={18} /> Bloquear cancha</button>
      </div>

      <div className="agenda-days" ref={daysRow} role="group" aria-label="Día">
        <button className="chip" aria-pressed={day === 'all'} onClick={() => { setPick('all'); setMore('') }}>Semana</button>
        {days.map((d, i) => (
          <button key={d} className="chip agenda-daychip" aria-pressed={day === d} onClick={() => { setPick(d); setMore('') }} aria-label={`${fmtDay(d)}, ${countText(dayCount(store, d))}`}>
            {WEEKDAYS[WEEK_ORDER[i]]} <small>{fromIso(d).getDate()}</small>
          </button>
        ))}
      </div>

      {WEEK_ORDER.map((wd) => {
        const date = iso(addDays(ws, (wd + 6) % 7))
        if (day !== 'all' && day !== date) return null
        const items = [
          ...occ.filter((o) => o.date === date).map((o) => ({ t: timeOn(o.b, o.date), c: courtName(courtOn(o.b, o.date)), k: `f${o.b.id}`, el: (
            <div key={`f${o.b.id}`} className={`agenda-item card ${turnStatus(store, o.b, o.date) === 'late' ? 'due' : turnStatus(store, o.b, o.date) === 'suspended' ? 'r22-off' : ''}`}>
              <span className="time">{timeOn(o.b, o.date)}</span>
              <div className="pname"><strong>{o.b.group}</strong><small>{courtName(courtOn(o.b, o.date))} · turno fijo · titular {titular(o.b).name}</small>{slotLive(o.date, timeOn(o.b, o.date)) && turnStatus(store, o.b, o.date) !== 'suspended' && <span className="r22-now">Jugando ahora</span>}{/* P4-03 Aviso de vencido en su propio renglón, como sello rojo */}{turnStatus(store, o.b, o.date) === 'late' && <span className="due-text due-tag">Vencido, lo debe el titular</span>}</div>
              <button className="mj3-op-open" onClick={() => setOpen({ b: o.b, date: o.date })} aria-label={`Ver ${o.b.group}: jugadores, cobrar y recordar`}>
                {turnStatus(store, o.b, o.date) === 'released' ? <span className="badge">Liberado</span> : turnStatus(store, o.b, o.date) === 'suspended' ? <span className="badge">Suspendido</span> : store.absent?.[`${o.b.id}|${o.date}`] ? <span className="badge">No vino</span> : missingParts(payments, o.b, o.date).length ? <span className="pm-tag">Sin pagar</span> : <span className="paid-chip"><Check size={15} /> Pago</span>}
                <ChevronRight size={18} aria-hidden />
              </button>
            </div>
          ) })),
          ...singles.filter((x) => x.date === date).map((x) => ({ t: x.time, c: courtName(x.courtId), k: x.id, el: (
            <div key={x.id} className={`agenda-item card single ${isOff(x.courtId, x.date, x.time) ? 'r22-off' : !x.payment && slotDate(x.date, x.time) <= new Date() ? 'due' : ''}`}>
              <span className="time">{x.time}</span>
              <div className="pname"><strong>{x.name}</strong><small>{courtName(x.courtId)} · turno suelto<span className="ag-sep"> · </span>{/* PR9-05 el monto en su propio renglón en el celular */}<span className="ag-cash">{isOff(x.courtId, x.date, x.time) ? 'suspendido' : x.payment ? money(x.price) : slotDate(x.date, x.time) <= new Date() ? <span className="due-text">Debe {money(x.price)}</span> : `a cobrar ${money(x.price)}`}</span></small></div>
              {mob || x.payment || isOff(x.courtId, x.date, x.time) ? (
                <button className="mj3-op-open" onClick={() => setOpen({ s: x })} aria-label={`Ver el turno suelto de ${x.name}: cobrar, cambiar o cancelar`}>
                  {isOff(x.courtId, x.date, x.time) ? <span className="badge">Suspendido</span> : x.payment ? <span className="paid-chip">{x.payment.method === 'efectivo' ? <Banknote size={15} /> : <CreditCard size={15} />} Pagó</span> : <span className="pm-tag">A cobrar</span>}
                  <ChevronRight size={18} aria-hidden />
                </button>
              ) : (
                <div className="row-actions">
                  {x.phone && <a className="icon-btn" href={waLink(x.phone, singleReminder(x))} target="_blank" rel="noopener noreferrer" aria-label={`Recordarle el turno a ${x.name} por WhatsApp`}><MessageCircle size={18} /></a>}
                  <ConfirmButton label={`Cancelar el turno de ${x.name}`} yes="¿Cancelar? Sí" onConfirm={() => actions.cancelSingle(x.id)}><X size={18} /></ConfirmButton>
                  <button className="icon-btn" onClick={() => setOpen({ s: x })} aria-label={`Cambiar el turno de ${x.name} de día, hora o cancha`}><ArrowRightLeft size={18} /></button>
                  <button className="btn btn-sm btn-primary" onClick={() => { if (document.body.classList.contains('tap-shield')) return; cobrarCon(x.name, x.price, () => actions.paySingle(x.id, 'efectivo')); shieldTaps() }}>Cobrar</button>
                </div>
              )}
            </div>
          ) })),
          ...CLASSES.filter((k) => k.weekday === fromIso(date).getDay()).map((k) => {
            const off = isOff(k.courtId, date, k.time)
            const people = store.signups[classKey(k.id, date)] ?? []
            const owe = people.filter((p) => !p.payment).length
            const late = !off && owe > 0 && slotDate(date, k.time) <= new Date()
            const wait = waitlistFor(classKey(k.id, date)).length
            return { t: k.time, c: courtName(k.courtId), k: `k${k.id}`, el: (
              <div key={`k${k.id}`} className={`agenda-item card class-row ${off ? 'r22-off' : late ? 'due' : ''}`}>
                <span className="time">{k.time}</span>
                <div className="pname"><strong>Clase de {k.level.toLowerCase()}</strong><small>{courtName(k.courtId)} · profe {k.coach} · {people.length}/{k.capacity} anotados{off ? ' · suspendida' : owe ? <> · <span className={late ? 'due-text' : ''}>{owe} sin pagar</span></> : ''}{wait ? ` · ${wait} en espera` : ''}</small></div>
                <button className="mj3-op-open" onClick={() => setOpen({ k, date })} aria-label={`Ver la clase de ${k.level.toLowerCase()}: anotados y lista de espera`}>
                  {off ? <span className="badge">Suspendida</span> : <PayDots paid={Array.from({ length: k.capacity }, (_, i) => !!people[i]?.payment)} />}
                  <ChevronRight size={18} aria-hidden />
                </button>
              </div>
            ) }
          }),
          ...blocks.filter((x) => x.date === date).map((x) => ({ t: x.times[0], c: COURTS.find((c) => c.id === x.courtIds[0])?.name ?? '', k: x.id, el: (
            <div key={x.id} className="agenda-item card blocked">
              <span className="time"><Lock size={16} /></span>
              <div className="pname"><strong>{x.reason}</strong><small>{blockText(x).split(' · ')[0].replace(`, ${fmtDay(x.date)}`, '')}</small></div>
              <button className="btn btn-sm btn-ghost-dark" onClick={() => setOpen({ bl: x })}>A quién avisar</button>
              <ConfirmButton label={`Quitar el bloqueo: ${x.reason}`} yes="¿Quitar? Sí" onConfirm={() => actions.removeBlock(x.id)}><Trash2 size={18} /></ConfirmButton>
            </div>
          ) })),
        ].sort((a, b) => a.t.localeCompare(b.t) || (a.c ?? '').localeCompare(b.c ?? '')) // ADMIN-6 a la misma hora, por cancha (igual que Hoy)
        if (!items.length) return day === date ? <p key={wd} className="empty">No hay turnos este día.</p> : null
        // PM2-1 En el celular: 8 filas del día (3 por día en "Semana") y el resto con "Ver más"
        const cap = !mob || more === date ? items.length : 8
        // PM2-1 "Semana" en el celular: un renglón por día con cuántos turnos tiene; al tocarlo se abre ese día
        if (mob && day === 'all') return (
          <button key={wd} className="pm-weekday" onClick={() => { setPick(date); setMore('') }}>
            <strong>{fmtDay(date)}</strong><span>{countText(dayCount(store, date))}</span><ChevronRight size={18} aria-hidden />
          </button>
        )
        return (
          <div key={wd} className="agenda-day">
            <h3>{fmtDay(date)} <span className="muted">· {countText(dayCount(store, date))}</span></h3>
            {items.slice(0, cap).map((x) => x.el)}
            {items.length > cap && <button className="btn btn-ghost-dark btn-block pm-more" onClick={() => setMore(date)}>Ver más ({items.length - cap})</button>}
          </div>
        )
      })}

      {sheet === 'single' && <SingleSheet onClose={() => setSheet(null)} />}
      {sheet === 'block' && <BlockSheet onClose={() => setSheet(null)} />}
      {open && 'b' in open && <TurnSheet b={open.b} date={open.date} onClose={() => setOpen(null)} />}
      {open && 'k' in open && <ClassSheet k={open.k} date={open.date} onClose={() => setOpen(null)} />}
      {open && 's' in open && <SingleInfoSheet id={open.s.id} onClose={() => setOpen(null)} />}
      {open && 'bl' in open && <BlockHitsSheet bl={open.bl} onClose={() => setOpen(null)} />}
    </section>
  )
}

/* ───────────── MJ3-operacion · Fichas desde la Agenda ───────────── */
const first = (name: string) => name.split(' ')[0]
const fmtCode = (code: string) => `${code.slice(0, 3)}-${code.slice(3)}`
const singleReminder = (x: Single) =>
  `Hola ${first(x.name)}! Te esperamos el ${fmtDay(x.date)} a las ${x.time} en la ${courtName(x.courtId)} de Nexo 46.${x.payment ? '' : ` El turno es de ${money(x.price)} y se paga en el club.`}`
const WaBtn = ({ phone, text, label, children }: { phone: string; text: string; label: string; children?: ReactNode }) =>
  phone ? <a className={children ? 'btn btn-sm btn-ghost-dark mj3-op-wa' : 'icon-btn mj3-op-wa'} href={waLink(phone, text)} target="_blank" rel="noopener noreferrer" aria-label={label}><MessageCircle size={18} />{children}</a> : null

/** Horarios libres de una cancha en una fecha (todavía no empezaron). */
const freeTimes = (s: ReturnType<typeof useStore>, court: string, date: string) => TIMES.filter((t) => slotDate(date, t) > new Date() && !slotAt(s, court, date, t))

/** PM2-1 / R22 · Ficha de un turno suelto: cobrar, recordar, pasarlo a otra cancha u horario, o cancelarlo (también si ya está pago). */
export function SingleInfoSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const store = useStore()
  const x = store.singles.find((y) => y.id === id)
  const last = useRef(x)
  if (x) last.current = x
  const s = last.current
  const [to, setTo] = useState<{ courtId: string; date: string; time: string } | null>(null)
  if (!s) return null
  const off = blockAt(store.blocks, s.courtId, s.date, s.time)
  const started = slotDate(s.date, s.time) <= new Date()
  const late = !off && !s.payment && started
  const paid = s.payment ? s.payment.amount ?? s.price : 0
  const free = to ? freeTimes(store, to.courtId, to.date) : []
  const time = to && free.includes(to.time) ? to.time : free[0] ?? ''
  const foot = !x ? undefined : to ? (
    <div className="mj3-op-foot">
      <button className="btn btn-ghost-dark btn-lg" onClick={() => setTo(null)}>Volver</button>
      <button className="btn btn-primary btn-lg" disabled={!time} onClick={() => { if (actions.moveSingle(s.id, { ...to, time })) setTo(null) }}><Check size={20} /> Pasar el turno acá</button>
    </div>
  ) : s.payment ? <p className="mj3-op-ok" role="status"><Check size={18} /> Pagó {money(paid)} · {s.payment.method === 'efectivo' ? 'efectivo' : 'Mercado Pago'}.</p> : off ? undefined : (
    <div className="mj3-op-foot">
      <WaBtn phone={s.phone} text={singleReminder(s)} label={`Recordarle el turno a ${s.name} por WhatsApp`}>Recordar</WaBtn>
      <button className="btn btn-primary btn-lg" onClick={() => { if (document.body.classList.contains('tap-shield')) return; cobrarCon(s.name, s.price, () => actions.paySingle(s.id, 'efectivo')); shieldTaps() }}><Banknote size={20} /> Cobrar {money(s.price)}</button>
    </div>
  )
  return (
    <Sheet open={!!x} onClose={onClose} title={to ? 'Cambiar el turno' : s.name} footer={foot}>
      <p className="mj3-op-sub">{to ? `${s.name} · ahora: ` : ''}{courtName(s.courtId)} · {fmtDay(s.date)} · {s.time} a {addMinutes(s.time, 90)}{to ? '' : ' · turno suelto'}</p>
      {to ? <>
        <div className="seg-plain" role="group" aria-label="Cancha">
          {COURTS.map((c) => <button key={c.id} className="chip" aria-pressed={to.courtId === c.id} onClick={() => setTo({ ...to, courtId: c.id })}>{c.name}</button>)}
        </div>
        <div className="filter-row">
          <label className="field"><span>Fecha</span>
            <input type="date" value={to.date} min={todayIso()} onChange={(e) => e.target.value && e.target.value >= todayIso() && setTo({ ...to, date: e.target.value })} /></label>
          <label className="field"><span>Horario libre</span>
            <select value={time} onChange={(e) => setTo({ ...to, time: e.target.value })}>{free.length ? free.map((t) => <option key={t}>{t}</option>) : <option value="">No hay libres</option>}</select></label>
        </div>
        <p className="hint">{s.payment ? 'Lo que pagó sigue valiendo para la fecha nueva.' : 'El precio no cambia.'} Avisale por WhatsApp cuando lo cambies.</p>
      </> : <>
        {off && <p className="note card">Suspendido: la cancha está cerrada por {off.reason.toLowerCase()}. No se cobra.{paid ? ' Lo que pagó está en Plata, Devoluciones.' : ''}</p>}
        {late && <p className="due-text">{slotLive(s.date, s.time) ? 'Está jugando ahora y no pagó' : 'Ya se jugó y no está pago'}: debe {money(s.price)}.</p>}
        {x && !(started && s.payment && !off) && <div className="pm-sheet-cancel r22-acts">
          <button className="btn btn-sm btn-ghost-dark" onClick={() => setTo({ courtId: s.courtId, date: s.date < todayIso() ? todayIso() : s.date, time: s.time })}><ArrowRightLeft size={16} /> Cambiar día, hora o cancha</button>
          <ConfirmButton className="btn btn-sm btn-ghost-dark" yes={paid ? `¿Cancelar? Hay que devolver ${money(paid)}. Sí` : '¿Cancelar el turno? Sí'} onConfirm={() => { actions.cancelSingle(s.id); onClose() }}><X size={16} /> Cancelar el turno</ConfirmButton>
        </div>}
      </>}
    </Sheet>
  )
}

/** R22 · A quiénes avisar de una cancha cerrada. Se abre al cerrarla y se puede volver a abrir desde el día. */
export function BlockHitsSheet({ bl, onClose, fresh = false }: { bl: Block; onClose: () => void; fresh?: boolean }) {
  const store = useStore()
  const hits = useMemo(() => blockHits(store, bl), [store.bookings, store.singles, store.signups, store.payments, bl]) // eslint-disable-line react-hooks/exhaustive-deps
  const key = (h: BlockHit) => `${bl.id}|${h.key}`
  const left = hits.filter((h) => !store.told?.[key(h)]).length
  const back = hits.reduce((n, h) => n + h.paid, 0)
  const notice = (h: BlockHit) => `Hola ${first(h.name)}! Te avisamos de Nexo 46: el ${fmtDay(bl.date)} (${h.what}) la cancha no va a estar disponible por ${bl.reason.toLowerCase()}. Esa fecha queda suspendida y no se cobra.${h.paid ? ` Ya pagaste ${money(h.paid)}: decinos si preferís la devolución o dejarlo a favor.` : ''} Cualquier duda, respondé este mensaje.`
  return (
    <Sheet open onClose={onClose} title={fresh ? 'Cancha cerrada' : 'A quién avisar'} footer={<button className="btn btn-primary btn-lg btn-block" onClick={onClose}>Listo</button>}>
      {fresh ? <p className="mj3-op-ok" role="status"><Check size={18} /> Guardado: {blockText(bl)}.</p> : <p className="mj3-op-sub">{blockText(bl)}</p>}
      {hits.length === 0 ? <p className="empty">No hay nadie anotado en ese horario.</p> : <>
        <h4 className="mj3-op-h">{left ? `Faltan avisar (${left} de ${hits.length})` : 'Ya avisaste a todos'}</h4>
        <ul className="mj3-op-list">
          {hits.map((h) => {
            const done = !!store.told?.[key(h)]
            return (
              <li key={h.key}>
                <span className="mj3-op-av" aria-hidden>{done ? <Check size={16} /> : initials(h.name)}</span>
                <div className="pname"><strong>{h.name}</strong><small>{h.what}{h.paid ? ` · pagó ${money(h.paid)}` : ''}{h.phone ? '' : ' · sin WhatsApp cargado'}</small></div>
                {h.phone ? <a className="btn btn-sm btn-ghost-dark mj3-op-wa" href={waLink(h.phone, notice(h))} target="_blank" rel="noopener noreferrer" onClick={() => actions.tell(key(h))} aria-label={`Avisarle a ${h.name} por WhatsApp`}><MessageCircle size={18} />{done ? 'Avisado' : 'Avisar'}</a>
                  : done ? <span className="paid-chip"><Check size={15} /> Avisado</span> : <button className="btn btn-sm btn-ghost-dark" onClick={() => actions.tell(key(h))} aria-label={`Marcar que ya le avisé a ${h.name}`}>Ya le avisé</button>}
              </li>
            )
          })}
        </ul>
      </>}
      {!fresh && <div className="pm-sheet-cancel r22-acts"><ConfirmButton className="btn btn-sm btn-ghost-dark" yes="¿Abrir la cancha de nuevo? Sí" onConfirm={() => { actions.removeBlock(bl.id); onClose() }}><RotateCcw size={16} /> Quitar el cierre</ConfirmButton></div>}
      {back > 0 && <p className="hint">Ya habían pagado {money(back)}. Lo tenés en Plata, Devoluciones.</p>}
    </Sheet>
  )
}

/** R22 · Lo que se pagó y no se va a jugar: devolver o dejar a favor. */
export function OwedList() {
  const store = useStore()
  const owed = owedOf(store), credits = creditsOf(store)
  const [ask, setAsk] = useState('')
  if (!owed.length && !credits.length) return null
  const msg = (n: string, a: number, w: string) => `Hola ${first(n)}! Te escribimos de Nexo 46. Tenés ${money(a)} pagados de una fecha que no se juega (${w}). ¿Preferís que te lo devolvamos o dejarlo a favor para otro turno?`
  return (
    <section className="r22-owed" aria-labelledby="r22-owed-h">
      {owed.length > 0 && <>
        <h3 id="r22-owed-h">Devolver o reprogramar <span>{money(owed.reduce((n, o) => n + o.amount, 0))}</span></h3>
        <p className="hint">Pagaron una fecha que no se va a jugar. Marcá qué hiciste con cada uno.</p>
        <ul className="tz-items">
          {owed.map((o) => (
            <li key={o.id} className="tz-item">
              <span className="tz-dot" aria-hidden />
              <div className="tz-txt"><strong>{o.name} · {money(o.amount)}</strong><small>{o.what} · {o.why} · pagó {o.method === 'efectivo' ? 'en efectivo' : 'por Mercado Pago'}</small></div>
              <div className="tz-acts">
                {ask === o.id ? <>
                  <button className="btn btn-sm btn-ghost-dark" onClick={() => { actions.resolveOwed(o, 'devuelto', 'efectivo'); setAsk('') }}>En efectivo</button>
                  <button className="btn btn-sm btn-ghost-dark" onClick={() => { actions.resolveOwed(o, 'devuelto', 'mercadopago'); setAsk('') }}>Por Mercado Pago</button>
                  <button className="btn btn-sm btn-link" onClick={() => setAsk('')}>Volver</button>
                </> : <>
                  <button className="btn btn-sm btn-ghost-dark" onClick={() => setAsk(o.id)} aria-label={`Devolví ${money(o.amount)} a ${o.name}`}><RotateCcw size={16} aria-hidden /> Devolví</button>
                  <button className="btn btn-sm btn-ghost-dark" onClick={() => actions.resolveOwed(o, 'favor')} aria-label={`Queda a favor de ${o.name}`}><Check size={16} aria-hidden /> Queda a favor</button>
                  {o.phone && <a className="icon-btn wa" href={waLink(o.phone, msg(o.name, o.amount, o.what))} target="_blank" rel="noopener noreferrer" aria-label={`Escribirle a ${o.name}`}><MessageCircle size={18} /></a>}
                </>}
              </div>
            </li>
          ))}
        </ul>
      </>}
      {credits.length > 0 && <>
        <h3>Saldos a favor <span>{money(credits.reduce((n, o) => n + o.amount, 0))}</span></h3>
        <ul className="tz-items">
          {credits.map((o) => (
            <li key={o.id} className="tz-item">
              <span className="tz-dot" aria-hidden />
              <div className="tz-txt"><strong>{o.name} · {money(o.amount)}</strong><small>De {o.what}</small></div>
              <div className="tz-acts"><ConfirmButton className="btn btn-sm btn-ghost-dark" yes="¿Ya lo usó? Sí" onConfirm={() => actions.resolveOwed(o, 'usado')}>Ya lo usó</ConfirmButton></div>
            </li>
          ))}
        </ul>
      </>}
    </section>
  )
}

/** Ficha de un turno fijo en una fecha: quién juega, cobrar el turno entero en efectivo y recordar por WhatsApp. */
export function TurnSheet({ b, date, onClose }: { b: FixedBooking; date: string; onClose: () => void }) {
  const store = useStore()
  const st = turnStatus(store, b, date)
  const time = timeOn(b, date)
  const missing = missingParts(store.payments, b, date), owe = oweOn(store, b, date)
  const owner = titular(b)
  const pago = store.payments[payKey(b.id, date, 0)]
  const wd = fromIso(date).getDay(), perdido = !(store.bookings.find((x) => x.id === b.id) ?? b).weekdays.includes(wd), varios = b.weekdays.length > 1
  const sigue = store.bookings.find((x) => x.id === b.id) ?? b // la hoja se abrió con el turno de antes
  const faltas = absencesWith(store, b, date), falta = faltas.includes(date), ultima = !falta && !perdido && faltas.length + 1 >= FALTAS
  const [asking, setAsking] = useState(false), [pasada, setPasada] = useState<Single | null>(null), [fin, setFin] = useState<{ adelantado: boolean; dia: boolean; antes: string } | null>(null), adelantado = futurePaid(b).some(([k]) => !varios || fromIso(k.split('|')[1]).getDay() === wd)
  const tap = (f: () => void) => { if (document.body.classList.contains('tap-shield')) return; f(); shieldTaps() }
  const remind = `Hola ${first(owner.name)}! Te recordamos el turno de ${b.group}: ${fmtDay(date)} a las ${time} en la ${courtName(courtOn(b, date))}. ` +
    `Falta pagarlo: ${money(owe)}. Se paga desde este link: ${joinUrl(b)}`
  if (pasada) return (
    <Sheet open onClose={onClose} title="Fecha cambiada" footer={
      <div className="mj3-op-foot">
        <WaBtn phone={owner.phone} text={`Hola ${first(owner.name)}! Pasamos el turno de ${b.group} del ${fmtDay(date).toLowerCase()} al ${fmtDay(pasada.date).toLowerCase()} a las ${pasada.time}, en la ${courtName(pasada.courtId)}. Ya está pago.`} label={`Avisarle a ${owner.name} por WhatsApp`}>Avisarle al titular</WaBtn>
        <button className="btn btn-primary btn-lg" onClick={onClose}>Listo</button>
      </div>
    }>
      <p className="mj3-op-ok" role="status"><Check size={18} /> {b.group} juega el {fmtDay(pasada.date).toLowerCase()} a las {pasada.time} en la {courtName(pasada.courtId)}. Ya está pago, y el turno fijo sigue igual.</p>
    </Sheet>
  )
  if (fin) return (
    <Sheet open onClose={onClose} title={fin.dia ? `Se liberaron ${losDias(wd)}` : 'Turno fijo liberado'} footer={
      <div className="mj3-op-foot">
        <WaBtn phone={owner.phone} text={fin.dia ? `Hola ${first(owner.name)}. Como el grupo ${b.group} faltó dos veces ${losDias(wd)} en el mismo mes, se liberó ese día. El resto del turno fijo sigue igual: ${scheduleText(sigue)}.` : `Hola ${first(owner.name)}. Como el grupo ${b.group} no vino a dos turnos en el mismo mes, se liberó el turno fijo (${fin.antes}). Si quieren volver a reservar, pueden hacerlo desde la web de Nexo 46.`} label={`Avisarle a ${owner.name} por WhatsApp`}>Avisarle al titular</WaBtn>
        <button className="btn btn-primary btn-lg" onClick={onClose}>Listo</button>
      </div>
    }>
      <p className="mj3-op-ok" role="status"><Check size={18} /> {fin.dia ? `${b.group} faltó dos veces ${losDias(wd)} en el mismo mes. Ese horario quedó libre para otro grupo, y siguen con ${scheduleText(sigue)}.` : `${b.group} faltó dos veces en el mismo mes. El horario (${fin.antes}) quedó libre para otro grupo.`}</p>
      {fin.adelantado && <p className="hint">Tenían fechas pagas por adelantado. Están en Plata, Devoluciones.</p>}
    </Sheet>
  )
  return (
    <Sheet open onClose={onClose} title={b.group} footer={st === 'released' || st === 'suspended' ? undefined : missing.length > 0 ? (
      <div className="mj3-op-foot">
        <WaBtn phone={owner.phone} text={remind} label={`Recordarle a ${owner.name} por WhatsApp`}>Recordar al titular</WaBtn>
        <button className="btn btn-primary btn-lg" onClick={() => tap(() => cobrarCon(owner.name, owe, () => actions.payTurn(b.id, date, 'efectivo', owner.name)))}><Banknote size={20} /> Cobrar {missing.length === 4 ? 'el turno' : 'lo que falta'} · {money(owe)}</button>
      </div>
    ) : <p className="mj3-op-ok" role="status"><Check size={18} /> Turno pago{pago ? `: ${pago.name ?? owner.name}, ${pago.method === 'efectivo' ? 'en efectivo' : 'por Mercado Pago'}` : ''}.</p>}>
      <p className="mj3-op-sub">{courtName(courtOn(b, date))} · {fmtDay(date)} · {time} a {addMinutes(time, 90)} · titular {owner.name}</p>
      {st === 'released' && <p className="note card">Esta fecha se liberó porque no se pagó a tiempo. La cancha quedó libre para un turno suelto.</p>}
      {st === 'suspended' && <p className="note card">Suspendido: la cancha está cerrada por {(blockAt(store.blocks, courtOn(b, date), date, time)?.reason ?? 'el club').toLowerCase()}. Esta fecha no se cobra.{missing.length < 4 ? ' Lo que ya pagaron está en Plata, Devoluciones.' : ''}</p>}
      {st === 'late' && <p className="due-text">Venció el plazo: el turno lo debe el titular.</p>}
      {canReschedule(store, b, date) && <CambiarFecha b={b} date={date} onDone={setPasada} />}
      {(falta || canMarkAbsent(store, b, date)) && (
        <div className="el-falta" role="group" aria-label="Asistencia">
          {falta ? <>
            <p><b>No vinieron.</b> Perdieron esta fecha y lo pagado queda cobrado. {perdido ? `Con esa falta se liberaron ${losDias(wd)}.` : `Con otra falta ${varios ? `${losDias(wd)} de este mes se libera ese día` : 'en el mismo mes se libera el turno fijo'}.`}</p>
            {!perdido && <button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => tap(() => { markAbsent(b.id, date, false) })}>Sí vinieron, sacar la falta</button>}
          </> : asking ? <>
            <p>{ultima ? varios ? <><b>Es la segunda falta {losDias(wd)} de este mes.</b> {b.group} pierde ese día, que queda libre para otro grupo, y sigue con los demás.</> : <><b>Es la segunda falta del mes.</b> Se libera el turno fijo de {b.group} y el horario queda libre para otro grupo.</> : <><b>¿No vino nadie del grupo?</b> Pierden esta fecha y lo pagado queda cobrado. {reglaFaltas(b.weekdays.length)}</>}</p>
            <div className="mj3-row">
              <button type="button" className="btn btn-sm btn-primary" onClick={() => tap(() => {
                const antes = scheduleText(b), r = markAbsent(b.id, date); setAsking(false)
                if (r === 'liberado' || r === 'dia') setFin({ adelantado, dia: r === 'dia', antes })
              })}>{!ultima ? 'Anotar la falta' : varios ? `Liberar ${losDias(wd)}` : 'Liberar el turno fijo'}</button>
              <button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => setAsking(false)}>No, volver</button>
            </div>
          </> : <>
            <p>{faltas.length ? `También faltaron el ${faltas.map(fmtDay).join(', ').toLowerCase()}.` : '¿El grupo no vino?'}</p>
            <button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => setAsking(true)}>No vinieron</button>
          </>}
        </div>
      )}
      <ul className="mj3-op-list" aria-label="Jugadores">
        {[0, 1, 2, 3].map((i) => {
          const pl = playerAt(store, b, date, i)
          return (
            <li key={i}>
              <span className="mj3-op-av" aria-hidden>{pl ? initials(pl.name) : '?'}</span>
              <div className="pname"><strong>{pl?.name ?? 'Lugar libre'}</strong><small>{!pl ? 'Se suma con el código' : i === 0 ? 'Titular' : 'Jugador'}</small></div>
              {pl && i > 0 && pl.phone && <a className="icon-btn wa" href={waLink(pl.phone, `Hola ${first(pl.name)}! Te escribimos de Nexo 46 por el turno de ${b.group}, el ${fmtDay(date)} a las ${time}.`)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp a ${pl.name}`}><MessageCircle size={18} /></a>}
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}

/** Ficha de una clase en una fecha: anotados (cobrar en efectivo) y lista de espera (avisar por WhatsApp). */
export function ClassSheet({ k, date, onClose }: { k: ClassSlot; date: string; onClose: () => void }) {
  const store = useStore()
  const key = classKey(k.id, date)
  const people = store.signups[key] ?? []
  const wait = waitlistFor(key)
  const free = Math.max(0, k.capacity - people.length)
  const price = classPriceOn(store.settings, date)
  const off = blockAt(store.blocks, k.courtId, date, k.time)
  const what = `la clase de ${k.level.toLowerCase()} del ${fmtDay(date)} a las ${k.time} (profe ${k.coach})`
  return (
    <Sheet open onClose={onClose} title={`Clase de ${k.level.toLowerCase()}`}>
      <p className="mj3-op-sub">{courtName(k.courtId)} · {fmtDay(date)} · {k.time} a {classEnd(k)} · profe {k.coach}</p>
      {off && <p className="note card">Suspendida: la cancha está cerrada por {off.reason.toLowerCase()}. No se cobra.</p>}
      <h4 className="mj3-op-h">Anotados ({people.length}/{k.capacity})</h4>
      {people.length === 0 ? <p className="empty">Todavía no se anotó nadie.</p> : (
        <ul className="mj3-op-list">
          {people.map((p, i) => (
            <li key={`${p.name}${i}`}>
              <span className="mj3-op-av" aria-hidden>{initials(p.name)}</span>
              <div className="pname"><strong>{p.name}</strong><small>{p.payment ? `Pagó ${money(p.payment.amount ?? price)} · ${p.payment.method === 'efectivo' ? 'efectivo' : 'Mercado Pago'}` : off ? 'No se cobra' : `${slotDate(date, k.time) <= new Date() ? 'Debe' : 'Paga en el club:'} ${money(price)}`}</small></div>
              {p.payment ? <span className="paid-chip"><Check size={15} /> Pagó</span> : !off && (
                <div className="row-actions">
                  <WaBtn phone={p.phone} text={`Hola ${first(p.name)}! Te esperamos en ${what}. Son ${money(price)}, se pagan en el club.`} label={`Recordarle a ${p.name} por WhatsApp`} />
                  <button className="btn btn-sm btn-ghost-dark" onClick={() => { if (document.body.classList.contains('tap-shield')) return; cobrarCon(p.name, price, () => actions.payClass(key, i, 'efectivo')); shieldTaps() }}>Cobrar {money(price)}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <h4 className="mj3-op-h">Lista de espera ({wait.length})</h4>
      {wait.length === 0 ? <p className="empty">Nadie en espera.</p> : (
        <>
          <p className="hint">{free > 0 ? `Hay ${free} ${free === 1 ? 'lugar libre' : 'lugares libres'}: avisale al primero de la lista.` : 'La clase está completa. Si alguien se baja, avisale al primero de la lista.'}</p>
          <ol className="mj3-op-list">
            {wait.map((w, i) => (
              <li key={w.phone + i}>
                <span className="mj3-op-av" aria-hidden>{i + 1}</span>
                <div className="pname"><strong>{w.name}</strong><small>{w.phone}</small></div>
                <WaBtn phone={w.phone} text={`Hola ${first(w.name)}! Se liberó un lugar en ${what}. ¿Lo querés? Respondé este mensaje y te lo guardamos.`} label={`Avisarle a ${w.name} que hay lugar`}>Avisar</WaBtn>
              </li>
            ))}
          </ol>
        </>
      )}
    </Sheet>
  )
}

/** Si Guardar no pasa, el primer campo con error toma el foco y queda a la vista. */
const focusFirstError = () => requestAnimationFrame(() => {
  const el = document.querySelector<HTMLElement>('.sheet [aria-invalid="true"]')
  el?.focus({ preventScroll: true })
  el?.scrollIntoView({ block: 'center' })
})

/** Cuatro puntos (verde pagó, rojo debe) y el conteo: más liviano que la mini cancha en una lista. */
/* Lo usan las clases, donde sí paga cada alumno. */
function PayDots({ paid }: { paid: boolean[] }) {
  const n = paid.filter(Boolean).length
  return (
    <span className={`pay-dots ${n === 4 ? 'full' : ''}`} aria-label={`${n} de 4 pagaron`}>
      <span aria-hidden>{paid.map((p, i) => <i key={i} className={p ? 'on' : 'due'} />)}</span>
      <b>{n}/4</b>
    </span>
  )
}

/** `en`: el hueco de la agenda que se tocó. */
export function SingleSheet({ onClose, en }: { onClose: () => void; en?: { courtId: string; date: string; time: string } }) {
  const store = useStore()
  const now = new Date()
  // MJ3-operacion · arranca en el próximo horario libre (cualquier cancha) para cargarlo en pocos toques
  const nextFree = (d: string) => { for (const t of TIMES) for (const c of COURTS) if (slotDate(d, t) > now && !slotAt(store, c.id, d, t)) return { c: c.id, t }; return null }
  // R2-VISUAL-14 · Abre en el primer día con horarios libres (hoy, si queda alguno)
  const [firstDay] = useState(() => { if (en) return en.date; for (let i = 0; i < 21; i++) { const d = iso(addDays(new Date(), i)); if (nextFree(d)) return d } return todayIso() })
  const [start] = useState(() => en ? { c: en.courtId, t: en.time } : nextFree(firstDay))
  const [court, setCourt] = useState(start?.c ?? COURTS[0].id)
  const [date, setDate] = useState(firstDay)
  const [time, setTime] = useState(start?.t ?? '')
  const [done, setDone] = useState<Single | null>(null)
  const sug = nextFree(date)
  const busy = (t: string) => { if (weekly) return weekIssue(t); const x = slotAt(store, court, date, t); return !x ? '' : x.kind === 'fixed' ? `fijo ${x.booking.group}` : x.kind === 'single' ? `suelto ${x.single.name}` : x.kind === 'class' ? 'clase' : `bloqueado (${x.block.reason})` }
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const phoneBad = !!phone.trim() && !normPhone(phone)
  // R22 · "Todas las semanas" lo guarda como turno fijo, con esa persona de titular
  const [weekly, setWeekly] = useState(false)
  const wd = fromIso(date).getDay()
  // La cancha del fijo se sortea en cada fecha: alcanza con que quede un lugar a esa hora, sin cruces desde la primera fecha
  const laneFor = (tt: string) => freeLane(store, wd, tt, new Date(Math.max(+now, +slotDate(date, '00:00'))))
  const weekIssue = (tt: string) => {
    const x = laneFor(tt); if (!x) return 'sin canchas para un fijo'
    if (x.after) return `turno suelto de ${x.after.name} el ${fmtDay(x.after.date)}`
    const bl = blockAt(store.blocks, courtOfLane(x.lane, date, tt), date, tt); return bl ? `bloqueado (${bl.reason})` : ''
  }
  // R3-QA-5 · El precio vigente en ESA fecha (si la dueña no lo tocó a mano)
  const [ownPrice, setOwnPrice] = useState<number | '' | null>(null)
  const price = ownPrice ?? priceOn(store.settings, date)
  const setPrice = (v: number | '') => setOwnPrice(v)
  const shownAt = useRef(0)
  // Pago único: el turno se registra ya cobrado, así que hay que decir cómo pagó
  const [paid, setPaid] = useState<'' | Payment['method']>('')
  const [tried, setTried] = useState(false)
  const free = TIMES.filter((x) => slotDate(date, x) > now && (weekly ? !weekIssue(x) : !slotAt(store, court, date, x)))
  const t = free.includes(time) ? time : free[0] ?? ''

  const save = () => {
    setTried(true)
    if (!t || !name.trim() || phoneBad || !paid || (!weekly && (price === '' || !(price > 0)))) { focusFirstError(); return }
    if (weekly) return saveWeekly()
    const payment = { paidAt: new Date().toISOString(), method: paid, amount: Number(price), name: name.trim() }
    // Último control antes de guardar: si en el medio se ocupó (fijo, bloqueo, otro suelto), no se pisa
    if (slotAt(store, court, date, t)) { setTime(''); focusFirstError(); return }
    const x = { courtId: court, date, time: t, name: name.trim(), phone: normPhone(phone) ?? '', price: Number(price), payment }
    actions.addSingle(x)
    // ADMIN-3 · siempre confirma lo guardado (con o sin WhatsApp)
    shownAt.current = Date.now()
    setDone({ ...x, id: '', createdAt: '' })
  }
  const saveWeekly = () => {
    if (!paid) return
    const x = laneFor(t)
    if (!x || weekIssue(t)) { setTime(''); focusFirstError(); return }
    const n = name.trim()
    // Si el primer turno no es el más próximo de ese día, el fijo arranca en la fecha elegida
    const later = date > iso(addDays(new Date(), 6))
    const b = actions.addBooking({ courtId: x.lane, weekdays: [wd], time: t, group: `Turno de ${n}`, players: [{ name: n, phone: normPhone(phone) ?? '' }, ...Array.from({ length: 3 }, () => ({ name: '', phone: '' }))] }, later ? new Date(`${date}T00:00`).toISOString() : undefined, { method: paid, date })
    if (!b) return
    shownAt.current = Date.now()
    setDone({ id: '', createdAt: '', courtId: courtOn(b, date), date, time: t, name: n, phone: normPhone(phone) ?? '', price: priceOn(store.settings, date), payment: { paidAt: '', method: paid } })
    setBooked(b)
  }
  const [booked, setBooked] = useState<FixedBooking | null>(null)
  const code = booked?.code ?? ''
  // R3-QA-6 · El segundo toque de un doble toque en Guardar no cierra la confirmación antes de verla
  const early = () => Date.now() - shownAt.current < 450
  const closeDone = () => { if (!early()) onClose() }

  if (done) return (
    <Sheet open onClose={closeDone} title="Turno guardado" footer={
      <div className="mj3-op-foot">
        <button className={`btn btn-lg ${done.phone ? 'btn-ghost-dark' : 'btn-primary btn-block'}`} onClick={closeDone} autoFocus={!done.phone}>Listo</button>
        {done.phone && <a className="btn btn-primary btn-lg" href={waLink(done.phone, booked ? `Hola ${first(done.name)}! Quedó tu turno fijo en Nexo 46: todos los ${WEEKDAYS_LONG[fromIso(done.date).getDay()]} a las ${done.time} desde el ${fmtDay(done.date)}, que les toca la ${courtName(done.courtId)}. La cancha va cambiando semana a semana. La primera fecha ya está paga; las que siguen se pagan de a una con este link: ${joinUrl(booked)}` : singleReminder(done))} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (early()) { e.preventDefault(); return } setTimeout(onClose, 300) }}><MessageCircle size={20} /> Confirmar por WhatsApp</a>}
      </div>
    }>
      <p className="mj3-op-ok" role="status"><Check size={18} /> {done.name}: {code ? `todos los ${WEEKDAYS_LONG[fromIso(done.date).getDay()]} a las ${done.time}. El ${fmtDay(done.date).toLowerCase()} juega en la ${courtName(done.courtId)}` : `${courtName(done.courtId)}, ${fmtDay(done.date)} a las ${done.time}`}.</p>
      {code && <p className="hint">Es un turno fijo. Código del grupo: <strong>{fmtCode(code)}</strong>. Lo encontrás en Agenda, Turnos fijos.</p>}
      {booked && <Mes dates={monthOf(booked)} />}
      <p className="hint">{done.phone ? 'Si querés, mandale la confirmación por WhatsApp. El mensaje ya está escrito.' : `Cobrado: ${money(done.price)}.`}</p>
    </Sheet>
  )

  return (
    <Sheet open onClose={onClose} title="Anotar un turno" footer={
      <button className="btn btn-primary btn-lg btn-block" onClick={save}><CalendarPlus size={20} /> Cobrar y guardar</button>
    }>
      <div className="seg-plain r22-seg" role="group" aria-label="Cada cuánto">
        <button className="chip" aria-pressed={!weekly} onClick={() => setWeekly(false)}>Una vez</button>
        <button className="chip" aria-pressed={weekly} onClick={() => setWeekly(true)}>Todas las semanas</button>
      </div>
      {sug && !en && !weekly && (sug.c !== court || sug.t !== t) && (
        <button className="mj3-op-sug" onClick={() => { setCourt(sug.c); setTime(sug.t) }}>Próximo libre: <strong>{courtName(sug.c)} · {sug.t}</strong> <span>Usar</span></button>
      )}
      {weekly ? <p className="hint">La cancha se sortea y va cambiando semana a semana.</p> : <div className="seg-plain" role="group" aria-label="Cancha">
        {COURTS.map((c) => <button key={c.id} className="chip" aria-pressed={court === c.id} onClick={() => setCourt(c.id)}>{c.name}</button>)}
      </div>}
      <div className="filter-row">
        <label className="field">
          <span>{weekly ? 'Primera fecha' : 'Fecha'}</span>
          <input type="date" value={date} min={todayIso()} onChange={(e) => e.target.value && e.target.value >= todayIso() && setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>Horario</span>
          <select value={t} onChange={(e) => setTime(e.target.value)} aria-invalid={(tried && !t) || undefined}>
            {!free.length && <option value="">No hay libres</option>}
            {TIMES.filter((x) => slotDate(date, x) > now).map((x) => <option key={x} value={x} disabled={!free.includes(x)}>{x}{free.includes(x) ? '' : ` · ${busy(x)}`}</option>)}
          </select>
        </label>
      </div>
      {tried && !t && <em className="field-err" role="alert">{free.length ? 'Ese horario se ocupó. Elegí otro libre.' : weekly ? 'Ese día no quedan horarios para un turno fijo. Probá otra fecha.' : 'Esta cancha no tiene horarios libres ese día. Probá otra cancha u otra fecha.'}</em>}
      <label className="field">
        <span>Nombre</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="Quién reserva" aria-invalid={(tried && !name.trim()) || undefined} aria-describedby={tried && !name.trim() ? 'err-sname' : undefined} autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" />
        {tried && !name.trim() && <em className="field-err" id="err-sname" role="alert">Escribí quién reserva.</em>}
      </label>
      <div className="filter-row">
        <label className="field">
          <span>WhatsApp <span className="muted">(opcional, para confirmarle)</span></span>
          <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={24} autoComplete="off" enterKeyHint="done" aria-invalid={(tried && phoneBad) || undefined} aria-describedby={tried && phoneBad ? 'err-sphone' : undefined} />
          {tried && phoneBad && <em className="field-err" id="err-sphone" role="alert">Revisá el número: va con código de área (de otro país, con + adelante). Si no lo tenés, dejalo vacío.</em>}
        </label>
        {weekly ? <div className="field"><span>Precio</span><p className="r22-fixp">{money(priceOn(store.settings, date))} cada fecha</p></div> : <label className="field">
          <span>Precio</span>
          <MoneyInput value={price} onChange={setPrice} aria-invalid={(tried && !(Number(price) > 0)) || undefined} enterKeyHint="done" />
        </label>}
      </div>
      <fieldset className="policy">
        <legend>{weekly ? '¿Cómo pagó la primera fecha?' : '¿Cómo pagó?'}</legend>
        {([['efectivo', 'En efectivo'], ['mercadopago', 'Por Mercado Pago']] as const).map(([k, label]) => (
          <label key={k} className={`policy-opt ${paid === k ? 'on' : ''}`}>
            <input type="radio" name="single-pay" checked={paid === k} onChange={() => setPaid(k)} aria-invalid={(tried && !paid) || undefined} />
            <div><strong>{label}</strong></div>
          </label>
        ))}
        {tried && !paid ? <em className="field-err" role="alert">Elegí cómo pagó: el turno se registra cuando está pago.</em> : <em className="hint">El turno se registra cuando está pago.</em>}
      </fieldset>
    </Sheet>
  )
}

const REASONS = ['Torneo', 'Mantenimiento', 'Clase', 'Evento']
export function BlockSheet({ onClose }: { onClose: () => void }) {
  const store = useStore()
  const now = new Date()
  // Lo que ya empezó no se suspende: hoy se puede cerrar desde el próximo turno
  const open = (d: string) => TIMES.filter((t) => slotDate(d, t) > now)
  const [courts, setCourts] = useState<string[]>([]) // arranca sin canchas: bloquear es a propósito
  const [sure, setSure] = useState(false)
  const [date, setDate] = useState(() => (open(todayIso()).length ? todayIso() : iso(addDays(new Date(), 1))))
  const avail = open(date)
  const [from0, setFrom] = useState('')
  const [to, setTo] = useState(TIMES.at(-1)!)
  const from = avail.includes(from0) ? from0 : avail[0] ?? ''
  const [reason, setReason] = useState(REASONS[0])
  const [other, setOther] = useState('')
  const [tried, setTried] = useState(false)
  const times = from ? avail.filter((t) => t >= from && t <= to) : []
  const why = reason === 'Otro' ? other.trim() : reason
  const hits = blockHits(store, { courtIds: courts, date, times })
  const names = (k: string) => [...new Set(hits.filter((h) => h.key.startsWith(k)).map((h) => h.what.split(' · ')[0]))]
  const fixed = names('f'), classes = names('k')
  const single = store.singles.filter((x) => x.date === date && courts.includes(x.courtId) && times.includes(x.time))
  const paid = hits.filter((h) => h.paid)
  const n = fixed.length + single.length + classes.length
  const [done, setDone] = useState<Block | null>(null)
  const toggle = (id: string) => { setSure(false); setCourts((cs) => (cs.includes(id) ? cs.filter((x) => x !== id) : [...cs, id])) }

  const save = () => {
    setTried(true)
    if (!courts.length || !times.length || !why) { focusFirstError(); return }
    // Si afecta turnos, el primer toque muestra el aviso y pide confirmar
    if (n && !sure) { setSure(true); requestAnimationFrame(() => document.querySelector('.sheet .warn-note')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); return }
    const x = { courtIds: COURTS.map((c) => c.id).filter((id) => courts.includes(id)), date, times, reason: why }
    const bl = actions.addBlock(x)
    if (hits.length) setDone(bl); else onClose()
  }

  if (done) return <BlockHitsSheet bl={done} onClose={onClose} fresh />

  return (
    <Sheet open onClose={onClose} title="Cerrar una cancha" footer={
      <button className={`btn btn-lg btn-block ${sure ? 'btn-due' : 'btn-primary'}`} onClick={save}><Lock size={20} /> {sure ? `Cerrar igual (${n} ${n === 1 ? 'turno afectado' : 'turnos afectados'})` : 'Cerrar la cancha'}</button>
    }>
      <div className="field">
        <span>Canchas</span>
        <div className="seg-plain" role="group" aria-label="Canchas a bloquear">
          <button className="chip" aria-pressed={courts.length === COURTS.length} onClick={() => { setSure(false); setCourts(courts.length === COURTS.length ? [] : COURTS.map((c) => c.id)) }}>Todas</button>
          {COURTS.map((c) => <button key={c.id} className="chip" aria-pressed={courts.includes(c.id)} onClick={() => toggle(c.id)}>{c.name}</button>)}
        </div>
        {tried && !courts.length && <em className="field-err" role="alert">Elegí al menos una cancha.</em>}
      </div>
      <label className="field">
        <span>Fecha</span>
        <input type="date" value={date} min={todayIso()} onChange={(e) => e.target.value && e.target.value >= todayIso() && (setSure(false), setDate(e.target.value))} />
        {!times.length && <em className="field-err" role="alert">Hoy ya no quedan turnos por empezar. Elegí otra fecha.</em>}
      </label>
      <div className="filter-row">
        <label className="field">
          <span>Desde</span>
          <select value={from} onChange={(e) => { setSure(false); setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value) }}>
            {avail.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Hasta (último turno)</span>
          <select value={to} onChange={(e) => { setSure(false); setTo(e.target.value) }}>
            {avail.filter((t) => t >= from).map((t) => <option key={t} value={t}>{t} a {addMinutes(t, 90)}</option>)}
          </select>
        </label>
      </div>
      <div className="field">
        <span>Motivo</span>
        <div className="seg-plain" role="group" aria-label="Motivo">
          {[...REASONS, 'Otro'].map((x) => <button key={x} className="chip" aria-pressed={reason === x} onClick={() => setReason(x)}>{x}</button>)}
        </div>
        {reason === 'Otro' && <input value={other} onChange={(e) => setOther(e.target.value)} maxLength={40} placeholder="Escribí el motivo" aria-label="Otro motivo" aria-invalid={(tried && !why) || undefined} autoComplete="off" enterKeyHint="done" />}
        {reason === 'Otro' && tried && !why && <em className="field-err" role="alert">Escribí el motivo.</em>}
      </div>
      {n > 0 && (
        <div className="note card warn-note" role="status">
          <div>
            {fixed.length > 0 && <p><strong>Turnos fijos suspendidos esa fecha:</strong> {fixed.join(', ')}. No se les cobra.</p>}
            {single.length > 0 && <p><strong>Turnos sueltos suspendidos:</strong> {single.map((x) => `${x.name} (${x.time})`).join(', ')}. No se les cobra.</p>}
            {classes.length > 0 && <p><strong>Clases suspendidas:</strong> {classes.join(', ')} ({hits.filter((h) => h.key.startsWith('k')).length} anotados).</p>}
            {paid.length > 0 && <p><strong>{paid.length} {paid.length === 1 ? 'persona ya pagó' : 'personas ya pagaron'}: {money(paid.reduce((t, h) => t + h.paid, 0))}.</strong> Te queda en Plata, Devoluciones.</p>}
            <p className="hint">Al cerrar te mostramos a quiénes avisar por WhatsApp ({hits.length}).</p>
          </div>
        </div>
      )}
    </Sheet>
  )
}

/* ───────────── Ocupación: mapa de calor de las últimas 4 semanas ───────────── */
export function Occupancy() {
  const store = useStore()
  const [court, setCourt] = useState<'all' | string>('all')
  const data = useMemo(() => {
    const courts = court === 'all' ? COURTS.map((c) => c.id) : [court]
    const today = new Date()
    const cells = new Map<string, { busy: number; total: number }>()
    for (let d = -27; d <= 0; d++) {
      const date = iso(addDays(new Date(today.getFullYear(), today.getMonth(), today.getDate()), d))
      const wd = fromIso(date).getDay()
      for (const t of TIMES) for (const c of courts) {
        const s = slotAt(store, c, date, t)
        if (s?.kind === 'block') continue
        const k = `${wd}|${t}`
        const cell = cells.get(k) ?? { busy: 0, total: 0 }
        cell.total++
        if (s) cell.busy++
        cells.set(k, cell)
      }
    }
    const pct = (wd: number, t: string) => { const c = cells.get(`${wd}|${t}`); return c && c.total ? Math.round((c.busy / c.total) * 100) : 0 }
    const all = WEEK_ORDER.flatMap((wd) => TIMES.map((t) => ({ wd, t, p: pct(wd, t) })))
    const busy = [...cells.values()].reduce((n, c) => n + c.busy, 0), total = [...cells.values()].reduce((n, c) => n + c.total, 0)
    const sorted = [...all].sort((a, b) => b.p - a.p)
    return { pct, avg: total ? Math.round((busy / total) * 100) : 0, top: sorted[0], weak: sorted.slice(-3).reverse() }
  }, [store, court])

  return (
    <section className="occupancy">
      <div className="chips" role="group" aria-label="Cancha">
        <button className="chip" aria-pressed={court === 'all'} onClick={() => setCourt('all')}>Todas</button>
        {COURTS.map((c) => <button key={c.id} className="chip" aria-pressed={court === c.id} onClick={() => setCourt(c.id)}>{c.name}</button>)}
      </div>
      <div className="occ-sum">
        <div className="card"><small>Ocupación promedio</small><strong>{data.avg}%</strong></div>
        <div className="card"><small>Lo más pedido</small><strong>{WEEKDAYS[data.top.wd]} {data.top.t}</strong></div>
      </div>
      <div className="heat card" role="table" aria-label="Ocupación por día y horario, últimas 4 semanas">
        <div className="heat-row heat-head" role="row">
          <span role="columnheader" />
          {WEEK_ORDER.map((wd) => <span key={wd} role="columnheader">{WEEKDAYS[wd]}</span>)}
        </div>
        {TIMES.map((t) => (
          <div key={t} className="heat-row" role="row">
            <span role="rowheader" className="heat-time">{t}</span>
            {WEEK_ORDER.map((wd) => {
              const p = data.pct(wd, t)
              return (
                <span key={wd} role="cell" className={`heat-cell ${p >= 55 ? 'hi' : ''}`} style={{ '--p': `${p}%` } as React.CSSProperties} aria-label={`${WEEKDAYS[wd]} ${t}: ${p}%`}>
                  {p}
                </span>
              )
            })}
          </div>
        ))}
        <div className="heat-legend" aria-hidden><span>0%</span><i /><span>100%</span></div>
      </div>
      <p className="hint">
        Del {fmtDay(iso(addDays(new Date(), -27)))} al {fmtDay(todayIso())} (4 semanas), turnos fijos, sueltos y clases. Los horarios más flojos son <strong>{data.weak.map((x) => `${WEEKDAYS[x.wd]} ${x.t}`).join(', ')}</strong>: ideales para una promo o para clases.
      </p>
    </section>
  )
}

/* ───────────── Caja del día ───────────── */
export function CashDay() {
  const store = useStore()
  const { bookings, payments, singles, closes, settings, signups } = store
  const [date, setDate] = useState(todayIso())
  const [counted, setCounted] = useState<number | ''>('')
  const [reopenDay, setReopenDay] = useState('')
  const mob = useMob()
  const [allDay, setAllDay] = useState('') // PM2-2 en el celular, los últimos 5 cobros y "Ver todos"
  const items = useMemo(() => {
    const byId = new Map([...goneBookings(), ...bookings].map((b) => [b.id, b])), live = new Set(bookings.map((b) => b.id))
    const out: { refs?: PayRef[]; id: string; at: Date; name: string; what: string; method: Payment['method']; amount: number }[] = []
    for (const g of paymentGroups(payments, settings)) {
      const at = new Date(g.p.paidAt)
      if (iso(at) !== date) continue
      const b = byId.get(g.bookingId)
      out.push({ id: g.id, at, name: g.p.name || 'Jugador', what: b ? `${b.group} · ${g.month ? `cuota de ${monthName(g.month)}` : fmtDay(g.dates[0])}` : 'Turno fijo', method: g.p.method, amount: g.amount, refs: live.has(g.bookingId) && g.p.method === 'efectivo' ? g.keys.map((key) => ({ kind: 'turno' as const, key })) : undefined })
    }
    for (const x of [...singles, ...(store.gone ?? [])]) {
      if (!x.payment || iso(new Date(x.payment.paidAt)) !== date) continue
      out.push({ id: x.id, at: new Date(x.payment.paidAt), name: x.name, what: `Turno suelto · ${courtName(x.courtId)} ${fmtDay(x.date)} ${x.time}`, method: x.payment.method, amount: x.payment.amount ?? x.price, refs: singles.includes(x) ? [{ kind: 'suelto', id: x.id }] : undefined })
    }
    for (const [key, list] of Object.entries(signups)) {
      const [classId, day] = key.split('|'); const k = classById(classId)
      list.forEach((p, i) => {
        if (!p.payment || iso(new Date(p.payment.paidAt)) !== date) return
        out.push({ id: `${key}|${i}`, at: new Date(p.payment.paidAt), name: p.name, what: `Clase${k ? ` de ${k.level.toLowerCase()}` : ''} · ${fmtDay(day)} ${k?.time ?? ''}`, method: p.payment.method, amount: p.payment.amount ?? classPrice(settings), refs: !key.endsWith('|baja') && p.payment.method === 'efectivo' ? [{ kind: 'clase', key, at: `${p.at}|${p.name}` }] : undefined })
      })
    }
    return out.sort((a, b) => +b.at - +a.at)
  }, [bookings, payments, singles, store.gone, signups, date, settings])
  // Lo que tiene que haber en la caja: con cuánto abrió + efectivo cobrado − lo que salió
  const flow = cashOut(store, date), info = store.cash?.[date]
  const cash = items.reduce((n, x) => n + (x.method === 'efectivo' ? x.amount : 0), 0)
  const mp = items.reduce((n, x) => n + (x.method === 'mercadopago' ? x.amount : 0), 0)
  const must = flow.open + cash + flow.in - flow.out - flow.refunds
  const closed = closes.find((c) => c.date === date)
  const n = Number(counted)
  const diff = counted === '' ? null : n - must
  const isToday = date === todayIso()
  const move = (k: number) => { const d = iso(addDays(fromIso(date), k)); if (d <= todayIso()) { setDate(d); setCounted('') } }
  const hhmm = (d: Date) => d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
  // MJ3-operacion · resumen del día para copiar (WhatsApp al dueño) o bajar como planilla
  const [copied, setCopied] = useState('')
  const summary = () => [
    `Caja Nexo 46 · ${fmtDay(date)}`,
    `Cobrado en efectivo: ${money(cash)}`, `Mercado Pago: ${money(mp)}`, `Total: ${money(cash + mp)} (${items.length} cobros)`,
    ...(flow.open ? [`Abrió con: ${money(flow.open)}`] : []), ...(info?.moves ?? []).map((m) => `${m.kind === 'ingreso' ? 'Ingreso' : m.kind === 'gasto' ? 'Gasto' : 'Retiro'}: ${money(m.amount)}${m.text ? ` · ${m.text}` : ''}`), ...flow.back.map((r) => `Devolución: ${money(r.amount)} · ${r.name}`),
    `Tiene que haber en la caja: ${money(must)}`, ...(info?.note ? [`Nota: ${info.note}`] : []),
    ...(closed ? [`Cierre ${hhmm(new Date(closed.closedAt))}: contado ${money(closed.counted)}${closed.counted === closed.expected ? ', sin diferencia' : `, ${closed.counted > closed.expected ? 'sobran' : 'faltan'} ${money(Math.abs(closed.counted - closed.expected))}`}`] : ['Caja sin cerrar']),
    '', ...[...items].reverse().map((x) => `${hhmm(x.at)} ${x.method === 'efectivo' ? 'EF' : 'MP'} ${money(x.amount)} · ${x.name} · ${x.what}`),
  ].join('\n')
  const copy = async () => {
    try { await navigator.clipboard.writeText(summary()); setCopied(date) } catch { setCopied('no') }
  }
  const download = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
    const rows = [['Hora', 'Medio', 'Monto', 'Quién', 'Concepto'], ...[...items].reverse().map((x) => [hhmm(x.at), x.method === 'efectivo' ? 'Efectivo' : 'Mercado Pago', x.amount, x.name, x.what]),
      [], ['', 'Efectivo', cash], ['', 'Mercado Pago', mp], ['', 'Total', cash + mp], [], ['', 'Abrió con', flow.open], ...(info?.moves ?? []).map((m) => [hhmm(new Date(m.at)), m.kind === 'ingreso' ? 'Ingreso' : m.kind === 'gasto' ? 'Gasto' : 'Retiro', m.kind === 'ingreso' ? m.amount : -m.amount, '', m.text]), ...flow.back.map((r) => [hhmm(new Date(r.at)), r.by === 'efectivo' ? 'Devolución en efectivo' : 'Devolución por Mercado Pago', -r.amount, r.name, r.what]), ['', 'Tiene que haber en la caja', must]]
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `caja-nexo46-${date}.csv` })
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="cash">
      <div className="week-nav">
        <button className="icon-btn" onClick={() => move(-1)} aria-label="Día anterior"><ChevronLeft /></button>
        <strong aria-live="polite">{isToday ? `Hoy, ${fmtDay(date)}` : fmtDay(date)}</strong>
        <button className="icon-btn" onClick={() => move(1)} disabled={isToday} aria-label="Día siguiente"><ChevronRight /></button>
      </div>

      <div className="cash-totals">
        <div className="card cash-main"><small>Cobrado en efectivo</small><strong>{money(cash)}</strong></div>
        <div className="card"><small>Mercado Pago</small><strong>{money(mp)}</strong></div>
        <div className="card"><small>Total del día</small><strong>{money(cash + mp)}</strong></div>
      </div>

      <CashFlow key={date} date={date} cash={cash} must={must} locked={!!closed && reopenDay !== date} />

      <div className="card cash-close">
        {closed && reopenDay !== date ? (
          <>
          <p className="cash-closed">
            <Lock size={18} /> Caja cerrada a las {hhmm(new Date(closed.closedAt))}: contaste {money(closed.counted)}
            {closed.counted === closed.expected ? ', sin diferencia.' : <> (<span className={closed.counted > closed.expected ? '' : 'due-text'}>{closed.counted > closed.expected ? 'sobran' : 'faltan'} {money(Math.abs(closed.counted - closed.expected))}</span>).</>}
          </p>
          {must === closed.expected && <button className="btn btn-sm btn-ghost-dark cash-fix" onClick={() => { setReopenDay(date); setCounted(closed.counted) }}>Corregir el conteo</button>}
          {must !== closed.expected && (
            <p className="cash-diff bad" role="status">Después del cierre cambió el efectivo: ahora tiene que haber {money(must)}.
              <button className="btn btn-sm btn-ghost-dark" onClick={() => { setReopenDay(date); setCounted('') }}>Volver a cerrar</button></p>
          )}
          </>
        ) : (
          <>
            <label className="field">
              <span>Efectivo contado en la caja</span>
              <MoneyInput value={counted} onChange={setCounted} placeholder={`Ej: ${Math.max(0, must).toLocaleString('es-AR')}`} enterKeyHint="done" />
            </label>
            {diff !== null && <p className={`cash-diff ${diff === 0 ? 'ok' : 'bad'}`} aria-live="polite">{diff === 0 ? 'Coincide con lo registrado.' : `${diff > 0 ? 'Sobran' : 'Faltan'} ${money(Math.abs(diff))}.`}</p>}
            <button className="btn btn-primary btn-block" disabled={counted === '' || !(n >= 0)} onClick={() => { actions.closeCash(date, must, n); setReopenDay('') }}><Lock size={18} /> Cerrar caja</button>
          </>
        )}
      </div>

      <div className="mj3-op-export">
        <button className="btn btn-sm btn-ghost-dark" onClick={copy}>{copied === date ? <Check size={16} /> : <Copy size={16} />} {copied === date ? 'Resumen copiado' : 'Copiar resumen'}</button>
        <button className="btn btn-sm btn-ghost-dark" onClick={download} disabled={!items.length}><Download size={16} /> Bajar planilla</button>
        <span className="sr-only" aria-live="polite">{copied === date ? 'Resumen del día copiado' : ''}</span>
      </div>
      {copied === 'no' && <p className="field-err" role="alert">El navegador no dejó copiar. Usá “Bajar planilla” o abrí el Panel en Chrome o Safari.</p>}

      <h3 className="cash-h">Cobros del día ({items.length})</h3>
      {items.length === 0 ? <p className="empty">No hubo cobros este día.</p> : (
        <ul className="card cash-list">
          {(mob && allDay !== date ? items.slice(0, 5) : items).map((x) => (
            <li key={x.id} className={`move k-${x.method === 'efectivo' ? 'efectivo' : 'mp'}`}>
              <span className="move-icon" aria-hidden>{x.method === 'efectivo' ? <Banknote size={18} /> : <CreditCard size={18} />}</span>
              <div className="pname"><strong>{x.name}</strong><small>{hhmm(x.at)} · {x.what}</small></div>
              <strong className="move-amount">{money(x.amount)}</strong>
              {x.refs && !(closed && reopenDay !== date) && <ConfirmButton className="r22-void" label={`Anular el cobro de ${money(x.amount)} a ${x.name}`} yes="¿Anular? Sí" onConfirm={() => voidPays(x.refs!)}><Undo2 size={16} aria-hidden /><span>Anular</span></ConfirmButton>}
            </li>
          ))}
        </ul>
      )}
      {mob && allDay !== date && items.length > 5 && <button className="btn btn-ghost-dark btn-block pm-more" onClick={() => setAllDay(date)}>Ver todos los cobros ({items.length - 5} más)</button>}
    </section>
  )
}

/** R22 · Apertura, gastos, retiros y nota del día: así el efectivo contado se compara con lo que de verdad tiene que haber. */
function CashFlow({ date, cash, must, locked }: { date: string; cash: number; must: number; locked: boolean }) {
  const store = useStore()
  const info = store.cash?.[date], flow = cashOut(store, date)
  const [open, setOpen] = useState<number | ''>(info?.open ?? '')
  const [add, setAdd] = useState<'gasto' | 'retiro' | null>(null)
  const [amount, setAmount] = useState<number | ''>('')
  const [text, setText] = useState('')
  const [note, setNote] = useState(info?.note ?? '')
  const save = () => { if (!add || !amount) return; actions.addCashMove(date, { kind: add, amount, text: text.trim() }); setAdd(null); setAmount(''); setText('') }
  const saveOpen = () => { if ((open || 0) !== (info?.open ?? 0)) actions.cashInfo(date, { open: open || 0 }) }
  return (
    <div className="card r22-flow">
      <dl>
        <div><dt>Abrió con</dt><dd>{locked ? money(flow.open) : <MoneyInput value={open} onChange={setOpen} onBlur={saveOpen} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} placeholder="0" aria-label="Con cuánto efectivo abrió la caja" enterKeyHint="done" />}</dd></div>
        <div><dt>Cobrado en efectivo</dt><dd>+ {money(cash)}</dd></div>
        {(info?.moves ?? []).map((m) => (
          <div key={m.id}><dt>{m.kind === 'gasto' ? 'Gasto' : m.kind === 'retiro' ? 'Retiro' : 'Ingreso'}{m.text ? `: ${m.text}` : ''}</dt>
            <dd>{m.kind === 'ingreso' ? '+' : '−'} {money(m.amount)} {!locked && <ConfirmButton label={`Borrar ${m.kind} de ${money(m.amount)}`} yes="¿Borrar? Sí" onConfirm={() => actions.removeCashMove(date, m.id)}><X size={16} /></ConfirmButton>}</dd></div>
        ))}
        {flow.back.filter((r) => r.by === 'efectivo').map((r, i) => <div key={i}><dt>Devolución a {r.name}</dt><dd>− {money(r.amount)}</dd></div>)}
        <div className="r22-must"><dt>Tiene que haber en la caja</dt><dd>{money(must)}</dd></div>
      </dl>
      {!locked && (add ? (
        <form className="r22-add" onSubmit={(e) => { e.preventDefault(); save() }}>
          <label className="field"><span>{add === 'gasto' ? 'Monto del gasto' : 'Monto del retiro'}</span><MoneyInput value={amount} onChange={setAmount} autoFocus enterKeyHint="next" /></label>
          <label className="field"><span>Detalle</span><input value={text} onChange={(e) => setText(e.target.value)} maxLength={40} placeholder={add === 'gasto' ? 'Ej: pelotas' : 'Ej: se lo llevó Vivi'} autoComplete="off" enterKeyHint="done" /></label>
          <div className="mj3-row"><button className="btn btn-sm btn-primary" type="submit" disabled={!amount}>Guardar</button><button className="btn btn-sm btn-ghost-dark" type="button" onClick={() => setAdd(null)}>Cancelar</button></div>
        </form>
      ) : (
        <div className="mj3-row">
          <button className="btn btn-sm btn-ghost-dark" onClick={() => setAdd('gasto')}><Minus size={16} aria-hidden /> Anotar un gasto</button>
          <button className="btn btn-sm btn-ghost-dark" onClick={() => setAdd('retiro')}><Minus size={16} aria-hidden /> Anotar un retiro</button>
        </div>
      ))}
      {locked ? (info?.note && <p className="hint">Nota: {info.note}</p>) : (
        <label className="field"><span>Nota del día <span className="muted">(opcional)</span></span>
          <input value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => { if (note.trim() !== (info?.note ?? '')) actions.cashInfo(date, { note: note.trim() }) }} maxLength={120} placeholder="Ej: faltó cambio a la tarde" autoComplete="off" enterKeyHint="done" /></label>
      )}
    </div>
  )
}
