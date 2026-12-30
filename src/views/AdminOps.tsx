import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Plus, ArrowRightLeft, Ban, Banknote, CalendarPlus, Check, ChevronRight, CreditCard, Lock, MessageCircle, RotateCcw, Trash2, X } from 'lucide-react'
import {
  monthOf, futurePaid, scheduleText, canReschedule, FALTAS, reglaFaltas, losDias, absencesWith, canMarkAbsent, markAbsent, classEnd,
  aNombre, titular, turnStatus, timeOn, COURTS, TIMES, WEEKDAYS, WEEKDAYS_LONG, WEEK_ORDER, actions, addDays, addMinutes, blockText, fmtDay, fromIso, iso, money, payKey, slotAt,
  slotDate, useStore, CLASSES, classKey, blockAt, classPriceOn, waitlistFor, oweOn, priceOn, missingParts, allOccurrencesInWeek, blockHits, countText, courtOn, creditsOf, dayCount, normPhone, owedOf, slotLive, freeLane, courtOfLane, 
  type Block, type BlockHit, type FixedBooking, type Payment, type ClassSlot, type Single,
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
        <button className="btn btn-primary" onClick={() => setSheet('single')}><CalendarPlus size={18} /> Turno único</button>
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
              <div className="pname"><strong>{o.b.group}</strong><small>{courtName(courtOn(o.b, o.date))} · turno fijo</small>{slotLive(o.date, timeOn(o.b, o.date)) && turnStatus(store, o.b, o.date) !== 'suspended' && <span className="r22-now">Jugando ahora</span>}{/* P4-03 Aviso de vencido en su propio renglón, como sello rojo */}{turnStatus(store, o.b, o.date) === 'late' && <span className="due-text due-tag">Vencido, lo debe el titular</span>}</div>
              <button className="mj3-op-open" onClick={() => setOpen({ b: o.b, date: o.date })} aria-label={`Ver ${o.b.group}: cobrar y recordar`}>
                {turnStatus(store, o.b, o.date) === 'released' ? <span className="badge">Liberado</span> : turnStatus(store, o.b, o.date) === 'suspended' ? <span className="badge">Suspendido</span> : store.absent?.[`${o.b.id}|${o.date}`] ? <span className="badge">No vino</span> : missingParts(payments, o.b, o.date).length ? <span className="pm-tag">Sin pagar</span> : <span className="paid-chip"><Check size={15} /> Pago</span>}
                <ChevronRight size={18} aria-hidden />
              </button>
            </div>
          ) })),
          ...singles.filter((x) => x.date === date).map((x) => ({ t: x.time, c: courtName(x.courtId), k: x.id, el: (
            <div key={x.id} className={`agenda-item card single ${isOff(x.courtId, x.date, x.time) ? 'r22-off' : !x.payment && slotDate(x.date, x.time) <= new Date() ? 'due' : ''}`}>
              <span className="time">{x.time}</span>
              <div className="pname"><strong>{x.name}</strong><small>{courtName(x.courtId)} · turno único<span className="ag-sep"> · </span>{/* PR9-05 el monto en su propio renglón en el celular */}<span className="ag-cash">{isOff(x.courtId, x.date, x.time) ? 'suspendido' : x.payment ? money(x.price) : slotDate(x.date, x.time) <= new Date() ? <span className="due-text">Debe {money(x.price)}</span> : `a cobrar ${money(x.price)}`}</span></small></div>
              {mob || x.payment || isOff(x.courtId, x.date, x.time) ? (
                <button className="mj3-op-open" onClick={() => setOpen({ s: x })} aria-label={`Ver el turno único de ${x.name}: cobrar, cambiar o cancelar`}>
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

/** PM2-1 / R22 · Ficha de un turno único: cobrar, recordar, pasarlo a otra cancha u horario, o cancelarlo (también si ya está pago). */
export function SingleInfoSheet({ id, onClose, cambiar = false }: { id: string; onClose: () => void; /** abre directo en el cambio de fecha */ cambiar?: boolean }) {
  const store = useStore()
  const x = store.singles.find((y) => y.id === id)
  const last = useRef(x)
  if (x) last.current = x
  const s = last.current
  const [to, setTo] = useState<{ courtId: string; date: string; time: string } | null>(() => (cambiar && x ? { courtId: x.courtId, date: x.date < todayIso() ? todayIso() : x.date, time: x.time } : null))
  const resuelto = store.resolved?.[`b|${id}`]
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
      <button className="btn btn-primary btn-lg" disabled={!time} onClick={() => { if (actions.moveSingle(s.id, { ...to, time })) { if (cambiar) onClose(); else setTo(null) } }}><Check size={20} /> Pasar el turno acá</button>
    </div>
  ) : s.payment ? <p className="mj3-op-ok" role="status"><Check size={18} /> Pagó {money(paid)} · {s.payment.method === 'efectivo' ? 'efectivo' : 'Mercado Pago'}.</p> : off ? undefined : (
    <div className="mj3-op-foot">
      <WaBtn phone={s.phone} text={singleReminder(s)} label={`Recordarle el turno a ${s.name} por WhatsApp`}>Recordar</WaBtn>
      <button className="btn btn-primary btn-lg" onClick={() => { if (document.body.classList.contains('tap-shield')) return; cobrarCon(s.name, s.price, () => actions.paySingle(s.id, 'efectivo')); shieldTaps() }}><Banknote size={20} /> Cobrar {money(s.price)}</button>
    </div>
  )
  return (
    <Sheet open={!!x} onClose={onClose} title={to ? 'Cambiar el turno' : s.name} footer={foot}>
      <p className="mj3-op-sub">{to ? `${s.name} · ahora: ` : ''}{courtName(s.courtId)} · {fmtDay(s.date)} · {s.time} a {addMinutes(s.time, 90)}{to ? '' : ' · turno único'}</p>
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
        {off && <p className="note card">Suspendido: la cancha está cerrada por {off.reason.toLowerCase()}. No se cobra.{paid ? ' Pasalo a otro día o resolvé la plata en Pendientes.' : ''}</p>}
        {late && <p className="due-text">{slotLive(s.date, s.time) ? 'Está jugando ahora y no pagó' : 'Ya se jugó y no está pago'}: debe {money(s.price)}.</p>}
        {resuelto && <p className="note card">{resuelto.how === 'devuelto' ? `Ya se le devolvieron ${money(resuelto.amount)}` : `${money(resuelto.amount)} quedaron a su favor`}: este turno no se puede cambiar.</p>}
        {x && !resuelto && !(started && s.payment && !off) && <div className="pm-sheet-cancel r22-acts">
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
  const [otra, setOtra] = useState<BlockHit | null>(null)
  const fijo = otra?.key.startsWith('f') ? store.bookings.find((b) => otra.key.startsWith(`f${b.id}|`)) : undefined
  const left = hits.filter((h) => !store.told?.[key(h)]).length
  const back = hits.reduce((n, h) => n + h.paid, 0)
  const mueve = (h: BlockHit) => { if (!h.paid) return false; if (h.key.startsWith('f')) { const b = store.bookings.find((y) => h.key.startsWith(`f${y.id}|`)); return !!b && canReschedule(store, b, bl.date) } return store.singles.some((y) => y.id === h.key) && !store.resolved?.[`b|${h.key}`] }
  if (otra) return fijo ? <TurnSheet b={fijo} date={bl.date} onClose={() => setOtra(null)} /> : <SingleInfoSheet id={otra.key} cambiar onClose={() => setOtra(null)} />
  const notice = (h: BlockHit) => `Hola ${first(h.name)}! Te avisamos de Nexo 46: el ${fmtDay(bl.date)} (${h.what}) la cancha no va a estar disponible por ${bl.reason.toLowerCase()}. Esa fecha queda suspendida y no se cobra.${h.paid ? ` Ya pagaste ${money(h.paid)}: decinos si preferís pasarlo a otro día, la devolución o dejarlo a favor.` : ''} Cualquier duda, respondé este mensaje.`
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
                {mueve(h) && <button className="btn btn-sm btn-ghost-dark" onClick={() => setOtra(h)} aria-label={`Pasar a ${h.name} a otro día`}><ArrowRightLeft size={16} /> Otro día</button>}
                {h.phone ? <a className="btn btn-sm btn-ghost-dark mj3-op-wa" href={waLink(h.phone, notice(h))} target="_blank" rel="noopener noreferrer" onClick={() => actions.tell(key(h))} aria-label={`Avisarle a ${h.name} por WhatsApp`}><MessageCircle size={18} />{done ? 'Avisado' : 'Avisar'}</a>
                  : done ? <span className="paid-chip"><Check size={15} /> Avisado</span> : <button className="btn btn-sm btn-ghost-dark" onClick={() => actions.tell(key(h))} aria-label={`Marcar que ya le avisé a ${h.name}`}>Ya le avisé</button>}
              </li>
            )
          })}
        </ul>
      </>}
      {!fresh && <div className="pm-sheet-cancel r22-acts"><ConfirmButton className="btn btn-sm btn-ghost-dark" yes="¿Abrir la cancha de nuevo? Sí" onConfirm={() => { actions.removeBlock(bl.id); onClose() }}><RotateCcw size={16} /> Quitar el cierre</ConfirmButton></div>}
      {back > 0 && <p className="hint">Ya habían pagado {money(back)}. Siguen en Pendientes hasta resolver cada uno.</p>}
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
  const remind = `Hola ${first(owner.name)}! Te recordamos tu turno fijo: ${fmtDay(date)} a las ${time} en la ${courtName(courtOn(b, date))}. ` +
    `Falta pagarlo: ${money(owe)}. Se paga desde este link: ${joinUrl(b)}`
  if (pasada) return (
    <Sheet open onClose={onClose} title="Fecha cambiada" footer={
      <div className="mj3-op-foot">
        <WaBtn phone={owner.phone} text={`Hola ${first(owner.name)}! Pasamos tu turno del ${fmtDay(date).toLowerCase()} al ${fmtDay(pasada.date).toLowerCase()} a las ${pasada.time}, en la ${courtName(pasada.courtId)}. Ya está pago.`} label={`Avisarle a ${owner.name} por WhatsApp`}>Avisarle</WaBtn>
        <button className="btn btn-primary btn-lg" onClick={onClose}>Listo</button>
      </div>
    }>
      <p className="mj3-op-ok" role="status"><Check size={18} /> {b.group} juega el {fmtDay(pasada.date).toLowerCase()} a las {pasada.time} en la {courtName(pasada.courtId)}. Ya está pago, y el turno fijo sigue igual.</p>
    </Sheet>
  )
  if (fin) return (
    <Sheet open onClose={onClose} title={fin.dia ? `Se liberaron ${losDias(wd)}` : 'Turno fijo liberado'} footer={
      <div className="mj3-op-foot">
        <WaBtn phone={owner.phone} text={fin.dia ? `Hola ${first(owner.name)}. Como faltaste dos veces ${losDias(wd)} en el mismo mes, se liberó ese día. El resto de tu turno fijo sigue igual: ${scheduleText(sigue)}.` : `Hola ${first(owner.name)}. Como faltaste a dos turnos en el mismo mes, se liberó tu turno fijo (${fin.antes}). Si querés volver a reservar, podés hacerlo desde la web de Nexo 46.`} label={`Avisarle a ${owner.name} por WhatsApp`}>Avisarle</WaBtn>
        <button className="btn btn-primary btn-lg" onClick={onClose}>Listo</button>
      </div>
    }>
      <p className="mj3-op-ok" role="status"><Check size={18} /> {fin.dia ? `${b.group} faltó dos veces ${losDias(wd)} en el mismo mes. Ese horario quedó libre, y sigue con ${scheduleText(sigue)}.` : `${b.group} faltó dos veces en el mismo mes. El horario (${fin.antes}) quedó libre.`}</p>
      {fin.adelantado && <p className="hint">Tenía fechas pagas por adelantado. Están en Pendientes.</p>}
    </Sheet>
  )
  return (
    <Sheet open onClose={onClose} title={b.group} footer={st === 'released' || st === 'suspended' ? undefined : missing.length > 0 ? (
      <div className="mj3-op-foot">
        <WaBtn phone={owner.phone} text={remind} label={`Recordarle a ${owner.name} por WhatsApp`}>Recordarle</WaBtn>
        <button className="btn btn-primary btn-lg" onClick={() => tap(() => cobrarCon(owner.name, owe, () => actions.payTurn(b.id, date, 'efectivo', owner.name)))}><Banknote size={20} /> Cobrar {missing.length === 4 ? 'el turno' : 'lo que falta'} · {money(owe)}</button>
      </div>
    ) : <p className="mj3-op-ok" role="status"><Check size={18} /> Turno pago{pago ? `: ${pago.name ?? owner.name}, ${pago.method === 'efectivo' ? 'en efectivo' : 'por Mercado Pago'}` : ''}.</p>}>
      <p className="mj3-op-sub">{courtName(courtOn(b, date))} · {fmtDay(date)} · {time} a {addMinutes(time, 90)} · a nombre de {owner.name}</p>
      {st === 'released' && <p className="note card">Esta fecha se liberó porque no se pagó a tiempo. La cancha quedó libre para un turno único.</p>}
      {st === 'suspended' && <p className="note card">Suspendido: la cancha está cerrada por {(blockAt(store.blocks, courtOn(b, date), date, time)?.reason ?? 'el club').toLowerCase()}. Esta fecha no se cobra.{missing.length < 4 ? ' Lo que ya pagó está en Pendientes.' : ''}</p>}
      {st === 'late' && <p className="due-text">Venció el plazo: lo debe {owner.name}.</p>}
      {canReschedule(store, b, date) && <CambiarFecha b={b} date={date} onDone={setPasada} />}
      {(falta || canMarkAbsent(store, b, date)) && (
        <div className="el-falta" role="group" aria-label="Asistencia">
          {falta ? <>
            <p><b>No vino.</b> Perdió esta fecha y lo pagado queda cobrado. {perdido ? `Con esa falta se liberaron ${losDias(wd)}.` : `Con otra falta ${varios ? `${losDias(wd)} de este mes se libera ese día` : 'en el mismo mes se libera el turno fijo'}.`}</p>
            {!perdido && <button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => tap(() => { markAbsent(b.id, date, false) })}>Sí vino, sacar la falta</button>}
          </> : asking ? <>
            <p>{ultima ? varios ? <><b>Es la segunda falta {losDias(wd)} de este mes.</b> {b.group} pierde ese día, que queda libre, y sigue con los demás.</> : <><b>Es la segunda falta del mes.</b> Se libera el turno fijo de {b.group} y el horario queda libre.</> : <><b>¿No vino nadie?</b> Pierde esta fecha y lo pagado queda cobrado. {reglaFaltas(b.weekdays.length)}</>}</p>
            <div className="mj3-row">
              <button type="button" className="btn btn-sm btn-primary" onClick={() => tap(() => {
                const antes = scheduleText(b), r = markAbsent(b.id, date); setAsking(false)
                if (r === 'liberado' || r === 'dia') setFin({ adelantado, dia: r === 'dia', antes })
              })}>{!ultima ? 'Anotar la falta' : varios ? `Liberar ${losDias(wd)}` : 'Liberar el turno fijo'}</button>
              <button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => setAsking(false)}>No, volver</button>
            </div>
          </> : <>
            <p>{faltas.length ? `También faltó el ${faltas.map(fmtDay).join(', ').toLowerCase()}.` : '¿No vino?'}</p>
            <button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => setAsking(true)}>No vino</button>
          </>}
        </div>
      )}
    </Sheet>
  )
}

