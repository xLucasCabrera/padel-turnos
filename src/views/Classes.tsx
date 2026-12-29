import { useEffect, useMemo, useRef, useState } from 'react'
import fotoProfe from '../assets/clase.webp'
import fotoIni from '../assets/clases-iniciacion.webp'
import fotoAva from '../assets/clases-avanzado.webp'
import fotoMen from '../assets/clases-menores.webp'
import { flushSync } from 'react-dom'
import { ArrowRight, Bell, Check, ChevronRight, Loader2, UserMinus, UserPlus, Wallet } from 'lucide-react'
import {
  CLASSES, COURTS, LEVELS, WEEKDAYS, actions, classJoinIssue, joinWaitlist, leaveWaitlist, waitlistFor, addDays, blockAt, classEnd, classKey, classPriceOn, fmtDay, fromIso, iso, money, normPhone, slotDate, useStore,
  type ClassSlot, type Level,
} from '../store'
import { ScoreMoment, Sheet, initials, useReveal } from '../ui'
import { holidayOf } from '../club'
import { ClubLink } from './Club'
import { MeFields, loadMe, nameIssue, phoneIssue, saveMe } from './Join'

const LEVEL_TEXT: Record<Level, string> = {
  Iniciación: 'Para arrancar: golpes básicos y reglas.',
  Intermedio: 'Ya jugás: táctica, volea y bandeja.',
  Avanzado: 'Ritmo de partido: víbora, remate y salidas de pared.',
  Menores: 'Chicos y chicas de 8 a 14 años.',
}

const MINE = 'nexo46-mis-clases'
// R2-clases · CB-6: si la clave guarda algo que no es una lista (o trae basura adentro), se ignora en vez de romper Clases
const myClasses = (): string[] => { try { const v = JSON.parse(localStorage.getItem(MINE) || '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [] } catch { return [] } }
const rememberClass = (id: string) => { try { localStorage.setItem(MINE, JSON.stringify([...new Set([...myClasses(), id])].slice(-30))) } catch {} }

/**
 * PR5-03: fila de fichas que se desliza. Marca de qué lado sigue habiendo fichas (data-more = "l", "r", "lr" o ""),
 * y la hoja premium-pagar.css pone un degradé en ese borde: nada queda cortado en seco.
 */
function useEdgeFade<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const cue = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const mark = () => {
      const l = el.scrollLeft > 2, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
      const v = `${l ? 'l' : ''}${r ? 'r' : ''}`
      if (el.dataset.more !== v) el.dataset.more = v
      // PR9-05 · La flecha va pegada al borde derecho de la fila (se ubica con la fila, no con el CSS de cada pantalla)
      const c = cue.current
      if (c) {
        c.hidden = !r
        c.style.top = `${el.offsetTop}px`; c.style.height = `${el.offsetHeight}px`
        c.style.left = `${el.offsetLeft + el.offsetWidth - c.offsetWidth}px`
      }
    }
    mark()
    el.addEventListener('scroll', mark, { passive: true })
    const ro = new ResizeObserver(mark)
    ro.observe(el)
    if (el.parentElement) ro.observe(el.parentElement)
    return () => { el.removeEventListener('scroll', mark); ro.disconnect() }
  }, [])
  return [ref, cue] as const
}

/** PR9-05 · Las filas de fichas ya no cortan sin avisar: además del degradé, una flecha lima en el borde dice que hay más.
 *  Al tocarla, la fila avanza. Es solo una ayuda visual: con teclado se recorren las fichas (el lector no la anuncia). */
function MoreCue({ row, cue }: { row: React.RefObject<HTMLElement>; cue: React.RefObject<HTMLButtonElement> }) {
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    <button ref={cue} type="button" className="p9-more" aria-hidden tabIndex={-1} hidden
      onClick={() => { const r = row.current; if (r) r.scrollBy({ left: r.clientWidth * 0.6, behavior: smooth ? 'smooth' : 'auto' }) }}>
      <ChevronRight size={20} strokeWidth={2.5} />
    </button>
  )
}

