import { useEffect, type RefObject } from 'react'
import { reduced } from '../ui'

/* La onda del café. Cuando la pelota cae, se calcula el agua de verdad: una superficie redonda vista de arriba, donde la ola
 * sale del golpe, llega a la pared de la taza y rebota. Después se acuesta sobre la foto con la misma inclinación del café,
 * y cada ola corre y aclara los colores de la propia foto. Trabaja solo los dos segundos que dura; quieta no gasta nada. */

/** Medidas sobre capa-cafe.webp (704 x 493). El café, la boca de la taza (el borde de adelante tapa un poco) y el recuadro que se dibuja. */
const CAFE = { x: 216, y: 222, rx: 107, ry: 46.5 }, BOCA = { x: 218, y: 199, rx: 119, ry: 50.5 }, CUADRO = { x: 100, y: 104, w: 232, h: 150 }
/** Dónde cae la pelota, igual que el Golpe de Inicio.tsx. */
const CAE = { x: 212.6, y: 206 }
const E = 1.5, N = 84, R = N / 2 - 2, PASO = 1 / 180, DURA = 2.6

export const cuadro = { left: `${CUADRO.x / 7.04}%`, top: `${CUADRO.y / 4.93}%`, width: `${CUADRO.w / 7.04}%`, height: `${CUADRO.h / 4.93}%` }

type Gota = { x: number; y: number; vx: number; vy: number; r: number; piso: number }

