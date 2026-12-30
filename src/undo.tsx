import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Lock, Undo2 } from 'lucide-react'
import { iso, money, stateNow, trackPays, useStore, voidPays, type PayRef } from './store'

/* R22 · "Deshacer" después de cobrar. Cualquier cobro del Panel pasa por cobrarCon(): queda registrado en el acto y durante
 * 8 segundos se puede volver atrás desde el aviso (arriba en el celular, abajo en la compu). Después, se anula desde la Caja del día. */
type Item = { id: number; text: string; refs: PayRef[]; undone?: boolean }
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
export const cajaCerrada = () => stateNow().closes.some((c) => c.date === iso(new Date()))
export function cobrarCon(who: string, amount: number, run: () => void) {
  if (cajaCerrada()) { show({ id: Date.now(), text: CAJA_CERRADA, refs: [], undone: true }, 6000); return }
  const refs = trackPays(run)
  if (refs.length) show({ id: Date.now(), text: `Cobraste ${money(amount)} a ${who}`, refs }, 8000)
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
          const n = voidPays(it.refs)
          show({ ...it, undone: true, text: n ? `Listo: se anuló el cobro de ${money(n)}` : 'Ese cobro ya no estaba' }, 3500)
        }}><Undo2 size={16} aria-hidden /> Deshacer</button>}
        {!item.undone && <i key={item.id} aria-hidden />}
      </>}
    </div>, document.body)
}
