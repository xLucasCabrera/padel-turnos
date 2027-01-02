import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Plus, ArrowRightLeft, Check, Lock, MessageCircle, RotateCcw, X } from 'lucide-react'
import {
  futurePaid, scheduleText, canReschedule, FALTAS, reglaFaltas, losDias, absencesWith, canMarkAbsent, markAbsent, classEnd,
  titular, turnStatus, timeOn, COURTS, TIMES, WEEKDAYS, WEEK_ORDER, actions, addDays, addMinutes, blockText, fmtDay, fromIso, iso, money, payKey, slotAt,
  slotDate, useStore, classKey, blockAt, classPriceOn, waitlistFor, oweOn, missingParts, blockHits, cuantosPasan, courtOn, creditsOf, owedOf, slotLive, 
  type Block, type BlockHit, type FixedBooking, type Owed, type ClassSlot, type Single,
} from '../store'
import { Sheet, initials, shieldTaps, waLink } from '../ui'
import { CobrarDos } from '../undo'
import { DevolverHoja } from '../panel/Cobrar'
import { joinUrl } from './Pay'
import { CambiarFecha } from './CambiarFecha'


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
      <CobrarDos className="btn btn-primary btn-lg" who={s.name} amount={s.price} run={(m) => actions.paySingle(s.id, m)}>Cobrar {money(s.price)}</CobrarDos>
    </div>
  )
  return (
    <Sheet open={!!x} onClose={onClose} title={to ? 'Cambiar el turno' : s.name} footer={foot}>
      <p className="mj3-op-sub">{to ? `${s.name} · ahora: ` : ''}{courtName(s.courtId)} · {fmtDay(s.date)} · {s.time} a {addMinutes(s.time, 90)}{to ? '' : ` · turno único${s.code ? ` · código${'\u00a0'}${fmtCode(s.code).replace('-', '\u2011')}` : ''}`}</p>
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
        {off && <p className="note card">Suspendido: la cancha está cerrada por {off.reason.toLowerCase()}. No se cobra.{paid ? ' Pasalo a otra cancha o a otro día.' : ''}</p>}
        {late && <p className="due-text">{slotLive(s.date, s.time) ? 'Está jugando ahora y no pagó' : 'Ya se jugó y no está pago'}: debe {money(s.price)}.</p>}
        {resuelto && <p className="note card">{resuelto.how === 'devuelto' ? `Ya se le devolvieron ${money(resuelto.amount)}` : `${money(resuelto.amount)} quedaron a su favor`}: este turno no se puede cambiar.</p>}
        {x && !resuelto && !(started && s.payment && !off) && <div className="pm-sheet-cancel r22-acts">
          <button className="btn btn-sm btn-ghost-dark" onClick={() => setTo({ courtId: s.courtId, date: s.date < todayIso() ? todayIso() : s.date, time: s.time })}><ArrowRightLeft size={16} /> Cambiar día, hora o cancha</button>
          <ConfirmButton className="btn btn-sm btn-ghost-dark" yes={paid && !off ? `¿Cancelar? Pierde los ${money(paid)}, no se devuelven. Sí` : '¿Cancelar el turno? Sí'} onConfirm={() => { actions.cancelSingle(s.id); onClose() }}><X size={16} /> Cancelar el turno</ConfirmButton>
        </div>}
      </>}
    </Sheet>
  )
}

