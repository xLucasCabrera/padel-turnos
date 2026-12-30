import texCesped from '../assets/reservar-cesped.webp'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { Check, ChevronRight, Lock, MessageCircle, Plus } from 'lucide-react'
import { CLASSES, COURTS, TIMES, WEEKDAYS, WEEKDAYS_LONG, WEEK_ORDER, actions, firstTurnOf, fmtCode, fmtDay, fmtWhen, priceOn, iso, money, normPhone, packGroup, slotAt, slotDate, slotOwner, startAfterSingles, startOfWeek, timeOn, turnDates, turnLimit, turnStatus, stateNow, useStore, type Player } from '../store'
import { CodeTiles, Sheet, buzz, initials, reduced, releaseSheetHistory, useReveal } from '../ui'
import { holidayOf } from '../club'
import { ClubLink } from './Club'
import { CourtArt } from '../courtart'
import { Once } from './Once'
import { DemoPago, Procesando, quieto, usePago } from '../pago'
import { HouseInput, MeFields, fmtPhone, loadMe, nameIssue, phoneIssue, saveMe, typedPhone } from './Join'

const daysLabelOf = (ds: number[]) => { const t = ds.map((d) => WEEKDAYS_LONG[d]); return t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t.at(-1)}` : t[0] ?? '' }
// Hora de fin del turno (90 minutos) para mostrar "hasta 09:30" en cada horario libre
const endOf = (t: string) => { const [h, m] = t.split(':').map(Number); const x = h * 60 + m + 90; return `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` }
// Paso completo: el cuadrito del número pasa a tilde lima (P4-01); el lector de pantalla oye "listo"
const StepOk = () => <span className="step-ok"><Check size={16} strokeWidth={3.5} aria-hidden /><span className="sr-only">Listo: </span></span>
const empty = (): Player[] => Array.from({ length: 4 }, () => ({ name: '', phone: '' }))
/** PR5: lo que muestra la confirmación de la reserva (el turno ya está guardado) */

type Booked = { id: string; code: string; group: string; first: string; caption: string; day: string; time: string; court: string; release: boolean; wa: string; start: string; price: number; note: string | null; /** el pago que sigue: qué fecha y hasta cuándo */ next: { when: string; limit: string } | null }

/**
 * PR6-02 · Lo que trae el botón de la portada: #book-<cancha>-<día>-<hhmm> (ej. #book-c2-1-2000 = Cancha 2, lunes, 20:00).
 * Sin eso Reservar arranca vacío: ningún día tildado y ningún paso con tilde que el cliente no marcó.
 */
const fromLink = () => {
  const m = /^#book-(c\d)-([0-6])-(\d{2})(\d{2})$/.exec(location.hash)
  if (!m || !COURTS.some((c) => c.id === m[1])) return null
  const t = `${m[3]}:${m[4]}`
  return { court: m[1], day: +m[2], time: TIMES.includes(t) ? t : null }
}

export default function Book({ onBooked }: { onBooked: (id: string, code: string) => void }) {
  const { bookings, settings, singles } = useStore()
  const [link] = useState(fromLink)
  const [court, setCourt] = useState(link?.court ?? COURTS[0].id)
  const [days, setDays] = useState<number[]>(link ? [link.day] : [])
  // Horario por día: con "mismo horario" se elige uno para todos; si no, uno por día
  // PR6-02 · El horario del cartel se elige solo si sigue libre (si lo tomaron mientras tanto, queda para elegir)
  // Ocupado por otro turno fijo o una clase en ese día y horario. R1-QA-9 · Un turno suelto ocupa solo su fecha: no bloquea
  // el turno fijo de todas las semanas (el fijo arranca la semana siguiente, ver soloUntil)
  const takenAt = (c: string, d: number, t: string) =>
    !!slotOwner(bookings, c, d, t) || CLASSES.some((k) => k.courtId === c && k.weekday === d && k.time === t)
  /** R1-QA-9 · Si la próxima fecha de ese día y horario ya tiene un turno suelto, desde qué fecha arranca el fijo. */
  const soloUntil = (c: string, ds: number[], t: string) => {
    const from = startAfterSingles(c, Object.fromEntries(ds.map((d) => [d, t])))
    return from ? firstTurnOf({ id: '', code: '', courtId: c, weekdays: ds, time: t, group: '', players: [], createdAt: from }, settings)?.date ?? null : null
  }
  const [times, setTimes] = useState<Record<number, string>>(() => (link?.time && !takenAt(link.court, link.day, link.time) ? { [link.day]: link.time } : {}))
  // El link se usa una vez: la dirección vuelve a #book (atrás o recargar ya no repite la elección)
  useLayoutEffect(() => { if (link) history.replaceState(history.state, '', '#book') }, [link])
  // Si llega un link así con Reservar ya abierto (la vista no se vuelve a montar), se aplica igual
  useLayoutEffect(() => {
    const on = () => {
      const l = fromLink()
      if (!l) return
      history.replaceState(history.state, '', '#book')
      setOnce(false); setCourt(l.court); setDays([l.day]); setSame(true)
      setTimes(l.time && !takenAt(l.court, l.day, l.time) ? { [l.day]: l.time } : {})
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
      const slot = document.querySelector<HTMLElement>('.v-book .slot.on')
      const dock = document.querySelector<HTMLElement>('.v-book .dock.show')
      if (!slot || !dock) return
      const gap = slot.getBoundingClientRect().bottom - dock.getBoundingClientRect().top + 16
      if (gap > 0) window.scrollTo({ top: window.scrollY + gap, behavior: reduced() ? 'auto' : 'smooth' })
    }, reduced() ? 450 : 650)
    return () => { window.clearTimeout(id); window.removeEventListener('touchstart', stop); window.removeEventListener('wheel', stop); window.removeEventListener('keydown', stop) }
  }, [link])
  const [same, setSame] = useState(true)
  // NEXO-2 · Pedido de Lucas (29/12): turno fijo de uno o varios días, o un turno único en una fecha
  const [once, setOnce] = useState(false)
  const [active, setActive] = useState(1)
  const [group, setGroup] = useState('')
  const blank = (): Player[] => { const me = loadMe(bookings); return [{ name: me.name, phone: fmtPhone(me.phone) }, ...empty().slice(1)] }
  const [players, setPlayers] = useState<Player[]>(blank)
  const [tried, setTried] = useState(false)
  // MJ1-reservar-1 · Si otro reservó el mismo horario mientras completabas los datos, se avisa arriba de los horarios
  const [clash, setClash] = useState('')
  const [open, setOpen] = useState(false)
  const [booked, setBooked] = useState<Booked | null>(null)
  const ref = useReveal<HTMLDivElement>()
  const tabs = useRef<HTMLDivElement>(null)
  const grid = useRef<HTMLDivElement>(null)

  // Indicador deslizante de la cancha elegida
  useLayoutEffect(() => {
    const t = tabs.current
    if (!t) return
    const active = t.querySelector<HTMLElement>('[aria-pressed="true"]')
    const pill = t.querySelector<HTMLElement>('.seg-pill')
    if (!active || !pill) return
    gsap.to(pill, { x: active.offsetLeft, width: active.offsetWidth, duration: reduced() ? 0 : 0.45, ease: 'expo.out' })
  }, [court])

  // Ola de aparición de la grilla al cambiar cancha o días
  useLayoutEffect(() => {
    if (!grid.current || reduced()) return
    gsap.fromTo(grid.current.children, { opacity: 0.35 }, { opacity: 1, duration: 0.15, ease: 'power1.out', clearProps: 'opacity' })
  }, [court, days.join()])

  const ordered = WEEK_ORDER.filter((d) => days.includes(d))
  const day = ordered.includes(active) ? active : ordered[0]
  const takenOn = (d: number, t: string) => takenAt(court, d, t)
  const slots = useMemo(() => TIMES.map((t) => ({ t, taken: same ? days.some((d) => takenOn(d, t)) : day !== undefined && takenOn(day, t), from: same ? (days.length ? soloUntil(court, days, t) : null) : day !== undefined ? soloUntil(court, [day], t) : null })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookings, singles, settings, court, days, same, day])
  const current = same ? (ordered.length && ordered.every((d) => times[d] === times[ordered[0]]) ? times[ordered[0]] : undefined) : times[day]
  const pick = (t: string) => {
    if (same) setTimes(Object.fromEntries(days.map((d) => [d, t])))
    else {
      setTimes((x) => ({ ...x, [day]: t }))
      // Pasa solo al próximo día sin horario
      const next = ordered.find((d) => d !== day && !times[d])
      if (next !== undefined) setActive(next)
    }
  }
  // Cuántos horarios libres le quedan a cada día en esta cancha (y a cada horario, en la semana, mientras no se eligió el día)
  const freeOn = (d: number) => TIMES.filter((t) => !takenAt(court, d, t)).length
  const ready = ordered.length > 0 && ordered.every((d) => times[d])
  // QA2-jugador-2/3 · Lo que se anuncia sale de la primera fecha real: el precio que rige ese día y sin las fechas suspendidas por el club
  const chosen = Object.fromEntries(ordered.map((d) => [d, times[d]]))
  const startAt = ready ? startAfterSingles(court, chosen) : undefined
  const preview = ready ? firstTurnOf({ id: '', code: '', courtId: court, weekdays: ordered, time: times[ordered[0]], times: chosen, group: '', players: [], createdAt: startAt ?? new Date().toISOString(), bookedAt: new Date().toISOString() }, settings) : null
  const late = startAt && preview ? `Ese horario ya tiene un turno único dado. Tu turno fijo arranca el ${fmtDay(preview.date).toLowerCase()}.` : null
  const price = preview ? priceOn(settings, preview.date) : settings.pricePerSlot
  // Un día o varios: al sumar otro, el horario ya elegido se mantiene si ese día también está libre
  const toggleDay = (d: number) => {
    const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d]
    setDays(next); setClash('')
    if (next.length < 2) {
      const keep = next.length ? times[next[0]] ?? '' : ''
      setSame(true); setTimes(keep && !takenOn(next[0], keep) ? { [next[0]]: keep } : {})
    } else if (same) setTimes(current && next.every((x) => !takenOn(x, current)) ? Object.fromEntries(next.map((x) => [x, current])) : {})
    else { setTimes((x) => Object.fromEntries(Object.entries(x).filter(([k]) => next.includes(+k)))); setActive(next.length > days.length ? d : next.includes(active) ? active : next[0]) }
  }
  const setMode = (v: boolean) => {
    setSame(v)
    if (v) setTimes({})
    else setActive(ordered[0] ?? 1)
  }
  // Texto corto para la barra de "Continuar": primero lo que se acaba de elegir (días y hora)
  const shortDays = ordered.map((d) => WEEKDAYS[d])
  const dockTitle = same ? `${shortDays.length > 1 ? `${shortDays.slice(0, -1).join(', ')} y ${shortDays.at(-1)}` : shortDays[0] ?? ''} · ${current ?? ''}` : ordered.map((d) => `${WEEKDAYS[d]} ${times[d] ?? '—'}`).join(' · ')
  const schedule = same ? `todos los ${daysLabelOf(ordered)} · ${current ?? ''}` : ordered.map((d) => `${WEEKDAYS_LONG[d]} ${times[d] ?? '—'}`).join(' y ')

  // Solo hacen falta el grupo y tus datos: el resto se suma con el código
  const valid = group.trim() && !nameIssue(players[0].name) && !phoneIssue(players[0].phone)
  const courtName = COURTS.find((c) => c.id === court)!.name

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
    const gone = !preview || slotDate(preview.date, preview.time) <= new Date() || !!slotAt(stateNow(), court, preview.date, preview.time)
    const lost = ordered.filter((d) => (gone && preview?.time === times[d] && new Date(`${preview.date}T12:00`).getDay() === d) || !!slotOwner(stateNow().bookings, court, d, times[d]) || CLASSES.some((k) => k.courtId === court && k.weekday === d && k.time === times[d]))
    if (lost.length) {
      setClash(`Alguien reservó ${lost.map((d) => `el ${WEEKDAYS_LONG[d]} a las ${times[d]}`).join(' y ')} antes que vos. No se te cobró nada. Elegí otro horario: tus datos quedan cargados.`)
      setTimes((x) => { const n = { ...x }; for (const d of lost) delete n[d]; return n })
      setOpen(false)
      return
    }
    const first = times[ordered[0]]
    const own = Object.fromEntries(ordered.filter((d) => times[d] !== first).map((d) => [d, times[d]]))
    const b = actions.addBooking({ courtId: court, weekdays: days, time: first, ...(Object.keys(own).length ? { times: own } : {}), group: group.trim(), players: players.map((p) => ({ name: p.name.trim(), phone: normPhone(p.phone) ?? '' })) }, startAfterSingles(court, chosen), { method: 'mercadopago' })
    if (!b) { // sin fechas abiertas en las próximas ocho semanas
      setClash('El club tiene cerrado ese horario en las próximas semanas. No se te cobró nada. Elegí otro.')
      setOpen(false)
      return
    }
    // PR5: la reserva tiene su momento en la misma hoja (marcador + código). Recién con "Ver mi grupo" se pasa a Pagar
    const link = `${location.href.split('#')[0]}#pay-${b.code}~${packGroup(b)}`
    const ft = firstTurnOf(b, settings)!
    const now = new Date(), st = stateNow()
    const nx = turnDates(b, startOfWeek(now), 6).find((d) => d > ft.date && slotDate(d, timeOn(b, d)) > now && turnStatus(st, b, d, now) === 'open')
    setBooked({
      start: `${fmtWhen(new Date(`${ft.date}T${ft.time}`))} hs`,
      next: nx ? { when: fmtDay(nx), limit: `${fmtWhen(turnLimit(b, nx, settings))} hs` } : null,
      price: priceOn(settings, ft.date), note: late ?? skipNote(ft), release: settings.policy === 'release',
      id: b.id, code: b.code, group: b.group, first: players[0].name.trim().split(' ')[0],
      caption: `${courtName} · ${dockTitle} hs`, day: daysLabelOf(ordered), time: first, court: courtName,
      wa: `https://wa.me/?text=${encodeURIComponent(`¡Tenemos turno fijo de pádel en Nexo 46! ${b.group}: ${courtName}, ${schedule} hs. Código del grupo: ${fmtCode(b.code)}. Entrá acá, mirá las fechas y tomá tu lugar: ${link}`)}`,
    })
    setTimes({}); setGroup(''); saveMe(players[0]); setPlayers(blank()); setTried(false)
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
    <div ref={ref} className="view v-book">
      <header className="view-head ed-has-tex" data-anim>
        <div className="ed-tex" aria-hidden style={{ backgroundImage: `url(${texCesped})` }} />
        <h1 className="view-title">Elegí tu horario</h1>
        <p className="muted">{once ? 'Una sola fecha, en el horario que esté libre.' : 'El horario queda para tu grupo todas las semanas.'}</p>
      </header>


      <h2 className="label label-court is-done" data-anim><StepOk />Cancha</h2>
      <div className="seg" ref={tabs} role="group" aria-label="Cancha" data-anim>
        <div className="seg-pill" />
        {COURTS.map((c) => (
          <button key={c.id} aria-pressed={court === c.id} onClick={() => { setCourt(c.id); setTimes({}); setClash('') }}>
            <CourtArt techada={/techada/i.test(c.kind)} label={c.id.replace(/\D/g, '')} />
            <span className="seg-k">Cancha</span>{' '}<strong>{c.name.replace(/^Cancha\s*/, '')}</strong>{' '}<small>{c.kind}</small>
          </button>
        ))}
      </div>

      <div className="time-mode nx-modo" role="group" aria-label="Qué turno querés" data-anim>
        <button className="chip" aria-pressed={!once} onClick={() => { setOnce(false); setPlayers((p) => (p[0].name || p[0].phone ? p : blank())) }}>Turno fijo</button>
        <button className="chip" aria-pressed={once} onClick={() => setOnce(true)}>Turno único</button>
      </div>

      {once ? <Once court={court} /> : <>
      <div className="block" data-anim>
        <h2 className={`label ${days.length ? 'is-done' : ''}`}>{days.length > 0 && <StepOk />}Días de la semana <span className="muted">uno o varios</span></h2>
        {/* MJ2-accesibilidad · Los días como grupo con nombre; el lector dice el día entero ("Lunes"), no "Lun" */}
        <div className="days" role="group" aria-label="Días de la semana, uno o varios">
          {WEEK_ORDER.map((d) => (
            <button key={d} className={`day ${days.includes(d) ? 'on' : ''}`} aria-pressed={days.includes(d)} aria-label={`${WEEKDAYS_LONG[d]}, ${freeOn(d) === 0 ? 'completo' : freeOn(d) === 1 ? '1 horario libre' : `${freeOn(d)} horarios libres`}`} onClick={() => toggleDay(d)}>
              {WEEKDAYS[d]}<small className="r22-free">{freeOn(d) || '–'}<span> {freeOn(d) === 1 ? 'libre' : 'libres'}</span></small>
            </button>
          ))}
        </div>
      </div>

      <div className="block" data-anim>
        <h2 className={`label ${ready ? 'is-done' : ''}`}>{ready && <StepOk />}Horario <span className="muted">90 minutos</span></h2>
        {days.length > 1 && (
          <div className="time-mode" role="group" aria-label="Horario de cada día">
            <button className="chip" aria-pressed={same} onClick={() => setMode(true)}>Mismo horario</button>
            <button className="chip" aria-pressed={!same} onClick={() => setMode(false)}>Un horario por día</button>
          </div>
        )}
        {!same && days.length > 1 && (
          <div className="time-days" role="group" aria-label="Día que estás eligiendo">
            {ordered.map((d) => (
              <button key={d} className={`time-day ${times[d] ? 'set' : ''}`} aria-pressed={d === day} onClick={() => setActive(d)}>
                <strong>{WEEKDAYS[d]}</strong><small>{times[d] ?? 'Elegí'}</small>
              </button>
            ))}
          </div>
        )}
        {clash && <p className="mj1-clash" role="alert">{clash}</p>}
        {days.length > 0 && slots.every((x) => x.taken) && (
          <p className="hint mj1-full" role="status">No queda ningún horario libre {same && days.length > 1 ? 'en todos esos días a la vez' : 'ese día'} en {courtName}. Probá otra cancha{same && days.length > 1 ? ', «Un horario por día»' : ''} u otro día.</p>
        )}
        {days.length === 0 ? (
          <>
            <p className="hint r22-pick">Elegí uno o varios días y tocá el horario que quieran todas las semanas.</p>
            <div className="v5-times r22-dim" aria-hidden>
              {PARTS.map(({ name, times: ts }) => (
                <div key={name} className="v5-part">
                  <h3>{name}</h3>
                  <div className="slots" style={{ '--n': ts.length } as React.CSSProperties}>
                    {ts.map((t) => {
                      const n = WEEK_ORDER.filter((d) => !takenAt(court, d, t)).length
                      return <span key={t} className={`slot ${n ? '' : 'taken'}`}><span className="slot-t">{t}</span><span className="slot-s">{n === 0 ? 'Ocupado' : n === 1 ? '1 día' : `${n} días`}</span></span>
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="v5-times" ref={grid}>
            {PARTS.map(({ name, times: ts }) => (
            <div key={name} className="v5-part" role="group" aria-label={name}>
            <h3 aria-hidden>{name}</h3>
            <div className="slots" style={{ '--n': ts.length } as React.CSSProperties}>
            {slots.filter((x) => ts.includes(x.t)).map(({ t, taken, from }) => (
              <button
                key={t}
                className={`slot ${taken ? 'taken' : ''} ${current === t ? 'on' : ''}`}
                disabled={taken}
                aria-pressed={current === t}
                onClick={() => { pick(t); setClash('') }}
                aria-label={taken ? `${t} ocupado` : from ? `${t} libre desde el ${fmtDay(from).toLowerCase()}` : `${t} libre, hasta ${endOf(t)}`}
              >
                <span className="slot-t">{t}</span>
                <span className="slot-s">{taken ? <><Lock size={12} /> Ocupado</> : current === t ? <><Check size={14} strokeWidth={3} /> Elegido</> : from ? <span className="slot-end fj-from">desde {fmtDay(from).replace(/^\S+ /, '')}</span> : <span className="slot-end">a {endOf(t)}</span>}</span>
              </button>
            ))}
            </div>
            </div>
            ))}
          </div>
        )}
      </div>

      <p className="r22-has" data-anim>¿Ya tenés grupo? <a href="#pay">Entrá con tu código</a></p>

      <div className={`dock ${ready ? 'show' : ''}`}>
        <CourtArt techada={/techada/i.test(COURTS.find((c) => c.id === court)!.kind)} label={court.replace(/\D/g, '')} />
        <div>
          {/* PR8-02 Ticket de escritorio en espera: el texto ahora está en la página (antes era content del CSS y el lector
            * de pantalla no lo leía). En el celular el dock está oculto sin horario y este texto no se muestra (p8-escritorio.css). */}
          {!ready && <p className="dock-wait">Elegí día y horario para ver tu turno</p>}
          <strong>{dockTitle}</strong>
          {/* PR6-03 · A 360 "TODAS LAS SEMANAS" no entraba al lado de Continuar: en angosto dice "SEMANAL" */}
          <small>{courtName} · <span className="pr6-long">todas las semanas</span><span className="pr6-short">semanal</span></small>
        </div>
        <button className="btn btn-primary" onClick={() => setOpen(true)} disabled={!ready}>
          Continuar<span className="dock-go" aria-hidden><ChevronRight size={20} strokeWidth={3} /></span>
        </button>
      </div>

      <BookSheet
        open={open && (ready || !!booked)}
        onClose={() => (booked ? toGroup() : setOpen(false))}
        booked={booked} onGroup={toGroup}
        summary={`${courtName} · ${schedule}`} firstTurn={preview}
        price={price} hours={settings.deadlineHours} note={late ?? skipNote(preview)}
        group={group} setGroup={setGroup}
        players={players} setPlayers={setPlayers}
        tried={tried}
        canBook={!!valid && ready}
        onConfirm={confirm}
      />
      </>}
    </div>
  )
}

/** Los horarios, agrupados por momento del día. */
const PARTS = [
  { name: 'Mañana', times: TIMES.filter((t) => t < '13:00') },
  { name: 'Tarde', times: TIMES.filter((t) => t >= '13:00' && t < '18:00') },
  { name: 'Noche', times: TIMES.filter((t) => t >= '18:00') },
].filter((p) => p.times.length)

/** QA2-jugador-3 · Una línea si el club suspendió fechas de ese horario antes del primer turno. */
function skipNote(ft: ReturnType<typeof firstTurnOf>): string | null {
  if (!ft?.skipped.length) return null
  if (ft.skipped.every((x) => x.single)) return `El ${ft.skipped.map((x) => fmtDay(x.date).toLowerCase()).join(', ')} ese horario ya tiene un turno suelto. Tu turno fijo arranca el ${fmtDay(ft.date).toLowerCase()}.`
  const blocked = ft.skipped.filter((x) => !x.single)
  const d = blocked.map((x) => fmtDay(x.date).toLowerCase()).join(', ')
  const why = blocked[0].reason?.trim()
  return `El club suspendió ese horario el ${d}${why ? ` (${why})` : ''}. Tu primer turno es el ${fmtDay(ft.date).toLowerCase()}.`
}

/** La confirmación: el turno como un ticket, el código para el equipo y qué sigue. */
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
        <p className="r22-tk-s">{bk.court} · {bk.group} · todas las semanas</p>
        <CodeTiles code={fmtCode(bk.code)} />
      </div>
      <p className="muted">Queda a tu nombre, {bk.first}. Con el código, tu equipo ve las fechas y cada uno toma su lugar.</p>
      {/* MJ1-reservar-2 · Qué quedó pago y cuál es el pago que sigue, con fecha */}
      {(
        <dl className="mj1-next">
          <div><dt>Primer turno</dt><dd>{bk.start}</dd></div>
          <div><dt>Pagaste</dt><dd>{money(bk.price)} <span>en un solo pago</span></dd></div>
          {bk.next && <div><dt>El que sigue</dt><dd>{bk.next.when} <span>se paga hasta el {bk.next.limit}</span></dd></div>}
        </dl>
      )}
      {bk.note && <p className="qa2-skip">{bk.note}</p>}
      <p className="mj1-rule">Cada fecha se paga entera, de a una. {bk.release ? 'Si una no se paga a tiempo, se libera solo esa.' : 'Si una no se paga a tiempo, queda a tu nombre.'}</p>
      <div className="r22-done-b">
        <button type="button" className="btn btn-ghost-dark btn-lg btn-block js-go-group" onClick={onGroup}>Ver mi grupo<ChevronRight size={20} strokeWidth={3} aria-hidden /></button>
      </div>
    </div>
  )
}

type Contact = { name?: string[]; tel?: string[] }
type ContactsNav = Navigator & { contacts?: { select: (props: string[], opts: { multiple: boolean }) => Promise<Contact[]> } }
const contactsApi = () => (navigator as ContactsNav).contacts

function BookSheet(p: {
  open: boolean; onClose: () => void; summary: string; firstTurn: ReturnType<typeof firstTurnOf>; price: number; hours: number; note: string | null
  group: string; setGroup: (s: string) => void
  players: Player[]; setPlayers: (f: (ps: Player[]) => Player[]) => void
  tried: boolean; canBook: boolean; onConfirm: () => void
  booked: Booked | null; onGroup: () => void
}) {
  const upd = (i: number, k: keyof Player, v: string) => p.setPlayers((ps) => ps.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const err = (ok: boolean) => p.tried && !ok
  const me = p.players[0]
  const [edit, setEdit] = useState<number | null>(null)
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

  // Invitar: con la agenda del celular si el navegador lo permite (Chrome en Android); si no, a mano
  const invite = async (i: number) => {
    const api = contactsApi()
    if (api && !p.players[i].name) {
      try {
        const picked = await api.select(['name', 'tel'], { multiple: true })
        const free = p.players.map((x, j) => (j > 0 && !x.name ? j : -1)).filter((j) => j > 0)
        p.setPlayers((ps) => {
          const next = [...ps]
          picked.slice(0, free.length).forEach((c, k) => { next[free[k]] = { name: c.name?.[0]?.slice(0, 30) ?? '', phone: normPhone(c.tel?.[0] ?? '') ?? '' } })
          return next
        })
        return
      } catch { /* cancelado o sin permiso: sigue a mano */ }
    }
    setEdit(i)
  }

  const bk = p.booked
  if (bk) return (
    <Sheet open={p.open} onClose={p.onClose} title="¡Reservado!" footer={
      <a className="btn btn-primary btn-lg btn-block js-wa" href={bk.wa} target="_blank" rel="noreferrer"><MessageCircle size={20} /> Pasar código por WhatsApp</a>
    }>
      <Booking bk={bk} onGroup={p.onGroup} />
    </Sheet>
  )
  return (
    <Sheet open={p.open} onClose={close} title="Reservá el turno" footer={
      <div className="book-foot">
        <div><strong>{money(p.price)} <span>el turno</span></strong><small>En un solo pago{p.firstTurn ? `, el del ${fmtDay(p.firstTurn.date).toLowerCase()}` : ''}</small></div>
        <button ref={btn} className="btn btn-primary btn-lg" onClick={reserve} disabled={paying}>{paying ? <Procesando /> : 'Pagar y reservar'}</button>
      </div>
    }>
      <div {...quieto(paying)}>
      <p className="sheet-summary">{p.summary}{p.firstTurn && <small>Primer turno: <b>{fmtWhen(new Date(`${p.firstTurn.date}T${p.firstTurn.time}`))}</b></small>}</p>
      {p.firstTurn && holidayOf(p.firstTurn.date) && <p className="r22-hol">Ese día es {holidayOf(p.firstTurn.date)}: <ClubLink text={`Hola, ¿el club abre el ${fmtDay(p.firstTurn.date)}? Quiero arrancar un turno fijo ese día.`}>confirmá con el club que abre</ClubLink>.</p>}
      {p.note && <p className="qa2-skip">{p.note}</p>}
      <label className="field">
        <span>Nombre del grupo</span>
        <input value={p.group} onChange={(e) => p.setGroup(e.target.value)} placeholder="Ej: Los del Lunes" maxLength={40} enterKeyHint="next"
          aria-invalid={err(!!p.group.trim())} aria-describedby={err(!!p.group.trim()) ? 'err-group' : undefined} />
        {err(!!p.group.trim()) && <em className="field-err" id="err-group">Poné un nombre para reconocer el turno.</em>}
      </label>
      {/* PR10-01 · El mismo bloque "Tus datos" que Clases y Tomar el lugar: campos de la casa y el WhatsApp siempre como 11 5555 6666 */}
      <div onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing || !(e.target instanceof HTMLInputElement)) return
        e.preventDefault()
        // Enter en el nombre pasa al WhatsApp; en el WhatsApp ("Listo" del teclado), reserva
        if (e.target.type !== 'tel') e.currentTarget.querySelector<HTMLInputElement>('input[type="tel"]')?.focus()
        else reserve()
      }}>
      <MeFields name={me.name} phone={me.phone} setName={(v) => upd(0, 'name', v)} setPhone={(v) => upd(0, 'phone', v)} tried={p.tried} sub="sos el titular del turno"
        hint={`El turno queda registrado a tu nombre cuando se confirma el pago. Las fechas que siguen se pagan de a una, hasta ${p.hours}\u00a0h antes.`} />
      </div>

      <div className="team">
        <h4 className="label">Tu equipo <span className="muted">· opcional</span></h4>
        <div className="team-court" role="group" aria-label="Lugares del turno">
          {p.players.map((pl, i) => {
            const filled = i === 0 ? !!me.name.trim() : !!pl.name
            return (
              <button key={i} type="button" className={`team-spot ${filled ? 'on' : ''} ${edit === i ? 'editing' : ''}`}
                disabled={i === 0} onClick={() => (pl.name ? setEdit(i) : invite(i))}
                aria-label={i === 0 ? 'Vos' : pl.name ? `Editar a ${pl.name}` : `Invitar al jugador ${i + 1}`}>
                <span className="team-dot">{i === 0 ? (initials(me.name) || <Check size={18} />) : pl.name ? initials(pl.name) : <Plus size={18} />}</span>
                <span className="team-name">{i === 0 ? 'Vos' : pl.name ? pl.name.split(' ')[0] : 'Invitar'}</span>
              </button>
            )
          })}
        </div>
        {edit !== null && edit > 0 && (
          <InviteEditor key={edit} player={p.players[edit]} n={edit + 1}
            onSave={(pl) => { p.setPlayers((ps) => ps.map((x, j) => (j === edit ? pl : x))); setEdit(null) }}
            onRemove={() => { p.setPlayers((ps) => ps.map((x, j) => (j === edit ? { name: '', phone: '' } : x))); setEdit(null) }}
            onCancel={() => setEdit(null)} />
        )}
        <p className="hint">Los que no cargues se suman después con el código del grupo, que te damos al reservar para pasarlo por WhatsApp.</p>
      </div>
      <DemoPago />
      </div>
    </Sheet>
  )
}

