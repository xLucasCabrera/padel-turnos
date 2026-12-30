import { useLayoutEffect, type RefObject } from 'react'
import { reduced } from '../ui'
import { ALTURA } from './escena'

/** Un lugar donde la pelota frena un instante (`pausa`, en ms) y sale con envión: aunque el dedo vaya lento, avanza `salto` de una. */
type Tope = { l: number; pausa: number; salto: number; clase: string }

/* La línea lima de la landing: el recorrido de la pelota del remate. Une los tres lugares (nexo = unión) y termina en
 * "Cómo llegar". Pasa por los [data-paso] de la página, en orden, siempre hacia abajo y por detrás de los textos.
 * La pelota (16 cuadros de una pelota que rueda) tiene peso: sigue al dedo con un poco de inercia. Al llegar a
 * un [data-golpe] (el aro del disco, el café, el pin) lo enciende; si se vuelve a subir, se apaga. */
export function useNexo(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = root.current, vela = el?.querySelector<HTMLElement>('.ld-linea > div'), corte = vela?.parentElement, svg = vela?.querySelector('svg'), path = svg?.querySelector('path')
    const ball = el?.querySelector<HTMLElement>('.ld-bola'), cara = ball?.querySelector('img')
    if (!el || !vela || !corte || !svg || !path || !ball || !cara) return
    const still = reduced(), N = 800
    let total = 0, alto = 0, xs: number[] = [], ys: number[] = [], frame = 0, top = 0, y0 = 0, len = 0, then = 0
    let first = true, quieta = 0, pego: Tope | null = null, topes: Tope[] = []
    let hits: { n: Element; s: Element | null; y: number; on: boolean; toco?: boolean }[] = [], cup = [0, 0]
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
      const p = pt(len)
      // La línea ya está dibujada entera: se descubre corriendo una ventana. Solo se mueven capas, la página no se vuelve a pintar
      corte.style.transform = `translate3d(0,${p.y - alto}px,0)`
      // Al arrancar, la línea aparece de a poco: un pedacito suelto arriba de la pelota parecía un error
      corte.style.opacity = `${Math.min(1, Math.max(0, (len - 24) / 90))}`
      vela.style.transform = `translate3d(0,${alto - p.y}px,0)`
      // Entre golpe y golpe la pelota se acerca un poco y pica chica justo donde enciende algo
      const to = hits.findIndex((h) => h.y > p.y), a = hits[to - 1]?.y, b = hits[to]?.y
      const z = still || a === undefined || b === undefined ? 1 : 1 + .6 * Math.sin(Math.PI * (p.y - a) / (b - a)) ** 1.5
      ball.style.transform = `translate3d(${p.x}px,${p.y}px,0) scale(${z})`
      // Llegó: ahora el pin es la pelota. Y en el café cae adentro y vuelve a salir por la punta de la medialuna
      ball.classList.toggle('en-aire', len < 60)
      // Toca el café o la paleta bajando: ahí arranca la onda (onda.ts)
      for (const h of hits) {
        const toca = p.y > h.y - (h.n.classList.contains('is-cafe') ? 13 : 4)
        if (toca && h.toco === false && v > 0) h.n.dispatchEvent(new Event('cae'))
        h.toco = toca
      }
      ball.style.opacity = len > total - 14 || (p.y > cup[0] && p.y < cup[1]) ? '0' : '1'
      cara.style.transform = `translate3d(${-24 * (Math.floor(len / 11) % 16)}px,0,0)`
      // Se enciende un pelo antes de tocar (lo que tarda el ojo) y se apaga recién bien arriba, para que no titile en el borde
      // Con un deslizón rápido manda la pantalla y no la pelota: el lugar se prende apenas llega a su altura
      const antes = 18 + Math.min(70, Math.max(0, v) * .07), aca = v > 0 ? Math.max(p.y, meta() - 12) : p.y
      for (const h of hits) {
        const on = len > 1 && aca >= (h.on ? h.y - 110 : h.y - antes + (h.n.classList.contains('is-disco') ? 10 : 0))
        if (on === h.on) continue
        h.on = on; h.n.classList.toggle('on', on); h.s?.classList.toggle('is-golpe', on)
      }
    }
    const step = (t: number) => {
      frame = 0
      if (!total) return
      // Recién pegó en la paleta, o la medialuna está tomando aire: espera un instante
      if (t < quieta) { then = t; frame = requestAnimationFrame(step); return }
      const dt = Math.min(.05, then ? (t - then) / 1000 : .016), meta0 = goal()
      if (pego && (meta0 < pego.l - 12 || meta0 > pego.l + pego.salto)) pego = null
      const to = pego ? pego.l + pego.salto : meta0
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
      const tope = still ? undefined : topes.find((h) => was < h.l && len >= h.l)
      if (tope) { len = tope.l; pego = tope; quieta = t + tope.pausa; ball.classList.remove('pega', 'sale'); void ball.offsetWidth; ball.classList.add(tope.clase) }
      paint((len - was) / dt)
      if (tope || len !== to) frame = requestAnimationFrame(step); else then = 0
    }
    const ask = () => { if (!frame) frame = requestAnimationFrame(step) }
    const measure = () => {
      const box = el.getBoundingClientRect()
      if (!box.width) return
      top = box.top + window.scrollY
      const mid = (n: Element) => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top] }
      // Hay puntos solo del celular y solo de la compu: los que no se ven no cuentan
      const pin = el.querySelector('.ld-pin svg')
      const stops = [...el.querySelectorAll('[data-paso]'), pin].filter((n) => !!n?.getClientRects().length) as Element[]
      const pts = stops.map(mid)
      if (pts.length < 2) return
      // El disco se prende cuando la pelota toca el aro por arriba, no recién en el centro (Lucas, 30/12)
      hits = [...el.querySelectorAll('[data-golpe]'), pin].filter((n) => !!n).map((n) => ({ n: n!, s: n!.classList.contains('is-boca') ? null : n!.closest(n!.classList.contains('is-letras') ? '.ld-mesa' : '[data-escena]'), y: n!.classList.contains('is-disco') ? n!.getBoundingClientRect().top - box.top : mid(n!)[1], on: n!.classList.contains('on') })).sort((p, q) => p.y - q.y)
      const cafe = el.querySelector('.ld-golpe.is-cafe'), boca = el.querySelector('.ld-golpe.is-boca')
      if (cafe && boca) cup = [mid(cafe)[1] - 4, mid(boca)[1] + .5]
      alto = box.height
      svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`)
      let a = 0, b = 0
      const tramos: number[][] = [] // cada uno: los 8 números de una curva (sale de x,y; dos manijas; llega a x,y)
      const tira = (...c: number[]) => { tramos.push([a, b, ...c]); a = c[4]; b = c[5] }
      let empezo = false
      const curva = (x: number, y: number) => { const k = (y - b) * .55; if (empezo) tira(a, b + k, x, y - k, x, y); empezo = true; a = x; b = y }
      const frena: [number, string][] = []
      pts.forEach(([x, y], i) => {
        const como = (stops[i] as HTMLElement).dataset.como
        // La pelota nunca sube: si el envión anterior ya pasó de largo este punto, no cuenta
        if (empezo && y < b + 4) return
        if (!como) return curva(x, y)
        // La paleta mira a la derecha: la pelota le llega de ese lado, pega y vuelve a salir para ahí, en punta.
        // En la medialuna viene por adentro y sale por la punta, para el mismo lado
        const w = Math.min(96, box.width - x - 14), h = 60 + w * .7
        if (como === 'sale') curva(x, y)
        else { curva(x + w, y - h); tira(a, y - h * .45, x + w * .75, y - w * .42, x, y) }
        tira(x + w * .7, y + w * .3, x + w, y + h * .5, x + w, y + h * 1.2)
        frena.push([y, como])
      })
      const part = total ? len / total : -1
      const d = tramos.map((t, i) => `${i ? '' : `M${t[0]} ${t[1]}`}C${t.slice(2).join(' ')}`).join('')
      svg.querySelectorAll('path').forEach((x) => x.setAttribute('d', d))
      // El recorrido se mide con cuentas propias: preguntárselo 800 veces al SVG trababa casi un segundo al volver a la portada
      const px = [tramos[0][0]], py = [tramos[0][1]], largo = [0]
      for (const [x0, y1, x1, y2, x2, y3, x3, y4] of tramos) for (let i = 1; i <= 200; i++) {
        const t = i / 200, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t, n = px.length
        px.push(c0 * x0 + c1 * x1 + c2 * x2 + c3 * x3); py.push(c0 * y1 + c1 * y2 + c2 * y3 + c3 * y4)
        largo.push(largo[n - 1] + Math.hypot(px[n] - px[n - 1], py[n] - py[n - 1]))
      }
      total = largo[largo.length - 1]; xs = []; ys = []
      for (let i = 0, k = 1; i <= N; i++) {
        const l = total * i / N
        while (k < largo.length - 1 && largo[k] < l) k++
        const f = (l - largo[k - 1]) / (largo[k] - largo[k - 1] || 1)
        xs.push(px[k - 1] + (px[k] - px[k - 1]) * f); ys.push(py[k - 1] + (py[k] - py[k - 1]) * f)
      }
      y0 = pts[0][1]
      topes = frena.map(([y, como]) => como === 'sale' ? { l: en(y), pausa: 300, salto: 74, clase: 'sale' } : { l: en(y), pausa: 90, salto: 60, clase: 'pega' }); pego = null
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
