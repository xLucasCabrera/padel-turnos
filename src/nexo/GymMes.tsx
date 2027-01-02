import { useEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import foto from '../assets/gym-tarde.webp'
import { badCodeChars, cleanCode, codeExtra, codeFromText, fmtCode, money, normPhone } from '../store'
import { Sheet, buzz } from '../ui'
import { DemoPago, Procesando, quieto, usePago } from '../pago'
import { MeFields, loadMe, nameIssue, phoneIssue, saveMe } from '../views/Join'
import { byCode, eligeOtra, gym, gymNow, heldPlans, lastPass, mismoTipo, noCobra, phoneKey, precioTipo, tipoText, tipos, useGym, type Pass, type Plan, type Tipo } from './gym'
import { today } from './persist'
import { addDays, fromIso, iso } from '../store'

export type Entrada = 'pagar' | 'codigo'
/** Se puede renovar desde tres días antes de que venza. */
export const seRenueva = (p: Pass | undefined, t = today()) => !p || p.until <= iso(addDays(fromIso(t), 3))
const lugarDe = (phone: string) => heldPlans(gymNow()).find((p) => phoneKey(p.phone) === phoneKey(phone))

/** Lo primero del gimnasio (Lucas, 30/12): pagar el mes acá, o poner el código que dan en el local. Recién después se eligen los días. */
export function GymMes({ modo, quien, tipo: pide, elegido, otra, setModo, onClose, onListo }: {
  modo: Entrada | null; /** renueva su propio mes: no se piden los datos */ quien?: { name: string; phone: string }; /** lo que venía eligiendo, o lo de su último mes */ tipo: Tipo
  /** los días y el horario que ya tenía marcados */ elegido?: string; /** este celular ya tiene un lugar: es para otra persona, los datos van vacíos */ otra: boolean
  setModo: (m: Entrada) => void; onClose: () => void; /** `plan` si ya tenía su lugar */ onListo: (p: Pass, plan?: Plan) => void
}) {
  const g = useGym(), [me] = useState(() => loadMe()), lista = tipos(g)
  const [otro, setOtro] = useState<Tipo | null>(null), tipo = [otro, pide].find((x) => x && lista.some((y) => mismoTipo(x, y))) ?? lista[0], precio = precioTipo(g, tipo)
  const cambia = !!quien && eligeOtra(g, quien.phone, tipo)
  const [name, setName] = useState(me.name), [phone, setPhone] = useState(me.phone), [code, setCode] = useState('')
  const [tried, setTried] = useState(false), [err, setErr] = useState('')
  const nameRef = useRef<HTMLInputElement>(null), phoneRef = useRef<HTMLInputElement>(null), codeRef = useRef<HTMLInputElement>(null), btn = useRef<HTMLButtonElement>(null)
  const { paying, pay, cancel } = usePago()
  useEffect(() => { setErr(''); setTried(false); if (!modo) setOtro(null) }, [modo])
  useEffect(() => { if (otra) { setName(''); setPhone('') } }, [otra])
  const shut = () => { cancel(); onClose() }

  const cobrar = (e: React.FormEvent) => {
    e.preventDefault(); if (paying) return
    setTried(true)
    if (!quien) { if (nameIssue(name)) return nameRef.current?.focus(); if (phoneIssue(phone)) return phoneRef.current?.focus() }
    const who = quien ?? { name: name.trim(), phone: normPhone(phone) ?? phone.trim() }
    const no = () => {
      const mal = noCobra(gymNow(), who.phone, tipo)
      if (!mal && seRenueva(lastPass(gymNow(), who.phone))) return false
      setErr('Con ese WhatsApp ya hay un mes pago. Entrá con tu código, o pedilo en la recepción.'); return true
    }
    if (no()) return
    pay(btn.current, () => {
      if (no()) return
      const p = gym.payMonth(who, 'mercadopago', undefined, true, tipo)
      if (!p) { setErr('No se pudo registrar el pago. No se cobró nada, probá de nuevo.'); return }
      if (!quien && !otra) saveMe({ name, phone })
      buzz([12, 40, 12]); onListo(p, lugarDe(p.phone))
    })
  }
  const entrar = (e?: React.FormEvent, pegado?: string) => {
    e?.preventDefault(); const c = cleanCode(pegado ?? code), sobra = pegado ? 0 : codeExtra(code), mal = badCodeChars(c)
    const p = !sobra && c.length === 6 ? byCode(gymNow(), c) : undefined, plan = p && lugarDe(p.phone)
    if (p && (plan || p.until >= today())) { setCode(''); buzz(12); onListo(p, plan); return }
    setErr(p ? 'Ese mes ya se venció. Pagá uno nuevo acá o en la recepción.' : sobra || c.length < 6 ? 'El código tiene 6 letras y números, como K7P-2QM.' : mal.length ? `El código no lleva ${mal.join(' ni ')}. Fijate si es otra letra parecida.` : 'No encontramos ese código. Revisalo o pedilo en la recepción.')
    codeRef.current?.focus()
  }

  return (
    <Sheet open={!!modo} onClose={shut} title={modo === 'codigo' ? 'Entrar con mi código' : quien && lugarDe(quien.phone) ? 'Renovar el mes' : 'Pagar el mes'} className="clh gy-ficha" footer={modo === 'codigo'
      ? <><button type="submit" form="gy-codigo" className="clh-ir"><b>Entrar</b><i aria-hidden><ArrowRight size={28} /></i></button>
          <button type="button" className="clh-otro" onClick={() => setModo('pagar')}><span>No tengo código, pagar acá</span></button></>
      : <><button type="submit" form="gy-pagar" className="clh-ir" disabled={paying} ref={btn}><b>{paying ? <Procesando /> : 'Pagar el mes'}</b><i>{money(precio)}</i></button>
          {!quien && <button type="button" className="clh-otro" disabled={paying} onClick={() => setModo('codigo')}><span>Ya pagué en el local, tengo un código</span></button>}</>}>
      <div className="gy-tarjeta">
        <img src={foto} alt="" />
        {modo === 'codigo' ? <><p className="gy-elegido"><b>Tu código</b></p><p>Te lo dan en la recepción cuando pagás el mes.</p></>
          : <><p className="gy-elegido"><b>Un mes</b><em>{money(precio)}</em></p><p>{quien ? `A nombre de ${quien.name}. ${cambia ? 'Al cambiar de plan, elegís días y horario de nuevo.' : lugarDe(quien.phone) ? 'Tu lugar sigue igual.' : 'Si tu horario sigue con lugar, lo recuperás.'}` : elegido ? `Después registrás tu horario: ${elegido}.` : 'Después elegís tus días y tu horario.'}</p></>}
      </div>
      {modo === 'codigo' ? (
        <form id="gy-codigo" onSubmit={entrar} noValidate>
          <label className="gy-cod"><span>Código de 6 letras y números</span>
            <input ref={codeRef} value={code} placeholder="ABC-123" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" aria-invalid={!!err || undefined} aria-describedby="gy-cod-err"
              onChange={(e) => { const v = e.target.value, c = codeFromText(v), sobra = codeExtra(v); setErr(''); setCode(sobra ? v.toUpperCase().replace(/[^A-Z0-9-\s]/g, '').slice(0, 20) : c.length > 3 ? fmtCode(c) : c); if (!sobra && v.length > 8 && c.length === 6) entrar(undefined, c) }} /></label>
          <p id="gy-cod-err" role="alert" className={err ? 'gy-err' : 'nx-sr'}>{err}</p>
          <p className="gy-pago">Demo: probá con GYM-246, o cobrá un mes desde el Panel para ver salir uno nuevo.</p>
        </form>
      ) : (
        <form id="gy-pagar" onSubmit={cobrar} noValidate {...quieto(paying)}>
          {!elegido && lista.length > 1 && <fieldset className="gy-tipos"><legend>¿Qué mes querés pagar?</legend>
            {lista.map((x) => <label key={`${x.profe}${x.hasta}`}><input type="radio" name="gy-tipo" checked={mismoTipo(x, tipo)} onChange={() => { setOtro(x); setErr('') }} /><span>{tipoText(g, x)}</span><b>{money(precioTipo(g, x))}</b></label>)}</fieldset>}
          {!quien && <MeFields name={name} phone={phone} setName={(v) => { setName(v); setErr('') }} setPhone={(v) => { setPhone(v); setErr('') }} tried={tried} nameRef={nameRef} phoneRef={phoneRef} />}
          {err && <p className="gy-err" role="alert">{err}</p>}
          <DemoPago />
        </form>
      )}
    </Sheet>
  )
}
