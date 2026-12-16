import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Ban, Banknote, CalendarPlus, Check, ChevronLeft, ChevronRight, Copy, CreditCard, Download, Lock, MessageCircle, Trash2, X } from 'lucide-react'
import {
  paymentGroups, monthName, titular, turnStatus, timeOn, COURTS, TIMES, WEEKDAYS, WEEK_ORDER, actions, addDays, addMinutes, blockText, fmtDay, fromIso, iso, money, payKey, playerAt, slotAt,
  slotDate, useStore, CLASSES, classKey, blockAt, classPrice, classPriceOn, waitlistFor, shareOn, priceOn, missingParts, type FixedBooking, type Payment, type ClassSlot, type Single,
} from '../store'
import { MoneyInput, Sheet, initials, shieldTaps, waLink } from '../ui'
import { CourtProgress } from '../fx'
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
export function Agenda({ ws, occ, start = null }: { ws: Date; occ: { b: FixedBooking; date: string }[]; start?: 'single' | 'block' | null }) {
  const store = useStore()
  const { payments, singles, blocks } = store
  const [sheet, setSheet] = useState<'single' | 'block' | null>(start)
  // MJ3-operacion · ficha de un turno fijo o de una clase, abierta desde su renglón
  const [open, setOpen] = useState<{ b: FixedBooking; date: string } | { k: ClassSlot; date: string } | { s: Single } | null>(null)
  const mob = useMob()
  const [more, setMore] = useState('') // PM2-1 día con la lista entera a la vista (celular)
  // Día elegido: hoy si cae en la semana mostrada; si no, toda la semana
  const days = WEEK_ORDER.map((wd) => iso(addDays(ws, (wd + 6) % 7)))
  const [pick, setPick] = useState<string>('')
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
  const countOn = (d: string) => occ.filter((o) => o.date === d).length + CLASSES.filter((k) => k.weekday === fromIso(d).getDay()).length + singles.filter((x) => x.date === d).length + blocks.filter((x) => x.date === d).length

  return (
    <section className="agenda">
      <div className="agenda-actions">
        <button className="btn btn-primary" onClick={() => setSheet('single')}><CalendarPlus size={18} /> Turno suelto</button>
        <button className="btn btn-ghost-dark" onClick={() => setSheet('block')}><Ban size={18} /> Bloquear cancha</button>
      </div>

      <div className="agenda-days" ref={daysRow} role="group" aria-label="Día">
        <button className="chip" aria-pressed={day === 'all'} onClick={() => { setPick('all'); setMore('') }}>Semana</button>
        {days.map((d, i) => (
          <button key={d} className="chip agenda-daychip" aria-pressed={day === d} onClick={() => { setPick(d); setMore('') }} aria-label={`${fmtDay(d)}, ${countOn(d)} ${countOn(d) === 1 ? 'turno' : 'turnos'}`}>
            {WEEKDAYS[WEEK_ORDER[i]]} <small>{fromIso(d).getDate()}</small>
          </button>
        ))}
      </div>

      {WEEK_ORDER.map((wd) => {
        const date = iso(addDays(ws, (wd + 6) % 7))
        if (day !== 'all' && day !== date) return null
        const items = [
          ...occ.filter((o) => o.date === date).map((o) => ({ t: timeOn(o.b, o.date), c: courtName(o.b.courtId), k: `f${o.b.id}`, el: (
            <div key={`f${o.b.id}`} className={`agenda-item card ${turnStatus(store, o.b, o.date) === 'late' ? 'due' : ''}`}>
              <span className="time">{timeOn(o.b, o.date)}</span>
              <div className="pname"><strong>{o.b.group}</strong><small>{courtName(o.b.courtId)} · turno fijo · titular {titular(o.b).name}</small>{/* P4-03 Aviso de vencido en su propio renglón, como sello rojo */}{turnStatus(store, o.b, o.date) === 'late' && <span className="due-text due-tag">Vencido, lo debe el titular</span>}</div>
              <button className="mj3-op-open" onClick={() => setOpen({ b: o.b, date: o.date })} aria-label={`Ver ${o.b.group}: jugadores, cobrar y recordar`}>
                {turnStatus(store, o.b, o.date) === 'released' ? <span className="badge">Liberado</span> : <PayDots paid={o.b.players.map((_, i) => !!payments[payKey(o.b.id, o.date, i)])} />}
                <ChevronRight size={18} aria-hidden />
              </button>
            </div>
          ) })),
          ...singles.filter((x) => x.date === date).map((x) => ({ t: x.time, c: courtName(x.courtId), k: x.id, el: (
            <div key={x.id} className={`agenda-item card single ${!x.payment && slotDate(x.date, x.time) <= new Date() ? 'due' : ''}`}>
              <span className="time">{x.time}</span>
              <div className="pname"><strong>{x.name}</strong><small>{courtName(x.courtId)} · turno suelto<span className="ag-sep"> · </span>{/* PR9-05 el monto en su propio renglón en el celular */}<span className="ag-cash">{x.payment ? money(x.price) : slotDate(x.date, x.time) <= new Date() ? <span className="due-text">Debe {money(x.price)}</span> : `a cobrar ${money(x.price)}`}</span></small></div>
              {mob ? (
                <button className="mj3-op-open" onClick={() => setOpen({ s: x })} aria-label={`Ver el turno suelto de ${x.name}: cobrar, recordar o cancelar`}>
                  {x.payment ? <span className="paid-chip">{x.payment.method === 'efectivo' ? <Banknote size={15} /> : <CreditCard size={15} />} Pagó</span> : <span className="pm-tag">A cobrar</span>}
                  <ChevronRight size={18} aria-hidden />
                </button>
              ) : x.payment ? <span className="paid-chip">{x.payment.method === 'efectivo' ? <Banknote size={15} /> : <CreditCard size={15} />} Pagó</span> : (
                <div className="row-actions">
                  {x.phone && <a className="icon-btn" href={waLink(x.phone, singleReminder(x))} target="_blank" rel="noopener noreferrer" aria-label={`Recordarle el turno a ${x.name} por WhatsApp`}><MessageCircle size={18} /></a>}
                  <ConfirmButton label={`Cancelar el turno de ${x.name}`} yes="¿Cancelar? Sí" onConfirm={() => actions.cancelSingle(x.id)}><X size={18} /></ConfirmButton>
                  <button className="btn btn-sm btn-primary" onClick={() => { if (document.body.classList.contains('tap-shield')) return; actions.paySingle(x.id, 'efectivo'); shieldTaps() }}>Cobrar</button>
                </div>
              )}
            </div>
          ) })),
          ...CLASSES.filter((k) => k.weekday === fromIso(date).getDay() && !blockAt(blocks, k.courtId, date, k.time)).map((k) => {
            const people = store.signups[classKey(k.id, date)] ?? []
            const owe = people.filter((p) => !p.payment).length
            const late = owe > 0 && slotDate(date, k.time) <= new Date()
            const wait = waitlistFor(classKey(k.id, date)).length
            return { t: k.time, c: courtName(k.courtId), k: `k${k.id}`, el: (
              <div key={`k${k.id}`} className={`agenda-item card class-row ${late ? 'due' : ''}`}>
                <span className="time">{k.time}</span>
                <div className="pname"><strong>Clase de {k.level.toLowerCase()}</strong><small>{courtName(k.courtId)} · profe {k.coach} · {people.length}/{k.capacity} anotados{owe ? <> · <span className={late ? 'due-text' : ''}>{owe} sin pagar</span></> : ''}{wait ? ` · ${wait} en espera` : ''}</small></div>
                <button className="mj3-op-open" onClick={() => setOpen({ k, date })} aria-label={`Ver la clase de ${k.level.toLowerCase()}: anotados y lista de espera`}>
                  <PayDots paid={Array.from({ length: k.capacity }, (_, i) => !!people[i]?.payment)} />
                  <ChevronRight size={18} aria-hidden />
                </button>
              </div>
            ) }
          }),
          ...blocks.filter((x) => x.date === date).map((x) => ({ t: x.times[0], c: COURTS.find((c) => c.id === x.courtIds[0])?.name ?? '', k: x.id, el: (
            <div key={x.id} className="agenda-item card blocked">
              <span className="time"><Lock size={16} /></span>
              <div className="pname"><strong>{x.reason}</strong><small>{blockText(x).split(' · ')[0].replace(`, ${fmtDay(x.date)}`, '')}</small></div>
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
            <strong>{fmtDay(date)}</strong><span>{items.length} {items.length === 1 ? 'turno' : 'turnos'}</span><ChevronRight size={18} aria-hidden />
          </button>
        )
        return (
          <div key={wd} className="agenda-day">
            <h3>{fmtDay(date)} <span className="muted">· {items.length} {items.length === 1 ? 'turno' : 'turnos'}</span></h3>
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
    </section>
  )
}

/* ───────────── MJ3-operacion · Fichas desde la Agenda ───────────── */
const first = (name: string) => name.split(' ')[0]
const payLink = (code: string) => `${location.origin}${location.pathname}#pay-${code}`
const fmtCode = (code: string) => `${code.slice(0, 3)}-${code.slice(3)}`
const singleReminder = (x: Single) =>
  `Hola ${first(x.name)}! Te esperamos el ${fmtDay(x.date)} a las ${x.time} en la ${courtName(x.courtId)} de Nexo 46.${x.payment ? '' : ` El turno es de ${money(x.price)} y se paga en el club.`}`
const WaBtn = ({ phone, text, label, children }: { phone: string; text: string; label: string; children?: ReactNode }) =>
  phone ? <a className={children ? 'btn btn-sm btn-ghost-dark mj3-op-wa' : 'icon-btn mj3-op-wa'} href={waLink(phone, text)} target="_blank" rel="noopener noreferrer" aria-label={label}><MessageCircle size={18} />{children}</a> : null

/** PM2-1 Ficha de un turno suelto (celular): lo mismo que la fila de la compu (cobrar, recordar, cancelar), con lugar para el pulgar. */
function SingleInfoSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { singles } = useStore()
  const x = singles.find((y) => y.id === id)
  const last = useRef(x)
  if (x) last.current = x
  const s = last.current
  if (!s) return null
  const late = !s.payment && slotDate(s.date, s.time) <= new Date()
  return (
    <Sheet open={!!x} onClose={onClose} title={s.name} footer={!x ? undefined : s.payment ? <p className="mj3-op-ok" role="status"><Check size={18} /> Pagó {money(s.payment.amount ?? s.price)} · {s.payment.method === 'efectivo' ? 'efectivo' : 'Mercado Pago'}.</p> : (
      <div className="mj3-op-foot">
        <WaBtn phone={s.phone} text={singleReminder(s)} label={`Recordarle el turno a ${s.name} por WhatsApp`}>Recordar</WaBtn>
        <button className="btn btn-primary btn-lg" onClick={() => { if (document.body.classList.contains('tap-shield')) return; actions.paySingle(s.id, 'efectivo'); shieldTaps() }}><Banknote size={20} /> Cobrar {money(s.price)}</button>
      </div>
    )}>
      <p className="mj3-op-sub">{courtName(s.courtId)} · {fmtDay(s.date)} · {s.time} a {addMinutes(s.time, 90)} · turno suelto</p>
      {late && <p className="due-text">Ya se jugó y no está pago: debe {money(s.price)}.</p>}
      {!s.payment && x && <div className="pm-sheet-cancel"><ConfirmButton className="btn btn-sm btn-ghost-dark" yes="¿Cancelar el turno? Sí" onConfirm={() => { actions.cancelSingle(s.id); onClose() }}><X size={16} /> Cancelar el turno</ConfirmButton></div>}
    </Sheet>
  )
}

/** Ficha de un turno fijo en una fecha: quién juega, qué parte pagó, cobrar en efectivo y recordar por WhatsApp. */
function TurnSheet({ b, date, onClose }: { b: FixedBooking; date: string; onClose: () => void }) {
  const store = useStore()
  const st = turnStatus(store, b, date)
  const time = timeOn(b, date)
  const part = shareOn(store.settings, date)
  const missing = missingParts(store.payments, b, date)
  const owner = titular(b)
  const tap = (f: () => void) => { if (document.body.classList.contains('tap-shield')) return; f(); shieldTaps() }
  const remind = (name: string, n: number) => `Hola ${first(name)}! Te recordamos el turno de ${b.group}: ${fmtDay(date)} a las ${time} en la ${courtName(b.courtId)}. ` +
    `Falta${n === 1 ? '' : 'n'} ${n} ${n === 1 ? 'parte' : 'partes'} (${money(n * part)}). Se paga con el código ${fmtCode(b.code)} o desde este link: ${payLink(b.code)}`
  return (
    <Sheet open onClose={onClose} title={b.group} footer={st === 'released' ? undefined : missing.length > 0 ? (
      <div className="mj3-op-foot">
        <WaBtn phone={owner.phone} text={remind(owner.name, missing.length)} label={`Recordarle a ${owner.name} por WhatsApp`}>Recordar al titular</WaBtn>
        <button className="btn btn-primary btn-lg" onClick={() => tap(() => actions.payParts(b.id, date, missing, 'efectivo', owner.name))}><Banknote size={20} /> Cobrar {missing.length === 4 ? 'el turno' : 'lo que falta'} · {money(missing.length * part)}</button>
      </div>
    ) : <p className="mj3-op-ok" role="status"><Check size={18} /> Turno pago completo.</p>}>
      <p className="mj3-op-sub">{courtName(b.courtId)} · {fmtDay(date)} · {time} a {addMinutes(time, 90)} · titular {owner.name}</p>
      {st === 'released' && <p className="note card">Esta fecha se liberó porque nadie pagó a tiempo. La cancha quedó libre para un turno suelto.</p>}
      {st === 'late' && <p className="due-text">Venció el plazo: lo que falta lo debe el titular.</p>}
      <ul className="mj3-op-list" aria-label="Jugadores">
        {[0, 1, 2, 3].map((i) => {
          const pl = playerAt(store, b, date, i)
          const p = store.payments[payKey(b.id, date, i)]
          return (
            <li key={i}>
              <span className="mj3-op-av" aria-hidden>{pl ? initials(pl.name) : '?'}</span>
              <div className="pname"><strong>{pl?.name ?? 'Lugar libre'}</strong><small>{p ? `Pagó ${money(p.amount ?? part)} · ${p.method === 'efectivo' ? 'efectivo' : 'Mercado Pago'}${p.name && pl && p.name !== pl.name ? ` (lo pagó ${p.name})` : ''}` : `Debe ${money(part)}`}</small></div>
              {p ? <span className="paid-chip">{p.method === 'efectivo' ? <Banknote size={15} /> : <CreditCard size={15} />} Pagó</span> : st !== 'released' && (
                <div className="row-actions">
                  {pl && <WaBtn phone={pl.phone} text={remind(pl.name, 1)} label={`Recordarle a ${pl.name} por WhatsApp`} />}
                  <button className="btn btn-sm btn-ghost-dark" onClick={() => tap(() => actions.pay(b.id, date, i, 'efectivo'))}>Cobrar {money(part)}</button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}

/** Ficha de una clase en una fecha: anotados (cobrar en efectivo) y lista de espera (avisar por WhatsApp). */
function ClassSheet({ k, date, onClose }: { k: ClassSlot; date: string; onClose: () => void }) {
  const store = useStore()
  const key = classKey(k.id, date)
  const people = store.signups[key] ?? []
  const wait = waitlistFor(key)
  const free = Math.max(0, k.capacity - people.length)
  const price = classPriceOn(store.settings, date)
  const what = `la clase de ${k.level.toLowerCase()} del ${fmtDay(date)} a las ${k.time} (profe ${k.coach})`
  return (
    <Sheet open onClose={onClose} title={`Clase de ${k.level.toLowerCase()}`}>
      <p className="mj3-op-sub">{courtName(k.courtId)} · {fmtDay(date)} · {k.time} a {addMinutes(k.time, 60)} · profe {k.coach}</p>
      <h4 className="mj3-op-h">Anotados ({people.length}/{k.capacity})</h4>
      {people.length === 0 ? <p className="empty">Todavía no se anotó nadie.</p> : (
        <ul className="mj3-op-list">
          {people.map((p, i) => (
            <li key={`${p.name}${i}`}>
              <span className="mj3-op-av" aria-hidden>{initials(p.name)}</span>
              <div className="pname"><strong>{p.name}</strong><small>{p.payment ? `Pagó ${money(p.payment.amount ?? price)} · ${p.payment.method === 'efectivo' ? 'efectivo' : 'Mercado Pago'}` : `Debe ${money(price)}`}</small></div>
              {p.payment ? <span className="paid-chip"><Check size={15} /> Pagó</span> : (
                <div className="row-actions">
                  <WaBtn phone={p.phone} text={`Hola ${first(p.name)}! Te esperamos en ${what}. Son ${money(price)}, se pagan en el club.`} label={`Recordarle a ${p.name} por WhatsApp`} />
                  <button className="btn btn-sm btn-ghost-dark" onClick={() => actions.payClass(key, i, 'efectivo')}>Cobrar {money(price)}</button>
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
function PayDots({ paid }: { paid: boolean[] }) {
  const n = paid.filter(Boolean).length
  return (
    <span className={`pay-dots ${n === 4 ? 'full' : ''}`} aria-label={`${n} de 4 pagaron`}>
      <span aria-hidden>{paid.map((p, i) => <i key={i} className={p ? 'on' : 'due'} />)}</span>
      <b>{n}/4</b>
    </span>
  )
}

function SingleSheet({ onClose }: { onClose: () => void }) {
  const store = useStore()
  const now = new Date()
  // MJ3-operacion · arranca en el próximo horario libre (cualquier cancha) para cargarlo en pocos toques
  const nextFree = (d: string) => { for (const t of TIMES) for (const c of COURTS) if (slotDate(d, t) > now && !slotAt(store, c.id, d, t)) return { c: c.id, t }; return null }
  // R2-VISUAL-14 · Abre en el primer día con horarios libres (hoy, si queda alguno)
  const [first] = useState(() => { for (let i = 0; i < 21; i++) { const d = iso(addDays(new Date(), i)); if (nextFree(d)) return d } return todayIso() })
  const [start] = useState(() => nextFree(first))
  const [court, setCourt] = useState(start?.c ?? COURTS[0].id)
  const [date, setDate] = useState(first)
  const free = TIMES.filter((t) => !slotAt(store, court, date, t) && slotDate(date, t) > now)
  const [time, setTime] = useState(start?.t ?? '')
  const [done, setDone] = useState<Single | null>(null)
  const sug = nextFree(date)
  const busy = (t: string) => { const x = slotAt(store, court, date, t); return !x ? '' : x.kind === 'fixed' ? `fijo ${x.booking.group}` : x.kind === 'single' ? `suelto ${x.single.name}` : x.kind === 'class' ? 'clase' : `bloqueado (${x.block.reason})` }
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  // R3-QA-5 · El precio vigente en ESA fecha (si la dueña no lo tocó a mano)
  const [ownPrice, setOwnPrice] = useState<number | '' | null>(null)
  const price = ownPrice ?? priceOn(store.settings, date)
  const setPrice = (v: number | '') => setOwnPrice(v)
  const shownAt = useRef(0)
  const [paid, setPaid] = useState<'no' | Payment['method']>('no')
  const [tried, setTried] = useState(false)
  const t = free.includes(time) ? time : free[0] ?? ''

  const save = () => {
    setTried(true)
    if (!t || !name.trim() || price === '' || !(price > 0)) { focusFirstError(); return }
    const payment = paid === 'no' ? undefined : { paidAt: new Date().toISOString(), method: paid, amount: price, name: name.trim() }
    // Último control antes de guardar: si en el medio se ocupó (fijo, bloqueo, otro suelto), no se pisa
    if (slotAt(store, court, date, t)) { setTime(''); focusFirstError(); return }
    const x = { courtId: court, date, time: t, name: name.trim(), phone: phone.trim(), price, payment }
    actions.addSingle(x)
    // ADMIN-3 · siempre confirma lo guardado (con o sin WhatsApp)
    shownAt.current = Date.now()
    setDone({ ...x, id: '', createdAt: '' })
  }
  // R3-QA-6 · El segundo toque de un doble toque en Guardar no cierra la confirmación antes de verla
  const early = () => Date.now() - shownAt.current < 450
  const closeDone = () => { if (!early()) onClose() }

  if (done) return (
    <Sheet open onClose={closeDone} title="Turno guardado" footer={
      <div className="mj3-op-foot">
        <button className={`btn btn-lg ${done.phone ? 'btn-ghost-dark' : 'btn-primary btn-block'}`} onClick={closeDone} autoFocus={!done.phone}>Listo</button>
        {done.phone && <a className="btn btn-primary btn-lg" href={waLink(done.phone, singleReminder(done))} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (early()) { e.preventDefault(); return } setTimeout(onClose, 300) }}><MessageCircle size={20} /> Confirmar por WhatsApp</a>}
      </div>
    }>
      <p className="mj3-op-ok" role="status"><Check size={18} /> {done.name}: {courtName(done.courtId)}, {fmtDay(done.date)} a las {done.time}.</p>
      <p className="hint">{done.phone ? 'Si querés, mandale la confirmación por WhatsApp. El mensaje ya está escrito.' : done.payment ? `Cobrado: ${money(done.price)}.` : `A cobrar: ${money(done.price)}. Lo cobrás desde la Agenda.`}</p>
    </Sheet>
  )

  return (
    <Sheet open onClose={onClose} title="Turno suelto" footer={
      <button className="btn btn-primary btn-lg btn-block" onClick={save}><CalendarPlus size={20} /> Guardar turno</button>
    }>
      {sug && (sug.c !== court || sug.t !== t) && (
        <button className="mj3-op-sug" onClick={() => { setCourt(sug.c); setTime(sug.t) }}>Próximo libre: <strong>{courtName(sug.c)} · {sug.t}</strong> <span>Usar</span></button>
      )}
      <div className="seg-plain" role="group" aria-label="Cancha">
        {COURTS.map((c) => <button key={c.id} className="chip" aria-pressed={court === c.id} onClick={() => setCourt(c.id)}>{c.name}</button>)}
      </div>
      <div className="filter-row">
        <label className="field">
          <span>Fecha</span>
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
      {tried && !t && <em className="field-err" role="alert">{free.length ? 'Ese horario se ocupó. Elegí otro libre.' : 'Esta cancha no tiene horarios libres ese día. Probá otra cancha u otra fecha.'}</em>}
      <label className="field">
        <span>Nombre</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="Quién reserva" aria-invalid={(tried && !name.trim()) || undefined} aria-describedby={tried && !name.trim() ? 'err-sname' : undefined} autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" />
        {tried && !name.trim() && <em className="field-err" id="err-sname" role="alert">Escribí quién reserva.</em>}
      </label>
      <div className="filter-row">
        <label className="field">
          <span>WhatsApp <span className="muted">(opcional, para confirmarle)</span></span>
          <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} autoComplete="off" enterKeyHint="done" />
        </label>
        <label className="field">
          <span>Precio</span>
          <MoneyInput value={price} onChange={setPrice} aria-invalid={(tried && !(Number(price) > 0)) || undefined} enterKeyHint="done" />
        </label>
      </div>
      <fieldset className="policy">
        <legend>Pago</legend>
        {([['no', 'A cobrar'], ['efectivo', 'Ya pagó en efectivo'], ['mercadopago', 'Ya pagó por Mercado Pago']] as const).map(([k, label]) => (
          <label key={k} className={`policy-opt ${paid === k ? 'on' : ''}`}>
            <input type="radio" name="single-pay" checked={paid === k} onChange={() => setPaid(k)} />
            <div><strong>{label}</strong></div>
          </label>
        ))}
      </fieldset>
    </Sheet>
  )
}

const REASONS = ['Torneo', 'Mantenimiento', 'Clase', 'Evento']
function BlockSheet({ onClose }: { onClose: () => void }) {
  const store = useStore()
  const [courts, setCourts] = useState<string[]>([]) // arranca sin canchas: bloquear es a propósito
  const [sure, setSure] = useState(false)
  const [date, setDate] = useState(todayIso())
  const [from, setFrom] = useState(TIMES[0])
  const [to, setTo] = useState(TIMES.at(-1)!)
  const [reason, setReason] = useState(REASONS[0])
  const [other, setOther] = useState('')
  const [tried, setTried] = useState(false)
  const times = TIMES.filter((t) => t >= from && t <= to)
  const conflicts = courts.flatMap((c) => times.map((t) => slotAt(store, c, date, t)).filter(Boolean))
  const fixed = [...new Set(conflicts.flatMap((x) => (x!.kind === 'fixed' ? [x!.booking.group] : [])))]
  const single = conflicts.flatMap((x) => (x!.kind === 'single' ? [x!.single] : []))
  // Pagos ya hechos de esa fecha: quedan a favor y hay que devolverlos o pasarlos a otra fecha
  const paidFixed = [...new Map(conflicts.flatMap((x) => (x!.kind === 'fixed' ? [x!.booking] : [])).map((b) => [b.id, b])).values()]
    .reduce((n, b) => n + b.players.filter((_, i) => store.payments[payKey(b.id, date, i)]).length, 0)
  const why = reason === 'Otro' ? other.trim() : reason
  // MJ3-operacion · a quién afecta (con su WhatsApp) para avisarle en el momento
  type Hit = { key: string; name: string; phone: string; what: string }
  const hits: Hit[] = [...new Map(courts.flatMap((c) => times.flatMap((t): Hit[] => {
    const x = slotDate(date, t) > new Date() ? slotAt(store, c, date, t) : null // lo ya jugado no se avisa
    if (x?.kind === 'fixed') return [{ key: `f${x.booking.id}`, name: titular(x.booking).name, phone: titular(x.booking).phone, what: `${x.booking.group} · ${courtName(c)} ${t}` }]
    if (x?.kind === 'single') return [{ key: x.single.id, name: x.single.name, phone: x.single.phone, what: `turno suelto · ${courtName(c)} ${t}` }]
    if (x?.kind === 'class') return (store.signups[classKey(x.klass.id, date)] ?? []).map((p, i) => ({ key: `k${x.klass.id}${i}`, name: p.name, phone: p.phone, what: `clase ${x.klass.level.toLowerCase()} · ${t}` }))
    return []
  })).map((h) => [h.key, h])).values()]
  const [done, setDone] = useState<Hit[] | null>(null)
  const notice = (h: Hit) => `Hola ${first(h.name)}! Te avisamos de Nexo 46: el ${fmtDay(date)} (${h.what.split(' · ').pop()}) la cancha no va a estar disponible por ${why.toLowerCase()}. Esa fecha queda suspendida y no se cobra. Cualquier duda, respondé este mensaje.`
  const toggle = (id: string) => { setSure(false); setCourts((cs) => (cs.includes(id) ? cs.filter((x) => x !== id) : [...cs, id])) }

  const save = () => {
    setTried(true)
    if (!courts.length || !times.length || !why) { focusFirstError(); return }
    // Si afecta turnos, el primer toque muestra el aviso y pide confirmar
    if ((fixed.length || single.length) && !sure) { setSure(true); requestAnimationFrame(() => document.querySelector('.sheet .warn-note')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); return }
    actions.addBlock({ courtIds: COURTS.map((c) => c.id).filter((id) => courts.includes(id)), date, times, reason: why })
    if (hits.length) setDone(hits); else onClose()
  }

  if (done) return (
    <Sheet open onClose={onClose} title="Cancha bloqueada" footer={<button className="btn btn-primary btn-lg btn-block" onClick={onClose}>Listo</button>}>
      <p className="mj3-op-ok" role="status"><Check size={18} /> Bloqueo guardado: {why}, {fmtDay(date)}.</p>
      <h4 className="mj3-op-h">Avisales ({done.length})</h4>
      <ul className="mj3-op-list">
        {done.map((h) => (
          <li key={h.key}>
            <span className="mj3-op-av" aria-hidden>{initials(h.name)}</span>
            <div className="pname"><strong>{h.name}</strong><small>{h.what}{h.phone ? '' : ' · sin WhatsApp cargado'}</small></div>
            <WaBtn phone={h.phone} text={notice(h)} label={`Avisarle a ${h.name} por WhatsApp`}>Avisar</WaBtn>
          </li>
        ))}
      </ul>
    </Sheet>
  )

  return (
    <Sheet open onClose={onClose} title="Bloquear cancha" footer={
      <button className={`btn btn-lg btn-block ${sure ? 'btn-due' : 'btn-primary'}`} onClick={save}><Lock size={20} /> {sure ? `Bloquear igual (${fixed.length + single.length} ${fixed.length + single.length === 1 ? 'turno afectado' : 'turnos afectados'})` : 'Bloquear'}</button>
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
        <input type="date" value={date} min={todayIso()} onChange={(e) => e.target.value && e.target.value >= todayIso() && setDate(e.target.value)} />
      </label>
      <div className="filter-row">
        <label className="field">
          <span>Desde</span>
          <select value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value) }}>
            {TIMES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Hasta (último turno)</span>
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            {TIMES.filter((t) => t >= from).map((t) => <option key={t} value={t}>{t} a {addMinutes(t, 90)}</option>)}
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
      {(fixed.length > 0 || single.length > 0) && (
        <div className="note card warn-note" role="status">
          <div>
            {fixed.length > 0 && <p><strong>Turnos fijos suspendidos esa fecha:</strong> {fixed.join(', ')}. No se les cobra.</p>}
            {paidFixed > 0 && <p><strong>{paidFixed} {paidFixed === 1 ? 'jugador ya pagó' : 'jugadores ya pagaron'} esa fecha.</strong> El pago queda registrado: devolvelo o pasalo a otra fecha.</p>}
            {single.length > 0 && <p><strong>Turnos sueltos en ese horario:</strong> {single.map((x) => `${x.name} (${x.time})`).join(', ')}. Avisales o cancelalos.</p>}
            {hits.length > 0 && <p className="hint">Al bloquear te mostramos a quiénes avisar por WhatsApp ({hits.length}).</p>}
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
        Últimas 4 semanas, turnos fijos y sueltos. Los horarios más flojos son <strong>{data.weak.map((x) => `${WEEKDAYS[x.wd]} ${x.t}`).join(', ')}</strong>: ideales para una promo o para clases.
      </p>
    </section>
  )
}

/* ───────────── Caja del día ───────────── */
export function CashDay() {
  const { bookings, payments, singles, closes, settings, signups } = useStore()
  const [date, setDate] = useState(todayIso())
  const [counted, setCounted] = useState<number | ''>('')
  const [reopenDay, setReopenDay] = useState('')
  const mob = useMob()
  const [allDay, setAllDay] = useState('') // PM2-2 en el celular, los últimos 5 cobros y "Ver todos"
  const items = useMemo(() => {
    const byId = new Map(bookings.map((b) => [b.id, b]))
    const out: { id: string; at: Date; name: string; what: string; method: Payment['method']; amount: number }[] = []
    for (const g of paymentGroups(payments, settings)) {
      const at = new Date(g.p.paidAt)
      if (iso(at) !== date) continue
      const b = byId.get(g.bookingId)
      out.push({ id: g.id, at, name: g.p.name || 'Jugador', what: b ? `${b.group} · ${g.month ? `cuota de ${monthName(g.month)}` : fmtDay(g.dates[0])}` : 'Turno fijo', method: g.p.method, amount: g.amount })
    }
    for (const x of singles) {
      if (!x.payment || iso(new Date(x.payment.paidAt)) !== date) continue
      out.push({ id: x.id, at: new Date(x.payment.paidAt), name: x.name, what: `Turno suelto · ${courtName(x.courtId)} ${fmtDay(x.date)} ${x.time}`, method: x.payment.method, amount: x.payment.amount ?? x.price })
    }
    for (const [key, list] of Object.entries(signups)) {
      const [classId, day] = key.split('|'); const k = CLASSES.find((c) => c.id === classId)
      list.forEach((p, i) => {
        if (!p.payment || iso(new Date(p.payment.paidAt)) !== date) return
        out.push({ id: `${key}|${i}`, at: new Date(p.payment.paidAt), name: p.name, what: `Clase${k ? ` de ${k.level.toLowerCase()}` : ''} · ${fmtDay(day)} ${k?.time ?? ''}`, method: p.payment.method, amount: p.payment.amount ?? classPrice(settings) })
      })
    }
    return out.sort((a, b) => +b.at - +a.at)
  }, [bookings, payments, singles, signups, date, settings])
  const cash = items.reduce((n, x) => n + (x.method === 'efectivo' ? x.amount : 0), 0)
  const mp = items.reduce((n, x) => n + (x.method === 'mercadopago' ? x.amount : 0), 0)
  const closed = closes.find((c) => c.date === date)
  const n = Number(counted)
  const diff = counted === '' ? null : n - cash
  const isToday = date === todayIso()
  const move = (k: number) => { const d = iso(addDays(fromIso(date), k)); if (d <= todayIso()) { setDate(d); setCounted('') } }
  const hhmm = (d: Date) => d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
  // MJ3-operacion · resumen del día para copiar (WhatsApp al dueño) o bajar como planilla
  const [copied, setCopied] = useState('')
  const summary = () => [
    `Caja Nexo 46 · ${fmtDay(date)}`,
    `Efectivo: ${money(cash)}`, `Mercado Pago: ${money(mp)}`, `Total: ${money(cash + mp)} (${items.length} cobros)`,
    ...(closed ? [`Cierre ${hhmm(new Date(closed.closedAt))}: contado ${money(closed.counted)}${closed.counted === closed.expected ? ', sin diferencia' : `, ${closed.counted > closed.expected ? 'sobran' : 'faltan'} ${money(Math.abs(closed.counted - closed.expected))}`}`] : ['Caja sin cerrar']),
    '', ...[...items].reverse().map((x) => `${hhmm(x.at)} ${x.method === 'efectivo' ? 'EF' : 'MP'} ${money(x.amount)} · ${x.name} · ${x.what}`),
  ].join('\n')
  const copy = async () => {
    try { await navigator.clipboard.writeText(summary()); setCopied(date) } catch { setCopied('') }
  }
  const download = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
    const rows = [['Hora', 'Medio', 'Monto', 'Quién', 'Concepto'], ...[...items].reverse().map((x) => [hhmm(x.at), x.method === 'efectivo' ? 'Efectivo' : 'Mercado Pago', x.amount, x.name, x.what]),
      [], ['', 'Efectivo', cash], ['', 'Mercado Pago', mp], ['', 'Total', cash + mp]]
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
        <div className="card cash-main"><small>Efectivo en caja</small><strong>{money(cash)}</strong></div>
        <div className="card"><small>Mercado Pago</small><strong>{money(mp)}</strong></div>
        <div className="card"><small>Total del día</small><strong>{money(cash + mp)}</strong></div>
      </div>

      <div className="card cash-close">
        {closed && reopenDay !== date ? (
          <>
          <p className="cash-closed">
            <Lock size={18} /> Caja cerrada a las {hhmm(new Date(closed.closedAt))}: contaste {money(closed.counted)}
            {closed.counted === closed.expected ? ', sin diferencia.' : <> (<span className={closed.counted > closed.expected ? '' : 'due-text'}>{closed.counted > closed.expected ? 'sobran' : 'faltan'} {money(Math.abs(closed.counted - closed.expected))}</span>).</>}
          </p>
          {cash === closed.expected && <button className="btn btn-sm btn-ghost-dark cash-fix" onClick={() => { setReopenDay(date); setCounted(closed.counted) }}>Corregir el conteo</button>}
          {cash !== closed.expected && (
            <p className="cash-diff bad" role="status">Después del cierre entraron cobros en efectivo: ahora hay {money(cash)} registrados.
              <button className="btn btn-sm btn-ghost-dark" onClick={() => { setReopenDay(date); setCounted('') }}>Volver a cerrar</button></p>
          )}
          </>
        ) : (
          <>
            <label className="field">
              <span>Efectivo contado en la caja</span>
              <MoneyInput value={counted} onChange={setCounted} placeholder={`Ej: ${cash.toLocaleString('es-AR')}`} enterKeyHint="done" />
            </label>
            {diff !== null && <p className={`cash-diff ${diff === 0 ? 'ok' : 'bad'}`} aria-live="polite">{diff === 0 ? 'Coincide con lo registrado.' : `${diff > 0 ? 'Sobran' : 'Faltan'} ${money(Math.abs(diff))}.`}</p>}
            <button className="btn btn-primary btn-block" disabled={counted === '' || !(n >= 0)} onClick={() => { actions.closeCash(date, cash, n); setReopenDay('') }}><Lock size={18} /> Cerrar caja</button>
          </>
        )}
      </div>

      <div className="mj3-op-export">
        <button className="btn btn-sm btn-ghost-dark" onClick={copy}>{copied === date ? <Check size={16} /> : <Copy size={16} />} {copied === date ? 'Resumen copiado' : 'Copiar resumen'}</button>
        <button className="btn btn-sm btn-ghost-dark" onClick={download} disabled={!items.length}><Download size={16} /> Bajar planilla</button>
        <span className="sr-only" aria-live="polite">{copied === date ? 'Resumen del día copiado' : ''}</span>
      </div>

      <h3 className="cash-h">Cobros del día ({items.length})</h3>
      {items.length === 0 ? <p className="empty">No hubo cobros este día.</p> : (
        <ul className="card cash-list">
          {(mob && allDay !== date ? items.slice(0, 5) : items).map((x) => (
            <li key={x.id} className={`move k-${x.method === 'efectivo' ? 'efectivo' : 'mp'}`}>
              <span className="move-icon" aria-hidden>{x.method === 'efectivo' ? <Banknote size={18} /> : <CreditCard size={18} />}</span>
              <div className="pname"><strong>{x.name}</strong><small>{hhmm(x.at)} · {x.what}</small></div>
              <strong className="move-amount">{money(x.amount)}</strong>
            </li>
          ))}
        </ul>
      )}
      {mob && allDay !== date && items.length > 5 && <button className="btn btn-ghost-dark btn-block pm-more" onClick={() => setAllDay(date)}>Ver todos los cobros ({items.length - 5} más)</button>}
    </section>
  )
}
