import { useLayoutEffect, type RefObject } from 'react'
import { reduced } from '../ui'
import { ALTURA } from './escena'
import { chispas, type Golpe } from './chispas'

/* La línea lima de la landing: el recorrido de la pelota del remate. Une los tres lugares (nexo = unión) y termina en
 * "Cómo llegar". Pasa por los [data-paso] de la página, en orden, siempre hacia abajo y por detrás de los textos.
 * La pelota (16 cuadros de una pelota que rueda) tiene peso: sigue al dedo con un poco de inercia, se estira cuando va rápido y deja estela. Al llegar a
 * un [data-golpe] (el aro del disco, el café, el pin) lo enciende; si se vuelve a subir, se apaga. */
export function useNexo(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = root.current, svg = el?.querySelector<SVGSVGElement>('.ld-linea'), path = svg?.querySelector('path')
    const over = el?.querySelector<SVGSVGElement>('.is-pelota'), ball = over?.querySelector<SVGGElement>('g'), tail = over?.querySelector<SVGPathElement>('.ld-estela'), sombra = over?.querySelector<SVGElement>('.ld-sombra'), cara = over?.querySelector('image'), cv = el?.querySelector<HTMLCanvasElement>('.ld-chispas')
    if (!el || !svg || !path || !tail || !over || !ball || !sombra || !cara || !cv) return
    const still = reduced(), N = 800
    const aire = chispas(cv)
    let total = 0, xs: number[] = [], ys: number[] = [], frame = 0, top = 0, y0 = 0, len = 0, then = 0
    let first = true
    let hits: { n: Element; s: Element | null; x: number; y: number; on: boolean; k?: Golpe }[] = [], cup = [0, 0, 0]
    /** A qué altura tendría que estar con este scroll: arranca en la pelota de la foto, enseguida queda a media pantalla y
     *  al final de la página llega a destino. (window.scrollY sin descontar la barra: sale con el primer movimiento.) */
    const meta = () => {
      const vh = window.innerHeight, sc = Math.max(0, window.scrollY), max = Math.max(1, document.documentElement.scrollHeight - vh)
      const y = sc + y0 + (vh * ALTURA - top - y0) * Math.min(1, sc / 260), end = ys[N]
      return still ? end : Math.min(end, y + (end - y) * Math.min(1, Math.max(0, (sc - (max - 320)) / 260)))
    }
    /** Cuánto recorrido hay hasta esa altura. */
    const en = (y: number) => { const i = ys.findIndex((v) => v >= y); return i < 0 ? total : i === 0 ? 0 : total * (i - 1 + (y - ys[i - 1]) / (ys[i] - ys[i - 1] || 1)) / N }
    const goal = () => en(meta())
    /** El punto del recorrido a esa distancia, de la tabla ya medida (preguntarle al SVG en cada cuadro es lento). */
    const pt = (l: number) => { const k = Math.min(N, Math.max(0, l / (total || 1) * N)), i = Math.min(N - 1, Math.floor(k)), f = k - i; return { x: xs[i] + (xs[i + 1] - xs[i]) * f, y: ys[i] + (ys[i + 1] - ys[i]) * f } }
    const paint = (v: number) => {
      const p = pt(len), q = pt(Math.min(total, len + 2)), o = pt(Math.max(0, len - 2))
      const fast = Math.min(1, Math.abs(v) / 2400), size = Math.min(fast * 230, v < 0 ? total - len : len)
      path.style.strokeDashoffset = String(total - len)
      // Entre golpe y golpe la pelota viene hacia la cámara: crece en el aire y pica chica justo donde enciende algo
      const to = hits.findIndex((h) => h.y > p.y), a = hits[to - 1]?.y, b = hits[to]?.y
      const giro = Math.atan2(q.y - o.y, q.x - o.x) * 180 / Math.PI, z = still || a === undefined || b === undefined ? 1 : 1 + 1.7 * Math.sin(Math.PI * (p.y - a) / (b - a)) ** 1.5
      ball.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${giro}) scale(${z * (1 + fast * .2)} ${z * (1 - fast * .13)}) rotate(${-giro})`)
      // Llegó: ahora el pin es la pelota. Y en el café cae adentro y vuelve a salir por debajo de la taza
      ball.style.opacity = len > total - 14 || (p.y > cup[0] && p.y < cup[1] && p.x < cup[2]) ? '0' : '1'
      // La sombra se separa y se aclara cuando la pelota está en el aire
      sombra.setAttribute('transform', `translate(${p.x + 5 + (z - 1) * 16} ${p.y + 8 + (z - 1) * 26}) scale(${.8 + z * .35})`)
      sombra.style.opacity = ball.style.opacity === '0' ? '0' : String(1.1 - z * .32)
      cara.setAttribute('x', String(-120 * (Math.floor(len / 11) % 16)))
      // La estela: una punta que se afina hacia atrás, solo cuando va rápido
      if (size > 14) {
        const a: string[] = [], b: string[] = [], n = 9
        for (let i = 0; i <= n; i++) {
          const at = len - Math.sign(v) * size * (1 - i / n), s = pt(at), u = pt(Math.max(0, at - 2)), g = Math.hypot(s.x - u.x, s.y - u.y) || 1, w = 8.5 * z * (i / n) ** 1.4, dx = -(s.y - u.y) / g * w, dy = (s.x - u.x) / g * w
          a.push(`${s.x + dx} ${s.y + dy}`); b.unshift(`${s.x - dx} ${s.y - dy}`)
        }
        tail.setAttribute('d', `M${a.join('L')}L${b.join('L')}Z`)
      }
      tail.style.opacity = size > 14 && ball.style.opacity === '1' ? String(Math.min(.75, fast)) : '0'
      // Se enciende un pelo antes de tocar (lo que tarda el ojo) y se apaga recién bien arriba, para que no titile en el borde
      // Con un deslizón rápido manda la pantalla y no la pelota: el lugar se prende apenas llega a su altura
      const antes = 18 + Math.min(70, Math.max(0, v) * .07), aca = v > 0 ? Math.max(p.y, meta() - 12) : p.y
      for (const h of hits) {
        const on = len > 1 && aca >= (h.on ? h.y - 110 : h.y - antes)
        if (on === h.on) continue
        h.on = on; h.n.classList.toggle('on', on); h.s?.classList.toggle('is-golpe', on)
        if (!on || !h.k || still || v <= 0) continue
        const r = el.getBoundingClientRect(), y = r.top + h.y
        if (y > 0 && y < window.innerHeight) aire.salta(h.k, r.left + h.x, y)
      }
    }
    const step = (t: number) => {
      frame = 0
      if (!total) return
      const dt = Math.min(.05, then ? (t - then) / 1000 : .016), to = goal()
      then = t
      // Al volver a la página el scroll se repone después de armarla: la pelota ya aparece en su lugar
      if (first) { first = false; len = to }
      const gap = to - len, far = window.innerHeight * .22
      // Lejos (un salto de scroll o volver atrás) no se queda atrás: arranca cerca
      if (Math.abs(gap) > far) len = to - Math.sign(gap) * far
      // Nunca se pierde debajo de la barra ni por abajo de la pantalla
      const s = window.scrollY, m = meta()
      if (to > len) len = Math.max(len, en(Math.min(m, s + 24)))
      else if (to < len) len = Math.min(len, en(Math.max(m, s + window.innerHeight - top - 24)))
      const was = len
      len = still || Math.abs(to - len) < .4 ? to : len + Math.sign(to - len) * Math.min(Math.abs(to - len) * (1 - Math.exp(-dt * 17)), dt * 5600)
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
      hits = [...el.querySelectorAll('[data-golpe]'), pin].filter((n) => !!n).map((n) => { const [x, y] = mid(n!); return { n: n!, s: n!.closest('[data-escena]'), x, y, on: n!.classList.contains('on'), k: (['junta', 'disco', 'cafe'] as const).find((k) => n!.classList.contains(`is-${k}`)) } })
      const cafe = el.querySelector('.ld-golpe.is-cafe'), taza = el.querySelector('.ld-taza')
      if (cafe && taza) { const t = taza.getBoundingClientRect(); cup = [mid(cafe)[1] - 4, t.bottom - box.top, t.left - box.left + t.width * .6] }
      for (const v of [svg, over]) v.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`)
      const d = pts.reduce((d, [x, y], i) => { if (!i) return `M${x} ${y}`; const [a, b] = pts[i - 1], k = (y - b) * .55; return `${d}C${a} ${b + k} ${x} ${y - k} ${x} ${y}` }, '')
      const part = total ? len / total : -1
      path.setAttribute('d', d)
      total = path.getTotalLength()
      const pts2 = Array.from({ length: N + 1 }, (_, i) => path.getPointAtLength(total * i / N))
      xs = pts2.map((p) => p.x); ys = pts2.map((p) => p.y)
      y0 = pts[0][1]
      path.style.strokeDasharray = String(total)
      len = part < 0 ? goal() : part * total
      paint(0); ask()
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('scroll', ask, { passive: true })
    return () => { ro.disconnect(); cancelAnimationFrame(frame); aire.corta(); window.removeEventListener('scroll', ask) }
  }, [root])
}
