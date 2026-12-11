import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, CreditCard, Loader2, ShieldCheck, Store, UserMinus } from 'lucide-react'
import {
  CLASSES, COURTS, LEVELS, WEEKDAYS, actions, addDays, blockAt, classEnd, classKey, classPrice, fmtDay, fromIso, iso, money, normPhone, slotDate, useStore,
  type ClassSlot, type Level,
} from '../store'
import { ScoreMoment, Sheet, initials, useReveal } from '../ui'

const LEVEL_TEXT: Record<Level, string> = {
  Iniciación: 'Para arrancar: golpes básicos y reglas.',
  Intermedio: 'Ya jugás: táctica, volea y bandeja.',
  Avanzado: 'Ritmo de partido: víbora, remate y salidas de pared.',
  Menores: 'Chicos y chicas de 8 a 14 años.',
}

const MINE = 'nexo46-mis-clases'
const myClasses = (): string[] => { try { return JSON.parse(localStorage.getItem(MINE) || '[]') } catch { return [] } }
const rememberClass = (id: string) => { try { localStorage.setItem(MINE, JSON.stringify([...new Set([...myClasses(), id])].slice(-30))) } catch {} }

/**
 * PR5-03: fila de fichas que se desliza. Marca de qué lado sigue habiendo fichas (data-more = "l", "r", "lr" o ""),
 * y la hoja premium-pagar.css pone un degradé en ese borde: nada queda cortado en seco.
 */
function useEdgeFade<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const mark = () => {
      const l = el.scrollLeft > 2, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
      const v = `${l ? 'l' : ''}${r ? 'r' : ''}`
      if (el.dataset.more !== v) el.dataset.more = v
    }
    mark()
    el.addEventListener('scroll', mark, { passive: true })
    const ro = new ResizeObserver(mark)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', mark); ro.disconnect() }
  }, [])
  return ref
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
  const price = classPrice(store.settings)
  // Las que se pueden tomar arriba; las que ya empezaron o se suspendieron, al final
  const list = of(day).sort((a, b) => Number(!ahead(day, a)) - Number(!ahead(day, b)))
  const mine = myClasses()
  const levelsRef = useEdgeFade<HTMLDivElement>()
  const daysRef = useEdgeFade<HTMLDivElement>()

  return (
    <div ref={ref} className="view classes">
      <header className="view-head" data-anim>
        <h1 className="view-title">Clases</h1>
        <p className="muted">Clases de 1 hora con profe, de a 4 por cancha. Elegí el día, anotate y pagá tu lugar: {money(price)} la clase.</p>
      </header>

      <div ref={levelsRef} className="seg-plain class-levels" role="group" aria-label="Nivel" data-anim>
        {(['Todas', ...LEVELS] as const).map((x) => <button key={x} className="chip" aria-pressed={level === x} onClick={() => setLevel(x)}>{x}</button>)}
      </div>

      <div ref={daysRef} className="class-days" role="group" aria-label="Día" data-anim>
        {days.map((d, i) => {
          const n = of(d).length
          return (
            <button key={d} className="chip class-day" aria-pressed={day === d} onClick={() => setDay(d)} aria-label={`${fmtDay(d)}, ${n} ${n === 1 ? 'clase' : 'clases'}`}>
              <span>{i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : WEEKDAYS[fromIso(d).getDay()]}</span>
              <strong>{fromIso(d).getDate()}</strong>
              <small>{n ? `${n} ${n === 1 ? 'clase' : 'clases'}` : '—'}</small>
            </button>
          )
        })}
      </div>

      {list.length === 0 && <p className="card occ-empty" data-anim>No hay clases {level === 'Todas' ? '' : `de ${level.toLowerCase()} `}este día. Probá con otro día{level === 'Todas' ? '' : ' o con otro nivel'}.</p>}

      <ul className="class-list">
        {list.map((k) => {
          const key = classKey(k.id, day)
          const people = store.signups[key] ?? []
          const left = k.capacity - people.length
          const started = slotDate(day, k.time) <= now
          const off = blockAt(store.blocks, k.courtId, day, k.time)
          const isMine = mine.some((m) => m.startsWith(`${key}~`))
          const st = off ? 'off' : started ? 'past' : left === 0 ? 'full' : left === 1 ? 'few' : 'ok'
          return (
            <li key={k.id} className={`card class-card ${left === 0 ? 'full' : ''} ${started || off ? 'past' : ''} ${isMine ? 'mine' : ''}`} data-anim>
              <div className="class-time">
                <strong>{k.time}</strong>
                <small>Hasta {classEnd(k)}</small>
              </div>
              <div className="class-info">
                <span className="class-level">{k.level}</span>
                <h3>Profe {k.coach}</h3>
                <p>{LEVEL_TEXT[k.level]}</p>
                <small>{COURTS.find((c) => c.id === k.courtId)!.name}</small>
              </div>
              <div className="class-side">
                <div className="class-spots" aria-label={`${people.length} de ${k.capacity} lugares ocupados`}>
                  {Array.from({ length: k.capacity }, (_, i) => <i key={i} className={i < people.length ? 'on' : ''} />)}
                </div>
                <small className={`class-left st-${st}`}>{off ? 'Suspendida' : started ? 'Ya empezó' : left === 0 ? 'Completa' : left === 1 ? 'Queda 1 lugar' : `Quedan ${left} lugares`}</small>
                {!started && !off && (isMine
                  ? <button className="btn btn-sm btn-ghost-dark" onClick={() => setOpen({ k, date: day })}><Check size={16} /> Anotado</button>
                  : <button className="btn btn-sm btn-primary" disabled={left === 0} onClick={() => setOpen({ k, date: day })}>{left === 0 ? 'Completa' : 'Anotarme'}</button>)}
              </div>
            </li>
          )
        })}
      </ul>

      <p className="hint class-foot" data-anim>Las clases se dan en la Cancha 3 (techada). Si no podés ir, bajate antes de que empiece para que otro tome el lugar.</p>

      {open && <SignUpSheet k={open.k} date={open.date} onClose={() => setOpen(null)} />}
    </div>
  )
}

