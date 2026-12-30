import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { leaveStep } from './ui'

/**
 * Pago único: el turno se registra recién cuando el pago se confirma. `pay` muestra "Procesando" y después llama a `ok`,
 * que es quien guarda el turno. Si la hoja se cierra en el medio (`cancel`), no se cobra ni se guarda nada.
 */
export function usePago() {
  const [paying, setPaying] = useState(false)
  const timer = useRef<number>()
  const run = useRef(0) // cada pago tiene su número: uno cancelado no puede confirmarse después
  const cancel = () => { run.current++; clearTimeout(timer.current); setPaying(false) }
  useEffect(() => () => { run.current++; clearTimeout(timer.current) }, [])
  const pay = (btn: HTMLElement | null, ok: () => void) => {
    if (paying) return
    const n = ++run.current
    setPaying(true)
    timer.current = window.setTimeout(() => {
      const end = () => { if (run.current === n) { setPaying(false); ok() } }
      if (btn) leaveStep(btn, end); else end()
    }, 1300)
  }
  return { paying, pay, cancel }
}
export const Procesando = () => <><Loader2 className="spin" size={18} aria-hidden /> Pagando…</>
/** Mientras se procesa el pago, los datos no se pueden cambiar. */
export const quieto = (on: boolean) => (on ? { inert: '' } : {}) as object
export const DemoPago = () => <p className="hint center">Demo: el pago es simulado, no se cobra nada.</p>
