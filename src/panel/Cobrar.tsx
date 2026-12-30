import { useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { actions, money, type Owed } from '../store'
import { Sheet, buzz, shieldTaps } from '../ui'
import { METHODS, methodName, type Method } from '../nexo/persist'
import { PayButtons, notify } from '../nexo/bits'
import { cajaCerrada } from '../undo'
import { club, primero, type Cobro } from './datos'

/** Cobrar eligiendo qué se paga. Con una sola cosa va directo al medio de pago. */
export function CobrarHoja({ que, onClose }: { que: Cobro; onClose: () => void }) {
  const [no, setNo] = useState<string[]>([]), [err, setErr] = useState(''), hecho = useRef(false)
  const van = que.items.filter((x) => !no.includes(x.k)), total = van.reduce((n, x) => n + x.monto, 0)
  const medios = METHODS.filter((m) => van.every((x) => x.medios.includes(m.id)))
  const pagar = (m: Method) => {
    if (hecho.current || !van.length) return
    hecho.current = true
    const atras: (() => string | void)[] = []; let mal = '', monto = 0
    for (const x of van) { const r = x.hacer(m); if (typeof r === 'string') mal = r; else { atras.unshift(r); monto += x.monto } }
    if (!atras.length) { hecho.current = false; setErr(mal); return }
    buzz([10, 30, 14]); shieldTaps(); onClose()
    notify(`Cobraste ${money(monto)} a ${que.nombre}, ${methodName(m).toLowerCase()}${mal ? `. ${mal}` : ''}`, () => { const no = atras.map((f) => f()).find(Boolean); notify(no || 'Cobro deshecho') })
  }
  return <Sheet open onClose={onClose} title={`Cobrar a ${primero(que.nombre)}`}><div className="nx nx-sheet nx-panel pn-hoja">
    {que.items.length > 1
      ? <fieldset className="pn-elige"><legend>¿Qué paga?</legend>{que.items.map((x) => <label key={x.k}><input type="checkbox" checked={!no.includes(x.k)} onChange={() => { setErr(''); setNo(no.includes(x.k) ? no.filter((k) => k !== x.k) : [...no, x.k]) }} /><i aria-hidden><Check size={16} strokeWidth={3} /></i><span>{x.que}</span><b>{money(x.monto)}</b></label>)}</fieldset>
      : <p className="nx-sub">{que.items[0]?.que}</p>}
    <p className="nx-total"><span>Total</span><b>{money(total)}</b></p>
    {err && <p className="nx-err" role="alert">{err}</p>}
    {!van.length ? <p className="nx-sub">Marcá al menos una cosa.</p> : <PayButtons medios={medios.map((m) => m.id)} onPay={pagar} verb={`Cobrar ${money(total)} con`} />}
  </div></Sheet>
}

/** Lo que alguien pagó y no se juega: se devuelve o queda a favor. */
export function DevolverHoja({ o, onClose }: { o: Owed; onClose: () => void }) {
  const [como, setComo] = useState(false), [err, setErr] = useState('')
  const listo = (t: string, f: () => boolean) => { const ok = f(); shieldTaps(); onClose(); notify(ok ? t : 'Eso ya se había resuelto en otra pantalla') }
  return <Sheet open onClose={onClose} title={`${money(o.amount)} de ${primero(o.name)}`}><div className="nx nx-sheet nx-panel pn-hoja">
    <p className="nx-sub">{o.what.replace(' · ', ', ')}. {o.why}. Pagó {o.method === 'efectivo' ? 'en efectivo' : 'por Mercado Pago'}.</p>
    {como ? <>
      <p className="nx-lab">¿Cómo se lo devolviste?</p>
      <div className="nx-row2"><button type="button" className="nx-btn is-main" onClick={() => { if (cajaCerrada()) { setErr('La caja de recepción ya se cerró hoy. Reabrila en Caja y cobros, o devolvé por Mercado Pago.'); return } listo(`Devolución de ${money(o.amount)} anotada`, () => actions.resolveOwed(o, 'devuelto', 'efectivo')) }}>En efectivo</button>
        <button type="button" className="nx-btn is-main" onClick={() => listo(`Devolución de ${money(o.amount)} anotada`, () => actions.resolveOwed(o, 'devuelto', 'mercadopago'))}>Por Mercado Pago</button></div>
      {err && <p className="nx-err" role="alert">{err}</p>}
      <button type="button" className="nx-btn is-quiet" onClick={() => setComo(false)}>Volver</button>
    </> : <div className="nx-row2">
      <button type="button" className="nx-btn is-main" onClick={() => setComo(true)}>Devolver la plata</button>
      <button type="button" className="nx-btn is-main" onClick={() => listo(`${o.name} queda con ${money(o.amount)} a favor`, () => actions.resolveOwed(o, 'favor'))}>Dejar a favor</button>
    </div>}
  </div></Sheet>
}

/** Una caja que no dio justo sigue pendiente hasta que alguien anota qué pasó. */
export function ExplicarHoja({ k, que, det, onClose }: { k: string; que: string; det: string; onClose: () => void }) {
  // Si al cerrar ya se escribió qué pasó, viene puesto y solo se confirma
  const [t, setT] = useState(() => det.split('. Nota: ')[1] ?? '')
  return <Sheet open onClose={onClose} title={que}><form className="nx nx-sheet nx-panel pn-hoja" onSubmit={(e) => { e.preventDefault(); if (!t.trim()) return; club.explica(k, t.trim()); onClose(); notify('Quedó explicada', () => club.explica(k, '')) }}>
    <p className="nx-sub">{det}</p>
    <label className="nx-f"><span>¿Qué pasó?</span><input value={t} onChange={(e) => setT(e.target.value)} maxLength={120} placeholder="Ej: faltó anotar un vuelto" autoComplete="off" /></label>
    <button type="submit" className="nx-btn is-main is-wide" disabled={!t.trim()}>Guardar la explicación</button>
  </form></Sheet>
}
