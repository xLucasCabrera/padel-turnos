import { useEffect, type RefObject } from 'react'
import { reduced } from '../ui'

/* Lo que pasa cuando la pelota toca algo. En el café (useOnda) se calcula la ola de verdad, sobre una superficie con la forma del café:
 * sale del golpe, llega a la pared de la taza y rebota. En la paleta la pelota rebota y larga pelusa, y de la medialuna sale con miguitas (useSalpica).
 * Trabajan solo lo que dura el golpe; quietas no gastan nada. */

const N = 84, R = N / 2 - 2

type Caso = {
  /** Tamaño de la foto y el pedazo que se dibuja, en puntos de la foto; `e` es cuántos puntos de dibujo por punto de foto. */
  foto: [number, number]; cuadro: { x: number; y: number; w: number; h: number }; e: number
  /** Dónde pega la pelota (igual que el Golpe de Inicio.tsx) y de punto de la foto a punto de la superficie. */
  cae: { x: number; y: number }; plano: { x: number; y: number; rx: number; ry: number }
  /** Cuánto se ve la ola en ese punto de la foto: 1 adentro, 0 afuera, suave en el borde. */
  tapa: (x: number, y: number) => number
  /** Pasos por segundo, cuánto dura, qué tan rápido vibra y se apaga el golpe, y cuánto se frena la ola. */
  ritmo: number; dura: number; vibra: number; apaga: number; freno: number; fuerza: number; ancho: number
  /** Cuánto corre la foto (al costado, a lo alto, por altura) y cuánto se iluminan las caras de la ola. */
  corre: [number, number, number]; luz: number; brillo: number
  /** Gotas que saltan: velocidad al costado, hacia arriba y tamaño. */
  gotas: [number, number, number][]
}

const suave = (v: number) => Math.min(1, Math.max(0, v))

// El café y la boca de la taza: el borde de adelante tapa un poco
const CAFE = { x: 216, y: 222, rx: 107, ry: 46.5 }, BOCA = { x: 218, y: 199, rx: 119, ry: 50.5 }
export const ONDA_CAFE: Caso = {
  foto: [704, 493], cuadro: { x: 100, y: 104, w: 232, h: 150 }, e: 1.5, cae: { x: 212.6, y: 206 }, plano: CAFE,
  tapa: (x, y) => suave((1 - Math.hypot((x - CAFE.x) / CAFE.rx, (y - CAFE.y) / CAFE.ry)) * 16) * suave((.985 - Math.hypot((x - BOCA.x) / BOCA.rx, (y - BOCA.y) / BOCA.ry)) * 22),
  ritmo: 180, dura: 2.6, vibra: 36, apaga: 6.5, freno: .991, fuerza: .34, ancho: 9, corre: [26, 12, 5], luz: 2.8, brillo: 480,
  gotas: [[-66, -178, 3.1], [52, -206, 2.6], [-20, -236, 3.5], [92, -138, 2.2], [16, -160, 2.7], [-104, -120, 2], [34, -112, 1.8]],
}

type Salpica = {
  /** A qué [data-golpe] responde, qué pedazo de foto ocupa y de dónde sale (igual que el Golpe de Inicio.tsx). */
  golpe: string; foto: [number, number]; cuadro: { x: number; y: number; w: number; h: number }; e: number; cae: { x: number; y: number }
  /** Cuánto dura, cuánto espera, cuántas partículas, hacia dónde (ángulo y abanico), a qué velocidad, qué tan gruesas y de qué colores. */
  dura: number; espera: number; n: number; hacia: number; abanico: number; v: [number, number]; r: [number, number]; color: string[]
  /** Radio de la marca que queda donde pegó. */
  marca: number
  /** Destellos que se prenden alrededor del golpe, titilan y se apagan. */
  destellos?: number
  /** Clase que se le pone a la capa para que se mueva a la vez. */
  mueve?: string
}
/** La pelota pega en la paleta y se le sale la pelusa. */
export const GOLPE_PALA: Salpica = { golpe: 'is-pala', foto: [1000, 1169], cuadro: { x: 411, y: 276, w: 430, h: 480 }, e: 1.8, cae: { x: 626, y: 510.9 }, dura: 1.45, espera: 0, n: 34, hacia: 0, abanico: 2.7, v: [190, 520], r: [1.5, 3], color: ['#e4f73a'], marca: 25, destellos: 26 }
/** La medialuna escupe la pelota y saltan unas miguitas. */
export const MIGAS: Salpica = { golpe: 'is-boca', foto: [704, 493], cuadro: { x: 540, y: 330, w: 164, h: 163 }, e: 2, cae: { x: 602, y: 421 }, dura: 1.2, espera: .3, n: 9, hacia: .1, abanico: 1.7, v: [90, 260], r: [1.6, 3.4], color: ['#e9b765', '#c98338', '#f6dca4'], marca: 0, mueve: 'is-escupe' }

