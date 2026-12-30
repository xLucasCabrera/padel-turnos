import { useRef, useState, type RefObject } from 'react'
import { ArrowRight } from 'lucide-react'
import { areaLen, madeHere, badCodeChars, cleanCode, codeExtra, codeFromText, bookingsNow, findByCode, fmtCode, fmtDay, singleByCode, singlesNow, myCodes, normPhone, useStore, scheduleText, type FixedBooking } from '../store'

/* ───────── PR6-01 · Quién sos en este celular ─────────
   Nombre y WhatsApp se guardan en este celular (nexo46-yo) la primera vez que los escribís en Clases o al tomar un lugar,
   y se precargan la vez siguiente. Si todavía no los escribiste pero reservaste un turno acá, sos su titular. */
const ME = 'nexo46-yo'
export type Me = { name: string; phone: string }
/** Cómo se MUESTRA un WhatsApp en los formularios: 11 5566 7788, 351 234 5678, 2966 42 3456. Si es de otro país o no es
    válido, queda como lo escribió la persona (se guarda siempre con normPhone). */
export const fmtPhone = (raw: string) => {
  const d = normPhone(raw)
  if (!d || d.startsWith('+')) return raw
  const a = areaLen(d)
  return `${d.slice(0, a)} ${d.slice(a, 6)} ${d.slice(6)}`
}
const showPhone = fmtPhone
/** PR10-02 · Mientras escribís: cuando el número ya está completo y escribís al final, se acomoda con espacios.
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
    if (m && typeof m.name === 'string' && typeof m.phone === 'string' && (m.name || m.phone)) return { name: m.name.slice(0, 30), phone: showPhone(m.phone.slice(0, 24)) }
  } catch {}
  const own = bookings.filter(madeHere).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  return own ? { name: own.players[0].name ?? '', phone: showPhone(own.players[0].phone ?? '') } : { name: '', phone: '' }
}
export const saveMe = (m: Me) => { try { localStorage.setItem(ME, JSON.stringify({ name: m.name.trim(), phone: normPhone(m.phone) ?? m.phone.trim() })) } catch {} }
/**
 * PR6-01: tus datos, con el mismo diseño que en Reservar (fieldset "Tus datos", nombre y WhatsApp lado a lado, un solo
 * aviso de error). PR10-01: lo usan Reservar, Clases y Tomar el lugar; cada campo con su rótulo (HouseInput).
 */
/* MJ2-accesibilidad · Validación con mensajes claros: nombre y apellido (la inicial del apellido alcanza) y un WhatsApp
   de cualquier provincia, escrito como venga (con o sin 0, 15 o +54 9), o de otro país con + adelante. Devuelven '' si está bien. */
