import { useLayoutEffect, type RefObject } from 'react'
import { reduced } from '../ui'

/* La línea lima de la landing: el recorrido de la pelota del remate. Une los tres lugares (nexo = unión) y termina en
 * "Cómo llegar". Pasa por los [data-paso] de la página, en orden, siempre hacia abajo y por detrás de los textos. */
export function useNexo(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = root.current, svg = el?.querySelector<SVGSVGElement>('.ld-linea'), path = svg?.querySelector('path'), ball = svg?.querySelector('circle')
    if (!el || !svg || !path || !ball) return
    let total = 0, ys: number[] = [], frame = 0, top = 0, y0 = 0
    const N = 240
    const draw = () => {
      frame = 0
      if (!total) return
      const vh = window.innerHeight, sc = Math.max(0, window.scrollY - top), max = Math.max(1, document.documentElement.scrollHeight - vh - top)
      // Arranca en la pelota, enseguida queda a media pantalla y al final de la página llega a destino
      let y = sc + y0 + (vh * .6 - y0) * Math.min(1, sc / 260)
      const end = ys[N], last = Math.max(0, (sc - (max - 320)) / 320)
      y = reduced() ? end : Math.min(end, y + (end - y) * Math.min(1, last))
      let i = ys.findIndex((v) => v >= y)
      if (i < 0) i = N
      const len = i === 0 ? 0 : total * (i - 1 + (y - ys[i - 1]) / (ys[i] - ys[i - 1] || 1)) / N
      path.style.strokeDashoffset = String(total - len)
      const p = path.getPointAtLength(len)
      ball.setAttribute('transform', `translate(${p.x} ${p.y})`)
    }
    const ask = () => { if (!frame) frame = requestAnimationFrame(draw) }
    const measure = () => {
      const box = el.getBoundingClientRect()
      if (!box.width) return
      top = box.top + window.scrollY
      // Hay puntos solo del celular y solo de la compu: los que no se ven no cuentan
      const stops = [...el.querySelectorAll('[data-paso]'), el.querySelector('.r22-club-l svg')].filter((n) => !!n?.getClientRects().length) as Element[]
      const pts = stops.map((n) => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top] })
      if (pts.length < 2) return
      svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`)
      path.setAttribute('d', pts.reduce((d, [x, y], i) => { if (!i) return `M${x} ${y}`; const [a, b] = pts[i - 1], k = (y - b) * .55; return `${d}C${a} ${b + k} ${x} ${y - k} ${x} ${y}` }, ''))
      total = path.getTotalLength()
      ys = Array.from({ length: N + 1 }, (_, i) => path.getPointAtLength(total * i / N).y)
      y0 = pts[0][1]
      path.style.strokeDasharray = String(total)
      draw()
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('scroll', ask, { passive: true })
    return () => { ro.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('scroll', ask) }
  }, [root])
}
