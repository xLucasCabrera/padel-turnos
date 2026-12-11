import { useEffect, useRef, useState } from 'react'
import { Check, MessageCircle, Search } from 'lucide-react'
import { COURTS, WEEKDAYS_LONG, WEEK_ORDER, actions, cleanCode, findByCode, fmtCode, fmtDay, money, normPhone, openSpots, payKey, share, useStore, type FixedBooking, type Player } from '../store'
import { Sheet, initials, useReveal, waLink } from '../ui'
import { CourtProgress } from '../fx'
import { Checkout } from './Pay'

type Spot = { b: FixedBooking; date: string; idx: number; left: Player }

/** Sumarse a un grupo con su código: ver los lugares sin pagar, tomar uno y pagarlo. */
export default function Join({ code: initial, onCode, openGroup }: { code: string | null; onCode: (c: string) => void; openGroup: (id: string) => void }) {
  const store = useStore()
  const { bookings, settings } = store
  const [input, setInput] = useState(initial ? fmtCode(cleanCode(initial)) : '')
  const [searched, setSearched] = useState(initial ? cleanCode(initial) : '')
  const [spot, setSpot] = useState<Spot | null>(null)
  const [paying, setPaying] = useState<Spot | null>(null)
  const b = searched ? findByCode(bookings, searched) : undefined
  const ref = useReveal<HTMLDivElement>([b?.id])
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (initial) { const c = cleanCode(initial); setSearched(c); setInput(fmtCode(c)) }
  }, [initial])

  const search = (e: React.FormEvent) => {
    e.preventDefault()
    const c = cleanCode(input)
    setSearched(c)
    if (c.length === 6) onCode(c)
    if (!findByCode(bookings, c)) inputRef.current?.focus()
  }
  const notFound = !!searched && !b

  const days = b ? WEEK_ORDER.filter((d) => b.weekdays.includes(d)).map((d) => WEEKDAYS_LONG[d]) : []
  const open = b ? openSpots(store, b) : []

  return (
    <div ref={ref} className="view">
      <header className="view-head" data-anim>
        <h1 className="view-title">Sumate a un grupo</h1>
        <p className="muted">Con el código que te pasaron, elegís el lugar libre y pagás tu parte.</p>
      </header>

      <form className="code-form card" onSubmit={search} data-anim noValidate>
        <label className="field">
          <span>Código del grupo</span>
          <input
            ref={inputRef}
            className="code-input"
            value={input}
            onChange={(e) => { const c = cleanCode(e.target.value); setInput(c.length > 3 ? fmtCode(c) : c) }}
            placeholder="K7P-2QM"
            autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
            enterKeyHint="search" maxLength={7}
            aria-invalid={notFound || undefined} aria-describedby={notFound ? 'err-code' : 'hint-code'}
          />
          {notFound
            ? <em className="field-err" id="err-code" role="alert">No encontramos ese código. Revisalo con tu grupo: son 6 letras y números.</em>
            : <em className="hint" id="hint-code">Probá con K7P-2QM, el de Los del Lunes.</em>}
        </label>
        <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={cleanCode(input).length < 6}><Search size={18} /> Buscar grupo</button>
      </form>

      {b && (
        <>
          <section className="join-group" data-anim>
            <small>Grupo encontrado</small>
            <h2>{b.group}</h2>
            <p>{COURTS.find((c) => c.id === b.courtId)!.name} · todos los {days.join(' y ')} a las {b.time} · {money(share(settings))} por persona</p>
          </section>

          {open.length === 0 && (
            <p className="card join-empty" data-anim><Check size={18} /> Este grupo no tiene vacantes por ahora. Si alguien se baja, el lugar aparece acá.</p>
          )}

          {open.map(({ date, spots, paid }) => (
            <section key={date} className="occ card" data-anim>
              <div className="occ-head">
                <div>
                  <h2>{fmtDay(date)}</h2>
                  <span className="badge warn">{spots.length === 1 ? '1 vacante' : `${spots.length} vacantes`}</span>
                </div>
                <CourtProgress paid={paid} names={b.players.map((_, i) => (paid[i] ? '✓' : ''))} size={60} />
              </div>
              <ul className="plist">
                {spots.map(({ idx, left }) => (
                  <li key={idx} className="free">
                    <span className="avatar free" aria-hidden>?</span>
                    <div className="pname">
                      <strong>Lugar libre</strong>
                      <small>{left.name} se bajó de esta fecha.</small>
                    </div>
                    <button className="btn btn-primary btn-sm" onClick={() => setSpot({ b, date, idx, left })}>Tomar lugar</button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      {spot && <TakeSpot spot={spot} amount={share(settings)} onClose={() => setSpot(null)} onPay={() => { setPaying(spot); setSpot(null) }} onGroup={() => openGroup(spot.b.id)} />}
      <Checkout key={paying ? payKey(paying.b.id, paying.date, paying.idx) : 'none'} target={paying} amount={share(settings)} onClose={() => setPaying(null)} />
    </div>
  )
}

function TakeSpot({ spot, amount, onClose, onPay, onGroup }: { spot: Spot; amount: number; onClose: () => void; onPay: () => void; onGroup: () => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [fixed, setFixed] = useState(false)
  const [tried, setTried] = useState(false)
  const [done, setDone] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const { b, date, idx, left } = spot

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!name.trim()) return nameRef.current?.focus()
    if (!normPhone(phone)) return phoneRef.current?.focus()
    actions.takeSpot(b.id, date, idx, { name: name.trim(), phone: normPhone(phone)! }, fixed)
    setDone(true)
  }
  const first = name.trim().split(' ')[0]
  const msg = `¡Hola ${first}! Ya tenés tu lugar con ${b.group} el ${fmtDay(date)} a las ${b.time}. Pagá tu parte (${money(amount)}) acá: ${location.href.split('#')[0]}#pay-${b.id}`

  return (
    <Sheet open onClose={onClose} title={done ? '¡Estás adentro!' : 'Tomar el lugar'}>
      {!done ? (
        <form onSubmit={submit} noValidate>
          <div className="checkout-amount">
            <small>{b.group} · {fmtDay(date)} · {b.time} hs</small>
            <strong>{money(amount)}</strong>
            <span>Tomás el lugar de {left.name} · tu parte (1 de 4)</span>
          </div>
          <label className="field">
            <span>Tu nombre</span>
            <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="name" enterKeyHint="next"
              aria-invalid={tried && !name.trim() || undefined} />
          </label>
          <label className="field">
            <span>Tu WhatsApp</span>
            <input ref={phoneRef} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} autoComplete="tel" placeholder="11 5555-1234" enterKeyHint="done"
              aria-invalid={tried && !normPhone(phone) || undefined} aria-describedby="hint-phone" />
            {tried && !normPhone(phone)
              ? <em className="field-err" id="hint-phone" role="alert">Poné el número con código de área (10 números).</em>
              : <em className="hint" id="hint-phone">Ahí te llega el link de pago.</em>}
          </label>
          <label className="check">
            <input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} />
            <span><strong>Quedarme fijo en el grupo</strong><small>Reemplazo a {left.name} todas las semanas, no solo esta fecha.</small></span>
          </label>
          <button className="btn btn-primary btn-lg btn-block" type="submit">Tomar el lugar</button>
        </form>
      ) : (
        <div className="success">
          <div className="success-check"><Check size={40} strokeWidth={3} /></div>
          <h3>Listo, {first}</h3>
          <p className="muted">Te mandamos el link de pago a tu WhatsApp. El lugar queda a tu nombre; se confirma cuando pagás.</p>
          <button className="btn btn-mp btn-lg btn-block" onClick={onPay}>Pagar ahora {money(amount)}</button>
          <a className="btn btn-ghost-dark btn-lg btn-block" href={waLink(phone, msg)} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Ver el mensaje de WhatsApp</a>
          <button className="btn btn-link" onClick={onGroup}>Ver el grupo</button>
        </div>
      )}
    </Sheet>
  )
}
