import { useRef, useState, type RefObject } from 'react'
import { ArrowRight, MessageCircle } from 'lucide-react'
import { COURTS, actions, cleanCode, findByCode, fmtCode, fmtDay, money, myCodes, normPhone, playerAt, useStore, scheduleText, timeOn, packGroup, type FixedBooking } from '../store'
import { ScoreMoment, Sheet, initials } from '../ui'

/* ───────── PR6-01 · Quién sos en este celular ─────────
   Nombre y WhatsApp se guardan en este celular (nexo46-yo) la primera vez que los escribís en Clases o al tomar un lugar,
   y se precargan la vez siguiente. Si todavía no los escribiste pero reservaste un turno acá, sos su titular. */
const ME = 'nexo46-yo'
export type Me = { name: string; phone: string }
/** Grupo reservado en este celular (los importados por link y los de ejemplo tienen otro id). */
export const madeHere = (b: FixedBooking) => /^b\d{10,}$/.test(b.id)
/** 1155667788 → 11 5566 7788 (como se escribe en Argentina); si no es un celular válido, queda como estaba. */
const showPhone = (raw: string) => {
  const d = normPhone(raw)
  if (!d) return raw
  const a = d.startsWith('11') ? 2 : 3 // código de área: 11 (AMBA) o de 3 cifras (351, 221…)
  return `${d.slice(0, a)} ${d.slice(a, 6)} ${d.slice(6)}`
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

/**
 * PR6-01: tus datos, con el mismo diseño que en Reservar (fieldset "Tus datos", nombre y WhatsApp lado a lado, un solo
 * aviso de error). Lo usan Clases y Tomar el lugar.
 */
export function MeFields({ name, phone, setName, setPhone, tried, sub, hint, nameRef, phoneRef }: {
  name: string; phone: string; setName: (v: string) => void; setPhone: (v: string) => void; tried: boolean
  sub?: string; hint?: string; nameRef?: RefObject<HTMLInputElement>; phoneRef?: RefObject<HTMLInputElement>
}) {
  const badName = tried && !name.trim(), badPhone = tried && !normPhone(phone)
  return (
    <fieldset className="player-row me-row me-fields">
      <legend>Tus datos {sub && <span className="muted">· {sub}</span>}</legend>
      <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" maxLength={30} enterKeyHint="next"
        aria-label="Tu nombre" aria-invalid={badName || undefined} aria-describedby={badName || badPhone ? 'err-me' : undefined} autoComplete="name" />
      <input ref={phoneRef} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Tu WhatsApp" type="tel" inputMode="tel" maxLength={20} enterKeyHint="done"
        aria-label="Tu WhatsApp" aria-invalid={badPhone || undefined} aria-describedby={badName || badPhone ? 'err-me' : undefined} autoComplete="tel" />
      {(badName || badPhone) && <em className="field-err" id="err-me" role="alert">Completá tu nombre y tu WhatsApp con código de área (10 números).</em>}
      <em className="hint">{hint ?? 'Quedan guardados en este celular para la próxima vez.'}</em>
    </fieldset>
  )
}

/** Entrada a Pagar: el código del grupo te lleva a sus pagos y vacantes. */
export function CodeEntry({ onFound }: { onFound: (b: FixedBooking) => void }) {
  const { bookings } = useStore()
  const [input, setInput] = useState('')
  const [tried, setTried] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const mine = myCodes().map((c) => findByCode(bookings, c)).filter((b): b is FixedBooking => !!b)
  const code = cleanCode(input)
  const notFound = tried && code.length === 6 && !findByCode(bookings, code)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    const b = findByCode(bookings, code)
    if (b) onFound(b)
    else inputRef.current?.focus()
  }

  return (
    <>
      <form className="code-form card" onSubmit={submit} data-anim noValidate>
        <label className="field">
          <span>Código del grupo</span>
          <input
            ref={inputRef}
            className="code-input"
            value={input}
            onChange={(e) => { setTried(false); const c = cleanCode(e.target.value); setInput(c.length > 3 ? fmtCode(c) : c) }}
            placeholder="ABC-123"
            autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
            enterKeyHint="go" maxLength={7}
            aria-invalid={notFound || undefined} aria-describedby={notFound ? 'err-code' : 'hint-code'}
          />
          {notFound
            ? <em className="field-err" id="err-code" role="alert">No encontramos ese código en este celular. Abrí el link que te pasó tu grupo, o probá con <span className="nowrap">K7P-2QM</span>.</em>
            : <em className="hint" id="hint-code">Te lo pasa quien reservó el turno. Para probar: <span className="nowrap">K7P-2QM</span>.</em>}
        </label>
        <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={code.length < 6}>
          Entrar al grupo <ArrowRight size={20} />
        </button>
      </form>

      {mine.length > 0 && (
        <section className="mine" data-anim>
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
    </>
  )
}

/** Tomar un lugar libre del grupo: nombre y WhatsApp, y queda listo para pagar. */
export function TakeSpot({ b, date, idx, amount, onClose, onPay }: { b: FixedBooking; date: string; idx: number; amount: number; onClose: () => void; onPay: (fixed: boolean) => void }) {
  const left = b.players[idx]
  const newSpot = !left.name // lugar que el grupo nunca completó (se reservó con menos de 4)
  const store = useStore()
  const [me] = useState(() => loadMe(store.bookings)) // PR6-01: precarga quién sos
  const [name, setName] = useState(me.name)
  const [phone, setPhone] = useState(me.phone)
  const [fixed, setFixed] = useState(newSpot)
  const [tried, setTried] = useState(false)
  const [done, setDone] = useState(false)
  // PR2: quiénes juegan esa fecha antes de tomar el lugar, para el marcador
  const [was, setWas] = useState<boolean[]>([])
  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!name.trim()) return nameRef.current?.focus()
    if (!normPhone(phone)) return phoneRef.current?.focus()
    saveMe({ name, phone })
    setWas([0, 1, 2, 3].map((i) => i !== idx && !!playerAt(store, b, date, i)))
    actions.takeSpot(b.id, date, idx, { name: name.trim(), phone: normPhone(phone)! }, fixed)
    setDone(true)
  }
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
          <MeFields name={name} phone={phone} setName={setName} setPhone={setPhone} tried={tried} nameRef={nameRef} phoneRef={phoneRef}
            hint="Para que el club y tu grupo te ubiquen. Quedan guardados en este celular." />
          <label className="check">
            <input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} />
            <span><strong>Quedarme fijo en el grupo</strong><small>{newSpot ? 'Juego con ellos todas las semanas.' : `Reemplazo a ${left.name} todas las semanas, no solo esta fecha.`}</small></span>
          </label>
          <button className="btn btn-primary btn-lg btn-block" type="submit">Tomar el lugar</button>
        </form>
      ) : (
        <ScoreMoment lit={was} fresh={[idx]} unit="Juegan" celebrate={false} caption={`${b.group} · ${fmtDay(date)} · ${timeOn(b, date)} hs`}
          names={[0, 1, 2, 3].map((i) => i === idx ? initials(name) : initials((playerAt(store, b, date, i) ?? b.players[i]).name ?? ''))}>
          <h3 className="mo-title">Listo, {first}</h3>
          <div className="mo-rest">
            <p className="muted">El lugar queda a tu nombre y se confirma cuando pagás. Podés pagar ahora o más tarde, entrando con el código del grupo.</p>
            <button className="btn btn-mp btn-lg btn-block" onClick={() => onPay(fixed)}>Pagar ahora {money(amount)}</button>
            <a className="btn btn-ghost-dark btn-lg btn-block" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Avisar al grupo por WhatsApp</a>
            <button className="btn btn-link" onClick={onClose}>Pagar más tarde</button>
          </div>
        </ScoreMoment>
      )}
    </Sheet>
  )
}