/** Ficha de una clase en una fecha: anotados (cobrar en efectivo) y lista de espera (avisar por WhatsApp). */
export function ClassSheet({ k, date, onClose, anotar }: { k: ClassSlot; date: string; onClose: () => void; anotar?: () => void }) {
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
      {anotar && !off && free > 0 && slotDate(date, k.time) > new Date() && <button className="btn btn-ghost-dark btn-block" onClick={anotar}><Plus size={18} /> Anotar a alguien ({free} {free === 1 ? 'lugar' : 'lugares'})</button>}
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
    if (x.after) return `turno único de ${x.after.name} el ${fmtDay(x.after.date)}`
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
    // Último control antes de guardar: si en el medio se ocupó (fijo, bloqueo, otro único), no se pisa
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
    const b = actions.addBooking({ courtId: x.lane, weekdays: [wd], time: t, ...aNombre({ name: n, phone: normPhone(phone) ?? '' }) }, later ? new Date(`${date}T00:00`).toISOString() : undefined, { method: paid, date })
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
        {done.phone && <a className="btn btn-primary btn-lg" href={waLink(done.phone, booked ? `Hola ${first(done.name)}! Quedó tu turno fijo en Nexo 46: todos los ${WEEKDAYS_LONG[fromIso(done.date).getDay()]} a las ${done.time} desde el ${fmtDay(done.date)}, que te toca la ${courtName(done.courtId)}. La cancha va cambiando semana a semana. La primera fecha ya está paga; las que siguen se pagan de a una con este link: ${joinUrl(booked)}` : singleReminder(done))} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (early()) { e.preventDefault(); return } setTimeout(onClose, 300) }}><MessageCircle size={20} /> Confirmar por WhatsApp</a>}
      </div>
    }>
      <p className="mj3-op-ok" role="status"><Check size={18} /> {done.name}: {code ? `todos los ${WEEKDAYS_LONG[fromIso(done.date).getDay()]} a las ${done.time}. El ${fmtDay(done.date).toLowerCase()} juega en la ${courtName(done.courtId)}` : `${courtName(done.courtId)}, ${fmtDay(done.date)} a las ${done.time}`}.</p>
      {code && <p className="hint">Es un turno fijo. Código del turno: <strong>{fmtCode(code)}</strong>. Lo encontrás en Agenda, Turnos fijos.</p>}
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
export function BlockSheet({ onClose, court = '', date: d0 }: { onClose: () => void; court?: string; date?: string }) {
  const store = useStore()
  const now = new Date()
  // Lo que ya empezó no se suspende: hoy se puede cerrar desde el próximo turno
  const open = (d: string) => TIMES.filter((t) => slotDate(d, t) > now)
  const [courts, setCourts] = useState<string[]>(court ? [court] : []) // sin una cancha tocada arranca vacío: bloquear es a propósito
  const [sure, setSure] = useState(false)
  const [date, setDate] = useState(() => (d0 && open(d0).length ? d0 : open(todayIso()).length ? todayIso() : iso(addDays(new Date(), 1))))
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
            {single.length > 0 && <p><strong>Turnos únicos suspendidos:</strong> {single.map((x) => `${x.name} (${x.time})`).join(', ')}. No se les cobra.</p>}
            {classes.length > 0 && <p><strong>Clases suspendidas:</strong> {classes.join(', ')} ({hits.filter((h) => h.key.startsWith('k')).length} anotados).</p>}
            {paid.length > 0 && <p><strong>{paid.length} {paid.length === 1 ? 'persona ya pagó' : 'personas ya pagaron'}: {money(paid.reduce((t, h) => t + h.paid, 0))}.</strong> Quedan en Pendientes hasta que les des otra fecha, la devolución o un saldo a favor.</p>}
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
        Del {fmtDay(iso(addDays(new Date(), -27)))} al {fmtDay(todayIso())} (4 semanas), turnos fijos, únicos y clases. Los horarios más flojos son <strong>{data.weak.map((x) => `${WEEKDAYS[x.wd]} ${x.t}`).join(', ')}</strong>: ideales para una promo o para clases.
      </p>
    </section>
  )
}
