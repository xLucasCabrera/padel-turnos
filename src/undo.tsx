import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Banknote, Check, CreditCard, Lock, Undo2 } from 'lucide-react'
import { iso, money, stateNow, trackPays, useStore, voidPays, type PayRef, type Payment } from './store'
import { shieldTaps } from './ui'

/* R22 · "Deshacer" después de cobrar. Cualquier cobro del Panel pasa por cobrarCon(): queda registrado en el acto y durante
 * 8 segundos se puede volver atrás desde el aviso (arriba en el celular, abajo en la compu). Después, se anula desde la Caja del día. */
type Item = { id: number; text: string; refs: PayRef[]; undone?: boolean; efectivo?: boolean }
let item: Item | null = null
let timer = 0
const subs = new Set<() => void>()
const show = (next: Item | null, ms = 0) => {
  item = next
  clearTimeout(timer)
  if (next && ms) timer = window.setTimeout(() => show(null), ms)
  subs.forEach((f) => f())
}
/** Con la caja de recepción ya cerrada no entra más efectivo: hay que reabrirla o cobrar por otro medio. */
export const CAJA_CERRADA = 'La caja de recepción ya se cerró hoy. Reabrila en Caja y cobros, o cobrá por otro medio.'
export const YA_CONTADO = 'La caja ya se cerró con ese efectivo contado. Reabrila en Caja y cobros para cambiarlo.'
export const cajaCerrada = () => stateNow().closes.some((c) => c.date === iso(new Date()))
export function cobrarCon(who: string, amount: number, medio: Payment['method'], run: (m: Payment['method']) => void) {
  if (medio === 'efectivo' && cajaCerrada()) { show({ id: Date.now(), text: CAJA_CERRADA, refs: [], undone: true }, 6000); return }
  const refs = trackPays(() => run(medio))
  if (refs.length) show({ id: Date.now(), text: `Cobraste ${money(amount)} a ${who}, ${medio === 'efectivo' ? 'en efectivo' : 'por Mercado Pago'}`, refs, efectivo: medio === 'efectivo' }, 8000)
  else show({ id: Date.now(), text: 'Eso ya estaba cobrado', refs: [], undone: true }, 4000)
}
/** Cobrar en dos toques: primero "Cobrar", después con qué paga. El segundo clic de un doble clic no cobra. */
export function CobrarDos({ who, amount, run, className, children }: { who: string; amount: number; run: (m: Payment['method']) => void; className: string; children: ReactNode }) {
  const [abre, setAbre] = useState(0)
  const con = (m: Payment['method']) => { if (Date.now() - abre < 450) return; setAbre(0); cobrarCon(who, amount, m, run); shieldTaps() }
  return abre ? <span className="cd-dos" role="group" aria-label={`¿Con qué paga ${who}?`}>
    <button type="button" className={className} autoFocus onClick={() => con('efectivo')}><Banknote size={18} aria-hidden /> Efectivo</button>
    <button type="button" className={className} onClick={() => con('mercadopago')}><CreditCard size={18} aria-hidden /> Mercado Pago</button>
  </span> : <button type="button" className={className} onClick={() => { if (!document.body.classList.contains('tap-shield')) setAbre(Date.now()) }}>{children}</button>
}
export function UndoBar() {
  const [, bump] = useState(0)
  const singles = useStore().singles
  // Si el turno cobrado se canceló, ese cobro ya no se deshace: quedó en Devoluciones
  const gone = !!item && !item.undone && item.refs.every((r) => r.kind === 'suelto' && !singles.some((x) => x.id === r.id))
  useEffect(() => { if (gone) show(null) }, [gone])
  useEffect(() => {
    const f = () => bump((n) => n + 1)
    subs.add(f)
    return () => { subs.delete(f); if (!subs.size) show(null) }
  }, [])
  return createPortal(
    <div className={`r22-undo ${item ? 'on' : ''}`} role="status" aria-live="polite">
      {item && <>
        {item.text === CAJA_CERRADA ? <Lock size={18} aria-hidden /> : <Check size={18} aria-hidden />}<span>{item.text}</span>
        {!item.undone && <button type="button" onClick={() => {
          const it = item!
          if (Date.now() - it.id < 450) return // doble toque en Cobrar: el segundo no deshace
          // Ya se contó y se cerró con ese efectivo adentro
          if (it.efectivo && cajaCerrada()) { show({ ...it, undone: true, text: YA_CONTADO }, 6000); return }
          const n = voidPays(it.refs)
          show({ ...it, undone: true, text: n ? `Listo: se anuló el cobro de ${money(n)}` : 'Ese cobro ya no estaba' }, 3500)
        }}><Undo2 size={16} aria-hidden /> Deshacer</button>}
        {!item.undone && <i key={item.id} aria-hidden />}
      </>}
    </div>, document.body)
}
