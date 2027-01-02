import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Pasos } from '../nexo/Pasos'
import { ChevronRight, MessageCircle } from 'lucide-react'
import { COURTS, TIMES, WEEKDAYS, WEEKDAYS_LONG, WEEK_ORDER, actions, addMinutes, firstTurnOf, aNombre, fmtCode, fmtDay, fmtWhen, priceOn, money, normPhone, packGroup, slotDate, freeLane, planFixed, reglaFaltas, AVISO_H, courtNameOn, monthOf, startOfWeek, timeOn, turnDates, turnLimit, turnStatus, stateNow, useStore, type Player } from '../store'
import { CodeTiles, Sheet, buzz, reduced, releaseSheetHistory, useReveal } from '../ui'
import { holidayOf } from '../club'
import { ClubLink } from './Club'
import { Mes } from './elegir'
import { Barra, Cabeza, Canchas, Resumen, Semana, useSinTapar, type Dia, type Hora } from './horario'
import { Once } from './Once'
import { DemoPago, Procesando, quieto, usePago } from '../pago'
import { MeFields, fmtPhone, loadMe, nameIssue, phoneIssue, saveMe } from './Join'

const daysLabelOf = (ds: number[]) => { const t = ds.map((d) => WEEKDAYS_LONG[d]); return t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t.at(-1)}` : t[0] ?? '' }
/** PR5: lo que muestra la confirmación de la reserva (el turno ya está guardado) */

type Booked = { id: string; code: string; group: string; first: string; caption: string; day: string; time: string; court: string; release: boolean; dates: ReturnType<typeof monthOf>; wa: string; start: string; dias: number; price: number; note: string | null; /** el pago que sigue: qué fecha y hasta cuándo */ next: { when: string; limit: string } | null }

/**
 * PR6-02 · Lo que trae el botón de la portada: #book-<día>-<hhmm> (ej. #book-1-2000 = lunes, 20:00). Los links viejos traían la cancha adelante: se ignora.
 * Sin eso Reservar arranca vacío: ningún día tildado y ningún paso con tilde que el cliente no marcó.
 */
const fromLink = () => {
  const m = /^#book-(?:c\d-)?([0-6])-(\d{2})(\d{2})$/.exec(location.hash)
  if (!m) return null
  const t = `${m[2]}:${m[3]}`
  return { day: +m[1], time: TIMES.includes(t) ? t : null }
}

export default function Book({ onBooked }: { onBooked: (id: string, code: string) => void }) {
  const { bookings, settings, singles, pools } = useStore()
  const [link] = useState(fromLink)
  const [court, setCourt] = useState(COURTS[0].id) // solo para el turno único: en el fijo la cancha se sortea en cada fecha
  // Cada día lleva su propio horario: se toca el día, después la hora, y con eso queda sumado al turno.
  // PR6-02 · El horario del link se elige solo si sigue libre (si lo tomaron mientras tanto, queda para elegir)
  // Ocupado: a esa hora no queda ninguna cancha para un turno fijo (entre otros fijos y clases). R1-QA-9 · Un turno único
  // ocupa solo su fecha: no bloquea el turno fijo de todas las semanas (el fijo arranca la semana siguiente, ver soloUntil)
  const live = { bookings, singles, pools }
  const takenAt = (d: number, t: string) => !freeLane(live, d, t)
  const draft = (ds: number[], tm: Record<number, string>, plan: NonNullable<ReturnType<typeof planFixed>>) => { const first = tm[ds[0]]; const { startAt, ...lane } = plan
    return { id: '', code: '', ...lane, weekdays: ds, time: first, times: tm, group: '', players: [], createdAt: startAt ?? new Date().toISOString(), bookedAt: new Date().toISOString() } }
  /** R1-QA-9 · Si la próxima fecha de ese día y horario ya tiene un turno único, desde qué fecha arranca el fijo. */
  const soloUntil = (ds: number[], t: string) => {
    const tm = Object.fromEntries(ds.map((d) => [d, t])), plan = planFixed(live, tm)
    return plan?.startAt ? firstTurnOf(draft(ds, tm, plan), settings)?.date ?? null : null
  }
  const [times, setTimes] = useState<Record<number, string>>(() => (link?.time && !takenAt(link.day, link.time) ? { [link.day]: link.time } : {}))
  // El link se usa una vez: la dirección vuelve a #book (atrás o recargar ya no repite la elección)
  useLayoutEffect(() => { if (link) history.replaceState(history.state, '', '#book') }, [link])
  // Si llega un link así con Reservar ya abierto (la vista no se vuelve a montar), se aplica igual
  useLayoutEffect(() => {
    const on = () => {
      const l = fromLink()
      if (!l) return
      history.replaceState(history.state, '', '#book')
      setOnce(false); setActive(l.day)
      setTimes(l.time && !takenAt(l.day, l.time) ? { [l.day]: l.time } : {})
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  })
  // PR14-04 · Llegada desde la portada con horario ya elegido: en celulares bajos (360x780, 390x700) el horario "Elegido"
  // quedaba tapado por la barra Continuar. Cuando termina de entrar la pantalla, se desliza lo justo para que se vea
  // arriba de la barra. Si la persona ya tocó o bajó la pantalla, no se mueve nada.
  useEffect(() => {
    if (!link?.time) return
    let touched = false
    const stop = () => { touched = true }
    const opts = { passive: true, once: true } as const
    window.addEventListener('touchstart', stop, opts); window.addEventListener('wheel', stop, opts); window.addEventListener('keydown', stop, { once: true })
    const y0 = window.scrollY
    const id = window.setTimeout(() => {
      if (touched || Math.abs(window.scrollY - y0) > 4) return
      const slot = document.querySelector<HTMLElement>('.el-h[aria-pressed="true"]')
      const dock = document.querySelector<HTMLElement>('.el-barra.show')
      if (!slot || !dock || !matchMedia('(max-width: 899px)').matches) return
      const gap = slot.getBoundingClientRect().bottom - dock.getBoundingClientRect().top + 16
      if (gap > 0) window.scrollTo({ top: window.scrollY + gap, behavior: reduced() ? 'auto' : 'smooth' })
    }, reduced() ? 450 : 650)
    return () => { window.clearTimeout(id); window.removeEventListener('touchstart', stop); window.removeEventListener('wheel', stop); window.removeEventListener('keydown', stop) }
  }, [link])
  // NEXO-2 · Pedido de Lucas (29/12): turno fijo de uno o varios días, o un turno único en una fecha
  const [once, setOnce] = useState(false)
  const [active, setActive] = useState(() => link?.day ?? WEEK_ORDER.find((d) => TIMES.some((t) => !takenAt(d, t))) ?? 1)
  const blank = (): Player => { const me = loadMe(bookings); return { name: me.name, phone: fmtPhone(me.phone) } }
  const [me, setMe] = useState<Player>(blank)
  const [tried, setTried] = useState(false)
  // MJ1-reservar-1 · Si otro reservó el mismo horario mientras completabas los datos, se avisa arriba de los horarios
  const [clash, setClash] = useState('')
  const [open, setOpen] = useState(false)
  const [booked, setBooked] = useState<Booked | null>(null)
  const ref = useReveal<HTMLDivElement>()

  const ordered = WEEK_ORDER.filter((d) => times[d])
  const dias = useMemo<Dia[]>(() => WEEK_ORDER.map((d) => ({ id: String(d), title: WEEKDAYS[d], time: times[d], full: TIMES.every((t) => takenAt(d, t)), label: WEEKDAYS_LONG[d] })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookings, singles, pools, times])
  const horas = useMemo<Hora[]>(() => TIMES.map((t) => {
    const taken = takenAt(active, t), from = taken ? null : soloUntil([active], t)
    return { t, taken, note: from ? `desde ${fmtDay(from).replace(/^\S+ /, '')}` : undefined, label: `${WEEKDAYS_LONG[active]} ${t}, ${taken ? 'ocupado' : from ? `libre desde el ${fmtDay(from).toLowerCase()}` : `libre, hasta ${addMinutes(t, 90)}`}` }
  }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookings, singles, pools, settings, active])
  const pick = (t: string) => { setClash(''); setTimes(({ [active]: antes, ...x }) => (antes === t ? x : { ...x, [active]: t })) }
  const ready = ordered.length > 0
  // QA2-jugador-2/3 · Lo que se anuncia sale de la primera fecha real: el precio que rige ese día y sin las fechas suspendidas por el club
  const chosen = Object.fromEntries(ordered.map((d) => [d, times[d]]))
  const plan = ready ? planFixed(live, chosen) : null, startAt = plan?.startAt
  const preview = plan ? firstTurnOf(draft(ordered, chosen, plan), settings) : null
  const late = startAt && preview ? `Ese horario ya tiene un turno único dado. Tu turno fijo arranca el ${fmtDay(preview.date).toLowerCase()}.` : null
  const price = preview ? priceOn(settings, preview.date) : settings.pricePerSlot
  // Texto corto para la barra de "Continuar"
  const same = ordered.every((d) => times[d] === times[ordered[0]]), y = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0] ?? '')
  const Mayus = (t: string) => t[0].toUpperCase() + t.slice(1)
  const dockTitle = !ready ? '' : same ? `${ordered.length === 1 ? Mayus(WEEKDAYS_LONG[ordered[0]]) : y(ordered.map((d) => WEEKDAYS[d]))} a las ${times[ordered[0]]}`
    : ordered.length > 2 ? `${ordered.length} días por semana` : ordered.map((d) => `${WEEKDAYS[d]}\u00a0${times[d]}`).join(', ')
  const proximas = plan ? monthOf(draft(ordered, chosen, plan)).slice(0, 4).map((x) => { const f = new Date(`${x.date}T12:00`); return { fecha: `${f.getDate()}/${f.getMonth() + 1}`, dia: Mayus(WEEKDAYS_LONG[f.getDay()]), cancha: x.court } }) : []
  // Antes de elegir la hora: las fechas de ese día, todavía sin cancha
  const posibles = Array.from({ length: 4 }, (_, i) => { const f = new Date(); f.setDate(f.getDate() + ((active - f.getDay() + 7) % 7 || 7) + i * 7); return { fecha: `${f.getDate()}/${f.getMonth() + 1}`, dia: Mayus(WEEKDAYS_LONG[active]), cancha: 'A sortear' } })
  useSinTapar(!once ? times[active] : undefined)
  const schedule = same ? `todos los ${daysLabelOf(ordered)} · ${times[ordered[0]] ?? ''}` : ordered.map((d) => `${WEEKDAYS_LONG[d]} ${times[d] ?? '—'}`).join(' y ')

  // El turno es de una sola persona: alcanzan tus datos
  const valid = !nameIssue(me.name) && !phoneIssue(me.phone)

  const confirm = () => {
    setTried(true)
    if (!valid || !ready) {
      // Llevar el foco al primer campo con error
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.sheet [aria-invalid="true"]')?.focus())
      return
    }
    // MJ1-reservar-1 · Último control antes de guardar: el horario elegido tiene que seguir libre
    // Se mira lo guardado en este momento: pudo cambiar mientras se procesaba el pago
    // La primera fecha es la que se está pagando: si la ocuparon o ya empezó, no se cobra
    // El sorteo se hace con lo guardado ahora: si otro tomó un lugar en el medio, a este turno le toca otro
    const st0 = stateNow(), now0 = planFixed(st0, chosen), ft0 = now0 ? firstTurnOf(draft(ordered, chosen, now0), settings) : null
    const lost = ordered.filter((d) => !freeLane(st0, d, times[d]) || (preview && ft0?.date !== preview.date && preview.time === times[d] && new Date(`${preview.date}T12:00`).getDay() === d))
    if (lost.length) {
      setClash(`Alguien reservó ${lost.map((d) => `el ${WEEKDAYS_LONG[d]} a las ${times[d]}`).join(' y ')} antes que vos. No se te cobró nada. Elegí otro horario: tus datos quedan cargados.`)
      setTimes((x) => { const n = { ...x }; for (const d of lost) delete n[d]; return n })
      setOpen(false)
      return
    }
    const first = times[ordered[0]]
    const own = Object.fromEntries(ordered.filter((d) => times[d] !== first).map((d) => [d, times[d]]))
    if (!now0) return
    const { startAt: begin, ...lane } = now0
    const b = actions.addBooking({ ...lane, weekdays: ordered, time: first, ...(Object.keys(own).length ? { times: own } : {}), ...aNombre({ name: me.name.trim(), phone: normPhone(me.phone) ?? '' }) }, begin, { method: 'mercadopago' })
    if (!b) { // sin fechas abiertas en las próximas ocho semanas
      setClash('El club tiene cerrado ese horario en las próximas semanas. No se te cobró nada. Elegí otro.')
      setOpen(false)
      return
    }
    // PR5: la reserva tiene su momento en la misma hoja (marcador + código). Recién con "Ver mi turno" se pasa a Pagar
    const link = `${location.href.split('#')[0]}#pay-${b.code}~${packGroup(b)}`
    const ft = firstTurnOf(b, settings)!
    const now = new Date(), st = stateNow()
    const nx = turnDates(b, startOfWeek(now), 6).find((d) => d > ft.date && slotDate(d, timeOn(b, d)) > now && turnStatus(st, b, d, now) === 'open')
    setBooked({
      dias: b.weekdays.length, start: `${fmtWhen(new Date(`${ft.date}T${ft.time}`))} hs`,
      next: nx ? { when: `${fmtDay(nx)}, ${courtNameOn(b, nx)}`, limit: `${fmtWhen(turnLimit(b, nx, settings))} hs` } : null,
      price: priceOn(settings, ft.date), note: late ?? skipNote(ft), release: settings.policy === 'release',
      id: b.id, code: b.code, group: b.group, first: me.name.trim().split(' ')[0],
      caption: `${dockTitle} hs`, day: daysLabelOf(ordered), time: first, court: courtNameOn(b, ft.date),
      dates: monthOf(b, now),
      wa: `https://wa.me/?text=${encodeURIComponent(`Turno fijo de pádel en Nexo 46, a nombre de ${b.group}: ${schedule} hs. Primera fecha: ${fmtDay(ft.date).toLowerCase()}, ${courtNameOn(b, ft.date)}. Código del turno: ${fmtCode(b.code)}. Para ver las fechas y pagar las que siguen: ${link}`)}`,
    })
    setTimes({}); saveMe(me); setMe(blank()); setTried(false)
  }
  // PR5: de la confirmación al grupo. Primero baja la hoja y recién después corre la cortina (no se enciman).
  // Cualquier forma de cerrar (botón, X, fondo, Escape, atrás, arrastre) lleva al grupo: el turno ya está reservado.
  const leaving = useRef(false)
  // PR9-01 · La hoja lleva a TU grupo solo si seguís en Reservar. Si con el festejo abierto se abre otra dirección en la misma
  // pestaña (un link de otro grupo, #pay-K7P2QM), ese cambio también cierra la hoja: antes la cerraba "yendo al grupo" y
  // pisaba la dirección con #pay-<tu código>. Ahora la hoja se cierra sola y manda la dirección que se abrió.
  const stillHere = () => location.hash === '#book'
  const toGroup = async () => {
    if (!booked || leaving.current) return
    if (!stillHere()) { setOpen(false); setBooked(null); return }
    leaving.current = true
    await releaseSheetHistory() // así "atrás" desde el grupo vuelve a Reservar en un toque
    if (!stillHere()) { leaving.current = false; setOpen(false); setBooked(null); return }
    setOpen(false)
    window.setTimeout(() => { leaving.current = false; if (stillHere()) onBooked(booked.id, booked.code) }, reduced() ? 0 : 250)
  }

  return (
    <div ref={ref} className="nx el">
      <Cabeza once={once} setOnce={(v) => { setOnce(v); if (!v) setMe((p) => (p.name || p.phone ? p : blank())) }} precio={money(price)} />
      <Pasos pasos={once ? [
        ['Elegís y pagás', `${money(price)} por la cancha entera, en un solo pago.`],
        ['Queda a tu nombre', 'Se registra apenas se confirma el pago.'],
        ['Venís a jugar', 'Si cancelás o no venís, perdés el turno y no se devuelve la plata.'],
      ] : [
        ['Elegís días y horario', `Pagás la primera fecha, ${money(price)}, en un solo pago.`],
        ['Queda a tu nombre', 'El horario es tuyo todas las semanas.'],
        ['Las demás fechas, de a una', `Con tu código, hasta ${settings.deadlineHours} h antes.${settings.policy === 'release' ? ' Si no se paga, se libera solo esa.' : ''}`],
      ]} />
      {once ? <><Canchas list={COURTS} value={court} onPick={setCourt} /><Once court={court} /></> : <>
      <Semana label="Días de la semana" dias={dias} dia={String(active)} onDia={(d) => setActive(+d)} horas={horas} value={times[active]} onHora={pick}
        aviso={clash && <p className="el-aviso" role="alert">{clash}</p>}
        resumen={<Resumen title="Tu turno, todas las semanas" turnos={WEEK_ORDER.filter((d) => times[d] || d === active).map((d) => ({ dia: Mayus(WEEKDAYS_LONG[d]), hora: times[d] }))}
          nota={!ready ? 'Tocá un horario y estas fechas quedan a tu nombre' : !plan ? 'Esa combinación de días no entra en el sorteo de canchas. Probá cambiar un horario.' : late ?? 'Las próximas fechas que quedan a tu nombre'} fechas={ready ? proximas : posibles} />} />
      <p className="el-grupo">¿Ya tenés un turno fijo? <a href="#pay">Entrá con tu código</a></p>
      <Barra ready={ready && !!plan} title={dockTitle} detalle={`${money(price)} cada fecha`} onGo={() => setOpen(true)} />
      </>}

      <BookSheet
        open={!once && open && (ready || !!booked)}
        onClose={() => (booked ? toGroup() : setOpen(false))}
        booked={booked} onGroup={toGroup}
        dias={ordered.length} summary={schedule} firstTurn={preview}
        price={price} hours={settings.deadlineHours} note={late ?? skipNote(preview)}
        me={me} setMe={setMe}
        tried={tried}
        canBook={!!valid && ready}
        onConfirm={confirm}
      />
    </div>
  )
}