export default function Classes() {
  const store = useStore()
  const [level, setLevel] = useState<Level | 'Todas'>('Todas')
  // Los próximos 7 días, empezando hoy
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => iso(addDays(new Date(), i))), [])
  const now = new Date()
  const of = (d: string, lv: Level | 'Todas' = level) => CLASSES.filter((k) => k.weekday === fromIso(d).getDay() && (lv === 'Todas' || k.level === lv)).sort((a, b) => a.time.localeCompare(b.time))
  // PR1: Clases abre en el primer día que todavía tiene una clase por empezar (no en una que ya pasó)
  const ahead = (d: string, k: ClassSlot) => slotDate(d, k.time) > now && !blockAt(store.blocks, k.courtId, d, k.time)
  const [day, setDay] = useState(() => days.find((d) => of(d, 'Todas').some((k) => ahead(d, k))) ?? days[0])
  const [open, setOpen] = useState<{ k: ClassSlot; date: string } | null>(null)
  const ref = useReveal<HTMLDivElement>([day, level])
  const price = classPriceOn(store.settings, day)
  // Las que se pueden tomar arriba; las que ya empezaron o se suspendieron, al final
  const list = of(day).sort((a, b) => Number(!ahead(day, a)) - Number(!ahead(day, b)))
  const mine = myClasses()
  // MJ1-clases-1 · Tus próximas clases (anotadas en este celular), arriba de todo: sabés a qué te anotaste y te bajás desde ahí
  const myPhone = normPhone(loadMe(store.bookings).phone) ?? ''
  const upcoming = days.flatMap((d) => of(d, 'Todas').filter((k) => slotDate(d, k.time) > now && !blockAt(store.blocks, k.courtId, d, k.time))
    .flatMap((k) => { const key = classKey(k.id, d); const ppl = store.signups[key] ?? []; const i = ppl.findIndex((p) => mine.includes(`${key}~${p.at}`)); return i >= 0 ? [{ k, d, paid: !!ppl[i].payment }] : [] }))
  const waiting = (key: string) => !!myPhone && waitlistFor(key).some((w) => w.phone === myPhone)
  // PR6-06: el listado cierra con el día siguiente que tiene clases (no queda media pantalla vacía)
  const nextDay = days.slice(days.indexOf(day) + 1).find((d) => of(d).some((k) => ahead(d, k)))
  const [levelsRef, levelsCue] = useEdgeFade<HTMLDivElement>()
  const [daysRef, daysCue] = useEdgeFade<HTMLDivElement>()

  return (
    <div ref={ref} className="view classes">
      <header className="view-head" data-anim>
        <div className="ed-head-foto" aria-hidden><img key={level} src={level === 'Iniciación' ? fotoIni : level === 'Avanzado' ? fotoAva : level === 'Menores' ? fotoMen : fotoProfe} alt="" width={780} height={975} decoding="async" /></div>
        <h1 className="view-title">Clases</h1>
        <p className="muted">Clases de 1 hora con profe, de a 4 por cancha. Elegí el día, anotate y pagá tu lugar: {money(price)} la clase.</p>
      </header>

      <div ref={levelsRef} className="seg-plain class-levels" role="group" aria-label="Nivel" data-anim>
        {(['Todas', ...LEVELS] as const).map((x) => <button key={x} className="chip" aria-pressed={level === x} onClick={() => setLevel(x)}>{x}</button>)}
      </div>
      <MoreCue row={levelsRef} cue={levelsCue} />
      {/* MJ1-clases-2 · Cómo saber qué nivel te toca, plegado para no alargar la pantalla */}
      <details className="mj1-lv" data-anim>
        <summary>¿Qué nivel me toca?</summary>
        <ul>
          <li><b>Iniciación</b> Nunca jugaste o jugás hace poco y todavía te cuesta pasarla.</li>
          <li><b>Intermedio</b> Jugás partidos seguido y sostenés el peloteo.</li>
          <li><b>Avanzado</b> Competís o jugás torneos; querés pulir golpes de ataque.</li>
          <li><b>Menores</b> Chicos y chicas de 8 a 14 años, cualquier nivel.</li>
        </ul>
        <p>Si dudás entre dos, elegí el más bajo: el profe te reubica después de la primera clase.</p>
      </details>

      {upcoming.length > 0 && (
        <section className="mj1-mine" aria-label="Tus clases" data-anim>
          <h2 className="label">Tus clases</h2>
          <ul>
            {upcoming.map(({ k, d, paid }) => (
              <li key={`${k.id}${d}`}>
                <button type="button" onClick={() => setOpen({ k, date: d })} aria-label={`${k.level}, ${fmtDay(d)} ${k.time}, profe ${k.coach}. ${paid ? 'Pagada' : 'Pagás en el club'}. Ver o bajarme`}>
                  <span><strong>{fmtDay(d)} · {k.time}</strong><small>{k.level} · Profe {k.coach} · {paid ? 'Pagada' : 'Pagás en el club'}</small></span>
                  <em>Ver o bajarme</em>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div ref={daysRef} className="class-days" role="group" aria-label="Día" data-anim>
        {days.map((d, i) => {
          const n = of(d).length
          // PR6-04: si hoy ya no queda ninguna clase por empezar, HOY lo dice (por eso Clases abre en el día siguiente)
          const over = n > 0 && !of(d).some((k) => ahead(d, k))
          // PR9-06 · Un día sin clases se ve apagado (como los horarios ocupados) y lo dice: "Sin clases" en vez de "—"
          const txt = over ? (n === 1 ? 'Terminó' : 'Terminaron') : n ? `${n} ${n === 1 ? 'clase' : 'clases'}` : 'Sin clases'
          return (
            <button key={d} className={`chip class-day ${over ? 'is-over' : ''} ${n ? '' : 'p9-none'}`} aria-pressed={day === d} onClick={() => setDay(d)}
              aria-label={`${fmtDay(d)}, ${over ? `${n === 1 ? 'la clase ya terminó' : 'las clases ya terminaron'}` : n ? `${n} ${n === 1 ? 'clase' : 'clases'}` : 'sin clases'}`}>
              <span>{i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : WEEKDAYS[fromIso(d).getDay()]}</span>
              <strong>{fromIso(d).getDate()}</strong>
              <small>{txt}</small>
            </button>
          )
        })}
      </div>
      <MoreCue row={daysRef} cue={daysCue} />
      {/* ED-F3 · Franja de la red: corte entre el selector y la lista de clases */}

      {/* MJ2-accesibilidad · Título (oculto a la vista) entre "Clases" y cada profe, y el cambio de día se anuncia */}
      <h2 className="sr-only" aria-live="polite">Clases del {fmtDay(day)}{level === 'Todas' ? '' : ` · ${level}`}: {list.length === 0 ? 'ninguna' : list.length}</h2>
      {holidayOf(day) && list.length > 0 && <p className="r22-hol" role="status">El {fromIso(day).getDate()}/{fromIso(day).getMonth() + 1} es {holidayOf(day)}: antes de anotarte, <ClubLink text={`Hola, ¿hay clases el ${fmtDay(day)}?`}>confirmá con el club si hay clase</ClubLink>.</p>}
      {list.length === 0 && <p className="card occ-empty" data-anim>No hay clases {level === 'Todas' ? '' : `de ${level.toLowerCase()} `}este día. Probá con otro día{level === 'Todas' ? '' : ' o con otro nivel'}.</p>}

      <ul className="class-list">
        {list.map((k) => {
          const key = classKey(k.id, day)
          const people = store.signups[key] ?? []
          // R1-QA-5 / R3-QA-2 · Con más anotados que cupo cuenta como completa (nunca "Quedan -N" ni "Anotarme")
          const left = Math.max(0, k.capacity - people.length)
          const started = slotDate(day, k.time) <= now
          const off = blockAt(store.blocks, k.courtId, day, k.time)
          const isMine = people.some((p) => mine.includes(`${key}~${p.at}`)) // PR6-02: si te bajaste, deja de decir "Anotado"
          const st = off ? 'off' : started ? 'past' : left === 0 ? 'full' : left === 1 ? 'few' : 'ok'
          return (
            <li key={k.id} className={`card class-card ${left === 0 ? 'full' : ''} ${started || off ? 'past' : ''} ${isMine ? 'mine' : ''}`} data-lv={k.level} data-anim>
              <div className="class-time">
                <strong>{k.time}</strong>
                <small>Hasta {classEnd(k)}</small>
              </div>
              <div className="class-info">
                <span className="class-level">{k.level}</span>
                {/* PR22-01 · El profe con su ficha de marcador (inicial); el nombre lo lee el h3 */}
                <h3><b className="p22-coach" aria-hidden>{k.coach.charAt(0)}</b>Profe {k.coach}</h3>
                <p>{LEVEL_TEXT[k.level]}</p>
                <small>{COURTS.find((c) => c.id === k.courtId)!.name}</small>
              </div>
              <div className="class-side">
                <div className={`class-spots ${left === 0 && !started && !off ? 'fx-full' : ''}`} aria-label={`${people.length} de ${k.capacity} lugares ocupados`}>
                  {Array.from({ length: k.capacity }, (_, i) => <i key={i} className={i < people.length ? 'on' : ''} />)}
                  {/* PR15-02 · El cupo como marcador: la cuenta al lado de los casilleros (el lector ya la tiene en el aria-label) */}
                  <b className="p15-of" aria-hidden>{people.length}/{k.capacity}</b>
                </div>
                <small className={`class-left st-${st}`}>{off ? 'Suspendida' : started ? 'Ya empezó' : left === 0 ? 'Completa' : left === 1 ? 'Queda 1 lugar' : `Quedan ${left} lugares`}</small>
                {/* MJ1-clases-3 · Completa ya no es un botón muerto: te anotás en la lista de espera */}
                {!started && !off && (isMine
                  ? <button className="btn btn-sm btn-ghost-dark" onClick={() => setOpen({ k, date: day })} aria-label={`Anotado. Ver tu lugar en la clase de las ${k.time}`}><Check size={16} /> Anotado</button>
                  : left === 0
                    ? <button className="btn btn-sm btn-ghost-dark mj1-wait" onClick={() => setOpen({ k, date: day })} aria-label={waiting(key) ? `En lista de espera para la clase de las ${k.time}` : `Clase completa. Avisame si se libera un lugar en la de las ${k.time}`}>
                        <Bell size={16} /> {waiting(key) ? 'En espera' : 'Avisame'}</button>
                    : <button className="btn btn-sm btn-primary" onClick={() => setOpen({ k, date: day })}><UserPlus size={17} aria-hidden /> Anotarme</button>)}
              </div>
            </li>
          )
        })}
      </ul>

      {nextDay && (
        <button className="class-next" data-anim onClick={() => { setDay(nextDay); requestAnimationFrame(() => daysRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })) }}>
          <span><small>Siguiente día con clases</small><strong>{fmtDay(nextDay)} · {of(nextDay).length} {of(nextDay).length === 1 ? 'clase' : 'clases'}</strong></span>
          <span className="dock-go" aria-hidden><ArrowRight size={18} /></span>
        </button>
      )}

      <p className="hint class-foot" data-anim>{classCourts()} Si no podés ir, bajate antes de que empiece para que otro tome el lugar.</p>

      {open && <SignUpSheet k={open.k} date={open.date} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** R1-QA-6 · El texto de la cancha sale de las clases cargadas (la dueña puede pasar una clase a otra cancha). */
function classCourts() {
  const ids = [...new Set(CLASSES.map((k) => k.courtId))]
  const names = ids.map((id) => COURTS.find((c) => c.id === id)?.name ?? id)
  if (!names.length) return ''
  return ids.length === 1 && ids[0] === 'c3' ? 'Las clases se dan en la Cancha 3 (techada).' : `Las clases se dan en ${names.length === 1 ? 'la' : 'las'} ${names.join(' y ')}.`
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