function InviteEditor({ player, n, onSave, onRemove, onCancel }: { player: Player; n: number; onSave: (p: Player) => void; onRemove: () => void; onCancel: () => void }) {
  const [name, setName] = useState(player.name)
  const [phone, setPhone] = useState(() => fmtPhone(player.phone)) // PR10-02
  const [tried, setTried] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  // PR18-01 · Al abrir el editor se enfoca el nombre y, además, se acerca el editor entero (con "Listo") para que no
  // quede debajo del pie de la hoja en pantallas bajas (320x640). 'nearest' no mueve nada si ya se ve completo.
  useLayoutEffect(() => {
    nameRef.current?.focus({ preventScroll: false })
    const id = requestAnimationFrame(() => boxRef.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }))
    return () => cancelAnimationFrame(id)
  }, [])
  // MJ2-accesibilidad · Un invitado puede ir con nombre solo, pero no con una letra; el WhatsApp con los mismos avisos
  const nErr = tried ? (name.trim().replace(/[^\p{L}]/gu, '').length < 2 ? 'Escribí su nombre (no solo la inicial).' : '') : ''
  const pErr = tried ? phoneIssue(phone).replace('tu WhatsApp', 'su WhatsApp') : ''
  const ok = name.trim().replace(/[^\p{L}]/gu, '').length >= 2 && !phoneIssue(phone)
  const save = () => { setTried(true); if (ok) onSave({ name: name.trim(), phone: normPhone(phone)! }) }
  return (
    <div ref={boxRef} className="invite-editor" role="group" aria-label={`Jugador ${n}`}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancel() } }}>
      {/* PR10-01 · Campos de la casa, con rótulo; el WhatsApp se muestra con espacios */}
      <span className="p10-inv-t" aria-hidden>Jugador {n}</span>
      <div className="player-row p10-pair">
        <HouseInput label="Nombre" inputRef={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre" maxLength={30} aria-label={`Nombre jugador ${n}`}
          aria-invalid={!!nErr || undefined} aria-describedby={nErr ? `err-inv-n-${n}` : undefined} autoComplete="off" enterKeyHint="next" />
        <HouseInput label="WhatsApp" value={phone} onChange={(e) => setPhone(typedPhone(e))} onBlur={() => setPhone(fmtPhone(phone))} placeholder="Con cód. de área" type="tel" inputMode="tel" maxLength={24}
          aria-label={`WhatsApp jugador ${n}`} aria-invalid={!!pErr || undefined} aria-describedby={pErr ? `err-inv-p-${n}` : undefined} autoComplete="off" enterKeyHint="done"
          onKeyDown={(e) => e.key === 'Enter' && save()} />
      </div>
      <div role="alert" className="mj2-errs">
        {nErr && <em className="field-err" id={`err-inv-n-${n}`}>{nErr}</em>}
        {pErr && <em className="field-err" id={`err-inv-p-${n}`}>{pErr}</em>}
      </div>
      <div className="invite-actions">
        {player.name ? <button type="button" className="btn btn-link" onClick={onRemove}>Quitar</button> : <button type="button" className="btn btn-link" onClick={onCancel}>Cancelar</button>}
        <button type="button" className="btn btn-primary btn-sm" onClick={save}>Listo</button>
      </div>
    </div>
  )
}
