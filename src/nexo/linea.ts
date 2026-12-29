import { useLayoutEffect, type RefObject } from 'react'
import { reduced } from '../ui'

/* La línea lima de la landing: el recorrido de la pelota del remate. Une los tres lugares (nexo = unión) y termina en
 * "Cómo llegar". Pasa por los [data-paso] de la página, en orden, siempre hacia abajo y por detrás de los textos.
 * La pelota tiene peso: sigue al dedo con un poco de inercia, rueda, se estira cuando va rápido y deja estela. Al llegar a
 * un [data-golpe] (el aro del disco, el café, el pin) lo enciende; si se vuelve a subir, se apaga. */
export function useNexo(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = root.current, svg = el?.querySelector<SVGSVGElement>('.ld-linea'), path = svg?.querySelector('path'), tail = svg?.querySelector<SVGPathElement>('.ld-estela')
    const over = el?.querySelector<SVGSVGElement>('.is-pelota'), ball = over?.querySelector<SVGGElement>('g'), spin = over?.querySelector<SVGGElement>('.ld-pelota')
    if (!el || !svg || !path || !tail || !over || !ball || !spin) return
    const still = reduced(), N = 240
    let total = 0, ys: number[] = [], frame = 0, top = 0, y0 = 0, len = 0, then = 0
    let first = true
    let hits: { n: Element; s: Element | null; y: number }[] = [], cup = [0, 0, 0], lima = [0, 0]
    /** A qué altura tendría que estar con este scroll: arranca en la pelota de la foto, enseguida queda a media pantalla y
     *  al final de la página llega a destino. (window.scrollY sin descontar la barra: sale con el primer movimiento.) */
    const meta = () => {
      const vh = window.innerHeight, sc = Math.max(0, window.scrollY), max = Math.max(1, document.documentElement.scrollHeight - vh)
      const y = sc + y0 + (vh * .6 - top - y0) * Math.min(1, sc / 260), end = ys[N]
      return still ? end : Math.min(end, y + (end - y) * Math.min(1, Math.max(0, (sc - (max - 320)) / 260)))
    }
    /** Cuánto recorrido hay hasta esa altura. */
    const en = (y: number) => { const i = ys.findIndex((v) => v >= y); return i < 0 ? total : i === 0 ? 0 : total * (i - 1 + (y - ys[i - 1]) / (ys[i] - ys[i - 1] || 1)) / N }
    const goal = () => en(meta())
    const paint = (v: number) => {
      const p = path.getPointAtLength(len), q = path.getPointAtLength(Math.min(total, len + 2)), o = path.getPointAtLength(Math.max(0, len - 2))
      const fast = Math.min(1, Math.abs(v) / 2200), size = 40 + fast * 150
      path.style.strokeDashoffset = String(total - len)
      tail.style.strokeDasharray = `${Math.min(size, len)} ${total + size}`
      tail.style.strokeDashoffset = String(-(v < 0 ? len : Math.max(0, len - size)))
      tail.style.opacity = String(Math.min(1, fast * 1.6))
      // Entre golpe y golpe la pelota viene hacia la cámara: crece en el aire y pica chica justo donde enciende algo
      const to = hits.findIndex((h) => h.y > p.y), a = hits[to - 1]?.y, b = hits[to]?.y
      const z = still || a === undefined || b === undefined ? 1 : 1 + 1.7 * Math.sin(Math.PI * (p.y - a) / (b - a)) ** 1.5
      ball.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${Math.atan2(q.y - o.y, q.x - o.x) * 180 / Math.PI}) scale(${z * (1 + fast * .24)} ${z * (1 - fast * .15)})`)
      // Llegó: ahora el pin es la pelota. Y en el café cae adentro y vuelve a salir por debajo de la taza
      ball.style.opacity = len > total - 14 || (p.y > cup[0] && p.y < cup[1] && p.x < cup[2]) ? '0' : '1'
      // Sobre la cancha lima la pelota lima no se ve: ahí va blanca
      ball.classList.toggle('is-blanca', p.y >= lima[0] && p.y < lima[1])
      spin.setAttribute('transform', `rotate(${len * 1.4})`)
      for (const h of hits) h.n.classList.toggle('on', len > 1 && p.y >= h.y - 14)
      for (const h of hits) h.s?.classList.toggle('is-golpe', h.n.classList.contains('on'))
    }
    const step = (t: number) => {
      frame = 0
      if (!total) return
      const dt = Math.min(.05, then ? (t - then) / 1000 : .016), to = goal()
      then = t
      // Al volver a la página el scroll se repone después de armarla: la pelota ya aparece en su lugar
      if (first) { first = false; len = to }
      const gap = to - len, far = window.innerHeight * .9
      // Lejos (un salto de scroll o volver atrás) no se arrastra por media página: arranca cerca
      if (Math.abs(gap) > far) len = to - Math.sign(gap) * far
      // Nunca se pierde debajo de la barra ni por abajo de la pantalla
      const s = window.scrollY, m = meta()
      if (to > len) len = Math.max(len, en(Math.min(m, s + 24)))
      else if (to < len) len = Math.min(len, en(Math.max(m, s + window.innerHeight - top - 24)))
      const was = len
      len = still || Math.abs(to - len) < .4 ? to : len + Math.sign(to - len) * Math.min(Math.abs(to - len) * (1 - Math.exp(-dt * 9)), dt * 2600)
      paint((len - was) / dt)
      if (len !== to) frame = requestAnimationFrame(step); else then = 0
    }
    const ask = () => { if (!frame) frame = requestAnimationFrame(step) }
    const measure = () => {
      const box = el.getBoundingClientRect()
      if (!box.width) return
      top = box.top + window.scrollY
      const mid = (n: Element) => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top] }
      // Hay puntos solo del celular y solo de la compu: los que no se ven no cuentan
      const pin = el.querySelector('.r22-club-l svg')
      const stops = [...el.querySelectorAll('[data-paso]'), pin].filter((n) => !!n?.getClientRects().length) as Element[]
      const pts = stops.map(mid)
      if (pts.length < 2) return
      hits = [...el.querySelectorAll('[data-golpe]'), pin].filter((n) => !!n).map((n) => ({ n: n!, s: n!.closest('[data-escena]'), y: mid(n!)[1] }))
      const junta = el.querySelector('.is-junta'), piso = el.querySelector('.ld-lima')
      if (junta && piso) lima = [mid(junta)[1] - 14, piso.getBoundingClientRect().bottom - box.top - 30]
      const cafe = el.querySelector('.ld-golpe.is-cafe'), taza = el.querySelector('.ld-taza')
      if (cafe && taza) { const t = taza.getBoundingClientRect(); cup = [mid(cafe)[1] - 4, t.bottom - box.top, t.left - box.left + t.width * .6] }
      for (const v of [svg, over]) v.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`)
      const d = pts.reduce((d, [x, y], i) => { if (!i) return `M${x} ${y}`; const [a, b] = pts[i - 1], k = (y - b) * .55; return `${d}C${a} ${b + k} ${x} ${y - k} ${x} ${y}` }, '')
      const part = total ? len / total : -1
      path.setAttribute('d', d); tail.setAttribute('d', d)
      total = path.getTotalLength()
      ys = Array.from({ length: N + 1 }, (_, i) => path.getPointAtLength(total * i / N).y)
      y0 = pts[0][1]
      path.style.strokeDasharray = String(total)
      len = part < 0 ? goal() : part * total
      paint(0); ask()
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('scroll', ask, { passive: true })
    return () => { ro.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('scroll', ask) }
  }, [root])
}
