import { useEffect, useMemo, useRef, useState } from 'react'
import fotoProfe from '../assets/clase.webp'
import caraLaura from '../assets/profe-laura.webp'
import caraDiego from '../assets/profe-diego.webp'
import caraMartin from '../assets/profe-martin.webp'
import pala from '../assets/pala.webp'
import fotoIni from '../assets/leccion-iniciacion.webp'
import fotoInt from '../assets/leccion-intermedio.webp'
import fotoAva from '../assets/leccion-avanzado.webp'
import fotoMen from '../assets/leccion-menores.webp'
import { flushSync } from 'react-dom'
import { Bell, Check, Loader2, UserMinus, UserRound, Wallet } from 'lucide-react'
import {
  CLASSES, COACHES, COURTS, LEVELS, WEEKDAYS, WEEKDAYS_LONG, actions, classJoinIssue, joinWaitlist, leaveWaitlist, waitlistFor, addDays, blockAt, classEnd, classKey, classPriceOn, fmtDay, fromIso, iso, money, normPhone, slotDate, useStore,
  type ClassSlot, type Level,
} from '../store'
import { ScoreMoment, Sheet, initials, reduced, useReveal } from '../ui'
import { holidayOf } from '../club'
import { ClubLink } from './Club'
import { Dias, Hilo } from './horario'
import './clases.css'
import { MeFields, loadMe, nameIssue, phoneIssue, saveMe } from './Join'

const FOTO: Record<Level, string> = { Iniciación: fotoIni, Intermedio: fotoInt, Avanzado: fotoAva, Menores: fotoMen }
// Retratos de ejemplo de los profes de ejemplo. Un profe cargado en el Panel sin foto muestra la pala, nunca la cara de otro
const CARA: Record<string, string> = { Laura: caraLaura, Diego: caraDiego, Martín: caraMartin }
/** Para quién es cada nivel: se lee al tocarlo, en el lugar del texto general. */
const PARA: Record<Level, [string, string]> = {
  Iniciación: ['Para arrancar.', 'Nunca jugaste o jugás hace poco. Golpes básicos y reglas.'],
  Intermedio: ['Ya jugás seguido.', 'Sostenés el peloteo y querés sumar táctica, volea y bandeja.'],
  Avanzado: ['Competís o jugás torneos.', 'Ritmo de partido: víbora, remate y salidas de pared.'],
  Menores: ['De 8 a 14 años.', 'Chicos y chicas de cualquier nivel, con su grupo.'],
}
const Mayus = (t: string) => t[0].toUpperCase() + t.slice(1)
const lugares = (n: number) => (n === 1 ? 'Queda 1 lugar' : `Quedan ${n} lugares`)