/** Dónde va el lienzo, en % de la foto. */
export const cuadro = ({ cuadro: c, foto: [w, h] }: Pick<Caso, 'cuadro' | 'foto'>) => ({ left: `${c.x / w * 100}%`, top: `${c.y / h * 100}%`, width: `${c.w / w * 100}%`, height: `${c.h / h * 100}%` })

type Gota = { x: number; y: number; vx: number; vy: number; r: number; piso: number }

export function useOnda(lienzo: RefObject<HTMLCanvasElement | null>, caso: Caso) {
  useEffect(() => {
    const cv = lienzo.current, foto = cv?.parentElement?.querySelector('img'), golpe = document.querySelector('.ld-golpe.is-cafe')
    if (!cv || !foto || !golpe || reduced()) return
    const { cuadro: C, e: E, plano: P, cae: CAE, corre: [KX, KY, KH] } = caso, PASO = 1 / caso.ritmo
    const W = Math.round(C.w * E), H = Math.round(C.h * E)
    let frame = 0, base: Uint8ClampedArray | null = null, out: ImageData, px: Int32Array, gu: Float32Array, gv: Float32Array, tapa: Float32Array
    let a = new Float32Array(N * N), b = new Float32Array(N * N)
    const pu = new Float32Array(N * N), pv = new Float32Array(N * N)
    const dentro = new Uint8Array(N * N)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) dentro[j * N + i] = Math.hypot(i - N / 2 + .5, j - N / 2 + .5) < R ? 1 : 0
    const ctx = cv.getContext('2d')

    /** Se arma una sola vez, con la foto ya bajada: qué puntos del dibujo llevan ola y a qué lugar de la superficie corresponde cada uno. */
    const armar = () => {
      if (base) return true
      if (!ctx || !foto.complete || !foto.naturalWidth) return false
      cv.width = W; cv.height = H
      const k = foto.naturalWidth / caso.foto[0]
      ctx.drawImage(foto, C.x * k, C.y * k, C.w * k, C.h * k, 0, 0, W, H)
      base = ctx.getImageData(0, 0, W, H).data
      ctx.clearRect(0, 0, W, H)
      out = ctx.createImageData(W, H)
      const p: number[] = [], u: number[] = [], v: number[] = [], t: number[] = []
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const fx = C.x + x / E, fy = C.y + y / E
        const cu = (fx - P.x) / P.rx, cv2 = (fy - P.y) / P.ry, m = caso.tapa(fx, fy)
        if (m <= 0) continue
        p.push(y * W + x); u.push(cu * (R - 1.5) + N / 2 - .5); v.push(cv2 * (R - 1.5) + N / 2 - .5); t.push(m)
      }
      px = Int32Array.from(p); gu = Float32Array.from(u); gv = Float32Array.from(v); tapa = Float32Array.from(t)
      return true
    }

    const arrancar = () => {
      cancelAnimationFrame(frame)
      const ve = cv.getBoundingClientRect()
      if (ve.bottom < 0 || ve.top > window.innerHeight || !armar() || !ctx || !base) return
      const src = base
      a.fill(0); b.fill(0)
      const ci = Math.round((CAE.x - P.x) / P.rx * R + N / 2), cj = Math.round((CAE.y - P.y) / P.ry * R + N / 2)
      const gotas: Gota[] = caso.gotas.map(([vx, vy, r], i) => ({ x: CAE.x + vx * .06, y: CAE.y + 2, vx, vy, r, piso: CAE.y + 4 + (i * 7) % 17 }))
      let pasos = 0, t0 = 0
      const empujar = (ui: number, vj: number, f: number, ancho: number) => {
        for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const n = (vj + j) * N + ui + i; if (dentro[n]) a[n] += f * Math.exp(-(i * i + j * j) / ancho) }
      }
      const agua = () => {
        const s = pasos++ * PASO
        // La pelota hunde el café, el hueco se cierra y sube, y así unas veces cada vez más chico: de ahí salen los anillos
        if (s < .62) empujar(ci, cj, -caso.fuerza * Math.cos(s * caso.vibra) * Math.exp(-s * caso.apaga), caso.ancho)
        for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
          const n = j * N + i
          if (!dentro[n]) continue
          const h = a[n]
          // Del lado de la pared no hay agua: la ola se encuentra consigo misma y rebota
          const s4 = (dentro[n - 1] ? a[n - 1] : h) + (dentro[n + 1] ? a[n + 1] : h) + (dentro[n - N] ? a[n - N] : h) + (dentro[n + N] ? a[n + N] : h)
          b[n] = (h + (h - b[n]) * caso.freno + .22 * (s4 - 4 * h)) * .9985
        }
        const z = a; a = b; b = z
      }
      const cuadroAgua = (now: number) => {
        t0 ||= now
        const t = (now - t0) / 1000
        if (t > caso.dura) { ctx.clearRect(0, 0, W, H); return }
        for (let k = 0; k < 8 && pasos * PASO < t; k++) agua()
        if (pasos * PASO < t - .05) t0 = now - pasos * PASO * 1000 // si el teléfono se atrasa, la ola va más lenta pero no salta
        const fin = Math.min(1, (caso.dura - t) / .7), d = out.data
        // La pendiente en cada punto del agua, pareja de un punto al otro para que la ola no se vea en escalones
        for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
          const n = j * N + i, h = a[n]
          if (!dentro[n]) continue
          pu[n] = ((dentro[n + 1] ? a[n + 1] : h) - (dentro[n - 1] ? a[n - 1] : h)) / 2; pv[n] = ((dentro[n + N] ? a[n + N] : h) - (dentro[n - N] ? a[n - N] : h)) / 2
        }
        for (let q = 0; q < px.length; q++) {
          const u = gu[q], v = gv[q], i = u | 0, j = v | 0, fu = u - i, fv = v - j, n = j * N + i
          const p0 = (1 - fu) * (1 - fv) * fin, p1 = fu * (1 - fv) * fin, p2 = (1 - fu) * fv * fin, p3 = fu * fv * fin
          const sx = pu[n] * p0 + pu[n + 1] * p1 + pu[n + N] * p2 + pu[n + N + 1] * p3, sy = pv[n] * p0 + pv[n + 1] * p1 + pv[n + N] * p2 + pv[n + N + 1] * p3
          const alto = a[n] * p0 + a[n + 1] * p1 + a[n + N] * p2 + a[n + N + 1] * p3
          const p = px[q], x = p % W, y = (p / W) | 0
          // El punto de la foto que se ve ahí: corrido por la pendiente y por lo que sube el café
          const mx = Math.min(W - 2, Math.max(0, x + sx * KX)), my = Math.min(H - 2, Math.max(0, y + sy * KY + alto * KH))
          const ix = mx | 0, iy = my | 0, ax = mx - ix, ay = my - iy, o = (iy * W + ix) * 4, w = W * 4
          // La luz viene de atrás a la izquierda: esa cara de la ola brilla y la otra queda en sombra
          const cara = sx * .75 + sy, luz = 1 + Math.max(-.62, Math.min(.75, cara * caso.luz)), brillo = Math.max(0, cara - .085) ** 1.2 * caso.brillo
          const m = tapa[q]
          for (let c = 0; c < 3; c++) {
            const f = (src[o + c] * (1 - ax) + src[o + 4 + c] * ax) * (1 - ay) + (src[o + w + c] * (1 - ax) + src[o + w + 4 + c] * ax) * ay
            d[p * 4 + c] = f * luz + Math.min(120, brillo) * (1 - c * .13)
          }
          d[p * 4 + 3] = 255 * m
        }
        ctx.putImageData(out, 0, 0)
        for (const g of gotas) {
          if (t < .03 || g.r <= 0) continue
          const s = t - .03, x = g.x + g.vx * s, y = g.y + g.vy * s + 330 * s * s
          // Cada gota vuelve a caer en el café y hace su propia onda chiquita
          if (s > .1 && y > g.piso) { const ui = Math.round((x - P.x) / P.rx * R + N / 2), vj = Math.round((y - P.y) / P.ry * R + N / 2); if (ui > 7 && ui < N - 7 && vj > 7 && vj < N - 7) empujar(ui, vj, -.2 * g.r / 2, 3); g.r = 0; continue }
          const X = (x - C.x) * E, Y = (y - C.y) * E, r = g.r * E
          ctx.fillStyle = '#7d4a28'; ctx.beginPath(); ctx.ellipse(X, Y, r, r * 1.18, Math.atan2(g.vx, 260) * -.6, 0, 7); ctx.fill()
          ctx.fillStyle = '#f0c89c'; ctx.beginPath(); ctx.arc(X - r * .3, Y - r * .4, r * .36, 0, 7); ctx.fill()
        }
        frame = requestAnimationFrame(cuadroAgua)
      }
      frame = requestAnimationFrame(cuadroAgua)
    }

    // linea.ts avisa el momento justo en que la pelota toca
    golpe.addEventListener('cae', arrancar)
    return () => { golpe.removeEventListener('cae', arrancar); cancelAnimationFrame(frame) }
  }, [lienzo, caso])
}

