import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Undo2 } from 'lucide-react'
import { money, trackPays, voidPays, type PayRef } from './store'

/* R22 · "Deshacer" después de cobrar. Cualquier cobro del Panel pasa por cobrarCon(): queda registrado en el acto y durante
 * 8 segundos se puede volver atrás desde la barra de abajo. Después, se anula desde la Caja del día. */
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
export function cobrarCon(who: string, amount: number, run: () => void) {
  const refs = trackPays(run)
  if (refs.length) show({ id: Date.now(), text: `Cobraste ${money(amount)} a ${who}`, refs }, 8000)
}
export function UndoBar() {
  const [, bump] = useState(0)
  useEffect(() => {
    const f = () => bump((n) => n + 1)
    subs.add(f)
    return () => { subs.delete(f); if (!subs.size) show(null) }
  }, [])
  return createPortal(
    <div className={`r22-undo ${item ? 'on' : ''}`} role="status" aria-live="polite">
      {item && <>
        <Check size={18} aria-hidden /><span>{item.text}</span>
        {!item.undone && <button type="button" onClick={() => { const it = item!; const n = voidPays(it.refs); show({ ...it, undone: true, text: `Listo: se anuló el cobro de ${money(n)}` }, 3500) }}><Undo2 size={16} aria-hidden /> Deshacer</button>}
        {!item.undone && <i key={item.id} aria-hidden />}
      </>}
    </div>, document.body)
}