function SignUpSheet({ k, date, onClose }: { k: ClassSlot; date: string; onClose: () => void }) {
  const store = useStore()
  const key = classKey(k.id, date)
  const live = store.signups[key] ?? []
  // PR5-05: mientras dice "Procesando pago…" la lista de anotados queda quieta; tu nombre aparece recién en el marcador
  const [frozen, setFrozen] = useState<typeof live | null>(null)
  const people = frozen ?? live
  const price = classPrice(store.settings)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [tried, setTried] = useState(false)
  const [stage, setStage] = useState<'form' | 'paying' | 'done' | 'full'>('form')
  const [paid, setPaid] = useState(false)
  const [was, setWas] = useState(0) // PR2: cuántos había antes de anotarme, para el marcador
  const [askLeave, setAskLeave] = useState<number | null>(null)
  const okName = !!name.trim(), okPhone = !!normPhone(phone)
  const mine = myClasses()

  const join = (pay: boolean) => {
    setTried(true)
    if (!okName || !okPhone) { requestAnimationFrame(() => document.querySelector<HTMLElement>('.sheet [aria-invalid="true"]')?.focus()); return }
    const go = () => {
      const before = store.signups[key] ?? []
      setFrozen(before) // congela la lista en el mismo paso en que entra el anotado: no hay cuadro con tu nombre antes del marcador
      setWas(before.length)
      const ok = actions.signUp(k.id, date, { name: name.trim(), phone: normPhone(phone)! }, pay ? 'mercadopago' : undefined)
      if (!ok) { setFrozen(null); return setStage('full') }
      rememberClass(`${key}~${ok}`)
      setPaid(pay)
      setStage('done')
    }
    // flushSync: el anotado nuevo (del store) y el paso "Anotado" entran en el mismo cuadro, no en dos
    if (pay) { setStage('paying'); window.setTimeout(() => flushSync(go), 1100) } else go()
  }

  const title = stage === 'done' ? 'Anotado' : stage === 'full' ? 'Se completó' : 'Anotarme a la clase'
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="checkout-amount class-sheet-amount">
        <small>{k.level} · Profe {k.coach}</small>
        <strong>{fmtDay(date)} · {k.time} a {classEnd(k)}</strong>
        <span>{money(price)} la clase · {COURTS.find((c) => c.id === k.courtId)!.name}</span>
      </div>

      {stage === 'full' && <p className="note card" role="alert">Justo se ocupó el último lugar. Probá con otro horario o volvé más tarde por si alguien se baja.</p>}

      {(stage === 'form' || stage === 'paying') && (
        <>
          {people.length > 0 && (
            <div className="class-people">
              <h4 className="label">Ya anotados ({people.length} de {k.capacity})</h4>
              <ul>
                {people.map((p, i) => (
                  <li key={i}>
                    <span>{p.name}</span>
                    {p.payment ? <small className="ok-text">Pagó</small> : <small>Paga en el club</small>}
                    {!mine.includes(`${key}~${p.at}`) ? null : askLeave === i
                      ? <button className="btn btn-sm btn-due" data-confirm autoFocus onBlur={() => setAskLeave(null)} onClick={() => { actions.leaveClass(key, i); setAskLeave(null) }}>¿Me bajo? Sí</button>
                      : <button className="icon-btn" onClick={() => setAskLeave(i)} aria-label={`Bajarme de la clase (${p.name})`}><UserMinus size={16} /></button>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <label className="field">
            <span>Tu nombre</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="name" enterKeyHint="next" aria-invalid={(tried && !okName) || undefined} />
            {tried && !okName && <em className="field-err" role="alert">Escribí tu nombre.</em>}
          </label>
          <label className="field">
            <span>Tu WhatsApp</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" maxLength={20} autoComplete="tel" enterKeyHint="done" placeholder="Ej: 11 5555 0101" aria-invalid={(tried && !okPhone) || undefined} />
            {tried && !okPhone && <em className="field-err" role="alert">Escribí tu WhatsApp con código de área (10 números).</em>}
          </label>
          <button className="btn btn-mp btn-lg btn-block" onClick={() => join(true)} disabled={stage === 'paying'}>
            {stage === 'paying' ? <><Loader2 className="spin" size={20} /> Procesando pago…</> : <><CreditCard size={20} /> Anotarme y pagar {money(price)}</>}
          </button>
          <button className="btn btn-ghost-dark btn-lg btn-block class-later" onClick={() => join(false)} disabled={stage === 'paying'}><Store size={18} /> Anotarme y pagar en el club</button>
          <p className="hint center"><ShieldCheck size={14} /> Demo: el pago es simulado, no se cobra nada.</p>
        </>
      )}

      {stage === 'done' && (
        <ScoreMoment lit={Array.from({ length: k.capacity }, (_, i) => i < was)} fresh={[was]} unit="Anotados"
          caption={`Clase · ${fmtDay(date)} · ${k.time} hs`} names={live.map((p) => initials(p.name))}>
          <h3 className="mo-title">Te esperamos, {name.trim().split(' ')[0]}</h3>
          <div className="mo-rest">
            <p className="muted">{paid ? 'Tu lugar está pago.' : `Pagás ${money(price)} en el club antes de empezar.`} Si no podés ir, bajate desde acá para liberar el lugar.</p>
            <button className="btn btn-primary btn-lg btn-block" onClick={onClose}>Listo</button>
          </div>
        </ScoreMoment>
      )}
    </Sheet>
  )
}
