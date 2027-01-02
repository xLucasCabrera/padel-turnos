import { reduced } from '../ui'

/* Bajar hasta una sección de la misma página. No usa el deslizado del navegador: dentro de la app de Claude y en algunos
 * navegadores internos (Instagram) puede no arrancar. Se mueve la página cuadro por cuadro, se corta si la persona toca o
 * desliza, y al final se comprueba que haya llegado. */
let soltar: (() => void) | null = null
export function irA(id: string) {
  const s = document.getElementById(id), caja = document.scrollingElement ?? document.documentElement
  if (!s) return
  soltar?.()
  const px = (v: string) => parseFloat(v) || 0
  const meta = () => {
    const y = s.getBoundingClientRect().top + caja.scrollTop - px(getComputedStyle(document.documentElement).scrollPaddingTop) - px(getComputedStyle(s).scrollMarginTop)
    return Math.max(0, Math.min(y, caja.scrollHeight - window.innerHeight))
  }
  const desde = caja.scrollTop, dura = reduced() ? 0 : Math.min(1000, 450 + Math.abs(meta() - desde) * .22)
  let frame = 0, reloj = 0, t0 = 0
  const fuera = () => { cancelAnimationFrame(frame); clearTimeout(reloj); for (const e of ['touchstart', 'wheel', 'keydown']) removeEventListener(e, fuera); soltar = null }
  const llegar = () => {
    fuera()
    caja.scrollTop = meta()
    if (Math.abs(caja.scrollTop - meta()) > 4) s.scrollIntoView()
    const h = s.querySelector<HTMLElement>('h2')
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }) }
  }
  if (!dura) { llegar(); return }
  soltar = fuera
  for (const e of ['touchstart', 'wheel', 'keydown']) addEventListener(e, fuera, { passive: true })
  const paso = (t: number) => {
    t0 ||= t
    const k = Math.min(1, (t - t0) / dura), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2
    if (k === 1) { llegar(); return }
    caja.scrollTop = desde + (meta() - desde) * e
    frame = requestAnimationFrame(paso)
  }
  frame = requestAnimationFrame(paso)
  reloj = window.setTimeout(llegar, dura + 400) // si los cuadros no corren, llega igual
}
