import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { getPalette, usePalette } from './theme'

gsap.registerPlugin(ScrollTrigger)

/* Cancha de pádel reglamentaria: 10 × 20 m, línea de saque a 6,95 m de la red,
 * vidrio de 3 m al fondo y en los primeros metros de cada lateral, malla en el resto.
 *
 * PR4 · Aspecto de transmisión de TV, liviano para el celular:
 * - Césped sintético con fibras dibujadas en canvas (se repite cada 2,5 m) y la luz de las torres "pintada"
 *   en los vértices del piso: sin luces en tiempo real sobre el piso y sin sombras.
 * - Vidrio con reflejos y brillo (textura en canvas, mezcla aditiva), estructura metálica negra con algo de
 *   volumen (2 luces baratas solo para el metal y los jugadores).
 * - Torres de luz con foco, halo y cono de luz suave. Jugadores como siluetas negras con chapa lima.
 * - Todo lo que no se mueve va fusionado en pocas mallas (menos llamadas de dibujo).
 * - Los cortes de cámara esperan un momento de juego (golpe o pique) y cada plano se acerca despacio.
 *
 * PR5 · La escena se arma UNA vez por sesión y queda guardada (renderer, texturas, shaders y mallas): al salir de
 * Inicio se pausa y se descuelga el lienzo; al volver se vuelve a colgar y sigue al instante, sin regenerar nada.
 * Jugadores con volumen (hombros, short, zapatillas), césped con paños y brillo de los focos, cenital más corto y cerrado.
 *
 * PR8 · "De transmisión": luz de estadio con más contraste (PR8-01/03), arena y desgaste en el césped (PR8-01), piso de
 * losetas afuera (PR8-02), líneas con brillo bajo los focos, metal con la luz pintada y vidrio con canto verde y reflejo
 * del foco (PR8-04), tribunas con público en penumbra, publicidad en negro y verde y el logo en el vidrio (PR8-05),
 * estela continua de la pelota (PR8-06) y jugadores con preparación, golpe completo, pasos laterales y split-step (PR8-07). */
const HALF_W = 5
const HALF_L = 10
const SVC = 6.95
const BALL_R = 0.16
const G = -9.8
const SQUAD = ['M', 'J', 'N', 'F']
const GROUND_W = 30
const GROUND_L = 44
const TILE = 2.5 // metros que cubre una repetición de la textura del césped
const LAMPS: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]] // torres en las 4 esquinas, por fuera
const SHOT_MIN = 4300 // ms mínimos de cada plano antes de buscar el corte
const SHOT_MAX = 6800 // si no hay golpe ni pique, corta igual
const TOWER_X = HALF_W + 0.75
const TOWER_Z = HALF_L + 0.75
const PUSH = 0.075 // acercamiento lento dentro de cada plano (7,5 %)
// PR5 · El plano de arriba es el más quieto: dura menos (2,6 a 3,8 s)
const CENITAL_MIN = 2600
const CENITAL_MAX = 3800

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return [c, c.getContext('2d')!] as const
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

/** Césped sintético: fibras cortas en gris (las tiñe el verde de la marca) con granos de arena. Se repite sin costura. */
function turfTexture(maxAniso: number) {
  const S = 256
  const [c, x] = canvas(S, S)
  // PR5 · Paños del césped: el sintético viene en rollos y cada uno peina la fibra para otro lado, así que a la luz
  // se ven franjas apenas más claras y más oscuras a lo largo de la cancha (como el corte de un estadio, pero sutil).
  x.fillStyle = '#929292'
  x.fillRect(0, 0, S / 2, S)
  x.fillStyle = '#818181'
  x.fillRect(S / 2, 0, S / 2, S)
  // manchas muy suaves para que no se vea plano
  for (let i = 0; i < 40; i++) {
    const px = rnd(0, S), py = rnd(0, S), r = rnd(18, 60)
    for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r)
      const v = Math.random() < 0.5 ? '255,255,255' : '0,0,0'
      g.addColorStop(0, `rgba(${v},.05)`); g.addColorStop(1, `rgba(${v},0)`)
      x.fillStyle = g
      x.fillRect(0, 0, S, S)
    }
  }
  // fibras: trazos cortos, casi todos "peinados" en el mismo sentido, con luces y sombras
  x.lineCap = 'round'
  for (let i = 0; i < 9000; i++) {
    const px = rnd(0, S), py = rnd(0, S)
    const a = (px < S / 2 ? -Math.PI / 2 : Math.PI / 2) + rnd(-0.7, 0.7)
    const l = rnd(2, 5.5)
    const v = Math.random()
    x.strokeStyle = v < 0.45 ? `rgba(0,0,0,${rnd(0.1, 0.28)})` : `rgba(255,255,255,${rnd(0.08, 0.3)})`
    x.lineWidth = rnd(0.6, 1.3)
    for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      x.beginPath(); x.moveTo(px + ox, py + oy); x.lineTo(px + ox + Math.cos(a) * l, py + oy + Math.sin(a) * l); x.stroke()
    }
  }
  // arena del relleno: puntitos claros
  for (let i = 0; i < 1400; i++) {
    x.fillStyle = `rgba(255,255,240,${rnd(0.12, 0.35)})`
    x.fillRect(rnd(0, S), rnd(0, S), 1, 1)
  }
  // PR8-01 · Más arena: grumos de relleno que asoman entre la fibra (de 2 px, más claros) y sombra en la base de la fibra
  for (let i = 0; i < 900; i++) {
    const px = rnd(0, S), py = rnd(0, S)
    x.fillStyle = `rgba(0,0,0,${rnd(0.12, 0.25)})`
    x.fillRect(px + 1, py + 1, 2, 1)
    x.fillStyle = `rgba(255,255,235,${rnd(0.2, 0.42)})`
    x.fillRect(px, py, rnd(1, 2.4), 1.4)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  // mip sin interpolar entre niveles: casi igual a la vista y bastante más barato en teléfonos modestos
  t.minFilter = THREE.LinearMipmapNearestFilter
  t.anisotropy = Math.min(2, maxAniso)
  return t
}

/** Piso con la luz "pintada" en los vértices (más barato que un mapa de luz: no suma lecturas de textura).
 *  La cancha iluminada por las torres, el entorno en penumbra. Valores lineales: multiplican el verde del césped. */
