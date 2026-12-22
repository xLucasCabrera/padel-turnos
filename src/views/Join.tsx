import { useRef, useState, type RefObject } from 'react'
import { ArrowRight, MessageCircle } from 'lucide-react'
import { COURTS, actions, holderAt, madeHere, badCodeChars, cleanCode, codeExtra, codeFromText, bookingsNow, findByCode, fmtCode, fmtDay, money, myCodes, normPhone, payKey, playerAt, useStore, scheduleText, timeOn, packGroup, type FixedBooking } from '../store'
import { ScoreMoment, Sheet, initials, leaveStep } from '../ui'

/* ───────── PR6-01 · Quién sos en este celular ─────────
   Nombre y WhatsApp se guardan en este celular (nexo46-yo) la primera vez que los escribís en Clases o al tomar un lugar,
   y se precargan la vez siguiente. Si todavía no los escribiste pero reservaste un turno acá, sos su titular. */
const ME = 'nexo46-yo'
export type Me = { name: string; phone: string }
/** 1155667788 → 11 5566 7788 (como se escribe en Argentina); si no es un celular válido, queda como estaba.
    PR10-02: es el único formato con que se MUESTRA un WhatsApp en los formularios (se guarda igual que siempre, con normPhone). */
export const fmtPhone = (raw: string) => {
  const d = normPhone(raw)
  if (!d) return raw
  const a = d.startsWith('11') ? 2 : 3 // código de área: 11 (AMBA) o de 3 cifras (351, 221…)
  return `${d.slice(0, a)} ${d.slice(a, 6)} ${d.slice(6)}`
}
const showPhone = fmtPhone
/** PR10-02 · Mientras escribís: cuando el número ya está completo y escribís al final, se acomoda a "11 5555 6666".
    Si estás corrigiendo en el medio, no te mueve el cursor. */
export const typedPhone = (e: React.ChangeEvent<HTMLInputElement>) => {
  const v = e.target.value
  return e.target.selectionStart === v.length && normPhone(v) && /^[\d\s+()-]*$/.test(v) ? fmtPhone(v) : v
}

/** PR10-01 · Campo de la casa: rótulo condensado arriba, campo recto con base marcada (foco lima, error rojo). */
export function HouseInput({ label, inputRef, ...input }: { label: string; inputRef?: RefObject<HTMLInputElement> } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="p10-f">
      <span className="p10-l" aria-hidden>{label}</span>
      <input ref={inputRef} {...input} />
    </label>
  )
}
export function loadMe(bookings: FixedBooking[] = []): Me {
  try {
    const m = JSON.parse(localStorage.getItem(ME) || 'null')
    if (m && typeof m.name === 'string' && typeof m.phone === 'string' && (m.name || m.phone)) return { name: m.name.slice(0, 30), phone: showPhone(m.phone.slice(0, 20)) }
  } catch {}
  const own = bookings.filter(madeHere).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  return own ? { name: own.players[0].name ?? '', phone: showPhone(own.players[0].phone ?? '') } : { name: '', phone: '' }
}
export const saveMe = (m: Me) => { try { localStorage.setItem(ME, JSON.stringify({ name: m.name.trim(), phone: normPhone(m.phone) ?? m.phone.trim() })) } catch {} }
/** ¿Quien mira este grupo es su titular? (lo reservó en este celular o tiene su mismo WhatsApp) */
export const ownsGroup = (b: FixedBooking, me: Me) => madeHere(b) || (!!normPhone(me.phone) && normPhone(b.players[0].phone ?? '') === normPhone(me.phone))

/* ───────── PR9-03 · Quién sos dentro del grupo ─────────
   Con tus datos guardados (nexo46-yo) Pagar sabe cuál de los cuatro sos en cada fecha: tu fila dice VOS y lleva el botón
   principal. Se compara por WhatsApp (o por nombre, si todavía no hay WhatsApp guardado). Si nunca dijiste quién sos,
   Pagar te lo pregunta una vez con los nombres del grupo; "No estoy en la lista" no vuelve a preguntar en ese grupo. */