export function useOnda(lienzo: RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const cv = lienzo.current, foto = cv?.parentElement?.querySelector('img'), golpe = document.querySelector('.ld-golpe.is-cafe')
    if (!cv || !foto || !golpe || reduced()) return
    const W = Math.round(CUADRO.w * E), H = Math.round(CUADRO.h * E)
    let frame = 0, base: Uint8ClampedArray | null = null, out: ImageData, px: Int32Array, gu: Float32Array, gv: Float32Array, tapa: Float32Array
    let a = new Float32Array(N * N), b = new Float32Array(N * N)
    const pu = new Float32Array(N * N), pv = new Float32Array(N * N)
    const dentro = new Uint8Array(N * N)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) dentro[j * N + i] = Math.hypot(i - N / 2 + .5, j - N / 2 + .5) < R ? 1 : 0
    const ctx = cv.getContext('2d')

    /** Se arma una sola vez, con la foto ya bajada: qué puntos del dibujo son café y a qué lugar del agua corresponde cada uno. */
    const armar = () => {
      if (base) return true
      if (!ctx || !foto.complete || !foto.naturalWidth) return false
      cv.width = W; cv.height = H
      const k = foto.naturalWidth / 704
      ctx.drawImage(foto, CUADRO.x * k, CUADRO.y * k, CUADRO.w * k, CUADRO.h * k, 0, 0, W, H)
      base = ctx.getImageData(0, 0, W, H).data
      ctx.clearRect(0, 0, W, H)
      out = ctx.createImageData(W, H)
      const p: number[] = [], u: number[] = [], v: number[] = [], t: number[] = []
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const fx = CUADRO.x + x / E, fy = CUADRO.y + y / E
        const cu = (fx - CAFE.x) / CAFE.rx, cv2 = (fy - CAFE.y) / CAFE.ry, d = Math.hypot(cu, cv2), o = Math.hypot((fx - BOCA.x) / BOCA.rx, (fy - BOCA.y) / BOCA.ry)
        // Contra la pared y contra el borde la mezcla es suave, así no se ve ningún recorte
        const m = Math.min(1, Math.max(0, (1 - d) * 16)) * Math.min(1, Math.max(0, (.985 - o) * 22))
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
      const ci = Math.round((CAE.x - CAFE.x) / CAFE.rx * R + N / 2), cj = Math.round((CAE.y - CAFE.y) / CAFE.ry * R + N / 2)
      const gotas: Gota[] = [[-66, -178, 3.1], [52, -206, 2.6], [-20, -236, 3.5], [92, -138, 2.2], [16, -160, 2.7], [-104, -120, 2], [34, -112, 1.8]].map(([vx, vy, r], i) => ({ x: CAE.x + vx * .06, y: CAE.y + 2, vx, vy, r, piso: CAE.y + 4 + (i * 7) % 17 }))
      let pasos = 0, t0 = 0
      const empujar = (ui: number, vj: number, f: number, ancho: number) => {
        for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const n = (vj + j) * N + ui + i; if (dentro[n]) a[n] += f * Math.exp(-(i * i + j * j) / ancho) }
      }
      const agua = () => {
        const s = pasos++ * PASO
        // La pelota hunde el café, el hueco se cierra y sube, y así unas veces cada vez más chico: de ahí salen los anillos
        if (s < .62) empujar(ci, cj, -.34 * Math.cos(s * 36) * Math.exp(-s * 6.5), 9)
        for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
          const n = j * N + i
          if (!dentro[n]) continue
          const h = a[n]
          // Del lado de la pared no hay agua: la ola se encuentra consigo misma y rebota
          const s4 = (dentro[n - 1] ? a[n - 1] : h) + (dentro[n + 1] ? a[n + 1] : h) + (dentro[n - N] ? a[n - N] : h) + (dentro[n + N] ? a[n + N] : h)
          b[n] = (h + (h - b[n]) * .991 + .22 * (s4 - 4 * h)) * .9985
        }
        const z = a; a = b; b = z
      }
      const cuadroAgua = (now: number) => {
        t0 ||= now
        const t = (now - t0) / 1000
        if (t > DURA) { ctx.clearRect(0, 0, W, H); return }
        for (let k = 0; k < 8 && pasos * PASO < t; k++) agua()
        if (pasos * PASO < t - .05) t0 = now - pasos * PASO * 1000 // si el teléfono se atrasa, la ola va más lenta pero no salta
        const fin = Math.min(1, (DURA - t) / .7), d = out.data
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
          const mx = Math.min(W - 2, Math.max(0, x + sx * 26)), my = Math.min(H - 2, Math.max(0, y + sy * 12 + alto * 5))
          const ix = mx | 0, iy = my | 0, ax = mx - ix, ay = my - iy, o = (iy * W + ix) * 4, w = W * 4
          // La luz viene de atrás a la izquierda: esa cara de la ola brilla y la otra queda en sombra
          const cara = sx * .75 + sy, luz = 1 + Math.max(-.62, Math.min(.75, cara * 2.8)), brillo = Math.max(0, cara - .085) ** 1.2 * 480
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
          if (s > .1 && y > g.piso) { const ui = Math.round((x - CAFE.x) / CAFE.rx * R + N / 2), vj = Math.round((y - CAFE.y) / CAFE.ry * R + N / 2); if (ui > 7 && ui < N - 7 && vj > 7 && vj < N - 7) empujar(ui, vj, -.2 * g.r / 2, 3); g.r = 0; continue }
          const X = (x - CUADRO.x) * E, Y = (y - CUADRO.y) * E, r = g.r * E
          ctx.fillStyle = '#7d4a28'; ctx.beginPath(); ctx.ellipse(X, Y, r, r * 1.18, Math.atan2(g.vx, 260) * -.6, 0, 7); ctx.fill()
          ctx.fillStyle = '#f0c89c'; ctx.beginPath(); ctx.arc(X - r * .3, Y - r * .4, r * .36, 0, 7); ctx.fill()
        }
        frame = requestAnimationFrame(cuadroAgua)
      }
      frame = requestAnimationFrame(cuadroAgua)
    }

    // linea.ts avisa el momento justo en que la pelota toca el café
    golpe.addEventListener('cae', arrancar)
    return () => { golpe.removeEventListener('cae', arrancar); cancelAnimationFrame(frame) }
  }, [lienzo])
}
