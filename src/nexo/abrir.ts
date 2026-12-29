import { useRef, type MouseEvent } from 'react'
import { reduced } from '../ui'
import type { View } from '../App'

export type Pt = [number, number]
export const poly = (pts: Pt[], u = '%') => `polygon(${pts.map(([x, y]) => `${x}${u} ${y}${u}`).join(', ')})`

/** La forma tocada (en % de su caja) crece hasta llenar la pantalla y ahí se abre la sección. Con foto la acerca; sin foto usa su color. */
export function useAbrir(go: (v: View) => void) {
  const busy = useRef(false)
  return (e: MouseEvent<HTMLAnchorElement>, to: View, pts: Pt[], foto?: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    if (busy.current) return
    if (reduced() || !document.body.animate) return go(to)
    busy.current = true
    const shape = foto ? e.currentTarget : e.currentTarget.querySelector<HTMLElement>('.nxl-s')!
    const box = shape.getBoundingClientRect(), W = innerWidth, H = innerHeight
    const t = { duration: 460, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' as const }
    const over = document.createElement('div')
    over.className = 'nxk-over'; over.setAttribute('aria-hidden', 'true')
    ;(document.querySelector('.nx-inicio') ?? document.body).append(over)
    if (foto) {
      const from = [...e.currentTarget.querySelectorAll('img')].find((m) => m.src.endsWith(foto) || m.classList.contains('is-on'))!, r = from.getBoundingClientRect(), img = new Image()
      img.src = foto
      Object.assign(img.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, objectPosition: getComputedStyle(from).objectPosition })
      over.append(img)
      const k = Math.max(W / r.width, H / r.height) * 1.02
      img.animate([{ transform: 'none' }, { transform: `translate(${(W - r.width * k) / 2 - r.left}px, ${(H - r.height * k) / 2 - r.top}px) scale(${k})` }], { ...t, duration: 340, easing: 'cubic-bezier(.3,.7,.2,1)' })
    } else over.style.background = getComputedStyle(shape).backgroundColor
    const px = pts.map(([x, y]): Pt => [box.left + box.width * x / 100, box.top + box.height * y / 100])
    const xs = px.map((p) => p[0]), ys = px.map((p) => p[1])
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * .7
    const big = px.map(([x, y]): Pt => [cx + (x - cx) * 26, cy + (y - cy) * 26])
    const a = over.animate([{ clipPath: poly(px, 'px') }, { clipPath: poly(big, 'px') }], t)
    const root = document.documentElement
    let done = false
    const enter = () => {
      if (done) return
      done = true
      root.classList.add('nx-monte')
      go(to)
      setTimeout(() => { root.classList.remove('nx-monte'); over.remove(); busy.current = false }, 1200)
    }
    a.onfinish = enter
    setTimeout(enter, 700) // con la pestaña en segundo plano la animación no termina
  }
}