const NOT_IN = 'nexo46-no-estoy'
/** ¿Hay algo guardado de quien usa este celular? */
export const knowsMe = (me: Me) => !!(me.name.trim() || normPhone(me.phone))
/** Lugar (0-3) que ocupás en esa fecha, o -1 si no estás. who(i) = quien juega en el lugar i esa fecha. */
export function seatOf(me: Me, who: (i: number) => { name?: string; phone?: string } | null, owner = false): number {
  const ph = normPhone(me.phone), nm = me.name.trim().toLowerCase()
  for (let i = 0; i < 4; i++) {
    const w = who(i)
    if (!w) continue
    if (ph ? normPhone(w.phone ?? '') === ph : !!nm && (w.name ?? '').trim().toLowerCase() === nm) return i
  }
  return owner && who(0) ? 0 : -1 // la titular que reservó en este celular, aunque haya cambiado su WhatsApp
}
const notInList = (): string[] => { try { const v = JSON.parse(localStorage.getItem(NOT_IN) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
export const saidNotIn = (code: string) => notInList().includes(code)
export const sayNotIn = (code: string) => { try { localStorage.setItem(NOT_IN, JSON.stringify([...new Set([...notInList(), code])].slice(-30))) } catch {} }
/** PR10-03 · Elegiste tu nombre en ese grupo: deja de valer el "No estoy en la lista". */
export const unsayNotIn = (code: string) => { try { localStorage.setItem(NOT_IN, JSON.stringify(notInList().filter((c) => c !== code))) } catch {} }

/** PR9-03 · La pregunta, una sola vez: los nombres del grupo como fichas y "No estoy en la lista".
    PR10-03 · También se abre a pedido desde "No soy Juan" (current = tu lugar de ahora, marcado; onCancel = dejarlo como estaba). */
export function WhoAmI({ b, onPick, current = -1, onCancel, spot }: { b: FixedBooking; onPick: () => void; current?: number; onCancel?: () => void; /** hay un lugar libre: quien recibe la invitación y todavía no está en la lista lo toma desde acá */ spot?: { amount: number; onTake: () => void } | null }) {
  const named = b.players.map((p, i) => ({ ...p, i })).filter((p) => p.name)
  const again = !!onCancel
  return (
    <section className={`p9-who${again ? ' p10-who-again' : ''}`} data-anim={again ? undefined : true} aria-labelledby="p9-who-t">
      <h2 className="p9-who-t" id="p9-who-t" tabIndex={again ? -1 : undefined}>¿Quién sos en {b.group}?</h2>
      <p className="p9-who-p">Queda guardado en este celular.</p>
      <div className="p9-who-chips" role="group" aria-label="Elegí tu nombre">
        {named.map((p) => (
          <button key={p.i} type="button" className="p9-who-chip" aria-pressed={again ? p.i === current : undefined}
            onClick={() => { saveMe({ name: p.name, phone: p.phone ?? '' }); unsayNotIn(b.code); onPick() }}>
            <span className="p9-who-ini" aria-hidden>{initials(p.name)}</span>{p.name}
          </button>
        ))}
      </div>
      {spot && <button type="button" className="r22-new" onClick={spot.onTake}><span>Soy nuevo: tomar un lugar</span><b>{money(spot.amount)}</b></button>}
      <div className="p10-who-foot">
        <button type="button" className="btn btn-link p9-who-no" onClick={() => { sayNotIn(b.code); onPick() }}>No estoy en la lista</button>
        {onCancel && <button type="button" className="btn btn-link p10-who-cancel" onClick={onCancel}>Cancelar</button>}
      </div>
    </section>
  )
}

/** PR10-03 · Acceso discreto para cambiar quién sos en Pagar: "Estás como Juan P. · No soy Juan". */
export function WhoLine({ name, onChange }: { name: string | null; onChange: () => void }) {
  return (
    <p className="p10-who-line" data-anim>
      {name
        ? <><span>Estás como <strong>{name}</strong></span><button type="button" className="p10-who-btn" onClick={onChange}>No soy {name.split(' ')[0]}</button></>
        : <><span>No figurás en este grupo</span><button type="button" className="p10-who-btn" onClick={onChange}>Soy del grupo</button></>}
    </p>
  )
}

/**
 * PR6-01: tus datos, con el mismo diseño que en Reservar (fieldset "Tus datos", nombre y WhatsApp lado a lado, un solo
 * aviso de error). PR10-01: lo usan Reservar, Clases y Tomar el lugar; cada campo con su rótulo (HouseInput).
 */
/* MJ2-accesibilidad · Validación con mensajes claros: nombre y apellido (la inicial del apellido alcanza) y un WhatsApp
   argentino escrito como venga (11 2345-6789, +54 9 11 2345 6789, 011 15 2345-6789…). Devuelven '' si está bien. */
export function nameIssue(raw: string): string {
  const w = raw.trim().split(/\s+/).filter(Boolean)
  if (!w.length) return 'Escribí tu nombre y apellido.'
  if (/[\d@#$%&*_=+<>{}[\]|\\/]/.test(raw)) return 'El nombre va solo con letras, como Lucía Pérez.'
  if (w[0].replace(/[^\p{L}]/gu, '').length < 2) return 'Escribí tu nombre completo, no solo la inicial: ej. Lucía Pérez.'
  if (w.length < 2) return 'Sumá tu apellido (alcanza con la inicial, ej. Lucía P.): así el club te ubica.'
  return ''
}
export function phoneIssue(raw: string): string {
  if (!raw.trim()) return 'Escribí tu WhatsApp con código de área, ej. 11 2345-6789.'
  if (/[^\d\s+()./-]/.test(raw)) return 'El WhatsApp va solo con números, ej. 11 2345-6789.'
  const ok = normPhone(raw)
  // Los códigos de área argentinos empiezan con 11, 2 o 3: "15 2345 6789" es un celular sin código de área
  if (ok && /^(11|2|3)/.test(ok)) return ''
  let d = raw.replace(/\D/g, '')
  if (d.startsWith('54')) d = d.slice(2)
  if (d.startsWith('0')) d = d.slice(1)
  if (d.length <= 8 || (d.startsWith('15') && d.length <= 10) ) return 'Falta el código de área: ej. 11 2345-6789 (con o sin 15, con o sin +54 9).'
  if (d.length === 10) return 'Revisá el código de área: en Argentina empieza con 11, 2 o 3 (ej. 11 2345-6789 o 351 234-5678).'
  return d.length < 10
    ? `Faltan números: el WhatsApp con código de área tiene 10 (escribiste ${d.length}). Ej. 11 2345-6789.`
    : 'Sobran números: escribilo como 11 2345-6789 o +54 9 11 2345-6789.'
}

/**
 * PR6-01: tus datos, con el mismo diseño que en Reservar (fieldset "Tus datos", nombre y WhatsApp lado a lado).
 * PR10-01: lo usan Reservar, Clases y Tomar el lugar; cada campo con su rótulo (HouseInput).
 * MJ2-accesibilidad · Cada campo con su propio aviso (qué pasó y cómo seguir), atado al campo con aria-describedby.
 */
export function MeFields({ name, phone, setName, setPhone, tried, sub, hint, nameRef, phoneRef }: {
  name: string; phone: string; setName: (v: string) => void; setPhone: (v: string) => void; tried: boolean
  sub?: string; hint?: string; nameRef?: RefObject<HTMLInputElement>; phoneRef?: RefObject<HTMLInputElement>
}) {
  const nErr = tried ? nameIssue(name) : '', pErr = tried ? phoneIssue(phone) : ''
  return (
    <fieldset className="player-row me-row me-fields p10-pair">
      <legend>Tus datos {sub && <span className="muted">· {sub}</span>}</legend>
      <HouseInput label="Nombre y apellido" inputRef={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Lucía Pérez" maxLength={30} enterKeyHint="next"
        aria-label="Tu nombre y apellido" aria-invalid={!!nErr || undefined} aria-describedby={nErr ? 'err-me-name' : undefined} autoComplete="name" />
      <HouseInput label="WhatsApp" inputRef={phoneRef} value={phone} onChange={(e) => setPhone(typedPhone(e))} onBlur={() => setPhone(fmtPhone(phone))}
        placeholder="11 2345 6789" type="tel" inputMode="tel" maxLength={20} enterKeyHint="done"
        aria-label="Tu WhatsApp, con código de área" aria-invalid={!!pErr || undefined} aria-describedby={pErr ? 'err-me-phone' : undefined} autoComplete="tel" />
      <div role="alert" className="mj2-errs">
        {nErr && <em className="field-err" id="err-me-name">{nErr}</em>}
        {pErr && <em className="field-err" id="err-me-phone">{pErr}</em>}
      </div>
      <em className="hint">{hint ?? 'Quedan guardados en este celular para la próxima vez.'}</em>
    </fieldset>
  )
}

/** Entrada a Pagar: el código del grupo te lleva a sus pagos y vacantes.
    MJ1-pagar · Acepta el código como venga (minúsculas, espacios, sin guion), el link o el mensaje de WhatsApp pegado entero;
    avisa las letras que los códigos no usan y, si falta algo, cuánto. Tus grupos guardados van primero. */
export function CodeEntry({ onFound }: { onFound: (b: FixedBooking) => void }) {
  const { bookings } = useStore()
  const [input, setInput] = useState('')
  const [tried, setTried] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const mine = myCodes().map((c) => findByCode(bookings, c)).filter((b): b is FixedBooking => !!b)
  const code = cleanCode(input)
  // R3-QA-8 · Con el teclado abierto (pantalla baja), "Entrar al grupo" queda a la vista: al enfocar y cuando el teclado achica la pantalla
  const submitRef = useRef<HTMLButtonElement>(null)
  const showSubmit = () => {
    const vv = window.visualViewport
    const fit = () => {
      const btn = submitRef.current
      if (!btn || document.activeElement !== inputRef.current) return
      const r = btn.getBoundingClientRect(), h = vv ? vv.height + vv.offsetTop : innerHeight
      if (r.bottom > h - 8) window.scrollBy({ top: r.bottom - h + 12, behavior: 'auto' })
    }
    requestAnimationFrame(fit)
    vv?.addEventListener('resize', fit)
    window.setTimeout(() => { fit(); vv?.removeEventListener('resize', fit) }, 700)
  }
  const extra = codeExtra(input) // QA2-jugador-5 · sobran letras: se avisa, no se corta en silencio
  const bad = badCodeChars(extra ? input.toUpperCase().replace(/[^A-Z0-9]/g, '') : code)
  const short = tried && code.length < 6
  const notFound = tried && code.length === 6 && !bad.length && !findByCode(bookings, code)
  const err = bad.length > 0 || extra > 0 || short || notFound

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    const b = !extra && code.length === 6 && findByCode(bookings, code)
    if (b) onFound(b)
    else inputRef.current?.focus()
  }

  return (
    <>
      {mine.length > 0 && (
        <section className="mine mj1-mine" data-anim>
          <h2 className="label">Tus grupos en este celular</h2>
          <ul>
            {mine.map((b) => (
              <li key={b.id}>
                <button className="mine-item card" onClick={() => onFound(b)}>
                  <span><strong>{b.group}</strong><small>{COURTS.find((c) => c.id === b.courtId)!.name} · {scheduleText(b)} hs · {fmtCode(b.code)}</small></span>
                  <ArrowRight size={18} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <form className="code-form card" onSubmit={submit} data-anim noValidate>
        <label className="field">
          <span>{mine.length ? 'Otro grupo: código' : 'Código del grupo'}</span>
          <input
            ref={inputRef}
            className="code-input"
            value={input}
            onChange={(e) => {
              setTried(false)
              const pasted = e.target.value.length > 8 // pegó el link o el mensaje entero
              const over = codeExtra(e.target.value)
              const c = codeFromText(e.target.value)
              setInput(over ? e.target.value.toUpperCase().replace(/[^A-Z0-9-\s]/g, '').slice(0, 20) : c.length > 3 ? fmtCode(c) : c)
              const b = !over && pasted && c.length === 6 && findByCode(bookingsNow(), c)
              if (b) onFound(b)
            }}
            placeholder="ABC-123"
            autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
            enterKeyHint="go"
            onFocus={showSubmit}
            aria-invalid={err || undefined} aria-describedby={err ? 'err-code' : 'hint-code'}
          />
          {extra > 0
            ? <em className="field-err" id="err-code" role="alert">{extra === 1 ? 'Sobra 1' : `Sobran ${extra}`}: el código tiene 6 letras y números, como <span className="nowrap">K7P-2QM</span>. Revisá que no se haya pegado algo de más.</em>
            : bad.length > 0
            ? <em className="field-err" id="err-code" role="alert">Los códigos no usan {bad.map((x) => `«${x}»`).join(' ni ')} (no llevan O, 0, I, 1 ni L). Revisá esa letra en el mensaje que te pasaron.</em>
            : short
            ? <em className="field-err" id="err-code" role="alert">{code.length ? `${6 - code.length === 1 ? "Falta 1" : `Faltan ${6 - code.length}`}: el código tiene 6 letras y números` : 'Escribí el código: 6 letras y números'}, como <span className="nowrap">K7P-2QM</span>.</em>
            : notFound
            ? <em className="field-err" id="err-code" role="alert">Ese grupo todavía no está en este celular. Abrí el link que te mandaron por WhatsApp (trae el grupo adentro) o pegalo acá. Para probar: <span className="nowrap">K7P-2QM</span>.</em>
            : <em className="hint" id="hint-code">Te lo pasa quien reservó. Podés escribirlo o pegar el link de WhatsApp. Para probar: <span className="nowrap">K7P-2QM</span>.</em>}
        </label>
        <button ref={submitRef} className="btn btn-primary btn-lg btn-block" type="submit">
          Entrar al grupo <ArrowRight size={20} />
        </button>
      </form>
    </>
  )
}

/** Tomar un lugar libre del grupo: nombre y WhatsApp, y queda listo para pagar. */
export function TakeSpot({ b, date, idx, amount, onClose, onPay, onKnown }: { b: FixedBooking; date: string; idx: number; amount: number; onClose: () => void; onPay: (fixed: boolean) => void; /** resultó ser alguien que ya está en el grupo */ onKnown?: () => void }) {
  const left = b.players[idx]
  const newSpot = !left.name // lugar que el grupo nunca completó (se reservó con menos de 4)
  const store = useStore()
  const [me] = useState(() => loadMe(store.bookings)) // PR6-01: precarga quién sos
  const [name, setName] = useState(me.name)
  const [phone, setPhone] = useState(me.phone)
  const [fixed, setFixed] = useState(false)
  const [tried, setTried] = useState(false)
  const [done, setDone] = useState(false)
  // PR2: quiénes juegan esa fecha antes de tomar el lugar, para el marcador
  const [was, setWas] = useState<boolean[]>([])
  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)

  // La misma persona no ocupa dos lugares sin querer: si el nombre o el WhatsApp ya están esa fecha, se pregunta
  const [twin, setTwin] = useState<number | null>(null)
  const sameAs = (w: { name?: string; phone?: string } | null) => !!w && ((!!w.phone && normPhone(w.phone) === normPhone(phone)) || (w.name ?? '').trim().toLowerCase() === name.trim().toLowerCase())
  const submit = (e: React.SyntheticEvent, sure = false) => {
    e.preventDefault()
    setTried(true)
    if (nameIssue(name)) return nameRef.current?.focus()
    if (phoneIssue(phone)) return phoneRef.current?.focus()
    const j = sure ? -1 : [0, 1, 2, 3].find((i) => i !== idx && sameAs(playerAt(store, b, date, i))) ?? -1
    if (j >= 0) return setTwin(j)
    setTwin(null)
    saveMe({ name, phone })
    unsayNotIn(b.code)
    // PR9-02 · El formulario sale (100 ms) antes de que entre el marcador
    leaveStep(e.currentTarget as Element, () => {
      setWas([0, 1, 2, 3].map((i) => i !== idx && !!playerAt(store, b, date, i)))
      // Quien se había bajado y vuelve recupera su propio lugar: no queda como reemplazo de sí mismo
      if (store.freed[payKey(b.id, date, idx)] && sameAs(holderAt(b, date, idx))) actions.unfree(b.id, date, idx)
      else actions.takeSpot(b.id, date, idx, { name: name.trim(), phone: normPhone(phone)! }, fixed)
      setDone(true)
    })
  }
  const twinWho = twin === null ? null : playerAt(store, b, date, twin)
  const first = name.trim().split(' ')[0]
  const msg = `¡Listo! ${first} juega con ${b.group} el ${fmtDay(date)} a las ${timeOn(b, date)}. Los pagos del grupo se ven acá: ${location.href.split("#")[0]}#pay-${b.code}~${packGroup(b)}`

  return (
    <Sheet open onClose={onClose} title={done ? 'Lugar tomado' : 'Tomar el lugar'}>
      {!done ? (
        <form onSubmit={submit} noValidate>
          <div className="checkout-amount">
            <small>{b.group} · {fmtDay(date)} · {timeOn(b, date)} hs</small>
            <strong>{money(amount)}</strong>
            <span>{newSpot ? 'Te sumás al grupo' : `Tomás el lugar de ${left.name}`} · tu parte (1 de 4)</span>
          </div>
          <MeFields name={name} phone={phone} setName={(v) => { setName(v); setTwin(null) }} setPhone={(v) => { setPhone(v); setTwin(null) }} tried={tried} nameRef={nameRef} phoneRef={phoneRef}
            hint="Para que el club y tu grupo te ubiquen. Quedan guardados en este celular." />
          <label className="check">
            <input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} />
            <span><strong>Quedarme fijo en el grupo</strong><small>{newSpot ? 'Juego con ellos todas las semanas.' : `Reemplazo a ${left.name} todas las semanas, no solo esta fecha.`}</small></span>
          </label>
          {twinWho ? (
            <div className="r22-twin" role="alertdialog" aria-labelledby="twin-t">
              <strong id="twin-t">¿Sos {twinWho.name}{twin === 0 ? ', titular del turno' : ''}?</strong>
              <p>Ya tiene un lugar en esta fecha.</p>
              <button type="button" className="btn btn-primary btn-lg btn-block" autoFocus onClick={() => { saveMe({ name: twinWho.name, phone: twinWho.phone || phone }); unsayNotIn(b.code); onKnown?.(); onClose() }}>Sí, soy yo</button>
              <button type="button" className="btn btn-ghost-dark btn-lg btn-block" onClick={(e) => submit(e, true)}>Soy otra persona</button>
            </div>
          ) : <button className="btn btn-primary btn-lg btn-block" type="submit">Tomar el lugar</button>}
        </form>
      ) : (
        <ScoreMoment lit={was} fresh={[idx]} unit="Juegan" celebrate={false} caption={`${b.group} · ${fmtDay(date)} · ${timeOn(b, date)} hs`}
          names={[0, 1, 2, 3].map((i) => i === idx ? initials(name) : initials((playerAt(store, b, date, i) ?? b.players[i]).name ?? ''))}>
          <h3 className="mo-title">Listo, {first}</h3>
          <div className="mo-rest">
            {/* QA2-jugador-4 · Sin servidor el lugar tomado no le llega a nadie más: se dice tal cual y se manda a avisar por WhatsApp */}
            <p className="muted">Por ahora el lugar figura a tu nombre solo en este celular: avisale al grupo por WhatsApp. Podés pagar ahora o más tarde con el código del grupo.</p>
            <button className="btn btn-mp btn-lg btn-block" onClick={() => onPay(fixed)}>Pagar ahora {money(amount)}</button>
            <a className="btn btn-ghost-dark btn-lg btn-block" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Avisar al grupo por WhatsApp</a>
            <button className="btn btn-link" onClick={onClose}>Pagar más tarde</button>
          </div>
        </ScoreMoment>
      )}
    </Sheet>
  )
}