/** QA2-jugador-3 · Una línea si el club suspendió fechas de ese horario antes del primer turno. */
function skipNote(ft: ReturnType<typeof firstTurnOf>): string | null {
  if (!ft?.skipped.length) return null
  if (ft.skipped.every((x) => x.single)) return `El ${ft.skipped.map((x) => fmtDay(x.date).toLowerCase()).join(', ')} ese horario ya tiene un turno único. Tu turno fijo arranca el ${fmtDay(ft.date).toLowerCase()}.`
  const blocked = ft.skipped.filter((x) => !x.single)
  const d = blocked.map((x) => fmtDay(x.date).toLowerCase()).join(', ')
  const why = blocked[0].reason?.trim()
  return `El club suspendió ese horario el ${d}${why ? ` (${why})` : ''}. Tu primer turno es el ${fmtDay(ft.date).toLowerCase()}.`
}

/** La confirmación: el turno como un ticket, el código para volver y qué sigue. */
function Booking({ bk, onGroup }: { bk: Booked; onGroup: () => void }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    buzz([12, 70, 18])
    title.current?.focus({ preventScroll: true })
  }, [bk])
  return (
    <div className="r22-done">
      <div className="r22-tk">
        <h3 ref={title} tabIndex={-1} className="r22-tk-t"><span>{bk.day}</span> <span>{bk.time}</span> <em><i>es tuyo.</i></em></h3>
        <p className="r22-tk-s">{bk.group} · todas las semanas</p>
        <CodeTiles code={fmtCode(bk.code)} />
      </div>
      <p className="muted">Queda a tu nombre, {bk.first}. Con este código volvés a ver tus fechas y pagás las que siguen.</p>
      {/* MJ1-reservar-2 · Qué quedó pago y cuál es el pago que sigue, con fecha */}
      {(
        <dl className="mj1-next">
          <div><dt>Primer turno</dt><dd>{bk.start} <span>en la {bk.court}</span></dd></div>
          <div><dt>Pagaste</dt><dd>{money(bk.price)} <span>en un solo pago</span></dd></div>
          {bk.next && <div><dt>El que sigue</dt><dd>{bk.next.when} <span>se paga hasta el {bk.next.limit}</span></dd></div>}
        </dl>
      )}
      <Mes dates={bk.dates} />
      {bk.note && <p className="qa2-skip">{bk.note}</p>}
      <p className="mj1-rule">Cada semana te toca otra cancha, y después de estas fechas el turno sigue igual. Cada fecha se paga entera, de a una. {bk.release ? 'Si una no se paga a tiempo, se libera solo esa.' : 'Si una no se paga a tiempo, queda a tu nombre.'} Avisando {AVISO_H} h antes podés cambiar la fecha. Si cancelás o no vas, la perdés y lo pagado no se devuelve. {reglaFaltas(bk.dias)}</p>
      <div className="r22-done-b">
        <button type="button" className="btn btn-ghost-dark btn-lg btn-block js-go-group" onClick={onGroup}>Ver mi turno<ChevronRight size={20} strokeWidth={3} aria-hidden /></button>
      </div>
    </div>
  )
}