/** R22 · A quiénes avisar de una cancha cerrada. Se abre al cerrarla y se puede volver a abrir desde el día. */
export function BlockHitsSheet({ bl: bl0, onClose, fresh = false }: { bl: Block; onClose: () => void; fresh?: boolean }) {
  const store = useStore()
  const bl = store.blocks.find((x) => x.id === bl0.id) ?? bl0, pasados = bl.pasados ?? [], entran = cuantosPasan(store, bl), turnos = blockHits(store, bl).filter((h) => !h.key.startsWith('k')).length
  const hits = useMemo(() => blockHits(store, bl), [store.bookings, store.singles, store.signups, store.payments, bl]) // eslint-disable-line react-hooks/exhaustive-deps
  const key = (h: BlockHit & { a?: string }) => `${bl.id}|${h.key}${h.a ? `|${h.a}` : ''}`
  const [otra, setOtra] = useState<BlockHit | null>(null)
  const fijo = otra?.key.startsWith('f') ? store.bookings.find((b) => otra.key.startsWith(`f${b.id}|`)) : undefined
  const todos: (BlockHit & { a?: string })[] = [...hits, ...pasados], left = todos.filter((h) => !store.told?.[key(h)]).length
  const back = hits.reduce((n, h) => n + h.paid, 0)
  const mueve = (h: BlockHit) => { if (!h.paid) return false; if (h.key.startsWith('f')) { const b = store.bookings.find((y) => h.key.startsWith(`f${y.id}|`)); return !!b && canReschedule(store, b, bl.date) } return store.singles.some((y) => y.id === h.key) && !store.resolved?.[`b|${h.key}`] }
  if (otra) return fijo ? <TurnSheet b={fijo} date={bl.date} onClose={() => setOtra(null)} /> : <SingleInfoSheet id={otra.key} cambiar onClose={() => setOtra(null)} />
  const notice = (h: BlockHit & { a?: string }) => h.a ? `Hola ${first(h.name)}! Te avisamos de Nexo 46: tu turno del ${fmtDay(bl.date).toLowerCase()} a las ${h.what.slice(-5)} pasa a la ${h.a}. El horario es el mismo${h.paid ? ' y ya está pago' : ''}. ¡Te esperamos!` : `Hola ${first(h.name)}! Te avisamos de Nexo 46: el ${fmtDay(bl.date)} (${h.what}) la cancha no va a estar disponible por ${bl.reason.toLowerCase()}. Esa fecha queda suspendida y no se cobra.${h.paid && !h.key.startsWith('k') ? ` Ya pagaste ${money(h.paid)}: decinos qué día y horario te queda bien y lo pasamos.` : h.paid ? ` Ya pagaste ${money(h.paid)}: decinos si preferís pasarlo a otro día, la devolución o dejarlo a favor.` : ''} Cualquier duda, respondé este mensaje.`
  return (
    <Sheet open onClose={onClose} title={fresh ? 'Cancha cerrada' : 'A quién avisar'} footer={<button className="btn btn-primary btn-lg btn-block" onClick={onClose}>Listo</button>}>
      {fresh ? <p className="mj3-op-ok" role="status"><Check size={18} /> Guardado: {blockText(bl)}.</p> : <p className="mj3-op-sub">{blockText(bl)}</p>}
      {entran > 0 && <div className="note card warn-note"><div><p><strong>{entran === 1 ? turnos === 1 ? 'Hay otra cancha libre a la misma hora.' : `Para 1 de ${turnos} turnos hay otra cancha libre a la misma hora.` : `Para ${entran} de ${turnos} turnos hay otra cancha libre a la misma hora.`}</strong> Así nadie pierde su horario ni lo que pagó.</p>
        <button className="btn btn-primary btn-block" onClick={() => actions.otraCancha(bl.id)}><ArrowRightLeft size={18} /> {entran === 1 ? 'Pasar 1 a otra cancha' : `Pasar ${entran} a otra cancha`}</button></div></div>}
      {todos.length === 0 ? <p className="empty">No hay nadie anotado en ese horario.</p> : <>
        <h4 className="mj3-op-h">{left ? `Faltan avisar (${left} de ${todos.length})` : 'Ya avisaste a todos'}</h4>
        <ul className="mj3-op-list es-cierre">
          {todos.map((h) => {
            const done = !!store.told?.[key(h)]
            return (
              <li key={h.key + (h.a ?? '')}>
                <span className="mj3-op-av" aria-hidden>{done ? <Check size={16} /> : initials(h.name)}</span>
                <div className="pname"><strong>{h.name}</strong><small>{h.a && <b>Pasó a la {h.a}. </b>}{h.what}{h.paid ? ` · pagó ${money(h.paid)}` : ''}{h.phone ? '' : ' · sin WhatsApp cargado'}</small></div>
                {!h.a && mueve(h) && <button className="btn btn-sm btn-ghost-dark" onClick={() => setOtra(h)} aria-label={`Pasar a ${h.name} a otro día`}><ArrowRightLeft size={16} /> Otro día</button>}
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
  const [abre, setAbre] = useState<Owed | null>(null)
  if (!owed.length && !credits.length && !abre) return null
  const msg = (n: string, a: number, w: string) => `Hola ${first(n)}! Te escribimos de Nexo 46. Tenés ${money(a)} pagados de una fecha que no se juega (${w}). ${w.startsWith('Clase') ? '¿Preferís que te lo devolvamos o dejarlo a favor para otro turno?' : 'Decinos qué día y horario te queda bien y lo pasamos.'}`
  return (
    <section className="r22-owed" aria-labelledby="r22-owed-h">
      {owed.length > 0 && <>
        <h3 id="r22-owed-h">Devolver o reprogramar <span>{money(owed.reduce((n, o) => n + o.amount, 0))}</span></h3>
        <p className="hint">Pagaron algo que no se va a jugar y todavía no tiene otra cancha ni otro día.</p>
        <ul className="tz-items">
          {owed.map((o) => (
            <li key={o.id} className="tz-item">
              <span className="tz-dot" aria-hidden />
              <div className="tz-txt"><strong>{o.name} · {money(o.amount)}</strong><small>{o.what} · {o.why} · pagó {o.method === 'efectivo' ? 'en efectivo' : 'por Mercado Pago'}</small></div>
              <div className="tz-acts">
                {o.phone && <a className="icon-btn wa" href={waLink(o.phone, msg(o.name, o.amount, o.what))} target="_blank" rel="noopener noreferrer" aria-label={`Escribirle a ${o.name}`}><MessageCircle size={18} /></a>}
                <button className="btn btn-sm btn-primary" onClick={() => setAbre(o)} aria-label={`Resolver ${money(o.amount)} de ${o.name}`}>Resolver</button>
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
      {abre && <DevolverHoja o={abre} onClose={() => setAbre(null)} />}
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
        <CobrarDos className="btn btn-primary btn-lg" who={owner.name} amount={owe} run={(m) => actions.payTurn(b.id, date, m, owner.name)}>Cobrar {missing.length === 4 ? 'el turno' : 'lo que falta'}, {money(owe)}</CobrarDos>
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
              <div className="pname"><strong>{p.name}</strong><small>{p.payment ? `Pagó ${money(p.payment.amount ?? price)} · ${p.payment.method === 'efectivo' ? 'efectivo' : 'Mercado Pago'}` : off ? 'No se cobra' : `${slotDate(date, k.time) <= new Date() ? 'Debe' : 'Paga al llegar:'} ${money(price)}`}</small></div>
              {p.payment ? <span className="paid-chip"><Check size={15} /> Pagó</span> : !off && (
                <div className="row-actions">
                  <WaBtn phone={p.phone} text={`Hola ${first(p.name)}! Te esperamos en ${what}. Son ${money(price)}, se pagan en el club.`} label={`Recordarle a ${p.name} por WhatsApp`} />
                  <CobrarDos className="btn btn-sm btn-primary" who={p.name} amount={price} run={(m) => actions.payClass(key, i, m)}>Cobrar {money(price)}</CobrarDos>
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
            {paid.length > 0 && <p><strong>{paid.length} {paid.length === 1 ? 'persona ya pagó' : 'personas ya pagaron'}: {money(paid.reduce((t, h) => t + h.paid, 0))}.</strong> Al cerrar los podés pasar a otra cancha a la misma hora o, si no queda, a otro día.</p>}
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