const MINE = 'nexo46-mis-clases'
// R2-clases · CB-6: si la clave guarda algo que no es una lista (o trae basura adentro), se ignora en vez de romper Clases
const myClasses = (): string[] => { try { const v = JSON.parse(localStorage.getItem(MINE) || '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [] } catch { return [] } }
const rememberClass = (id: string) => { try { localStorage.setItem(MINE, JSON.stringify([...new Set([...myClasses(), id])].slice(-30))) } catch {} }

export default function Classes() {
  const store = useStore()
  const [level, setLevel] = useState<Level | 'Todas'>('Todas') // 'Todas' = ningún nivel elegido; se vuelve tocando de nuevo el elegido
  // Los próximos 7 días, empezando hoy
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => iso(addDays(new Date(), i))), [])
  const now = new Date()
  const of = (d: string, lv: Level | 'Todas' = level) => CLASSES.filter((k) => k.weekday === fromIso(d).getDay() && (lv === 'Todas' || k.level === lv)).sort((a, b) => a.time.localeCompare(b.time))
  // PR1: Clases abre en el primer día que todavía tiene una clase por empezar (no en una que ya pasó)
  const ahead = (d: string, k: ClassSlot) => slotDate(d, k.time) > now && !blockAt(store.blocks, k.courtId, d, k.time)
  const [day, setDay] = useState(() => days.find((d) => of(d, 'Todas').some((k) => ahead(d, k))) ?? days[0])
  const [profe, setProfe] = useState('')
  const [open, setOpen] = useState<{ k: ClassSlot; date: string } | null>(null)
  const ref = useReveal<HTMLDivElement>()
  const price = classPriceOn(store.settings, day)
  // Las que se pueden tomar arriba; las que ya empezaron o se suspendieron, al final
  const list = of(day).sort((a, b) => Number(!ahead(day, a)) - Number(!ahead(day, b)))
  const mine = myClasses()
  // MJ1-clases-1 · Tus próximas clases (anotadas en este celular), arriba de todo: sabés a qué te anotaste y te bajás desde ahí
  const myPhone = normPhone(loadMe(store.bookings).phone) ?? ''
  const upcoming = days.flatMap((d) => of(d, 'Todas').filter((k) => slotDate(d, k.time) > now && !blockAt(store.blocks, k.courtId, d, k.time))
    .flatMap((k) => { const key = classKey(k.id, d); const ppl = store.signups[key] ?? []; const i = ppl.findIndex((p) => mine.includes(`${key}~${p.at}`)); return i >= 0 ? [{ k, d, paid: !!ppl[i].payment }] : [] }))
  const waiting = (key: string) => !!myPhone && waitlistFor(key).some((w) => w.phone === myPhone)
  const caja = useRef<HTMLDivElement>(null)
  const verDia = (d: string) => {
    setDay(d)
    const el = caja.current
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 76, behavior: reduced() ? 'auto' : 'smooth' })
  }
  // Al elegir un nivel, si ese día no tiene, se abre el primero que sí
  const elegirNivel = (x: Level | 'Todas') => {
    setLevel(x)
    if (!of(day, x).some((k) => ahead(day, k))) { const d = days.find((y) => of(y, x).some((k) => ahead(y, k))); if (d) setDay(d) }
  }
  const dias = days.map((d, i) => {
    const ks = of(d), over = ks.length > 0 && !ks.some((k) => ahead(d, k))
    return { id: d, sub: i === 0 ? 'Hoy' : WEEKDAYS[fromIso(d).getDay()], title: String(fromIso(d).getDate()), full: !ks.length,
      extra: !ks.length ? undefined : over ? 'Ya fue' : ks.length > 1 ? `${ks.length} clases` : ks[0].time,
      label: `${WEEKDAYS_LONG[fromIso(d).getDay()]} ${fromIso(d).getDate()}, ${!ks.length ? 'sin clases' : over ? 'ya terminaron' : ks.length === 1 ? `1 clase, a las ${ks[0].time}` : `${ks.length} clases`}` }
  })
  // Cada profe con sus horarios fijos de la semana, de lunes a domingo, según el nivel elegido (salen de las clases que carga el club en el Panel)
  const profes = [...new Set([...COACHES.map((c) => c.name), ...CLASSES.map((k) => k.coach)])].map((name) => ({
    name,
    turnos: CLASSES.filter((k) => k.coach === name && (level === 'Todas' || k.level === level)).sort((a, b) => (a.weekday || 7) - (b.weekday || 7) || a.time.localeCompare(b.time)).map((k) => {
      const d = days.find((x) => fromIso(x).getDay() === k.weekday)!
      const left = Math.max(0, k.capacity - (store.signups[classKey(k.id, d)] ?? []).length)
      return { k, d, left, estado: blockAt(store.blocks, k.courtId, d, k.time) ? 'Suspendida' : !ahead(d, k) ? 'Ya fue' : left === 0 ? 'Completa' : left === 1 ? '1 lugar' : `${left} lugares` }
    }),
  })).filter((p) => CLASSES.some((k) => k.coach === p.name))
  // El elegido; si no da el nivel que se está mirando, el primero que sí
  const porFila = [1, 2, 4].includes(profes.length) ? Math.min(2, profes.length) : 3
  const elegido = profes.find((p) => p.name === profe && p.turnos.length) ?? profes.find((p) => p.turnos.length)
  // La pelota cae en tu lugar o en el primero libre
  const libre = list.some((k) => ahead(day, k) && (store.signups[classKey(k.id, day)] ?? []).length < k.capacity) || upcoming.some((u) => u.d === day)

  return (
    <div ref={ref} className="nx el cl">
      <header className="view-head el-cabeza">
        <img src={fotoProfe} alt="" width={900} height={964} decoding="async" />
        <div className="el-ancho">
          <h1><span>Clases</span> <span>con profe</span></h1>
          <div className="el-modos" role="group" aria-label="Nivel">
            {LEVELS.map((x) => <button type="button" key={x} aria-pressed={level === x} onClick={() => elegirNivel(level === x ? 'Todas' : x)}>{x}</button>)}
          </div>
          <div className="el-que" aria-live="polite">
            <p className={level === 'Todas' ? 'on' : ''} aria-hidden={level !== 'Todas'}><b>Una hora y media, de a cuatro por cancha.</b> {money(price)} la clase. ¿No sabés tu nivel? Tocalos y te contamos para quién es cada uno.</p>
            {LEVELS.map((x) => <p key={x} className={level === x ? 'on' : ''} aria-hidden={level !== x}><b>{PARA[x][0]}</b> {PARA[x][1]}{x !== 'Menores' && ' Si dudás entre dos, elegí el más bajo.'} Tocalo de nuevo para ver todas las clases.</p>)}
          </div>
        </div>
      </header>

      {elegido && (
        <section className="cl-profes" aria-labelledby="cl-lp">
          <div className="cl-lp">
            <h2 id="cl-lp">Los profes</h2>
            <p>Tocá a cada uno y mirá sus horarios fijos.</p>
          </div>
          <div className="cl-caras" role="group" aria-label="Profe">
            {profes.map(({ name, turnos }, i) => (
              <button type="button" key={name} className={`${i % porFila ? '' : 'is-izq'} ${i % porFila === porFila - 1 || i === profes.length - 1 ? 'is-der' : ''} ${name.length > 8 ? 'is-largo' : ''}`} style={{ flexBasis: `${100 / porFila - 1}%` }} aria-pressed={name === elegido.name} disabled={!turnos.length} onClick={() => setProfe(name)}
                aria-label={`${name}: ${turnos.length ? turnos.map(({ k }) => WEEKDAYS_LONG[k.weekday]).join(', ') : 'sin clases de este nivel'}`}>
                <i><img className={CARA[name] ? undefined : 'is-pala'} src={CARA[name] ?? pala} alt="" width={468} height={650} decoding="async" /></i>
                <b>{name}</b>
                <small>{turnos.length ? [...new Set(turnos.map(({ k }) => WEEKDAYS[k.weekday]))].join(', ') : 'Otro nivel'}</small>
              </button>
            ))}
          </div>
          <ul key={elegido.name + level} className="cl-turnos" aria-label={`Horarios de ${elegido.name}`}>
            {elegido.turnos.map(({ k, d, left, estado }) => (
              <li key={k.id}>
                <button type="button" aria-label={`${elegido.name}, ${WEEKDAYS_LONG[k.weekday]} a las ${k.time}, ${k.level}. ${fmtDay(d)}: ${estado.toLowerCase()}`} onClick={() => verDia(d)}>
                  <strong>{k.time}</strong>
                  <span><b>{WEEKDAYS_LONG[k.weekday]}</b><small>{k.level}</small></span>
                  <em className={!ahead(d, k) || !left ? 'is-llena' : ''}>{estado}</em>
                  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.6" /></svg>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* MJ1-clases-1 · A qué te anotaste, con la forma de bajarte */}
      {upcoming.length > 0 && (
        <section className="cl-mias" aria-label="Tus clases">
          <h2>Tus clases</h2>
          <ul>
            {upcoming.map(({ k, d, paid }) => (
              <li key={`${k.id}${d}`}>
                <button type="button" onClick={() => setOpen({ k, date: d })} aria-label={`${k.level}, ${fmtDay(d)} ${k.time}, profe ${k.coach}. ${paid ? 'Pagada' : 'Pagás en el club'}. Ver o bajarme`}>
                  <span><b>{Mayus(WEEKDAYS_LONG[fromIso(d).getDay()])} {fromIso(d).getDate()}, {k.time}</b><small>{k.level} con {k.coach}. {paid ? 'Pagada' : 'Pagás en el club'}</small></span>
                  <em>Ver o bajarme</em>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="el-semana" ref={caja}>
        <Dias dias={dias} dia={day} onDia={setDay} label="Día" />
        {/* MJ2-accesibilidad · El cambio de día se anuncia */}
        <h2 className="sr-only" aria-live="polite">Clases del {fmtDay(day)}{level === 'Todas' ? '' : `, ${level}`}: {list.length || 'ninguna'}</h2>
        {holidayOf(day) && list.length > 0 && <p className="cl-aviso" role="status">El {fromIso(day).getDate()}/{fromIso(day).getMonth() + 1} es {holidayOf(day)}. Antes de anotarte, <ClubLink text={`Hola, ¿hay clases el ${fmtDay(day)}?`}>confirmá con el club si hay clase</ClubLink>.</p>}
        {list.length === 0 && <p className="cl-aviso">No hay clases {level === 'Todas' ? '' : `de ${level.toLowerCase()} `}este día. Probá con otro{level === 'Todas' ? '' : ' día o con otro nivel'}.</p>}
        <ul className="cl-lista" key={day}>
          {list.map((k) => {
            const key = classKey(k.id, day), people = store.signups[key] ?? []
            // R1-QA-5 / R3-QA-2 · Con más anotados que cupo cuenta como completa (nunca "Quedan -N" ni "Anotarme")
            const left = Math.max(0, k.capacity - people.length)
            const started = slotDate(day, k.time) <= now, off = blockAt(store.blocks, k.courtId, day, k.time), va = !started && !off
            const yo = people.findIndex((p) => mine.includes(`${key}~${p.at}`))
            return (
              <li key={k.id} className={`cl-clase ${va ? '' : 'is-fuera'}`}>
                <img className={k.level === 'Menores' ? 'cl-men' : undefined} src={FOTO[k.level]} alt="" decoding="async" />
                <div className="cl-datos">
                  <h3>{k.level}</h3>
                  <strong>{k.time}</strong>
                  <p>Hasta las {classEnd(k)}<br />Con {k.coach}, {COURTS.find((c) => c.id === k.courtId)!.name.toLowerCase()}</p>
                </div>
                <div className="cl-pie">
                  <ol aria-label={`${people.length} de ${k.capacity} lugares ocupados`}>
                    {Array.from({ length: Math.max(k.capacity, people.length) }, (_, i) => <li key={i} className={i === yo ? 'yo' : i < people.length ? 'on' : va && i === people.length && yo < 0 ? 'libre' : ''}>{i < people.length && i !== yo && <UserRound size={20} aria-hidden />}</li>)}
                  </ol>
                  <p>{off ? 'Suspendida' : started ? 'Ya empezó' : yo >= 0 ? 'Este lugar es tuyo' : left === 0 ? 'Completa' : lugares(left)}</p>
                  {/* MJ1-clases-3 · Completa no es un botón muerto: te anotás en la lista de espera */}
                  {va && <button type="button" className={`el-ir ${yo >= 0 || left === 0 ? 'is-otro' : ''}`} onClick={() => setOpen({ k, date: day })}
                    aria-label={yo >= 0 ? `Ver tu lugar en la clase de las ${k.time}` : left === 0 ? (waiting(key) ? `En lista de espera para la clase de las ${k.time}` : `Clase completa. Avisame si se libera un lugar en la de las ${k.time}`) : `Anotarme a la clase de las ${k.time}`}>
                    {yo >= 0 ? 'Ver mi lugar' : left > 0 ? 'Anotarme' : waiting(key) ? 'En espera' : 'Avisame'}</button>}
                </div>
              </li>
            )
          })}
        </ul>
        {libre && <Hilo caja={caja} a=".cl-pie :is(.yo, .libre)" clave={`${day}${level}${upcoming.length}`} centro />}
      </div>

      <p className="cl-nota">{classCourts()} Si no podés ir, bajate antes de que empiece para que otro tome el lugar.</p>

      {open && <SignUpSheet k={open.k} date={open.date} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** R1-QA-6 · El texto de la cancha sale de las clases cargadas (la dueña puede pasar una clase a otra cancha). */
function classCourts() {
  const ids = [...new Set(CLASSES.map((k) => k.courtId))]
  const names = ids.map((id) => COURTS.find((c) => c.id === id)?.name ?? id)
  if (!names.length) return ''
  return ids.length === 1 && ids[0] === 'c3' ? 'Las clases se dan en la Cancha 3.' : `Las clases se dan en ${names.length === 1 ? 'la' : 'las'} ${names.join(' y ')}.`
}

function SignUpSheet({ k, date, onClose }: { k: ClassSlot; date: string; onClose: () => void }) {
  const store = useStore()
  const key = classKey(k.id, date)
  const live = store.signups[key] ?? []
  // PR5-05: mientras dice "Procesando pago…" la lista de anotados queda quieta; tu nombre aparece recién en el marcador
  const [frozen, setFrozen] = useState<typeof live | null>(null)
  const people = frozen ?? live
  const price = classPriceOn(store.settings, date) // R1-QA-4: el precio vigente en esa fecha
  // PR6-01: tus datos vienen precargados de este celular
  const [me] = useState(() => loadMe(store.bookings))
  const [name, setName] = useState(me.name)
  const [phone, setPhone] = useState(me.phone)
  const [tried, setTried] = useState(false)
  const mine = myClasses()
  const myIdx = live.findIndex((p) => mine.includes(`${key}~${p.at}`))
  // PR6-02: si ya estás anotado, la hoja es "Tu lugar" (sin formulario); si se llenó, tampoco hay formulario
  const [stage, setStage] = useState<'form' | 'paying' | 'done' | 'full' | 'mine' | 'left' | 'waiting' | 'started'>(() =>
    myIdx >= 0 ? 'mine' : live.length >= k.capacity ? (normPhone(me.phone) && waitlistFor(key).some((w) => w.phone === normPhone(me.phone)) ? 'waiting' : 'full') : 'form')
  const [waitPos, setWaitPos] = useState(() => { const ph = normPhone(me.phone); const i = ph ? waitlistFor(key).findIndex((w) => w.phone === ph) : -1; return i + 1 })
  const [paid, setPaid] = useState(false)
  const [was, setWas] = useState(0) // PR2: cuántos había antes de anotarme, para el marcador
  const [askLeave, setAskLeave] = useState(false)
  const okName = !nameIssue(name), okPhone = !phoneIssue(phone) // MJ2-accesibilidad · mismas reglas que muestra MeFields
  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  // R2-clases · CB-2: ese WhatsApp ya tiene un lugar en esta clase
  const [dup, setDup] = useState(false)
  // R2-clases · CB-5: cuando cambia la etapa, el foco va al título nuevo de la hoja (no se pierde en <body>)
  const mark = useRef<HTMLSpanElement>(null)
  const firstStage = useRef(true)
  useEffect(() => {
    if (firstStage.current) { firstStage.current = false; return }
    if (stage === 'paying') return
    const panel = mark.current?.closest('.sheet')
    const a = document.activeElement
    if (!panel || (a && a !== document.body && panel.contains(a) && a.isConnected)) return
    const t = panel.querySelector<HTMLElement>('.sheet-head h3')
    if (t) { if (!t.hasAttribute('tabindex')) t.tabIndex = -1; t.focus({ preventScroll: true }) }
  }, [stage])
  // R2-clases · CB-5: Tab y Shift+Tab dan la vuelta dentro de la hoja (no pasan por <body> ni por la página de atrás)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.defaultPrevented) return
      const panel = mark.current?.closest('.sheet')
      if (!panel) return
      const all = [...panel.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null || x.getClientRects().length)
      if (!all.length) return
      const first = all[0], last = all[all.length - 1], a = document.activeElement as HTMLElement | null
      const inside = !!a && panel.contains(a)
      if (e.shiftKey ? (!inside || a === first) : (!inside || a === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // Si se cierra la hoja mientras dice "Procesando pago…", no se anota ni se cobra a nadie
  const payTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(payTimer.current), [])
  const close = () => { window.clearTimeout(payTimer.current); onClose() }

  const join = (pay: boolean) => {
    if (stage === 'paying') return
    setTried(true)
    if (!okName) return nameRef.current?.focus()
    if (!okPhone) return phoneRef.current?.focus()
    saveMe({ name, phone })
    // R2-clases · CB-2/CB-4: antes de cobrar, se mira si ya empezó o si ese WhatsApp ya está anotado
    const pre = classJoinIssue(k.id, date, normPhone(phone)!)
    if (pre === 'started') return setStage('started')
    if (pre === 'dup') { setDup(true); return phoneRef.current?.focus() }
    setDup(false)
    const go = () => {
      const before = store.signups[key] ?? []
      setFrozen(before) // congela la lista en el mismo paso en que entra el anotado: no hay cuadro con tu nombre antes del marcador
      setWas(before.length)
      const ok = actions.signUp(k.id, date, { name: name.trim(), phone: normPhone(phone)! }, pay ? 'mercadopago' : undefined)
      if (!ok) {
        setFrozen(null)
        const why = classJoinIssue(k.id, date, normPhone(phone)!)
        if (why === 'dup') { setDup(true); return setStage('form') }
        return setStage(why === 'started' ? 'started' : 'full')
      }
      rememberClass(`${key}~${ok}`)
      setPaid(pay)
      setStage('done')
    }
    // flushSync: el anotado nuevo (del store) y el paso "Anotado" entran en el mismo cuadro, no en dos
    if (pay) { setStage('paying'); payTimer.current = window.setTimeout(() => flushSync(go), 1100) } else go()
  }
  // MJ1-clases-3 · Lista de espera: mismos datos que para anotarse
  const wait = () => {
    setTried(true)
    if (!okName) return nameRef.current?.focus()
    if (!okPhone) return phoneRef.current?.focus()
    saveMe({ name, phone })
    if (classJoinIssue(k.id, date, normPhone(phone)!) === 'started') return setStage('started') // R2-clases · CB-4
    setWaitPos(joinWaitlist(key, { name: name.trim(), phone: normPhone(phone)! }))
    setStage('waiting')
  }
  const unwait = () => { leaveWaitlist(key, normPhone(phone) ?? ''); setWaitPos(0); setStage('full') }
  const [leftPaid, setLeftPaid] = useState(0) // lo que ya había pagado quien se bajó
  const leave = () => { if (myIdx < 0) return; const p = live[myIdx].payment; setLeftPaid(p ? p.amount ?? price : 0); actions.leaveClass(key, myIdx); setAskLeave(false); setStage('left') }

  const when = `${fmtDay(date)} · ${k.time} a ${classEnd(k)}`
  const where = COURTS.find((c) => c.id === k.courtId)!.name
  const title = stage === 'done' ? '¡Anotado!' : stage === 'mine' ? 'Tu lugar' : stage === 'left' ? 'Te bajaste' : stage === 'full' ? (frozen ? 'Se completó' : 'Clase completa') : stage === 'waiting' ? 'En lista de espera' : stage === 'started' ? 'La clase ya empezó' : 'Anotarme a la clase'
  const you = myIdx >= 0 ? live[myIdx] : null
  return (
    <Sheet open onClose={close} title={title} footer={
      // R3-VERIF3-1 · El botón principal va en el pie fijo (como Reservar): con el teclado abierto sigue a la vista
      stage === 'full' ? <button type="submit" form="cls-wait" className="btn btn-primary btn-lg btn-block"><Bell size={18} /> Avisame si se libera</button>
        : stage === 'form' || stage === 'paying' ? <button type="button" className="btn btn-mp btn-lg btn-block" onClick={() => join(true)} disabled={stage === 'paying'}>
            {stage === 'paying' ? <><Loader2 className="spin" size={18} /> Procesando pago…</> : <><Wallet size={20} aria-hidden /> Anotarme y pagar {money(price)}</>}
          </button> : undefined}>
      <span ref={mark} hidden />
      {/* PR6-05: en el marcador la fecha va en el zócalo del tablero; acá arriba no se repite */}
      {stage !== 'done' && (
        <div className="checkout-amount class-sheet-amount">
          <small>{k.level} · Profe {k.coach}</small>
          <strong>{when}</strong>
          <span>{money(price)} la clase · {where}</span>
        </div>
      )}

      {stage === 'started' && (
        <>
          <p className="class-left-msg" role="alert">Esta clase ya empezó y no se puede anotar nadie más. Elegí otra clase de la lista.</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={onClose}>Ver otras clases</button>
        </>
      )}

      {stage === 'full' && (
        <form id="cls-wait" className="ed-class-form" noValidate onSubmit={(e) => { e.preventDefault(); wait() }}>
          <p className="note card" role="alert">{frozen ? 'Justo se ocupó el último lugar.' : `Los ${k.capacity} lugares están ocupados.`} Dejá tus datos y te avisamos por WhatsApp si alguien se baja.</p>
          <MeFields name={name} phone={phone} setName={setName} setPhone={setPhone} tried={tried} nameRef={nameRef} phoneRef={phoneRef} />
          <p className="hint center">No pagás nada hasta tener el lugar.</p>
        </form>
      )}

      {stage === 'waiting' && (
        <>
          <p className="class-left-msg" role="status">Estás en la lista de espera{waitPos > 0 ? ` (puesto ${waitPos})` : ''}. Si se libera un lugar, el club te escribe por WhatsApp para confirmarlo.</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={onClose}><Check size={20} aria-hidden /> Listo</button>
          <button className="btn btn-ghost-dark btn-lg btn-block class-later" onClick={unwait}>Salir de la lista de espera</button>
        </>
      )}

      {stage === 'mine' && you && (
        <>
          <div className="class-you" role="status">
            <span className="class-you-k">Tu lugar · {myIdx + 1} de {k.capacity}</span>
            <strong>{you.name}</strong>
            {you.payment
              ? <span className="class-you-st is-paid"><Check size={16} /> Pagado con Mercado Pago</span>
              : <span className="class-you-st">Pagás {money(price)} en el club antes de empezar</span>}
          </div>
          <ClassPeople people={live} cap={k.capacity} me={myIdx} kids={k.level === 'Menores'} />
          <button className="btn btn-primary btn-lg btn-block" onClick={onClose}><Check size={20} aria-hidden /> Listo</button>
          {askLeave
            ? <button className="btn btn-due btn-lg btn-block" data-confirm autoFocus onBlur={() => setAskLeave(false)} onClick={leave}><UserMinus size={18} /> Sí, bajarme de la clase</button>
            : <button className="btn btn-ghost-dark btn-lg btn-block class-later" onClick={() => setAskLeave(true)}><UserMinus size={18} /> Bajarme de la clase</button>}
          <p className="hint center">{askLeave ? 'Tocá de nuevo para confirmar. Tu lugar queda libre para otro.' : 'Si no podés ir, bajate antes de que empiece para que otro tome el lugar.'}{you.payment ? ` Ya pagaste ${money(you.payment.amount ?? price)}: el club te dice cómo seguir.` : ''}</p>
        </>
      )}

      {stage === 'left' && (
        <>
          <p className="class-left-msg" role="status">Listo, liberaste tu lugar. {k.capacity - live.length === 1 ? 'Queda 1 lugar' : `Quedan ${Math.max(0, k.capacity - live.length)} lugares`} en la clase.</p>
          {leftPaid > 0 && <p className="r22-paid-note">Pagaste {money(leftPaid)} por esta clase. <ClubLink text={`Hola, soy ${you?.name ?? name.trim()}. Me bajé de la clase de ${k.level} del ${when} y ya la había pagado (${money(leftPaid)}). ¿Cómo seguimos?`}>Escribile al club</ClubLink> para ver cómo seguir.</p>}
          <button className="btn btn-primary btn-lg btn-block" onClick={onClose}><Check size={20} aria-hidden /> Listo</button>
        </>
      )}

      {(stage === 'form' || stage === 'paying') && (
        // R2-clases · CB-8: es un formulario: Enter (o "Ir" del teclado del celular) en el último campo anota pagando en el club
        <form className="ed-class-form" noValidate onSubmit={(e) => { e.preventDefault(); if (stage === 'form') join(false) }}>
          {people.length > 0 && <ClassPeople people={people} cap={k.capacity} me={-1} kids={k.level === 'Menores'} />}
          <MeFields name={name} phone={phone} setName={setName} setPhone={(v) => { setPhone(v); setDup(false) }} tried={tried} nameRef={nameRef} phoneRef={phoneRef}
            hint={k.level === 'Menores' ? 'Anotá el nombre del chico o la chica (8 a 14 años) y el WhatsApp de un adulto. Quedan guardados en este celular.' : 'El WhatsApp es para avisarte si la clase cambia o se suspende. Quedan guardados en este celular.'} />
          {dup && <p className="note card ed-class-dup" role="alert">Ya hay un lugar en esta clase con ese WhatsApp. Para verlo o bajarte, abrí «Tus clases» en el celular con el que te anotaste, o <ClubLink text={`Hola, ya hay alguien anotado con mi WhatsApp en la clase del ${when}.`}>escribile al club</ClubLink>.</p>}
          <button type="submit" className="btn btn-ghost-dark btn-lg btn-block class-later" disabled={stage === 'paying'}>Anotarme y pagar en el club</button>
          <p className="hint center">Demo: el pago es simulado, no se cobra nada.</p>
        </form>
      )}

      {stage === 'done' && (
        <ScoreMoment lit={Array.from({ length: k.capacity }, (_, i) => i < was)} fresh={[was]} unit="Anotados"
          caption={`${k.level} · ${when}\u00a0hs`} names={live.map((p, i) => (k.level === 'Menores' && i !== was ? '' : initials(p.name)))}>
          <h3 className="mo-title p6-mo p15-clase">Te esperamos, {name.trim().split(' ')[0]}</h3>
          <div className="mo-rest">
            <p className="muted">Profe {k.coach} · {where}. {paid ? 'Tu lugar está pago.' : `Pagás ${money(price)} en el club antes de empezar.`} Si no podés ir, bajate desde «Tus clases», en esta misma pantalla.</p>
            <button className="btn btn-primary btn-lg btn-block" onClick={onClose}><Check size={20} aria-hidden /> Listo</button>
          </div>
        </ScoreMoment>
      )}
    </Sheet>
  )
}

/** Quiénes ya están anotados (vos, marcado). En Menores no se muestran los nombres de los demás chicos. */
function ClassPeople({ people, cap, me, kids }: { people: { name: string; payment?: unknown }[]; cap: number; me: number; kids: boolean }) {
  return (
    <div className="class-people">
      <h4 className="label">Ya anotados ({people.length} de {cap})</h4>
      {(!kids || me >= 0) && <ul>
        {people.map((p, i) => kids && i !== me ? null : (
          <li key={i} className={i === me ? 'is-me' : ''}>
            {/* PR15-03 · Cada anotado con su ficha de iniciales, como en el marcador */}
            <b className="p15-ini" aria-hidden>{initials(p.name)}</b>
            <span>{p.name}{i === me && <span className="tag">Vos</span>}</span>
            {p.payment ? <small className="ok-text">Pagó</small> : <small>Paga en el club</small>}
          </li>
        ))}
      </ul>}
      {kids && <p className="hint">Son chicos y chicas: los nombres los ve solo el club.</p>}
    </div>
  )
}