export function nameIssue(raw: string): string {
  const w = raw.trim().split(/\s+/).filter(Boolean)
  if (!w.length) return 'Escribí tu nombre y apellido.'
  if (/[\d@#$%&*_=+<>{}[\]|\\/]/.test(raw)) return 'El nombre va solo con letras, como Lucía Pérez.'
  if (w[0].replace(/[^\p{L}]/gu, '').length < 2) return 'Escribí tu nombre completo, no solo la inicial: ej. Lucía Pérez.'
  if (w.length < 2) return 'Sumá tu apellido (alcanza con la inicial, ej. Lucía P.): así el club te ubica.'
  return ''
}
export function phoneIssue(raw: string): string {
  if (!raw.trim()) return 'Escribí tu WhatsApp con código de área.'
  if (/[^\d\s+()./-]/.test(raw)) return 'El WhatsApp va solo con números.'
  if (normPhone(raw)) return ''
  if (/^\s*(\+|00)(?!\s*54)/.test(raw)) return 'Revisá el número: después del + va el código de país y el número completo.'
  let d = raw.replace(/\D/g, '').replace(/^00/, '')
  if (d.startsWith('54')) d = d.slice(2)
  if (d.startsWith('0')) d = d.slice(1)
  if (d.length <= 8 || (d.startsWith('15') && d.length <= 10)) return 'Falta el código de área de tu ciudad, sin el 0. El 15 no hace falta.'
  if (d.length < 10) return `Falta algún número: con el código de área son 10 y escribiste ${d.length}.`
  return 'Revisá el número: código de área y número son 10 en total. Si es de otro país, empezá con +.'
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
        placeholder="Con cód. de área" type="tel" inputMode="tel" maxLength={24} enterKeyHint="done"
        aria-label="Tu WhatsApp, con código de área" aria-invalid={!!pErr || undefined} aria-describedby={pErr ? 'err-me-phone' : undefined} autoComplete="tel" />
      <div role="alert" className="mj2-errs">
        {nErr && <em className="field-err" id="err-me-name">{nErr}</em>}
        {pErr && <em className="field-err" id="err-me-phone">{pErr}</em>}
      </div>
      <em className="hint">{hint ?? 'Quedan guardados en este celular para la próxima vez.'}</em>
    </fieldset>
  )
}

/** Entrada a Pagar: el código del turno te lleva a sus fechas y pagos.
    MJ1-pagar · Acepta el código como venga (minúsculas, espacios, sin guion), el link o el mensaje de WhatsApp pegado entero;
    avisa las letras que los códigos no usan y, si falta algo, cuánto. Tus turnos guardados van primero. */
export function CodeEntry({ onFound }: { onFound: (b: { code: string }) => void }) {
  const { bookings, singles } = useStore()
  const de = (c: string) => findByCode(bookings, c) ?? singleByCode(singles, c) as { code: string } | undefined
  const [input, setInput] = useState('')
  const [tried, setTried] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const mine = myCodes().map((c) => { const b = findByCode(bookings, c), x = b ? undefined : singleByCode(singles, c); return b ? { code: b.code, t: scheduleText(b), a: b.group } : x ? { code: x.code!, t: `${fmtDay(x.date).toLowerCase()} ${x.time}`, a: x.name } : null }).filter((x): x is { code: string; t: string; a: string } => !!x)
  const code = cleanCode(input)
  // R3-QA-8 · Con el teclado abierto (pantalla baja), "Ver mi turno" queda a la vista: al enfocar y cuando el teclado achica la pantalla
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
  const notFound = tried && code.length === 6 && !bad.length && !de(code)
  const err = bad.length > 0 || extra > 0 || short || notFound

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    const b = !extra && code.length === 6 && de(code)
    if (b) onFound(b)
    else inputRef.current?.focus()
  }

  return (
    <>
      {mine.length > 0 && (
        <section className="mine mj1-mine" data-anim>
          <h2 className="label">Tus turnos en este celular</h2>
          <ul>
            {mine.map((b) => (
              <li key={b.code}>
                <button className="mine-item card" onClick={() => onFound(b)}>
                  <span><strong>{b.t}&nbsp;hs</strong><small>{b.a} · {fmtCode(b.code)}</small></span>
                  <ArrowRight size={18} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <form className="code-form card" onSubmit={submit} data-anim noValidate>
        <label className="field">
          <span>{mine.length ? 'Otro turno: código' : 'Tu código'}</span>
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
              const b = !over && pasted && c.length === 6 && (findByCode(bookingsNow(), c) ?? singleByCode(singlesNow(), c) as { code: string } | undefined)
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
            ? <em className="field-err" id="err-code" role="alert">Los códigos no usan {bad.map((x) => `«${x}»`).join(' ni ')} (no llevan O, 0, I, 1 ni L). Revisá esa letra en el mensaje que guardaste.</em>
            : short
            ? <em className="field-err" id="err-code" role="alert">{code.length ? `${6 - code.length === 1 ? "Falta 1" : `Faltan ${6 - code.length}`}: el código tiene 6 letras y números` : 'Escribí el código: 6 letras y números'}, como <span className="nowrap">K7P-2QM</span>.</em>
            : notFound
            ? <em className="field-err" id="err-code" role="alert">Ese turno todavía no está en este celular. Abrí el link que guardaste en WhatsApp (trae el turno adentro) o pegalo acá. Para probar: <span className="nowrap">K7P-2QM</span>.</em>
            : <em className="hint" id="hint-code">Te lo dimos al reservar. Podés escribirlo o pegar el link de WhatsApp. Para probar: <span className="nowrap">K7P-2QM</span>.</em>}
        </label>
        <button ref={submitRef} className="btn btn-primary btn-lg btn-block" type="submit">
          Ver mi turno <ArrowRight size={20} />
        </button>
      </form>
    </>
  )
}

