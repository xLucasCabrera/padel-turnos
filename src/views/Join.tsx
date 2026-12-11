import { useRef, useState } from 'react'
import { ArrowRight, MessageCircle } from 'lucide-react'
import { COURTS, actions, cleanCode, findByCode, fmtCode, fmtDay, money, myCodes, normPhone, playerAt, useStore, scheduleText, timeOn, packGroup, type FixedBooking } from '../store'
import { ScoreMoment, Sheet, initials } from '../ui'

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
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [fixed, setFixed] = useState(newSpot)
  const [tried, setTried] = useState(false)
  const [done, setDone] = useState(false)
  const store = useStore()
  // PR2: quiénes juegan esa fecha antes de tomar el lugar, para el marcador
  const [was, setWas] = useState<boolean[]>([])
  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!name.trim()) return nameRef.current?.focus()
    if (!normPhone(phone)) return phoneRef.current?.focus()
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
          <label className="field">
            <span>Tu nombre</span>
            <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="name" enterKeyHint="next"
              aria-invalid={(tried && !name.trim()) || undefined} aria-describedby={tried && !name.trim() ? 'err-name' : undefined} />
            {tried && !name.trim() && <em className="field-err" id="err-name" role="alert">Escribí tu nombre.</em>}
          </label>
          <label className="field">
            <span>Tu WhatsApp</span>
            <input ref={phoneRef} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} autoComplete="tel" placeholder="11 5555-1234" enterKeyHint="done"
              aria-invalid={(tried && !normPhone(phone)) || undefined} aria-describedby="hint-phone" />
            {tried && !normPhone(phone)
              ? <em className="field-err" id="hint-phone" role="alert">Poné el número con código de área (10 números).</em>
              : <em className="hint" id="hint-phone">Para que el club y tu grupo te ubiquen.</em>}
          </label>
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