function BookSheet(p: {
  open: boolean; onClose: () => void; dias: number; summary: string; firstTurn: ReturnType<typeof firstTurnOf>; price: number; hours: number; note: string | null
  me: Player; setMe: (p: Player) => void
  tried: boolean; canBook: boolean; onConfirm: () => void
  booked: Booked | null; onGroup: () => void
}) {
  const me = p.me
  // R2-VISUAL-1 · La confirmación arranca arriba (no hereda el scroll del formulario)
  useLayoutEffect(() => { if (p.booked) document.querySelectorAll<HTMLElement>('.sheet-body').forEach((x) => { x.scrollTop = 0 }) }, [p.booked])
  // Con los datos completos se paga el turno entero acá mismo; el turno se guarda recién cuando el pago se confirma
  // (Book.confirm). Con datos incompletos se marcan los errores y no se cobra. Cerrar en el medio cancela el pago.
  const { paying, pay, cancel } = usePago()
  const btn = useRef<HTMLButtonElement>(null)
  const reserve = () => {
    if (p.booked || paying) return
    if (!p.canBook) return p.onConfirm()
    pay(btn.current, p.onConfirm)
  }
  const close = () => { cancel(); p.onClose() }

  const bk = p.booked
  if (bk) return (
    <Sheet open={p.open} onClose={p.onClose} title="¡Reservado!" footer={
      <a className="btn btn-primary btn-lg btn-block js-wa" href={bk.wa} target="_blank" rel="noreferrer"><MessageCircle size={20} /> Guardarlo en WhatsApp</a>
    }>
      <Booking bk={bk} onGroup={p.onGroup} />
    </Sheet>
  )
  return (
    <Sheet open={p.open} onClose={close} title="Reservá el turno" footer={
      <div className="book-foot">
        <div><strong>{money(p.price)}</strong><small>En un solo pago{p.firstTurn ? `, el del ${fmtDay(p.firstTurn.date).toLowerCase()}` : ''}</small></div>
        <button ref={btn} className="btn btn-primary btn-lg" onClick={reserve} disabled={paying}>{paying ? <Procesando /> : 'Pagar y reservar'}</button>
      </div>
    }>
      <div {...quieto(paying)}>
      <p className="sheet-summary">{p.summary}{p.firstTurn && <small>Primer turno: <b>{fmtWhen(new Date(`${p.firstTurn.date}T${p.firstTurn.time}`))}</b></small>}<small>La cancha va cambiando semana a semana.</small></p>
      {p.firstTurn && holidayOf(p.firstTurn.date) && <p className="r22-hol">Ese día es {holidayOf(p.firstTurn.date)}: <ClubLink text={`Hola, ¿el club abre el ${fmtDay(p.firstTurn.date)}? Quiero arrancar un turno fijo ese día.`}>confirmá con el club que abre</ClubLink>.</p>}
      {p.note && <p className="qa2-skip">{p.note}</p>}
      {/* PR10-01 · El mismo bloque "Tus datos" que Clases y Tomar el lugar: campos de la casa y el WhatsApp siempre como 11 5555 6666 */}
      <div onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing || !(e.target instanceof HTMLInputElement)) return
        e.preventDefault()
        // Enter en el nombre pasa al WhatsApp; en el WhatsApp ("Listo" del teclado), reserva
        if (e.target.type !== 'tel') e.currentTarget.querySelector<HTMLInputElement>('input[type="tel"]')?.focus()
        else reserve()
      }}>
      <MeFields name={me.name} phone={me.phone} setName={(name) => p.setMe({ ...me, name })} setPhone={(phone) => p.setMe({ ...me, phone })} tried={p.tried} sub="el turno queda a tu nombre"
        hint={`Se registra cuando se confirma el pago. Las fechas que siguen se pagan de a una, hasta ${p.hours}\u00a0h antes. Avisando ${AVISO_H}\u00a0h antes podés cambiar la fecha. Si cancelás o no vas, la perdés y no se devuelve. ${reglaFaltas(p.dias)}`} />
      </div>

      <DemoPago />
      </div>
    </Sheet>
  )
}