/** Lo que salta cuando la pelota rebota en la paleta o sale de la medialuna (el recorrido y la pausa están en linea.ts). */
export function useSalpica(lienzo: RefObject<HTMLCanvasElement | null>, caso: Salpica) {
  useEffect(() => {
    const cv = lienzo.current, golpe = document.querySelector(`.ld-golpe.${caso.golpe}`), ctx = cv?.getContext('2d')
    if (!cv || !ctx || !golpe || reduced()) return
    const { cuadro: C, e: E, cae, dura, n, v: [v0, v1], r: [r0, r1] } = caso, W = cv.width = C.w * E, H = cv.height = C.h * E, X = (cae.x - C.x) * E, Y = (cae.y - C.y) * E
    let frame = 0
    const arrancar = () => {
      cancelAnimationFrame(frame)
      const ve = cv.getBoundingClientRect()
      if (ve.bottom < 0 || ve.top > window.innerHeight) return
      if (caso.mueve) { const capa = cv.parentElement!; capa.classList.remove(caso.mueve); void capa.offsetWidth; capa.classList.add(caso.mueve) }
      // Salen para el lado del rebote, en abanico; las más rápidas son las más finitas
      const pelusa = Array.from({ length: n }, (_, i) => {
        const a = caso.hacia + (i / (n - 1) - .5) * caso.abanico + (Math.random() - .5) * .25, v = v0 + Math.random() * (v1 - v0)
        return { a, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, r: r0 + (v1 - v) / (v1 - v0) * (r1 - r0), vida: .45 + Math.random() * .5, color: caso.color[i % caso.color.length] }
      })
      // Los destellos salen para todos lados: se prenden con el golpe, se abren y titilan hasta apagarse
      const brillos = Array.from({ length: caso.destellos ?? 0 }, (_, i) => {
        const a = i * 2.4 + Math.random() * .5, lejos = 46 + ((i * 7) % 20) / 20 * 112 + Math.random() * 14
        return { x: Math.cos(a) * lejos, y: Math.sin(a) * lejos * 1.08, nace: Math.random() * .12, vida: .55 + Math.random() * .7, r: 13 + Math.random() ** 2 * 23, late: 12 + Math.random() * 9 }
      })
      let t0 = 0
      const cuadroGolpe = (now: number) => {
        t0 ||= now
        const t = (now - t0) / 1000 - caso.espera
        ctx.clearRect(0, 0, W, H)
        if (t > dura) return
        if (t < 0) { frame = requestAnimationFrame(cuadroGolpe); return }
        if (caso.marca) {
          const M = caso.marca * E, m = .62 * (1 - t / dura) ** 1.6, g = ctx.createRadialGradient(X, Y, 0, X, Y, M)
          g.addColorStop(0, `rgba(226,246,48,${m})`); g.addColorStop(.6, `rgba(218,240,44,${m * .7})`); g.addColorStop(1, 'rgba(218,240,44,0)')
          ctx.fillStyle = g; ctx.fillRect(X - M, Y - M, 2 * M, 2 * M)
        }
        ctx.lineCap = 'round'
        for (const p of pelusa) {
          const k = t / p.vida
          if (k >= 1) continue
          // El aire las frena enseguida y después caen
          const f = (1 - Math.exp(-t * 5)) / 5, x = X + (Math.cos(p.a) * 16 + p.vx * f) * E, y = Y + (Math.sin(p.a) * 16 + p.vy * f + 150 * t * t) * E
          const q = Math.exp(-t * 5), largo = (.024 * q + .004) * E
          ctx.globalAlpha = Math.min(1, (1 - k) * 2, Math.max(0, (H - y) / (24 * E))); ctx.strokeStyle = p.color; ctx.lineWidth = p.r * E
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - p.vx * largo, y - (p.vy + 300 * t) * largo); ctx.stroke()
        }
        if (brillos.length) {
          ctx.globalCompositeOperation = 'lighter'
          // El resplandor del golpe: se abre rápido y se va
          const L = (60 + 90 * (1 - Math.exp(-t * 9))) * E, m = .5 * Math.exp(-t * 5.5)
          if (m > .01) {
            const g = ctx.createRadialGradient(X, Y, 0, X, Y, L)
            g.addColorStop(0, `rgba(222,246,60,${m})`); g.addColorStop(.35, `rgba(170,232,40,${m * .42})`); g.addColorStop(1, 'rgba(131,219,24,0)')
            ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(X - L, Y - L, 2 * L, 2 * L)
          }
          for (const b of brillos) {
            const s = t - b.nace, k = s / b.vida
            if (k <= 0 || k >= 1) continue
            const luz = Math.min(1, k * 9) * (1 - k) ** .7 * (.68 + .32 * Math.cos(s * b.late)), sale = .3 + .82 * (1 - Math.exp(-s * 6.5)), r = b.r * E * (.5 + .5 * luz)
            ctx.save(); ctx.translate(X + b.x * sale * E, Y + (b.y * sale + 34 * s * s) * E); ctx.globalAlpha = luz
            // Un punto de luz con su halo; los más grandes, además, con un reflejo finito como el de una lente
            const h = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
            h.addColorStop(0, 'rgba(250,255,214,1)'); h.addColorStop(.13, 'rgba(240,255,120,.95)'); h.addColorStop(.26, 'rgba(190,240,50,.42)'); h.addColorStop(1, 'rgba(131,219,24,0)')
            ctx.fillStyle = h; ctx.fillRect(-r, -r, 2 * r, 2 * r)
            if (b.r > 19) { ctx.fillStyle = '#eaff80'; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.25, r * .035, 0, 0, 7); ctx.ellipse(0, 0, r * .03, r * .8, 0, 0, 7); ctx.fill() }
            ctx.restore()
          }
          ctx.globalCompositeOperation = 'source-over'
        }
        ctx.globalAlpha = 1
        frame = requestAnimationFrame(cuadroGolpe)
      }
      frame = requestAnimationFrame(cuadroGolpe)
    }
    golpe.addEventListener('cae', arrancar)
    return () => { golpe.removeEventListener('cae', arrancar); cancelAnimationFrame(frame) }
  }, [lienzo, caso])
}

/** El destello del medio de las cuatro palas: se larga justo cuando llega la pelota, cada vez que baja. El dibujo y los tiempos están en inicio.css. */
export function useDestello(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const golpe = root.current?.querySelector<HTMLElement>('.ld-golpe.is-junta'), bola = root.current?.querySelector('.ld-bola')
    if (!golpe || !bola || reduced()) return
    const luz = (si: boolean) => { golpe.classList.toggle('is-luz', si); bola.classList.toggle('is-luz', si) }
    const larga = () => { luz(false); void golpe.offsetWidth; luz(true) }
    const listo = (e: AnimationEvent) => { if (e.animationName === 'ld-resplandor') luz(false) }
    golpe.addEventListener('cae', larga); golpe.addEventListener('animationend', listo)
    return () => { golpe.removeEventListener('cae', larga); golpe.removeEventListener('animationend', listo) }
  }, [root])
}
