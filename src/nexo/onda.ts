import { useEffect, type RefObject } from 'react'
import { reduced } from '../ui'

/* Las dos ondas de la pelota. En el café (useOnda) se calcula la ola de verdad, sobre una superficie con la forma del café:
 * sale del golpe, llega a la pared de la taza y rebota. En la paleta (useOndaAire) la onda se abre en el aire desde la pelota;
 * la paleta y la gente quedan quietas (Lucas, 29/12). Trabajan solo lo que dura la ola; quietas no gastan nada. */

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

// El contorno de la cara de la paleta del alumno, punto por punto sobre clase.webp
const PALETA = [[720, 489], [717.5, 460], [713, 449], [726, 433], [742, 418], [760, 409.5], [780, 407], [796, 410.5], [812, 420.5], [822.5, 435], [828.5, 451], [830, 468], [826, 485], [817, 499.5], [805, 511], [790, 517.5], [772, 517.5], [754, 511.5], [736, 501]]
/** Distancia al contorno, positiva adentro. */
const enPaleta = (x: number, y: number) => {
  let d = 1e9, si = false
  for (let i = 0, j = PALETA.length - 1; i < PALETA.length; j = i++) {
    const [ax, ay] = PALETA[j], [bx, by] = PALETA[i], k = suave(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))
    d = Math.min(d, Math.hypot(x - ax - (bx - ax) * k, y - ay - (by - ay) * k))
    if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) si = !si
  }
  return si ? d : -d
}
export const ONDA_AIRE = { foto: [900, 964] as [number, number], cuadro: { x: 610, y: 306, w: 290, h: 316 }, e: 1.3, cae: { x: 767.7, y: 463.7 }, radio: 156, dura: 1.6 }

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

/** La onda del pelotazo: anillos que salen de la pelota y corren lo que hay detrás, como el aire caliente. */
export function useOndaAire(lienzo: RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const cv = lienzo.current, foto = cv?.parentElement?.querySelector('img'), golpe = document.querySelector('.ld-golpe.is-pala'), ctx = cv?.getContext('2d')
    if (!cv || !ctx || !foto || !golpe || reduced()) return
    const { cuadro: C, e: E, cae, radio, dura } = ONDA_AIRE, W = Math.round(C.w * E), H = Math.round(C.h * E), M = Math.round(radio * 2)
    const corre = new Float32Array(M + 2), luz = new Float32Array(M + 2)
    let frame = 0, src: Uint8ClampedArray | null = null, out: ImageData, px: Int32Array, lejos: Uint16Array, nx: Float32Array, ny: Float32Array, da: Float32Array
    const armar = () => {
      if (src) return true
      if (!foto.complete || !foto.naturalWidth) return false
      cv.width = W; cv.height = H
      const k = foto.naturalWidth / ONDA_AIRE.foto[0]
      ctx.drawImage(foto, C.x * k, C.y * k, C.w * k, C.h * k, 0, 0, W, H)
      src = ctx.getImageData(0, 0, W, H).data
      ctx.clearRect(0, 0, W, H)
      out = ctx.createImageData(W, H)
      const p: number[] = [], l: number[] = [], a: number[] = [], b: number[] = [], g: number[] = []
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const fx = C.x + x / E, fy = C.y + y / E, dx = fx - cae.x, dy = fy - cae.y, d = Math.hypot(dx, dy)
        if (d >= radio) continue
        // El fondo es verde o casi negro; lo gris claro es la gente y la paleta, y eso no se mueve
        const o = (y * W + x) * 4, hi = Math.max(src[o], src[o + 1], src[o + 2]), lo = Math.min(src[o], src[o + 1], src[o + 2])
        const orilla = enPaleta(fx, fy), libre = suave((-orilla - 2) / 13) * (hi < 44 ? 1 : suave(((hi - lo) / hi - .2) * 5))
        // En la mano y en el canto, que ya son casi blancos, la luz del anillo va suave
        const claro = orilla > 2 ? .8 : 1 - .72 * suave((hi - 110) / 90) * (1 - libre)
        p.push(y * W + x); l.push(Math.round(d * 2)); a.push(dx / (d || 1) * libre); b.push(dy / (d || 1) * libre); g.push(claro)
      }
      px = Int32Array.from(p); lejos = Uint16Array.from(l); nx = Float32Array.from(a); ny = Float32Array.from(b); da = Float32Array.from(g)
      return true
    }
    const arrancar = () => {
      cancelAnimationFrame(frame)
      const ve = cv.getBoundingClientRect()
      if (ve.bottom < 0 || ve.top > window.innerHeight || !armar() || !src) return
      const s = src, d = out.data
      let t0 = 0
      const cuadroAire = (now: number) => {
        t0 ||= now
        const t = (now - t0) / 1000
        if (t > dura) { ctx.clearRect(0, 0, W, H); return }
        // El frente sale rápido y se frena; atrás vienen otros dos anillos, cada vez más flojos
        const frente = 12 + (radio + 26) * (1 - Math.exp(-t * 2.3)), apaga = Math.exp(-t * 1.05) * suave((dura - t) / .45)
        for (let i = 0; i <= M; i++) {
          const q = i / 2, z = frente - q, sobre = z < 0 ? Math.exp(-(z * z) / 30) : Math.exp(-z / 21), orilla = suave((radio - q) / 34)
          const onda = Math.cos(z * .3) * sobre * apaga * orilla
          corre[i] = onda * 13; luz[i] = onda
        }
        for (let k = 0; k < px.length; k++) {
          const i = lejos[k], v = luz[i], p = px[k], q = p * 4
          if (v < .012 && v > -.012) { d[q + 3] = 0; continue }
          const x = p % W, y = (p / W) | 0, mx = Math.min(W - 1.01, Math.max(0, x - nx[k] * corre[i])), my = Math.min(H - 1.01, Math.max(0, y - ny[k] * corre[i]))
          const ix = mx | 0, iy = my | 0, ax = mx - ix, ay = my - iy, o = (iy * W + ix) * 4, w = W * 4
          const l = 1 + v * .55 * da[k], suma = v > 0 ? v * 92 * da[k] : 0
          for (let c = 0; c < 3; c++) d[q + c] = ((s[o + c] * (1 - ax) + s[o + 4 + c] * ax) * (1 - ay) + (s[o + w + c] * (1 - ax) + s[o + w + 4 + c] * ax) * ay) * l + suma * (c === 1 ? 1 : c ? .72 : .86)
          d[q + 3] = 255
        }
        ctx.putImageData(out, 0, 0)
        frame = requestAnimationFrame(cuadroAire)
      }
      frame = requestAnimationFrame(cuadroAire)
    }
    golpe.addEventListener('cae', arrancar)
    return () => { golpe.removeEventListener('cae', arrancar); cancelAnimationFrame(frame) }
  }, [lienzo])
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