function groundGeometry(w: number, l: number, sw: number, sl: number) {
  const g = new THREE.PlaneGeometry(w, l, sw, sl)
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position
  const col = new Float32Array(p.count * 3)
  const smooth = (e0: number, e1: number, v: number) => THREE.MathUtils.smoothstep(v, e0, e1)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    // dentro de la cancha = 1, afuera se apaga en ~1 m
    const inCourt = (1 - smooth(HALF_W - 0.2, HALF_W + 0.9, Math.abs(x))) * (1 - smooth(HALF_L - 0.2, HALF_L + 0.9, Math.abs(z)))
    // PR8-01 · Luz de estadio con más contraste: cada torre deja un charco más marcado que cae rápido (centro y
    // fondos de la cancha apenas más oscuros, el borde de afuera en penumbra) y la arena se junta contra los vidrios
    // y en las zonas de saque (más clara y menos verde).
    let pools = 0
    for (const [sx, sz] of LAMPS) {
      const d2 = (x - sx * 2.8) ** 2 + (z - sz * 7.2) ** 2
      pools += Math.exp(-d2 / 11) * 1.1 + Math.exp(-d2 / 40) * 0.35
    }
    const center = Math.exp(-(x * x + z * z) / 60)
    // PR5 · Más luz y más variación: los charcos de luz de las torres pesan más y el césped tiene zonas más gastadas
    // (ruido suave de 3 a 6 m), así deja de ser un verde parejo.
    const wear = Math.sin(x * 0.9 + z * 0.37 + 1.3) * Math.sin(z * 0.55 - x * 0.42) * 0.6 + Math.sin(x * 1.7 - z * 1.1) * 0.4
    const v = (0.1 + inCourt * 1.0 + pools * 1.15 + center * 0.22) * (1 + wear * 0.12)
    // Brillo de los focos: cerca de cada torre la fibra devuelve la luz y el verde tira a lima claro.
    // Va en el color de los vértices (sube más el rojo y el azul que el verde), así no suma capas ni costo.
    let sheen = 0
    for (const [sx, sz] of LAMPS) sheen += Math.exp(-((x - sx * 3.2) ** 2 + (z - sz * 7.6) ** 2) / 5)
    sheen = Math.min(1, sheen) * inCourt
    const edge = Math.max(smooth(HALF_W - 0.9, HALF_W - 0.05, Math.abs(x)), smooth(HALF_L - 0.9, HALF_L - 0.05, Math.abs(z)))
    let worn = 0
    for (const [sx, sz] of LAMPS) worn += Math.exp(-((x - sx * 2.4) ** 2 + (z - sz * 8.2) ** 2 * 0.5) / 1.6)
    const sand = Math.min(1, edge * 0.8 + worn * 0.45) * inCourt
    col[i * 3] = v * (1 + sheen * 2.2 + sand * 1.1)
    col[i * 3 + 1] = v * (1 + sheen * 0.45 + sand * 0.18)
    col[i * 3 + 2] = v * (1 + sheen * 2.2 + sand * 1.1)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

/** PR8-02 · Piso de afuera de la cancha: losetas de hormigón oscuro con juntas, en penumbra. La luz que se escapa de la
 *  cancha y el pie de cada torre van pintados en los vértices (sin luces en tiempo real). */
function apronGeometry() {
  const g = new THREE.PlaneGeometry(GROUND_W, GROUND_L, 30, 44)
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position, uv = g.attributes.uv
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    uv.setXY(i, uv.getX(i) * GROUND_W / 2, uv.getY(i) * GROUND_L / 2)
    const dx = Math.max(0, Math.abs(x) - HALF_W), dz = Math.max(0, Math.abs(z) - HALF_L)
    const spill = Math.exp(-Math.hypot(dx, dz) / 2.4) // la luz de la cancha se derrama ~2 m
    let foot = 0
    for (const [sx, sz] of LAMPS) foot += Math.exp(-((x - sx * TOWER_X) ** 2 + (z - sz * TOWER_Z) ** 2) / 5)
    const v = 0.3 + spill * 1.1 + foot * 0.55
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}
function apronTexture() {
  const S = 128
  const [c, x] = canvas(S, S)
  x.fillStyle = '#7c7c7c'
  x.fillRect(0, 0, S, S)
  for (let i = 0; i < 700; i++) {
    x.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${rnd(0.05, 0.16)})` : `rgba(255,255,255,${rnd(0.04, 0.12)})`
    x.fillRect(rnd(0, S), rnd(0, S), rnd(1, 3), rnd(1, 3))
  }
  // juntas de losetas de 1 m (la textura cubre 2 m): línea oscura con un filo claro
  x.fillStyle = 'rgba(0,0,0,.55)'
  for (const k of [0, S / 2]) { x.fillRect(k, 0, 2, S); x.fillRect(0, k, S, 2) }
  x.fillStyle = 'rgba(255,255,255,.1)'
  for (const k of [2, S / 2 + 2]) { x.fillRect(k, 0, 1, S); x.fillRect(0, k, S, 1) }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapNearestFilter
  return t
}

/** Marca NEXO 46: tres picos (como el logo) + NEXO en blanco y 46 en lima. Se usa en el vidrio y en la publicidad. */
function drawBrand(x: CanvasRenderingContext2D, cx: number, cy: number, h: number, accent: string, white = '#ffffff') {
  x.save()
  x.font = `800 ${h}px "Barlow Condensed", system-ui, sans-serif`
  x.textBaseline = 'middle'
  const wN = x.measureText('NEXO').width, w4 = x.measureText('46').width, gap = h * 0.12
  const total = wN + gap + w4
  const x0 = cx - total / 2
  // picos arriba del texto
  x.strokeStyle = white; x.lineWidth = Math.max(2, h * 0.07); x.lineJoin = 'miter'
  const by = cy - h * 0.52, pw = total * 0.42, px = cx - pw / 2
  x.beginPath()
  x.moveTo(px, by); x.lineTo(px + pw * 0.3, by - h * 0.32); x.lineTo(px + pw * 0.45, by - h * 0.16)
  x.lineTo(px + pw * 0.62, by - h * 0.42); x.lineTo(px + pw, by)
  x.stroke()
  x.fillStyle = white; x.fillText('NEXO', x0, cy)
  x.fillStyle = accent; x.fillText('46', x0 + wN + gap, cy)
  x.restore()
}

/** PR8-05 · Logo en el vidrio de fondo, como el de los clubes: blanco esmerilado y el 46 en lima. */
function logoCanvas(accent: string) {
  const [c, x] = canvas(512, 160)
  drawBrand(x, 256, 96, 92, accent, 'rgba(255,255,255,.95)')
  return c
}

/** PR8-05 · Publicidad de la pared: cuatro carteles en negro y verde (uno por fila de la textura). Sin precios. */
function boardsCanvas(accent: string, brand: string, night: string) {
  const [c, x] = canvas(512, 512)
  const fit = (t: string, size: number, max: number) => {
    let s = size
    x.font = `800 ${s}px "Barlow Condensed", system-ui, sans-serif`
    while (x.measureText(t).width > max && s > 20) { s -= 2; x.font = `800 ${s}px "Barlow Condensed", system-ui, sans-serif` }
  }
  x.textBaseline = 'middle'; x.textAlign = 'center'
  // 0 · marca
  x.fillStyle = night; x.fillRect(0, 0, 512, 128)
  x.fillStyle = accent; x.fillRect(0, 0, 10, 128); x.fillRect(502, 0, 10, 128)
  x.textAlign = 'left'; drawBrand(x, 256, 76, 70, accent); x.textAlign = 'center'
  // 1 · verde marca con letra negra
  x.fillStyle = brand; x.fillRect(0, 128, 512, 128)
  x.fillStyle = night; fit('TURNO FIJO', 84, 460); x.fillText('TURNO FIJO', 256, 194)
  // 2 · negro con filete lima
  x.fillStyle = night; x.fillRect(0, 256, 512, 128)
  x.fillStyle = accent; x.fillRect(24, 300, 8, 40)
  x.fillStyle = '#eef3ea'; fit('CLASES DE PÁDEL', 78, 430); x.fillText('CLASES DE PÁDEL', 276, 322)
  // 3 · negro con letra lima
  x.fillStyle = night; x.fillRect(0, 384, 512, 128)
  x.fillStyle = accent; fit('PAGAN LOS CUATRO', 78, 460); x.fillText('PAGAN LOS CUATRO', 256, 450)
  x.fillStyle = brand; x.fillRect(0, 500, 512, 12)
  return c
}

/** PR8-05 · Público en las gradas, en penumbra: filas de cabezas y hombros oscuros, alguna remera verde, alguna lima
 *  y el brillo de un celular. La franja de abajo (16 px) es el murete liso del frente de la tribuna. */
function crowdTexture(accent: string, brand: string) {
  const W = 512, H = 256, ROWS = 6, RH = (H - 16) / ROWS
  const [c, x] = canvas(W, H)
  x.fillStyle = '#050705'; x.fillRect(0, 0, W, H)
  for (let r = 0; r < ROWS; r++) {
    const y0 = r * RH
    // escalón (asiento) de la fila
    x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(0, y0 + RH - 7, W, 3)
    for (let px = rnd(0, 6); px < W - 6; px += rnd(9, 14)) {
      if (Math.random() < 0.18) continue // butaca vacía
      const k = Math.random()
      x.fillStyle = k < 0.07 ? brand : k < 0.08 ? accent : `rgb(${(rnd(14, 30)) | 0},${(rnd(18, 36)) | 0},${(rnd(12, 26)) | 0})`
      const sy = y0 + RH - 8 - rnd(0, 3)
      x.beginPath(); x.ellipse(px, sy, rnd(5, 7), rnd(8, 10), 0, Math.PI, 0); x.fill() // hombros
      x.fillStyle = `rgb(${(rnd(20, 34)) | 0},${(rnd(24, 38)) | 0},${(rnd(18, 30)) | 0})`
      x.beginPath(); x.arc(px + rnd(-1, 1), sy - 13, rnd(3.4, 4.4), 0, Math.PI * 2); x.fill() // cabeza
      if (Math.random() < 0.025) { x.fillStyle = 'rgba(240,250,235,.85)'; x.fillRect(px + 3, sy - 12, 2, 3) } // celular
    }
  }
  x.fillStyle = '#0b0f0a'; x.fillRect(0, H - 16, W, 16)
  x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, H - 16, W, 2)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapNearestFilter
  return t
}

/** Vidrio: casi transparente, con dos reflejos en diagonal, brillo arriba y el canto claro (se suma a lo de atrás).
 *  PR8-04 · Con canto verde (el vidrio templado se ve verde de costado), burlete oscuro abajo y, si `lamp`, el reflejo
 *  de un foco arriba en la esquina (va en los paños de las puntas, los que quedan al lado de las torres). */
function glassTexture(accent: string, lamp = false) {
  const [c, x] = canvas(128, 256)
  const v = x.createLinearGradient(0, 0, 0, 256)
  v.addColorStop(0, 'rgba(255,255,255,.24)')
  v.addColorStop(0.3, 'rgba(255,255,255,.07)')
  v.addColorStop(1, 'rgba(255,255,255,.025)')
  x.fillStyle = v
  x.fillRect(0, 0, 128, 256)
  x.save()
  x.translate(64, 128); x.rotate(-0.42); x.translate(-64, -128)
  for (const [cx, w, a] of [[30, 34, 0.2], [80, 12, 0.14], [104, 6, 0.1]] as const) {
    const s = x.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0)
    s.addColorStop(0, 'rgba(255,255,255,0)'); s.addColorStop(0.5, `rgba(255,255,255,${a})`); s.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = s
    x.fillRect(cx - w / 2, -100, w, 460)
  }
  x.restore()
  if (lamp) {
    // reflejo del foco: núcleo chico, halo y una estría vertical (el foco reflejado en un vidrio apenas ondulado)
    const g = x.createRadialGradient(18, 26, 0, 18, 26, 46)
    g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.12, 'rgba(255,255,255,.5)'); g.addColorStop(0.4, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g; x.fillRect(0, 0, 80, 90)
    const s = x.createLinearGradient(0, 26, 0, 210)
    s.addColorStop(0, 'rgba(255,255,255,.22)'); s.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = s; x.fillRect(16, 26, 4, 184)
  }
  x.fillStyle = 'rgba(255,255,255,.6)'
  x.fillRect(0, 0, 128, 3)
  // canto verde a los costados (más intenso arriba) y burlete oscuro abajo
  x.fillStyle = accent
  x.globalAlpha = 0.3; x.fillRect(0, 0, 3, 256); x.fillRect(125, 0, 3, 256)
  x.globalAlpha = 0.3; x.fillRect(0, 0, 3, 90); x.fillRect(125, 0, 3, 90)
  x.globalAlpha = 1
  x.fillStyle = 'rgba(255,255,255,.2)'
  x.fillRect(3, 0, 1, 256); x.fillRect(124, 0, 1, 256)
  x.clearRect(0, 250, 128, 6)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Malla romboidal de alambre (se mezcla con transparencia para que no haga moiré a lo lejos). */
function meshTexture() {
  const [c, x] = canvas(64, 64)
  x.strokeStyle = 'rgba(255,255,255,1)'
  x.lineWidth = 3
  x.beginPath(); x.moveTo(0, 0); x.lineTo(64, 64); x.moveTo(64, 0); x.lineTo(0, 64); x.stroke()
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** PR6-03 · Red de pádel: malla cuadrada de hilo negro (celdas de 10 cm). Se dibuja con el hilo en los bordes de la
 *  celda para que se repita sin costura; con anisotropía, de lejos queda un velo oscuro parejo y no un manchón. */
function netTexture(maxAniso: number) {
  const [c, x] = canvas(32, 32)
  x.fillStyle = 'rgba(255,255,255,1)'
  x.fillRect(0, 0, 32, 3); x.fillRect(0, 0, 3, 32)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = Math.min(8, maxAniso)
  return t
}

function glowTexture() {
  const [c, x] = canvas(128, 128)
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.18, 'rgba(255,255,255,.55)')
  g.addColorStop(0.45, 'rgba(255,255,255,.12)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

/** Cono de luz: fuerte en el foco y se apaga hacia el piso. */
function beamTexture() {
  const [c, x] = canvas(8, 128)
  const g = x.createLinearGradient(0, 0, 0, 128)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.5, 'rgba(255,255,255,.25)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 8, 128)
  return new THREE.CanvasTexture(c)
}

/** Chapa del jugador, como los rótulos de tracking de la tele: casillero negro, inicial blanca y filete lima. */
function tagTexture(letter: string, accent: string, night: string) {
  const [c, x] = canvas(96, 64)
  x.fillStyle = night
  x.fillRect(0, 0, 96, 64)
  x.fillStyle = accent
  x.fillRect(0, 54, 96, 10)
  x.fillStyle = '#ffffff'
  x.font = '700 44px "Barlow Condensed", system-ui, sans-serif'
  x.textAlign = 'center'; x.textBaseline = 'middle'
  x.fillText(letter, 48, 30)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

type Engine = {
  /** cuelga el lienzo en la portada y arranca (o retoma) el juego */
  attach: (el: HTMLElement, trigger?: string) => void
  /** lo pausa y lo descuelga; la escena queda guardada para la próxima vuelta */
  detach: (el: HTMLElement) => void
  recolor: () => void
  lost: boolean
}

/* PR5-01 · Una sola cancha por sesión. Armarla cuesta (texturas en canvas, shaders, ~60 mallas): antes se hacía de
 * cero cada vez que se volvía a Inicio y trababa el toque ~0,2 s + 0,4 s. Ahora queda guardada en pausa. */
let engine: Engine | null = null

function createEngine(): Engine | null {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  let renderer: THREE.WebGLRenderer
  // PR4 · pixelRatio acotado: 1,5 como máximo (1,25 en pantallas chicas de mucha densidad), y baja a 1 si el teléfono no llega.
  const small = Math.min(innerWidth, innerHeight) < 500
  let dpr = Math.min(window.devicePixelRatio, small ? 1.25 : 1.5)
  try {
    renderer = new THREE.WebGLRenderer({ antialias: dpr < 1.25, alpha: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(dpr)
  } catch {
    return null
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const cv = renderer.domElement
  // La cancha entra con un fundido recién cuando tiene su primer cuadro (pasada-movimiento.css)
  if (!reduce) cv.classList.add('waiting')

  let host: HTMLElement | null = null // la portada en la que está colgada ahora
  const ctx = gsap.context(() => {}) // agrupa las animaciones de la escena
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(0x000000, 30, 70)
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200)
  const maxAniso = renderer.capabilities.getMaxAnisotropy()
  const glowTex = glowTexture()
  const turfTex = turfTexture(small ? 1 : maxAniso)
  const pal0 = getPalette()
  const glassTex = glassTexture(pal0.accent)
  const glassLampTex = glassTexture(pal0.accent, true)
  const apronTex = apronTexture()
  const beamTex = beamTexture()
  const mt = meshTexture()

  /* PR8-03 · Luz de estadio para los jugadores (son lo único que usa luces en tiempo real: el piso, el metal y el vidrio
   * llevan la luz pintada). Hemisferio bajo (cielo de noche, suelo negro) + un foco puntual en cada torre con caída
   * física (1/d²): el jugador se ilumina más del lado de la torre que tiene cerca y queda en sombra del otro, así gana
   * volumen. Sin sombras proyectadas (caras); las sombras cruzadas siguen pintadas en el piso. */
  const hemi = new THREE.HemisphereLight(0xdfead6, 0x050705, 0.5)
  // PR5 · contraluz desde el fondo: marca el borde de hombros y cabeza (silueta con volumen, no un recorte plano)
  const rim = new THREE.DirectionalLight(0xe8f5dc, 1.15)
  rim.position.set(4, 9, -14)
  scene.add(hemi, rim)

  /* ── Materiales (los colores de marca salen de la paleta) ── */
  const mGround = new THREE.MeshBasicMaterial({ map: turfTex, vertexColors: true })
  // en el celular el piso de afuera va sin losetas (liso, con la misma luz): es lo que más pesaba de esta pasada
  const mApron = new THREE.MeshBasicMaterial({ map: small ? null : apronTex, vertexColors: true })
  // PR8-04 · Líneas con un leve brillo bajo los focos (color por vértice) y metal con la luz pintada (sin luces en tiempo real)
  const mLine = new THREE.MeshBasicMaterial({ color: 0xf4f7f0, vertexColors: true })
  const mMetal = new THREE.MeshBasicMaterial({ color: 0x2b322a, vertexColors: true })
  const mt2 = mt.clone(); mt2.repeat.set(48, 12)
  const mMesh = new THREE.MeshBasicMaterial({ map: mt2, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false, color: 0x8a948a })
  const netTex = netTexture(maxAniso); netTex.repeat.set(100, 9)
  const mNet = new THREE.MeshBasicMaterial({ map: netTex, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false, color: 0x0b0e0a })
  const mBall = new THREE.MeshBasicMaterial()
  const mGlow = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 })
  const mShadow = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false })
  const mBlob = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false })
  const mRing = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  // PR5 · Jugadores: un solo material; remera, short, zapatillas y piel con tonos de negro distintos (en los vértices)
  const mPlayer = new THREE.MeshLambertMaterial({ vertexColors: true })
  const mChapa = new THREE.MeshBasicMaterial()
  const mLampFace = new THREE.MeshBasicMaterial({ color: 0xf6fbef, side: THREE.DoubleSide })
  const mBeam = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xeef7e4 })
  const mHalo = new THREE.SpriteMaterial({ map: glowTex, color: 0xf2f9e8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  // PR5 · Sombras cruzadas de estadio: una por torre, largas y suaves, todas en una sola llamada de dibujo
  const mCross = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false })

  /* ── Piso: césped con la luz pintada; un solo plano para cancha y entorno ── */
  // Solo la cancha (y 1 m alrededor) lleva la textura del césped; el entorno, que está en penumbra, va liso (más barato)
  const COURT_W = HALF_W * 2 + 2, COURT_L = HALF_L * 2 + 2
  const turfGeo = groundGeometry(COURT_W, COURT_L, 36, 66)
  const uv = turfGeo.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * COURT_W / TILE, uv.getY(i) * COURT_L / TILE)
  scene.add(new THREE.Mesh(turfGeo, mGround))
  const apron = new THREE.Mesh(apronGeometry(), mApron)
  apron.position.y = -0.01
  scene.add(apron)
  /* ── Líneas (una sola malla) ── */
  const lineGeos: THREE.BufferGeometry[] = []
  const line = (w: number, l: number, x: number, z: number) => {
    // PR8-04 · subdividida a lo largo (cada ~0,5 m) para que el brillo de los focos pueda variar sobre la línea
    const g = new THREE.PlaneGeometry(w, l, Math.max(1, Math.round(w / 0.5)), Math.max(1, Math.round(l / 0.5)))
    g.rotateX(-Math.PI / 2)
    g.translate(x, 0.01, z)
    lineGeos.push(g)
  }
  line(0.05, HALF_L * 2, -HALF_W + 0.025, 0)
  line(0.05, HALF_L * 2, HALF_W - 0.025, 0)
  line(HALF_W * 2, 0.05, 0, -HALF_L + 0.025)
  line(HALF_W * 2, 0.05, 0, HALF_L - 0.025)
  line(HALF_W * 2, 0.05, 0, -SVC)
  line(HALF_W * 2, 0.05, 0, SVC)
  line(0.05, SVC * 2 + 0.2, 0, 0)
  // PR6-03 · Faja blanca de la red (arriba), bandas a los costados y relinga de abajo: van en la misma malla de las líneas
  const tape = (w: number, h: number, x: number, y: number) => lineGeos.push(new THREE.BoxGeometry(w, h, 0.018).translate(x, y, 0))
  tape(HALF_W * 2, 0.065, 0, 0.865)
  tape(0.05, 0.84, -HALF_W + 0.025, 0.46); tape(0.05, 0.84, HALF_W - 0.025, 0.46)
  tape(HALF_W * 2, 0.018, 0, 0.04)
  // PR8-04 · Brillo de las líneas: bajo los charcos de luz de las torres llegan al blanco pleno (y un poco más
  // cálidas por el brillo del foco); en el centro y lejos de las torres quedan apenas más apagadas.
  const glow = (x: number, z: number) => {
    let k = 0
    for (const [sx, sz] of LAMPS) k += Math.exp(-((x - sx * 2.8) ** 2 + (z - sz * 7.2) ** 2) / 10)
    return Math.min(1, k)
  }
  const lineGeo = mergeGeometries(lineGeos)
  lineGeos.forEach((g) => g.dispose())
  {
    const p = lineGeo.attributes.position, col = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const k = glow(p.getX(i), p.getZ(i)), v = 0.7 + k * 0.3
      col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v * (0.97 + (1 - k) * 0.03)
    }
    lineGeo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  }
  scene.add(new THREE.Mesh(lineGeo, mLine))

  /* ── Red con su faja blanca y los postes ── */
  const net = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2 - 0.1, 0.8), mNet)
  net.position.set(0, 0.44, 0)
  scene.add(net)

  /* ── Estructura metálica: postes, travesaños y torres en una sola malla ── */
  const metal: THREE.BufferGeometry[] = []
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, rz = 0, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d)
    if (rz) g.rotateZ(rz)
    if (ry) g.rotateY(ry)
    g.translate(x, y, z)
    metal.push(g)
  }
  const post = (x: number, z: number, h = 3) => box(0.09, h, 0.09, x, h / 2, z)
  // fondos: 4 m (3 de vidrio + 1 de malla); laterales: vidrio en los extremos, malla al medio
  for (const end of [-1, 1]) {
    for (let i = 0; i <= 4; i++) post(-HALF_W + i * 2.5, end * (HALF_L + 0.05), 4)
    box(HALF_W * 2 + 0.1, 0.07, 0.07, 0, 4, end * (HALF_L + 0.05))
    box(HALF_W * 2 + 0.1, 0.05, 0.05, 0, 3, end * (HALF_L + 0.05))
    for (const s of [-1, 1]) {
      post(s * (HALF_W + 0.05), end * (HALF_L - 2), 4)
      post(s * (HALF_W + 0.05), end * (HALF_L - 4), 3)
      box(0.06, 0.06, 2, s * (HALF_W + 0.05), 4, end * (HALF_L - 1))
    }
  }
  for (const s of [-1, 1]) {
    for (let z = -4; z <= 4; z += 2) post(s * (HALF_W + 0.05), z)
    box(0.06, 0.06, (HALF_L - 4) * 2, s * (HALF_W + 0.05), 3, 0)
    box(0.05, 0.05, 1.2, s * (HALF_W + 0.05), 1.06, 0) // postes de la red
    box(0.06, 1.1, 0.06, s * (HALF_W + 0.05), 0.55, 0)
  }
  // torres de luz en las esquinas: poste de 6,6 m, brazo en diagonal hacia la cancha y el foco (panel plano)
  const lamp = (sx: number, sz: number) => {
    const yaw = Math.atan2(sz, -sx) // +x local apunta al centro de la cancha
    const tx = TOWER_X * sx, tz = TOWER_Z * sz
    const dx = -sx / Math.SQRT2, dz = -sz / Math.SQRT2
    return { yaw, tx, tz, hx: tx + dx * 1.05, hz: tz + dz * 1.05 }
  }
  const towerFrom = metal.length // PR9-02 · las torres van en su propia malla (se ocultan en la cenital del celular)
  for (const [sx, sz] of LAMPS) {
    const L = lamp(sx, sz)
    box(0.13, 6.6, 0.13, L.tx, 3.3, L.tz)
    box(1.1, 0.07, 0.07, L.tx - sx * 0.37, 6.5, L.tz - sz * 0.37, 0, L.yaw)
    box(0.62, 0.09, 0.46, L.hx, 6.42, L.hz, -0.35, L.yaw)
  }
  const towerTo = metal.length
  // PR8-05 · Tribunas en penumbra (una del lado izquierdo, otra detrás del fondo de lejos), con baranda de metal
  box(0.05, 0.05, 26, -8.75, 1.75, 0)
  box(20, 0.05, 0.05, 0, 1.75, -14.35)
  for (let z = -12; z <= 12; z += 4) box(0.04, 0.85, 0.04, -8.75, 1.32, z)
  for (let x = -8; x <= 8; x += 4) box(0.04, 0.85, 0.04, x, 1.32, -14.35)
  // PR8-04 · Metal con la luz pintada en los vértices: la cara que mira a la luz principal y la de contraluz más claras,
  // y más claro arriba (cerca de los focos). Antes usaba las luces en tiempo real (más caro en cada píxel).
  const towerParts = metal.splice(towerFrom, towerTo - towerFrom)
  const paintMetal = (parts: THREE.BufferGeometry[]) => {
    const metalGeo = mergeGeometries(parts)
    parts.forEach((g) => g.dispose())
    const p = metalGeo.attributes.position, n = metalGeo.attributes.normal, col = new Float32Array(p.count * 3)
    const L1 = new THREE.Vector3(-0.4, 0.75, 0.5).normalize(), L2 = new THREE.Vector3(0.3, 0.5, -0.8).normalize(), nv = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) {
      nv.fromBufferAttribute(n, i)
      const v = (0.4 + Math.max(0, nv.dot(L1)) * 0.95 + Math.max(0, nv.dot(L2)) * 0.55) * (0.7 + Math.min(1, p.getY(i) / 6) * 0.5)
      col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v
    }
    metalGeo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return new THREE.Mesh(metalGeo, mMetal)
  }
  scene.add(paintMetal(metal))
  /* PR9-02 · Torres de luz (poste, brazo, cabezal, cara encendida, halo y cono) en un grupo aparte: en la cámara cenital
   * del celular el cabezal de la torre de adelante quedaba en el centro del cuadro, gris y con el brillo quemado,
   * tapando la pelota o a un jugador. En ese plano se ocultan (la luz de los focos sigue: va pintada en el piso). */
  const towers = LAMPS.map((_, i) => {
    const g = new THREE.Group()
    g.add(paintMetal(towerParts.slice(i * 3, i * 3 + 3)))
    scene.add(g)
    return g
  })
  const towerHead = LAMPS.map(([sx, sz]) => new THREE.Vector3(lamp(sx, sz).hx, 6.4, lamp(sx, sz).hz))
  const ndc = new THREE.Vector3()

  /* ── Vidrios (cada paño con su material, para el destello del golpe) y malla ── */
  // PR8-04 · Los laterales también llevan reflejos y canto (antes eran un brillo plano), un poco más tenues
  // (en el celular quedan con el brillo plano de antes: los reflejos ahí no se notan y costaban ~2 fps)
  const mSideGlass = small
    ? new THREE.MeshBasicMaterial({ color: 0xdfe8da, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    : new THREE.MeshBasicMaterial({ map: glassTex, color: 0xaab4a6, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  const glassPanels: { mat: THREE.MeshBasicMaterial; end: number; x: number; flash: { k: number } }[] = []
  const addGlass = (w: number, h: number, x: number, y: number, z: number, rotY: number, end: number, lampSide = 0) => {
    // los vidrios del fondo llevan su material (para el destello); los de las puntas, el reflejo del foco de al lado
    const mat = rotY === 0
      ? new THREE.MeshBasicMaterial({ map: lampSide ? glassLampTex : glassTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xdfe8da })
      : mSideGlass
    const geom = new THREE.PlaneGeometry(w, h)
    if (lampSide > 0) { const uv = geom.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)) }
    const g = new THREE.Mesh(geom, mat)
    g.position.set(x, y, z); g.rotation.y = rotY
    scene.add(g)
    if (rotY === 0) glassPanels.push({ mat, end, x, flash: { k: 0 } })
  }
  for (const end of [-1, 1]) {
    for (let i = 0; i < 4; i++) addGlass(2.46, 3, -HALF_W + 1.25 + i * 2.5, 1.5, end * HALF_L, 0, end, i === 0 ? -1 : i === 3 ? 1 : 0)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 1), mMesh)
    back.position.set(0, 3.5, end * (HALF_L + 0.05))
    scene.add(back)
    for (const s of [-1, 1]) {
      addGlass(1.96, 3, s * HALF_W, 1.5, end * (HALF_L - 1), Math.PI / 2, end)
      addGlass(1.96, 2, s * HALF_W, 1, end * (HALF_L - 3), Math.PI / 2, end)
      const top = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), mMesh)
      top.position.set(s * (HALF_W + 0.05), 3.5, end * (HALF_L - 1)); top.rotation.y = Math.PI / 2
      scene.add(top)
    }
  }
  for (const s of [-1, 1]) {
    const fence = new THREE.Mesh(new THREE.PlaneGeometry((HALF_L - 4) * 2, 3), mMesh)
    fence.position.set(s * (HALF_W + 0.05), 1.5, 0)
    fence.rotation.y = Math.PI / 2
    scene.add(fence)
    for (const end of [-1, 1]) {
      const low = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), mMesh)
      low.position.set(s * (HALF_W + 0.05), 2.5, end * (HALF_L - 3)); low.rotation.y = Math.PI / 2
      scene.add(low)
    }
  }

  /* ── PR8-05 · Ambiente: logo en el vidrio, publicidad en la pared y tribunas con público en penumbra ── */
  const logoTex = new THREE.CanvasTexture(logoCanvas(pal0.accent)); logoTex.colorSpace = THREE.SRGBColorSpace
  const mLogo = new THREE.MeshBasicMaterial({ map: logoTex, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending })
  for (const end of [-1, 1]) {
    // del lado de adentro de cada fondo (se lee derecho desde la cancha), en los dos paños del medio
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.72), mLogo)
    logo.position.set(0, 2.5, end * (HALF_L - 0.02))
    if (end > 0) logo.rotation.y = Math.PI
    scene.add(logo)
  }
  const boardsTex = new THREE.CanvasTexture(boardsCanvas(pal0.accent, pal0.brand, pal0.night)); boardsTex.colorSpace = THREE.SRGBColorSpace
  boardsTex.anisotropy = Math.min(4, maxAniso)
  const BOARDS_LIT = 0xb4b4b4, BOARDS_DIM = 0x484848 // PR11-02
  const mBoards = new THREE.MeshBasicMaterial({ map: boardsTex, color: BOARDS_LIT })
  {
    // Carteles de 2,9 × 0,8 m sobre un murete que rodea la cancha por fuera de las torres; miran hacia adentro
    // (de atrás no se dibujan: desde las cámaras de afuera no tapan nada)
    const BX = 7.4, BZ = 12.6, BW = 2.9, parts: THREE.BufferGeometry[] = []
    let row = 0
    const board = (x: number, z: number, ry: number) => {
      const g = new THREE.PlaneGeometry(BW - 0.06, 0.8)
      const uv = g.attributes.uv, r = row++ % 4
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (r + 1) / 4 + uv.getY(i) / 4)
      parts.push(g.rotateY(ry).translate(x, 0.45, z))
    }
    for (const s of [-1, 1]) { const n = 8; for (let i = 0; i < n; i++) board(s * BX, (i - (n - 1) / 2) * BW, s < 0 ? Math.PI / 2 : -Math.PI / 2) }
    for (const e of [-1, 1]) { const n = 5; for (let i = 0; i < n; i++) board((i - (n - 1) / 2) * BW, e * BZ, e < 0 ? 0 : Math.PI) }
    scene.add(new THREE.Mesh(mergeGeometries(parts), mBoards))
    parts.forEach((g) => g.dispose())
  }
  const crowdTex = crowdTexture(pal0.accent, pal0.brand)
  const mCrowd = new THREE.MeshBasicMaterial({ map: crowdTex, vertexColors: true, side: THREE.DoubleSide })
  {
    // Tribuna = un plano inclinado con el público (6 filas) + el murete del frente. La luz cae con la altura:
    // las primeras filas toman algo de la cancha, las de arriba quedan casi a oscuras.
    const quads: number[] = [], uvs: number[] = [], cols: number[] = [], idx: number[] = []
    const quad = (a: number[], b: number[], c: number[], d: number[], u: number, v0: number, v1: number, la: number, lb: number) => {
      const n = quads.length / 3
      quads.push(...a, ...b, ...c, ...d)
      uvs.push(0, v0, u, v0, u, v1, 0, v1)
      cols.push(la, la, la, la, la, la, lb, lb, lb, lb, lb, lb)
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3)
    }
    const F = 16 / 256 // franja lisa del murete en la textura
    // lateral izquierdo: de x=-8,8 (frente) a x=-13,6 (fondo), a lo largo de 26 m
    quad([-8.8, 0, 13], [-8.8, 0, -13], [-8.8, 1.7, -13], [-8.8, 1.7, 13], 1.2, 0, F, 0.6, 0.6)
    quad([-8.8, 1.7, 13], [-8.8, 1.7, -13], [-13.6, 5.2, -13], [-13.6, 5.2, 13], 1.2, F, 1, 0.75, 0.3)
    // fondo de lejos: de z=-14,4 a z=-19,2, 20 m de ancho
    quad([-10, 0, -14.4], [10, 0, -14.4], [10, 1.7, -14.4], [-10, 1.7, -14.4], 0.95, 0, F, 0.6, 0.6)
    quad([-10, 1.7, -14.4], [10, 1.7, -14.4], [10, 5.2, -19.2], [-10, 5.2, -19.2], 0.95, F, 1, 0.75, 0.3)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
    g.setIndex(idx)
    scene.add(new THREE.Mesh(g, mCrowd))
  }
  // La letra condensada puede llegar después de armar la escena: cuando está, se redibujan carteles y logo
  document.fonts?.load('800 64px "Barlow Condensed"').then(() => {
    const p = getPalette()
    logoTex.image = logoCanvas(p.accent); logoTex.needsUpdate = true
    boardsTex.image = boardsCanvas(p.accent, p.brand, p.night); boardsTex.needsUpdate = true
    if (reduce && host) render()
  }).catch(() => {})

  /* ── Focos: cara encendida, halo y cono de luz (se apagan si la cámara pasa muy cerca) ── */
  const halos: THREE.Sprite[] = []
  const beamGeo = new THREE.ConeGeometry(2.1, 4.4, 16, 1, true)
  beamGeo.translate(0, -2.2, 0) // la punta queda en el foco
  const faceGeo = new THREE.PlaneGeometry(0.54, 0.38).rotateX(Math.PI / 2)
  LAMPS.forEach(([sx, sz], li) => {
    const L = lamp(sx, sz)
    const face = new THREE.Mesh(faceGeo, mLampFace)
    face.position.set(L.hx, 6.36, L.hz)
    face.rotation.set(0, L.yaw, -0.35)
    towers[li].add(face)
    const halo = new THREE.Sprite(mHalo.clone())
    halo.position.set(L.hx, 6.3, L.hz)
    halo.scale.set(2.6, 2.6, 1)
    towers[li].add(halo)
    halos.push(halo)
    const beam = new THREE.Mesh(beamGeo, mBeam)
    beam.position.set(L.hx, 6.34, L.hz)
    beam.rotation.set(0, L.yaw, 0.5) // primero se inclina hacia +x y después gira hacia el centro
    towers[li].add(beam)
    // PR8-03 · el foco ilumina a los jugadores con caída física (1/d²), apuntando a la cancha
    const pl = new THREE.PointLight(0xf4faee, 150, 0, 2)
    pl.position.set(L.hx, 6.2, L.hz)
    scene.add(pl)
  })

  /* ── Pelota: esfera brillante + halo + sombra falsa + estela ── */
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 10), mBall)
  scene.add(ball)
  const halo = new THREE.Sprite(mGlow)
  halo.scale.set(1, 1, 1)
  ball.add(halo)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), mShadow)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.015
  scene.add(shadow)
  // PR8-06 · Estela tenue y continua (una cinta que mira a la cámara, se afina y se apaga hacia atrás) en vez de 7
  // puntos sueltos: se lee como el rastro de la pelota en la tele y es una sola llamada de dibujo (antes 7).
  const TRAIL = 14
  const history: THREE.Vector3[] = Array.from({ length: TRAIL }, () => new THREE.Vector3())
  let histN = 0
  const ribPos = new Float32Array(TRAIL * 2 * 3), ribCol = new Float32Array(TRAIL * 2 * 4)
  const ribGeo = new THREE.BufferGeometry()
  ribGeo.setAttribute('position', new THREE.BufferAttribute(ribPos, 3))
  ribGeo.setAttribute('color', new THREE.BufferAttribute(ribCol, 4))
  ribGeo.setIndex(Array.from({ length: TRAIL - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat())
  const mTrail = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
  const ribbon = new THREE.Mesh(ribGeo, mTrail)
  ribbon.frustumCulled = false
  scene.add(ribbon)
  const rDir = new THREE.Vector3(), rView = new THREE.Vector3(), rSide = new THREE.Vector3()
  const updateTrail = () => {
    for (let i = 0; i < TRAIL; i++) {
      const p = history[Math.min(i, histN - 1, TRAIL - 1)] ?? history[0]
      rDir.subVectors(history[Math.max(0, i - 1)], history[Math.min(TRAIL - 1, i + 1)])
      rView.subVectors(camPos, p)
      rSide.crossVectors(rDir, rView)
      const k = 1 - i / (TRAIL - 1)
      const len = rSide.length()
      rSide.multiplyScalar(len > 1e-6 ? (BALL_R * 0.8 * k) / len : 0)
      ribPos.set([p.x + rSide.x, p.y + rSide.y, p.z + rSide.z, p.x - rSide.x, p.y - rSide.y, p.z - rSide.z], i * 6)
      const a = i < histN ? 0.3 * k * k : 0
      ribCol.set([1, 1, 1, a, 1, 1, 1, a], i * 8)
    }
    ribGeo.attributes.position.needsUpdate = true
    ribGeo.attributes.color.needsUpdate = true
  }
  const rings = Array.from({ length: 4 }, () => {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.21, 36), mRing.clone())
    scene.add(r)
    return r
  })
  let ringI = 0
  const spawnRing = (x: number, z: number, y = 0.02, vertical = false) => {
    const r = rings[ringI++ % rings.length]
    r.position.set(x, y, z)
    r.rotation.set(vertical ? 0 : -Math.PI / 2, 0, 0)
    const m = r.material as THREE.MeshBasicMaterial
    m.color.set(getPalette().accent)
    gsap.killTweensOf([r.scale, m])
    ctx.add(() => {
      gsap.fromTo(r.scale, { x: 0.6, y: 0.6 }, { x: 3.2, y: 3.2, duration: 0.6, ease: 'expo.out' })
      gsap.fromTo(m, { opacity: 0.85 }, { opacity: 0, duration: 0.6, ease: 'power2.out' })
    })
  }

  /* ── Jugadores ──
   * PR5-02 · Siluetas con volumen (antes eran capsulitas finas, "muñecos de palitos" de lejos): hombros anchos,
   * remera que se angosta a la cintura, short, muslo y pantorrilla, zapatillas, cuello y cabeza con visera.
   * Formas simples (cápsulas y cajas) pero con proporciones de persona; 12 % más grandes que la escala real para
   * que se lean en el celular. Dorsal lima y chapa de tracking arriba, como antes. */
  // Cada parte lleva su tono en los vértices y las que se mueven juntas van fusionadas: un jugador son 6 mallas
  // (tronco, dorsales, 2 muslos, 2 piernas con zapatilla, 2 brazos), casi lo mismo que antes con mucho más cuerpo.
  // PR8-03 · un punto más claros (siguen negros) para que la luz de los focos les marque el volumen
  const SHIRT = 0x20271e, SHORTS = 0x0d100c, SKIN = 0x2c3229
  const tint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g
  }
  const fuse = (parts: THREE.BufferGeometry[]) => { const g = mergeGeometries(parts); parts.forEach((x) => x.dispose()); return g }
  // PR6-02 · Cuerpos torneados en vez de cilindros y cajas (a 1366 se leían como maniquíes de bloques): remera, short,
  // muslos y pantorrillas son perfiles girados (LatheGeometry) con cintura, pecho, gemelo y tobillo; hombros redondos,
  // codo flexionado con mano, gorra con visera curva y zapatilla redondeada. Siguen siendo las mismas 6 mallas por jugador.
  const lathe = (pts: number[][], seg = 14) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg)
  const forearm = (paddle: boolean) => {
    const parts = [
      tint(new THREE.CapsuleGeometry(0.047, 0.2, 3, 8).translate(0, -0.12, 0), SKIN), // antebrazo
      tint(new THREE.SphereGeometry(0.05, 8, 6).scale(0.9, 1.1, 0.8).translate(0, -0.27, 0), SKIN), // mano
    ]
    if (paddle) parts.push(
      tint(new THREE.CylinderGeometry(0.02, 0.024, 0.15, 6).translate(0, -0.36, 0), SHORTS), // mango
      tint(new THREE.CylinderGeometry(0.135, 0.135, 0.035, 20).rotateX(Math.PI / 2).scale(1, 1.2, 1).translate(0, -0.58, 0), SHORTS), // paleta
    )
    // el codo dobla el antebrazo hacia adelante (el frente del cuerpo es -z)
    return fuse(parts).rotateX(0.5).translate(0, -0.27, 0)
  }
  const arm = (paddle: boolean) => fuse([
    tint(new THREE.SphereGeometry(0.068, 10, 8).scale(1, 1.1, 0.95).translate(0, -0.015, 0), SHIRT), // hombro (manga), medio metido en el torso
    tint(lathe([[0, 0.02], [0.06, 0], [0.062, -0.08], [0.052, -0.2], [0.045, -0.28], [0, -0.3]], 10), SKIN), // brazo
    forearm(paddle),
  ])
  const geo = {
    trunk: fuse([
      // short: cadera redonda que se abre apenas hacia abajo
      tint(lathe([[0, 0.76], [0.17, 0.765], [0.205, 0.8], [0.212, 0.88], [0.2, 0.97], [0.188, 1.0], [0, 1.0]]).scale(1, 1, 0.66), SHORTS),
      // remera: cintura, pecho y la caída de los hombros hasta el cuello
      tint(lathe([[0, 0.97], [0.19, 0.97], [0.186, 1.06], [0.2, 1.18], [0.226, 1.32], [0.238, 1.42], [0.226, 1.5], [0.17, 1.56], [0.08, 1.6], [0, 1.6]]).scale(1, 1, 0.6), SHIRT),
      tint(new THREE.CylinderGeometry(0.05, 0.058, 0.1, 8).translate(0, 1.62, 0.005), SKIN), // cuello
      tint(new THREE.SphereGeometry(0.112, 14, 10).scale(0.93, 1.08, 1).translate(0, 1.73, 0.005), SKIN), // cabeza
      tint(new THREE.SphereGeometry(0.12, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.42).scale(0.95, 0.95, 1).translate(0, 1.745, 0.01), SHORTS), // gorra
      tint(new THREE.CylinderGeometry(0.1, 0.1, 0.014, 12, 1, false, Math.PI / 2, Math.PI).scale(0.95, 1, 0.9).translate(0, 1.79, -0.06), SHORTS), // visera
    ]),
    thigh: tint(lathe([[0, 0.04], [0.08, 0.03], [0.1, -0.04], [0.096, -0.18], [0.078, -0.36], [0.066, -0.45], [0.05, -0.48], [0, -0.49]], 10), SKIN),
    shin: fuse([
      tint(lathe([[0, 0.06], [0.05, 0.05], [0.064, 0.02], [0.074, -0.1], [0.064, -0.2], [0.046, -0.34], [0.04, -0.4], [0, -0.42]], 10), SKIN), // rodilla, gemelo y tobillo
      tint(new THREE.CapsuleGeometry(0.052, 0.17, 3, 8).rotateX(Math.PI / 2).scale(1.15, 0.78, 1).translate(0, -0.45, -0.055), SHORTS), // zapatilla
    ]),
    armR: arm(true),
    armL: arm(false),
    chapas: mergeGeometries([
      new THREE.PlaneGeometry(0.2, 0.16).rotateY(Math.PI).translate(0, 1.3, -0.142),
      new THREE.PlaneGeometry(0.2, 0.16).translate(0, 1.3, 0.142),
    ]),
    blob: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  }
  type Pose = [number, number, number, number]
  const REST: Pose = [0.55, 0.2, 0, 0.35]
  const WIND: Pose = [-0.65, 1.15, -0.6, 0.95] // derecha atrás, hombros cerrados, brazo libre señalando la pelota
  const SWIND: Pose = [3.0, 0.35, -0.45, 2.3] // remate: paleta atrás de la cabeza, el otro brazo arriba
  const DRIVE: [number, Pose][] = [[0.09, [1.25, 0.4, -0.05, 0.6]], [0.24, [2.25, -0.65, 0.55, 0.05]], [0.75, REST]]
  const SMASH: [number, Pose][] = [[0.08, [2.55, 0.1, 0, 1.1]], [0.24, [0.7, -0.6, 0.5, 0.2]], [0.75, REST]]
  const mix = (a: Pose, b: Pose, u: number): Pose => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]
  type P = {
    g: THREE.Group; body: THREE.Group; legs: THREE.Group[]; knees: THREE.Group[]; arm: THREE.Group; off: THREE.Group; tag: THREE.Sprite
    home: THREE.Vector3; side: number; i: number; phase: number; prev: THREE.Vector3
    // PR8-07 · estado del cuerpo: rumbo, preparación del golpe, golpe en curso y split-step
    yaw: number; prep: number; swingT: number; smash: boolean; from: Pose; splitT: number
  }
  const players: P[] = [[-2.4, -1], [2.4, -1], [-2.4, 1], [2.4, 1]].map(([x, sd], i) => {
    const g = new THREE.Group()
    const body = new THREE.Group()
    body.scale.setScalar(1.12)
    body.rotation.order = 'YXZ' // gira (rumbo) y después se inclina en su propio eje
    g.add(body)
    const knees: THREE.Group[] = []
    const legs = [-0.1, 0.1].map((lx) => {
      const hip = new THREE.Group()
      hip.position.set(lx, 0.9, 0)
      hip.add(new THREE.Mesh(geo.thigh, mPlayer))
      const knee = new THREE.Group()
      knee.position.y = -0.44
      knee.add(new THREE.Mesh(geo.shin, mPlayer))
      hip.add(knee)
      knees.push(knee)
      body.add(hip)
      return hip
    })
    body.add(new THREE.Mesh(geo.trunk, mPlayer), new THREE.Mesh(geo.chapas, mChapa))
    const arm = new THREE.Group()
    arm.position.set(0.235, 1.48, 0)
    arm.add(new THREE.Mesh(geo.armR, mPlayer))
    arm.rotation.set(0.55, 0, 0.2)
    const off = new THREE.Group()
    off.position.set(-0.235, 1.48, 0)
    off.add(new THREE.Mesh(geo.armL, mPlayer))
    off.rotation.set(0.35, 0, -0.18)
    body.add(arm, off)
    const blob = new THREE.Mesh(geo.blob, mBlob)
    blob.position.y = 0.012
    blob.scale.set(1.15, 1, 0.85)
    g.add(blob)
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }))
    tag.position.y = 2.4
    tag.scale.set(0.42, 0.28, 1)
    g.add(tag)
    const home = new THREE.Vector3(x, 0, sd * 7.4)
    g.position.copy(home)
    scene.add(g)
    const yaw = sd > 0 ? 0 : Math.PI
    body.rotation.y = yaw
    return { g, body, legs, knees, arm, off, tag, home, side: sd, i, phase: Math.random() * 6, prev: home.clone(), yaw, prep: 0, swingT: -1, smash: false, from: [...REST] as Pose, splitT: -1 }
  })
  // Sombras cruzadas: cada jugador tira una sombra larga en sentido contrario a cada torre (16 en una InstancedMesh)
  const cross = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), mCross, players.length * LAMPS.length)
  cross.position.y = 0.008
  scene.add(cross)
  const crossM = new THREE.Matrix4(), crossQ = new THREE.Quaternion(), crossS = new THREE.Vector3(), crossP = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0)
  const updateCross = () => {
    let n = 0
    for (const pl of players) {
      for (const [sx, sz] of LAMPS) {
        const lx = TOWER_X * sx, lz = TOWER_Z * sz
        const dx = pl.g.position.x - lx, dz = pl.g.position.z - lz
        const d = Math.hypot(dx, dz)
        crossQ.setFromAxisAngle(yAxis, Math.atan2(dx, dz))
        crossS.set(0.5, 1, 1.2 + 14 / d) // más larga cuanto más cerca de la torre
        crossP.set(pl.g.position.x, 0, pl.g.position.z)
        cross.setMatrixAt(n++, crossM.compose(crossP, crossQ, crossS))
      }
    }
    cross.instanceMatrix.needsUpdate = true
  }
  /* PR8-07 · Golpe completo, en tres tiempos como en la tele: preparación (la paleta va atrás y los hombros giran
   * mientras la pelota viene, con las rodillas flexionadas y el brazo libre adelante), impacto, y terminación cruzada
   * con los hombros girados para el otro lado; después vuelve a la espera. Si la pelota llega alta, remate por arriba.
   * Pose = [brazo de la paleta adelante/atrás, brazo afuera/adentro, giro de hombros, brazo libre]. */
  const swing = (pl: P) => {
    pl.from = curPose(pl)
    pl.smash = pos.y > 1.7
    pl.swingT = 0
  }

  /* ── Colores desde la paleta ── */
  const render = () => renderer.render(scene, camera)
  const recolor = () => {
    const p = getPalette()
    const brand = new THREE.Color(p.brand)
    mGround.color.copy(brand)
    mApron.color.copy(brand).multiplyScalar(small ? 0.12 : 0.55)
    mBall.color.set(p.accent)
    mGlow.color.set(p.accent)
    mChapa.color.set(p.accent)
    mTrail.color.set(p.accent)
    ;(scene.fog as THREE.Fog).color.set(p.night)
    players.forEach((pl) => {
      pl.tag.material.map?.dispose()
      pl.tag.material.map = tagTexture(SQUAD[pl.i], p.accent, p.night)
      pl.tag.material.needsUpdate = true
    })
    if (reduce && host) render()
  }
  /* ── Física de la pelota ── */
  const pos = new THREE.Vector3(0, 1.2, 8.3)
  const vel = new THREE.Vector3()
  let floorHits = 0
  let side = 1
  let glassHit = false
  let playMoment = 0 // momento del último golpe o pique (para cortar la cámara ahí)
  const shoot = () => {
    side = pos.z > 0 ? 1 : -1
    const hitter = players.filter((p) => p.side === side).sort((a, b) => a.g.position.distanceTo(pos) - b.g.position.distanceTo(pos))[0]
    if (hitter && !reduce) swing(hitter)
    // la pareja de enfrente hace el split-step cuando el rival le pega
    if (!reduce) for (const p of players) if (p.side !== side) p.splitT = 0
    const tx = THREE.MathUtils.randFloatSpread(7)
    const tz = -side * THREE.MathUtils.randFloat(5.5, 9.2)
    const t = THREE.MathUtils.randFloat(1.0, 1.35) * (Math.random() < 0.25 ? 1.5 : 1)
    vel.set((tx - pos.x) / t, (0 - pos.y - 0.5 * G * t * t) / t, (tz - pos.z) / t)
    floorHits = 0
    glassHit = false
    playMoment = performance.now()
  }
  const white = new THREE.Color(0xdfe8da)
  const flash = (end: number, x: number, y: number) => {
    const accent = new THREE.Color(getPalette().accent).multiplyScalar(3)
    glassPanels.filter((g) => g.end === end && Math.abs(g.x - x) < 1.4).forEach((g) => {
      gsap.killTweensOf(g.flash)
      ctx.add(() => gsap.fromTo(g.flash, { k: 1 }, { k: 0, duration: 0.6, ease: 'power2.out', onUpdate: () => { g.mat.color.copy(white).lerp(accent, g.flash.k) } }))
    })
    spawnRing(x, end * (HALF_L - 0.03), y, true)
  }
  const step = (dt: number) => {
    vel.y += G * dt
    pos.addScaledVector(vel, dt)
    if (pos.y < BALL_R && vel.y < 0) {
      pos.y = BALL_R
      vel.y = -vel.y * 0.72
      vel.x *= 0.92; vel.z *= 0.92
      floorHits++
      spawnRing(pos.x, pos.z)
      playMoment = performance.now()
    }
    if (Math.abs(pos.z) > HALF_L - BALL_R && Math.sign(pos.z) === Math.sign(vel.z)) {
      pos.z = Math.sign(pos.z) * (HALF_L - BALL_R)
      vel.z = -vel.z * 0.7
      glassHit = true
      flash(Math.sign(pos.z), pos.x, pos.y)
    }
    if (Math.abs(pos.x) > HALF_W - BALL_R && Math.sign(pos.x) === Math.sign(vel.x)) {
      pos.x = Math.sign(pos.x) * (HALF_W - BALL_R)
      vel.x = -vel.x * 0.7
    }
    if (Math.sign(pos.z) === -side && floorHits >= 1) {
      const ready = (glassHit && Math.abs(pos.z) < HALF_L - 1.2 && vel.y < 0 && pos.y < 1.3) ||
        (!glassHit && Math.abs(pos.z) > 6.5 && vel.y < 0 && pos.y < 1.1 && Math.random() < 0.5) ||
        floorHits >= 2
      if (ready) { if (floorHits >= 2) pos.y = Math.max(pos.y, 0.6); shoot() }
    }
  }

  /* ── Cámara ── */
  let baseR = 23
  const cam = { r: 23, theta: 0.55, phi: 0.95 }
  const scrollCam = { k: 0 }
  const pointer = { x: 0, y: 0 }
  const qx = { x: 0, y: 0 }
  const onMove = (e: PointerEvent) => {
    pointer.x = e.clientX / innerWidth - 0.5
    pointer.y = e.clientY / innerHeight - 0.5
  }
  let st: ScrollTrigger | undefined

  const resize = () => {
    if (!host) return
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    const desktop = w >= 900
    if (desktop) camera.setViewOffset(w, h, -w * 0.2, 0, w, h)
    // PR9-03 · En celulares bajos (≤ 720 px) la franja libre debajo del botón es más chica: la jugada baja un poco más
    else camera.setViewOffset(w, h, 0, -h * (h <= 720 ? 0.27 : 0.2), w, h)
    camera.fov = desktop ? 34 : 40
    camera.updateProjectionMatrix()
    const nb = desktop ? 23 : 30
    if (cam.r === baseR) cam.r = nb
    baseR = nb
    if (reduce) renderStill()
  }
  const ro = new ResizeObserver(resize)

  const tmp = new THREE.Vector3()
  const tmpL = new THREE.Vector3()
  const camPos = new THREE.Vector3()
  const camLook = new THREE.Vector3()
  const orbit = (time: number) => {
    const theta = cam.theta + Math.sin(time * 0.00012) * 0.3 + qx.x * 0.6
    const phi = THREE.MathUtils.clamp(cam.phi + qx.y * 0.25, 0.08, 1.35)
    return tmp.set(cam.r * Math.sin(phi) * Math.sin(theta), cam.r * Math.cos(phi) + 1, cam.r * Math.sin(phi) * Math.cos(theta))
  }
  /* Planos de transmisión: corta entre cámaras como en la tele */
  const SHOTS: { name: string; pos: (t: number) => THREE.Vector3; look?: () => THREE.Vector3; up?: boolean; min?: number; max?: number }[] = [
    { name: 'Cámara 1 · General', pos: (t) => orbit(t) },
    { name: 'Cámara 2 · Detrás del vidrio', pos: (t) => tmp.set(1.25 + Math.sin(t * 0.0002) * 0.4, 6.2, -HALF_L - 1.1 * (baseR / 23)), look: () => tmpL.set(pos.x * 0.3, 0, 3.5) },
    /* PR5-03 · Cenital más cerrado y con grúa: antes era un rectángulo verde casi vacío visto desde 39 m durante 5-6 s.
       Ahora es una grúa alta (14-21 m) que mira en picada la mitad de adelante (se ven jugadores, red y vidrios),
       sigue a la pelota a medias y se desliza despacio. Dura 2,6 a 3,8 s. */
    {
      name: 'Cámara 3 · Cenital',
      // En el celular la cancha se ve solo debajo del texto: la grúa encuadra la mitad de adelante, con los dos
      // jugadores de ese lado y la red; en la compu entra la cancha entera.
      // PR6-04 · En el celular era casi solo césped (la franja de cancha que se ve bajo el texto es chica y la grúa miraba
      // la red desde lejos). Ahora es una "spidercam": sigue en picada (62°) a la pareja que va a recibir, desde atrás
      // y en diagonal (48°): la pareja queda escalonada y entra entera en la franja angosta, con sus sombras y las líneas.
      pos: (t) => {
        if (baseR > 23) { const v = cenTrack(); return v.set(v.x + 8, v.y + 20 + Math.sin(t * 0.0003) * 0.6, v.z + cenSide * 7.2) }
        const sway = Math.sin(t * 0.00025) * 2.2
        return tmp.set(sway + pos.x * 0.15, 21, 12.5)
      },
      look: () => (baseR > 23 ? tmpL.copy(cenT) : tmpL.set(pos.x * 0.2, 0, 1.2 + pos.z * 0.1)),
      min: CENITAL_MIN, max: CENITAL_MAX,
    },
    { name: 'Cámara 4 · Lateral', pos: () => tmp.set(HALF_W + 9 * (baseR / 23), 6.5, THREE.MathUtils.clamp(pos.z * 0.5, -5, 5)), look: () => tmpL.set(0, 0.8, pos.z * 0.6) },
  ]
  // PR6-04 · Spidercam del celular: punto que sigue (suavizado) a la pareja que recibe
  const cenT = new THREE.Vector3()
  let cenSide = 1
  const cenGoal = () => {
    const pair = players.filter((p) => p.side === cenSide)
    const mx = (pair[0].g.position.x + pair[1].g.position.x) / 2, mz = (pair[0].g.position.z + pair[1].g.position.z) / 2
    // entre los dos jugadores (corrido medio metro hacia la cámara: la pareja queda arriba del cartel EN VIVO)
    return tmpL.set(mx + 0.5, 0.5, mz + cenSide * 0.45)
  }
  const cenStart = () => { cenSide = (Math.sign(vel.z) || 1) as number; cenT.copy(cenGoal()) }
  const cenTrack = () => { cenT.lerp(cenGoal(), 0.05); return tmp.copy(cenT) }
  let shot = 0
  let shotT0 = 0 // cuándo empezó el plano actual (para el acercamiento lento)
  let introDone = reduce
  let introStarted = false
  let visible = true
  let held = false // PR11-01 · pausa pedida por App.tsx al salir de Inicio
  let cutTimer: number | undefined
  let cutAt = Infinity // desde cuándo se puede cortar
  let cutting = false
  let cutCall: gsap.core.Tween | undefined
  const shotMin = (i: number) => SHOTS[i].min ?? SHOT_MIN
  const shotMax = (i: number) => SHOTS[i].max ?? SHOT_MAX
  const nextShot = () => {
    // Sigue cortando aunque se haya bajado un poco; se frena solo cuando la cámara ya pasó a la vista de arriba
    if (!host || !visible || document.hidden || held || scrollCam.k > 0.35) return false // PR11-01
    const next = (shot + 1) % SHOTS.length
    host.dispatchEvent(new CustomEvent('shot', { detail: SHOTS[next].name, bubbles: true }))
    // La cámara cambia cuando la cortina ya tapa la imagen (como un corte de transmisión)
    if (reduce) { shot = next; if (next === 2) cenStart(); renderStill() } else {
      cutting = true
      ctx.add(() => { cutCall = gsap.delayedCall(0.22, () => { shot = next; if (next === 2) cenStart(); shotT0 = performance.now(); cutAt = shotT0 + shotMin(next); cutting = false }) })
    }
    return true
  }
  // PR4 · El corte cae en un momento de juego: pasado el mínimo del plano, espera el próximo golpe o pique (con un tope).
  const maybeCut = (now: number) => {
    if (!introDone || cutting || now < cutAt) return
    if (playMoment >= cutAt || now > cutAt + (shotMax(shot) - shotMin(shot))) {
      if (!nextShot()) cutAt = now + 600 // fuera de cuadro: reintenta en un rato
    }
  }
  let startCuts: gsap.core.Tween | undefined

  const placeCamera = (time: number) => {
    qx.x += (pointer.x - qx.x) * 0.05
    qx.y += (pointer.y - qx.y) * 0.05
    const S = introDone ? SHOTS[shot] : SHOTS[0]
    camPos.copy(S.pos(time))
    camLook.copy(S.look ? S.look() : tmpL.set(0, 0.6, 0))
    // acercamiento lento dentro del plano (dolly hacia el punto que mira)
    if (introDone && !reduce) {
      const u = easeOut(Math.min(1, (time - shotT0) / (shotMax(shot) - 400)))
      camPos.lerp(camLook, PUSH * u)
    }
    const k = scrollCam.k
    if (k > 0) {
      const e = THREE.MathUtils.smoothstep(k, 0, 1)
      camPos.lerp(tmp.set(0, 32, 0.01), e)
      camLook.lerp(tmpL.set(0, 0, 0), e)
    }
    camera.up.set(0, 1, 0)
    if (S.up && introDone) camera.up.set(0, 0, -1)
    camera.position.copy(camPos)
    camera.lookAt(camLook)
    // PR9-02 · En el celular: sin torres en la cenital (la "spidercam" mira en picada justo por encima de un cabezal) y,
    // en los otros planos, sin la torre cuyo cabezal cae en la franja de abajo, junto al zócalo EN VIVO (manchón de luz)
    const cen = introDone && shot === 2
    // PR11-02 · En la cámara 2 (detrás del vidrio) los carteles del fondo de enfrente se ven a través del vidrio, pegados al
    // logo esmerilado y, en el celular, detrás del texto de la portada: en ese plano quedan en penumbra (40 % del brillo)
    mBoards.color.setHex(introDone && shot === 1 ? BOARDS_DIM : BOARDS_LIT)
    camera.updateMatrixWorld()
    towers.forEach((g, i) => {
      if (baseR <= 23) { g.visible = true; return }
      ndc.copy(towerHead[i]).project(camera)
      g.visible = !cen && !(ndc.z < 1 && ndc.y < -0.5 && Math.abs(ndc.x) < 1.15)
    })
    // los halos de los focos que quedan pegados a la cámara se apagan (era el manchón de luz de abajo)
    for (const h of halos) {
      const d = h.position.distanceTo(camPos)
      h.material.opacity = THREE.MathUtils.clamp((d - 8) / 8, 0, 1)
    }
    // igual las chapas de los jugadores: pegadas a la cámara se verían gigantes
    for (const pl of players) {
      pl.tag.material.opacity = THREE.MathUtils.clamp((pl.g.position.distanceTo(camPos) - 9) / 5, 0, 1)
    }
  }

  /* Jugadores: corren a la pelota, miran hacia ella y mueven las piernas según la velocidad.
   * PR8-07 · Se mueven como jugadores: de costado hacen pasos laterales (piernas que se abren y se cierran, cadera
   * baja, el cuerpo de frente a la red) y de frente corren con zancada; se inclinan hacia donde van; preparan el golpe
   * mientras la pelota viene; y cuando el rival le pega, la pareja que recibe hace el split-step (saltito y flexión). */
  const tmpV = new THREE.Vector3()
  const curPose = (pl: P): Pose => {
    if (pl.swingT >= 0) {
      const keys = pl.smash ? SMASH : DRIVE
      let t0 = 0, a = pl.from
      for (const [t1, b] of keys) {
        if (pl.swingT <= t1) {
          const u = (pl.swingT - t0) / (t1 - t0)
          return mix(a, b, t0 === 0 ? u * u * (3 - 2 * u) : 1 - (1 - u) * (1 - u))
        }
        t0 = t1; a = b
      }
      return REST
    }
    return mix(REST, pos.y > 2.1 && pl.prep > 0.3 ? SWIND : WIND, pl.prep)
  }
  const movePlayers = (dt: number) => {
    for (const pl of players) {
      const receiving = Math.sign(pos.z) === pl.side || Math.sign(vel.z) === pl.side
      const mine = (pl.home.x < 0) === (pos.x < 0)
      const tx = receiving && mine ? THREE.MathUtils.clamp(pos.x + 0.45 * pl.side, -4.4, 4.4) : pl.home.x
      const tz = receiving && mine ? THREE.MathUtils.clamp(pos.z + pl.side * 0.8, pl.side > 0 ? 3 : -9.3, pl.side > 0 ? 9.3 : -3) : pl.home.z
      pl.prev.copy(pl.g.position)
      pl.g.position.x += (tx - pl.g.position.x) * Math.min(1, dt * 3.2)
      pl.g.position.z += (tz - pl.g.position.z) * Math.min(1, dt * 2.4)
      // velocidad en los ejes del cuerpo: hacia adelante (el frente es -z) y de costado
      const vx = dt > 0 ? (pl.g.position.x - pl.prev.x) / dt : 0, vz = dt > 0 ? (pl.g.position.z - pl.prev.z) / dt : 0
      const speed = Math.hypot(vx, vz)
      const c = Math.cos(pl.yaw), s = Math.sin(pl.yaw)
      const lat = vx * c - vz * s, fwd = -(vx * s + vz * c)
      const fAmt = Math.min(1, Math.abs(fwd) / 2.6), sAmt = Math.min(1, Math.abs(lat) / 2.0)
      pl.phase += dt * (4 + speed * 3.4)
      // preparación: la pelota viene hacia mí, de mi lado, y ya está cerca
      const incoming = Math.sign(vel.z) === pl.side && mine && Math.abs(pos.z - pl.g.position.z) < 6.5 && pl.swingT < 0
      pl.prep += ((incoming ? 1 : 0) - pl.prep) * Math.min(1, dt * (incoming ? 3.5 : 6))
      if (pl.swingT >= 0) { pl.swingT += dt; if (pl.swingT > 0.75) pl.swingT = -1 }
      let hop = 0, land = 0
      if (pl.splitT >= 0) {
        pl.splitT += dt
        hop = pl.splitT < 0.2 ? Math.sin(Math.PI * pl.splitT / 0.2) * 0.06 : 0
        land = pl.splitT >= 0.2 && pl.splitT < 0.45 ? Math.sin(Math.PI * (pl.splitT - 0.2) / 0.25) : 0
        if (pl.splitT > 0.45) pl.splitT = -1
      }
      const swingDip = pl.swingT >= 0 ? Math.sin(Math.PI * Math.min(1, pl.swingT / 0.35)) : 0
      // flexión de piernas (0 = espera, 1 = bien abajo)
      const cr = Math.min(1, Math.max(pl.prep * 0.75, swingDip * 0.8, land * 0.7, sAmt * 0.65) + fAmt * 0.15)
      const stride = Math.sin(pl.phase) * 0.75 * fAmt
      const spread = (0.5 - 0.5 * Math.cos(pl.phase * 1.4)) * 0.3 * sAmt
      pl.legs[0].rotation.set(stride - 0.12 + cr * 0.42, 0, -0.03 - spread)
      pl.legs[1].rotation.set(-stride - 0.12 + cr * 0.42, 0, 0.03 + spread)
      pl.knees[0].rotation.x = -0.28 - cr * 0.75 - Math.max(0, -Math.cos(pl.phase)) * 0.9 * fAmt
      pl.knees[1].rotation.x = -0.28 - cr * 0.75 - Math.max(0, Math.cos(pl.phase)) * 0.9 * fAmt
      pl.body.position.y = Math.abs(Math.cos(pl.phase)) * 0.05 * fAmt + Math.abs(Math.sin(pl.phase * 1.4)) * 0.025 * sAmt + hop - 0.04 - cr * 0.06
      // brazos y hombros según el golpe
      const [ax, az, tw, ox] = curPose(pl)
      pl.arm.rotation.set(ax, 0, az)
      pl.off.rotation.set(ox - stride * 0.6, 0, -0.18 - spread * 0.5)
      // de frente a la red, girando un poco hacia la pelota (el frente del cuerpo es -z)
      const base = pl.side > 0 ? 0 : Math.PI
      const dx = pos.x - pl.g.position.x
      const dz = -pl.side * Math.max(1.5, Math.abs(pos.z - pl.g.position.z))
      const want = Math.atan2(-dx, -dz)
      const target = base + THREE.MathUtils.clamp(Math.atan2(Math.sin(want - base), Math.cos(want - base)), -0.9, 0.9)
      const diff = Math.atan2(Math.sin(target - pl.yaw), Math.cos(target - pl.yaw))
      pl.yaw += dt > 0 ? diff * Math.min(1, dt * 5) : diff
      pl.body.rotation.y = pl.yaw + tw
      // se inclina hacia donde va y, flexionado, un poco hacia adelante
      pl.body.rotation.z = -THREE.MathUtils.clamp(lat / 2.2, -1, 1) * 0.1
      pl.body.rotation.x = -0.1 * fAmt * Math.sign(fwd) - 0.09 * cr
    }
    updateCross()
  }

  recolor()

  /* ── Bucle (se pausa fuera de pantalla, con la pestaña oculta o fuera de Inicio) ── */
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
  /* PR11-01 · Pausa en el mismo toque que sale de Inicio. Antes el bucle seguía dibujando hasta que el IntersectionObserver
   * avisaba que la portada ya no se veía: uno o dos cuadros 3D caían justo cuando el navegador saca la foto de la pantalla
   * vieja y arma la cortina, y con 3D lento la portada quedaba congelada ~0,3 s y la cortina aparecía ya en el borde.
   * App.tsx avisa con 'court-hold' (true al salir, false al volver); el lienzo conserva su último cuadro para la foto. */
  window.addEventListener('court-hold', (e) => { held = !!(e as CustomEvent<boolean>).detail })
  let last = performance.now()
  let raf = 0
  let ready = false
  // Rendimiento: si los primeros segundos de juego van lentos, baja la resolución a 1× (una sola vez)
  let slowFrames = 0, sampled = 0
  let paused = false
  const tick = (now: number) => {
    const raw = (now - last) / 1000
    const dt = Math.min(raw, 1 / 30)
    last = now
    if (!visible || document.hidden || held) { paused = true; return } // PR11-01
    if (paused) {
      // PR6-01 · Vuelve a verse (la portada queda montada y oculta en las otras pestañas): el plano que estaba sigue
      // un rato antes de cortar, así el primer corte no cae encima de la cortina de la pestaña
      paused = false
      if (introDone) cutAt = Math.max(cutAt, now + 1800)
    }
    if (introDone && dpr > 1 && sampled < 120) {
      sampled++
      if (raw > 1 / 40) slowFrames++
      if (sampled === 120 && slowFrames > 60) { dpr = 1; renderer.setPixelRatio(1); resize() }
    }
    step(dt * 0.46); step(dt * 0.46)
    ball.position.copy(pos)
    shadow.position.set(pos.x, 0.015, pos.z)
    const hk = THREE.MathUtils.clamp(1 - pos.y / 4, 0.2, 1)
    shadow.scale.setScalar(0.6 + (1 - hk) * 0.8)
    mShadow.opacity = 0.55 * hk
    // estela: reutiliza vectores (sin crear objetos en cada cuadro)
    const h = history.pop()!
    h.copy(pos); history.unshift(h); histN++
    movePlayers(dt)
    maybeCut(now)
    placeCamera(now)
    updateTrail()
    render()
    if (!ready) { ready = true; cv.classList.remove('waiting'); host?.dispatchEvent(new CustomEvent('court-ready', { bubbles: true })) }
  }
  const loop = (now: number) => { raf = requestAnimationFrame(loop); tick(now) }
  function renderStill() {
    placeCamera(performance.now())
    render()
  }
  shoot()
  if (reduce) {
    // cuadro quieto en un momento de juego: pelota en el aire, el de adelante con la paleta arriba
    pos.set(1.4, 1.5, 3.2)
    ball.position.copy(pos)
    shadow.position.set(pos.x, 0.015, pos.z)
    ribbon.visible = false
    players[3].g.position.set(2.1, 0, 7.6)
    players[1].g.position.set(1.8, 0, -6.8)
    // el de adelante en plena terminación del golpe
    players[3].from = [...WIND] as Pose; players[3].swingT = 0.16
    movePlayers(0)
    players[3].swingT = -1
  }

  let lost = false
  const self: Engine = {
    get lost() { return lost },
    recolor,
    attach(el, trigger) {
      if (host) self.detach(host)
      host = el
      el.appendChild(cv)
      ro.observe(el); io.observe(el)
      window.addEventListener('pointermove', onMove)
      resize()
      if (trigger && !reduce) {
        // PR6-05 · El avance del scroll también va a la portada (--hero-k): el zócalo EN VIVO se apaga al bajar (p6-cancha.css)
        const heroEl = el.parentElement
        const setK = (k: number) => { scrollCam.k = k; heroEl?.style.setProperty('--hero-k', k.toFixed(3)) }
        st = ScrollTrigger.create({ trigger, start: 'top top', end: 'bottom top', scrub: true, onUpdate: (s) => setK(s.progress) })
        setK(st.progress)
      }
      if (reduce) {
        // Con "reducir animaciones" no hay movimiento, pero igual se cambia de cámara cada tanto con cuadros quietos.
        shot = 0
        cutTimer = window.setInterval(nextShot, 5000)
        el.dispatchEvent(new CustomEvent('shot', { detail: SHOTS[0].name, bubbles: true }))
        renderStill()
        el.dispatchEvent(new CustomEvent('court-ready', { bubbles: true }))
        return
      }
      if (!introStarted) {
        // Primera vez: la entrada larga (vuelo desde arriba hasta la cámara general)
        introStarted = true
        Object.assign(cam, { r: 40, theta: -0.6, phi: 0.12 })
        ctx.add(() => {
          gsap.to(cam, { r: () => baseR, theta: 0.55, phi: 0.95, duration: 3.2, ease: 'power3.inOut', delay: 0.15 })
          startCuts = gsap.delayedCall(3.4, () => {
            introDone = true
            shotT0 = performance.now()
            cutAt = performance.now() + 1200 // el primer corte, apenas termina el barrido de entrada
          })
        })
      } else if (introDone) {
        // Vuelta a Inicio: retoma en la cámara general, ya con el juego andando y sin la entrada larga
        cutting = false
        shot = 0
        shotT0 = performance.now()
        cutAt = shotT0 + SHOT_MIN
      }
      el.dispatchEvent(new CustomEvent('shot', { detail: SHOTS[0].name, bubbles: true }))
      last = performance.now()
      if (ready) {
        // ya tenía cuadros: se dibuja uno en el acto para que el lienzo no aparezca vacío
        tick(last)
        el.dispatchEvent(new CustomEvent('court-ready', { bubbles: true }))
      }
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(loop)
    },
    detach(el) {
      if (host !== el) return
      cancelAnimationFrame(raf)
      clearInterval(cutTimer)
      window.removeEventListener('pointermove', onMove)
      ro.disconnect(); io.disconnect()
      st?.kill(); st = undefined
      scrollCam.k = 0
      // un corte que estaba en el aire se cancela (a la vuelta arranca en la cámara general)
      cutCall?.kill(); cutting = false
      cv.remove()
      host = null
    },
  }
  // Si el sistema le saca el contexto de WebGL mientras está guardada (poca memoria), la próxima vuelta la arma de nuevo
  cv.addEventListener('webglcontextlost', () => { lost = true })
  void startCuts
  return self
}

export default function Court3D({ scrollTrigger }: { scrollTrigger?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const palette = usePalette()

  useEffect(() => { engine?.recolor() }, [palette])

  useEffect(() => {
    const el = host.current
    if (!el) return
    if (engine?.lost) engine = null
    let on = false
    const start = () => {
      if (!engine) engine = createEngine()
      if (!engine) { el.classList.add('no-webgl'); el.dispatchEvent(new CustomEvent('court-ready', { bubbles: true })); return } // PR9-01 · sin 3D el logo de carga no espera
      engine.attach(el, scrollTrigger)
      on = true
    }
    // La primera vez que se arma durante la cortina entre pantallas, espera a que termine (no la traba);
    // después de eso la cancha ya está hecha y se cuelga en el acto.
    let timer = 0
    if (!engine && document.documentElement.classList.contains('vt-run')) timer = window.setTimeout(start, 420)
    else start()
    return () => { clearTimeout(timer); if (on) engine?.detach(el) }
  }, [scrollTrigger])

  return <div ref={host} className="court3d" aria-hidden />
}
