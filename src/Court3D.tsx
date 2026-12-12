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
 * estela continua de la pelota (PR8-06) y jugadores con preparación, golpe completo, pasos laterales y split-step (PR8-07).
 *
 * PR12 · Sin siluetas: cada jugador es un marcador de tracking de transmisión (anillo lima con aura en el piso, estela del
 * recorrido, puntero hacia donde mira, filete fino y la chapa con la inicial). Pesa menos que los muñecos: 4 llamadas de
 * dibujo para los 4 jugadores (antes ~45), sin luces en tiempo real y sin las sombras cruzadas. */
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
function boardsCanvas(accent: string, brand: string, night: string, quiet = false) {
  const [c, x] = canvas(512, 512)
  /* PR19-01 · En el celular los carteles con texto chico ("TURNO FIJO", "CLASES DE PÁDEL"…) llegaban a unos pocos píxeles
   * y se veían borrosos: parecía un render barato. Ahí van "callados": paneles de LED negros con filetes y la marca grande
   * (formas planas, que no se empastan al achicarse). Misma textura de 512 px: no pesa más. */
  if (quiet) {
    for (let r = 0; r < 4; r++) {
      const y = r * 128
      x.fillStyle = night; x.fillRect(0, y, 512, 128)
      x.fillStyle = r % 2 ? brand : accent; x.fillRect(0, y + 116, 512, 12)
      if (r % 2 === 0) { x.textBaseline = 'middle'; x.textAlign = 'left'; drawBrand(x, 256, y + 62, 64, accent) }
      else { x.fillStyle = accent; x.fillRect(0, y, 8, 116); x.fillRect(504, y, 8, 116) }
    }
    return c
  }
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

/** Chapa del jugador, como los rótulos de tracking de la tele: casillero negro, inicial blanca y filete lima.
 *  PR12-02 · Las 4 chapas en una sola textura (una al lado de la otra), así se dibujan juntas.
 *  PR13-05 · Rehecha para leerse en el celular: el doble de resolución, regla lima de 3 px arriba (la de los zócalos de
 *  la casa), inicial en condensada más grande y una muesca abajo que apunta al filete. Fuera del rótulo es transparente. */
const TAG_TW = 144, TAG_TH = 96, TAG_BODY = 76
function tagAtlas(accent: string, night: string) {
  const [c, x] = canvas(TAG_TW * SQUAD.length, TAG_TH)
  x.font = '700 64px "Barlow Condensed", system-ui, sans-serif'
  x.textAlign = 'center'; x.textBaseline = 'middle'
  SQUAD.forEach((letter, i) => {
    const ox = i * TAG_TW, m = 6
    x.fillStyle = night
    x.beginPath()
    x.moveTo(ox + m, 0); x.lineTo(ox + TAG_TW - m, 0); x.lineTo(ox + TAG_TW - m, TAG_BODY)
    x.lineTo(ox + TAG_TW / 2 + 12, TAG_BODY); x.lineTo(ox + TAG_TW / 2, TAG_TH - 2); x.lineTo(ox + TAG_TW / 2 - 12, TAG_BODY)
    x.lineTo(ox + m, TAG_BODY); x.closePath(); x.fill()
    // borde fino (se lee sobre la publicidad oscura) y la regla lima arriba
    x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 2; x.strokeRect(ox + m + 1, 1, TAG_TW - 2 * m - 2, TAG_BODY - 2)
    x.fillStyle = accent; x.fillRect(ox + m, 0, TAG_TW - 2 * m, 9)
    x.fillStyle = '#ffffff'; x.fillText(letter, ox + TAG_TW / 2, 44)
  })
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 2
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

  /* PR12-01 · Sin luces en tiempo real: eran solo para los cuerpos de los jugadores (hemisferio, contraluz y un foco por
   * torre). Los marcadores de tracking no las necesitan; todo lo demás ya llevaba la luz pintada. */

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
  const mGlow = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 })
  const mShadow = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false })
  const mRing = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  const mLampFace = new THREE.MeshBasicMaterial({ color: 0xf6fbef, side: THREE.DoubleSide })
  const mBeam = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xeef7e4 })
  const mHalo = new THREE.SpriteMaterial({ map: glowTex, color: 0xf2f9e8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })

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
  /* PR13-08 · Los paños que no cambian (malla de alambre, vidrios laterales y los dos logos) se fusionan en una malla por
   * material: se ven igual y son ~20 llamadas de dibujo menos. Con los encuadres nuevos del celular entra más estadio en
   * cuadro y cada paño suelto costaba una llamada (con la CPU 4× lenta, era lo que bajaba los fps). */
  for (const mat of [mMesh, mSideGlass, mLogo]) {
    const parts = scene.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === mat)
    if (parts.length < 2) continue
    const geos = parts.map((m) => { m.updateMatrix(); return m.geometry.clone().applyMatrix4(m.matrix) })
    parts.forEach((m) => { scene.remove(m); m.geometry.dispose() })
    scene.add(new THREE.Mesh(mergeGeometries(geos), mat))
    geos.forEach((g) => g.dispose())
  }
  const boardsTex = new THREE.CanvasTexture(boardsCanvas(pal0.accent, pal0.brand, pal0.night, small)); boardsTex.colorSpace = THREE.SRGBColorSpace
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
    boardsTex.image = boardsCanvas(p.accent, p.brand, p.night, small); boardsTex.needsUpdate = true
    recolor() // PR12-02 · también las chapas, con la letra condensada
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
  })

  /* ── Pelota: esfera brillante + halo + sombra falsa + estela ── */
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 10), mBall)
  scene.add(ball)
  const halo = new THREE.Sprite(mGlow)
  halo.scale.set(0.78, 0.78, 1) // PR13-06 · halo más chico: la pelota se ve nítida y no como un manchón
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
      // PR13-06 · Estela de la pelota: nace casi blanca en la pelota y se vuelve lima hacia atrás (antes era blanca y pareja),
      // un poco más ancha y más presente cerca de la pelota; sigue siendo una sola cinta
      rSide.multiplyScalar(len > 1e-6 ? (BALL_R * 0.9 * Math.pow(k, 0.8)) / len : 0)
      ribPos.set([p.x + rSide.x, p.y + rSide.y, p.z + rSide.z, p.x - rSide.x, p.y - rSide.y, p.z - rSide.z], i * 6)
      const a = i < histN ? 0.46 * Math.pow(k, 1.6) : 0
      const r = accentC.r + (1 - accentC.r) * k * k, g = accentC.g + (1 - accentC.g) * k * k, b = accentC.b + (1 - accentC.b) * k * k
      ribCol.set([r, g, b, a, r, g, b, a], i * 8)
    }
    ribGeo.attributes.position.needsUpdate = true
    ribGeo.attributes.color.needsUpdate = true
  }
  const rings = Array.from({ length: 4 }, () => {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.21, 36), mRing.clone())
    r.visible = false // PR12-01 · apagados no se dibujan (antes eran 4 llamadas de dibujo en cada cuadro)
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
    r.visible = true
    ctx.add(() => {
      gsap.fromTo(r.scale, { x: 0.6, y: 0.6 }, { x: 3.2, y: 3.2, duration: 0.6, ease: 'expo.out' })
      gsap.fromTo(m, { opacity: 0.85 }, { opacity: 0, duration: 0.6, ease: 'power2.out', onComplete: () => { r.visible = false } })
    })
  }

  /* ── PR12-02 · Jugadores como marcadores de tracking de transmisión ──
   * Lucas: "se nota demasiado que son siluetas básicas 3D". En vez de muñecos, cada jugador es un gráfico de datos de la
   * tele: en el piso, un anillo lima fino con un puntero hacia donde mira y un aura suave (mezcla aditiva); detrás, la
   * estela de su recorrido; arriba, la chapa recta con la inicial, unida al anillo por un filete fino.
   * Costo: 4 llamadas de dibujo para los 4 jugadores (aura y anillo instanciados; estelas, filetes y pulsos en una malla
   * que se reescribe cada cuadro; las 4 chapas en otra). Antes eran ~45 mallas con luces en tiempo real y 16 sombras. */
  const MARK_R = 0.46 // radio del anillo (m)
  const TAG_PX = 26 // PR13-05 · alto del rótulo de la chapa en el celular (px)
  const TAG_W = 0.48, TAG_H = 0.32, TAG_Y = 1.9 // chapa: tamaño y altura de su centro (PR13-05: el alto en pantalla es fijo)
  // PR13-05 · Punta del filete (donde se apoya la chapa): en el celular más baja (1,15 m en vez de 1,74 m), así el filete
  // no se come el alto de la franja libre y la chapa queda pegada a su jugador
  const stemTop = () => (baseR > 23 ? 1.15 : TAG_Y - TAG_H / 2)
  const TRAIL_N = 16 // puntos de la estela de cada jugador (uno cada 60 ms: ~0,9 s de recorrido)
  const TRAIL_DT = 0.06
  const PULSE_SEG = 40 // segmentos del anillo del pulso
  const accentC = new THREE.Color()

  // Aura: un halo que se apoya en el anillo (más luz justo en el borde, casi nada en el centro y afuera)
  // PR13-04 · Ahora es una base: adentro del anillo un disco negro translúcido (separa el marcador del césped, como los
  // gráficos de tracking de la tele) y una luz lima angosta pegada al anillo. Antes era un manchón lima aditivo de ~2 m
  // que en el celular se leía como un reflejo y le sacaba contraste al anillo. Sigue siendo una sola llamada de dibujo.
  const auraTex = (() => {
    const S = 128, [c, x] = canvas(S, S), h = S / 2, rr = h / 2.1 // el anillo cae en 1/2,1 del radio del plano
    const g = x.createRadialGradient(h, h, 0, h, h, h)
    const lime = getPalette().accent
    const night = getPalette().night
    const stops: [number, string, number][] = [[0, night, 0.5], [(rr - 6) / h, night, 0.42], [(rr - 1) / h, lime, 0.3], [rr / h, lime, 0.42], [(rr + 5) / h, lime, 0.14], [(rr + 16) / h, lime, 0.03], [1, lime, 0]]
    const col = new THREE.Color()
    for (const [o, hex, a] of stops) { col.set(hex); g.addColorStop(o, `rgba(${(col.r * 255) | 0},${(col.g * 255) | 0},${(col.b * 255) | 0},${a})`) }
    x.fillStyle = g; x.fillRect(0, 0, S, S)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
    return t
  })()
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const
  const aura = new THREE.InstancedMesh(new THREE.PlaneGeometry(MARK_R * 4.2, MARK_R * 4.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: auraTex, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 4)
  // Anillo + puntero (triángulo afuera del anillo, del lado del frente = -z local): una sola geometría, gira con el rumbo
  const ringGeo = (() => {
    const r = new THREE.RingGeometry(MARK_R - 0.036, MARK_R, 64).rotateX(-Math.PI / 2) // PR13-04 · más fino (5 → 3,6 cm)
    const tri = new THREE.BufferGeometry()
    tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -(MARK_R + 0.2), -0.11, 0, -(MARK_R + 0.05), 0.11, 0, -(MARK_R + 0.05)], 3))
    tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 1, 0, 0, 1, 0], 2))
    tri.setIndex([0, 1, 2])
    const g = mergeGeometries([r, tri]); r.dispose(); tri.dispose()
    return g
  })()
  const ring = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ ...additive }), 4)
  aura.position.y = 0.02; ring.position.y = 0.03
  aura.frustumCulled = ring.frustumCulled = false
  for (let i = 0; i < 4; i++) { aura.setColorAt(i, accentC); ring.setColorAt(i, accentC) }
  aura.renderOrder = 1; ring.renderOrder = 2 // PR13-04 · la base oscura va antes que el anillo

  // Estelas en el piso, filetes y anillos del pulso: tiras de triángulos con color y transparencia por vértice
  const FX_V = 4 * (TRAIL_N * 2 + 4 + (PULSE_SEG + 1) * 2)
  const fxPos = new Float32Array(FX_V * 3), fxCol = new Float32Array(FX_V * 4), fxIdx: number[] = []
  const strip = (v0: number, n: number) => { for (let k = 0; k < n - 1; k++) { const a = v0 + k * 2; fxIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) } }
  for (let pi = 0; pi < 4; pi++) {
    const v0 = pi * (FX_V / 4)
    strip(v0, TRAIL_N) // estela
    strip(v0 + TRAIL_N * 2, 2) // filete
    strip(v0 + TRAIL_N * 2 + 4, PULSE_SEG + 1) // pulso
  }
  const fxGeo = new THREE.BufferGeometry()
  fxGeo.setAttribute('position', new THREE.BufferAttribute(fxPos, 3))
  fxGeo.setAttribute('color', new THREE.BufferAttribute(fxCol, 4))
  fxGeo.setIndex(fxIdx)
  const mFx = new THREE.MeshBasicMaterial({ vertexColors: true, ...additive })
  const fx = new THREE.Mesh(fxGeo, mFx)
  fx.frustumCulled = false

  // Chapas: 4 rectángulos de frente a la cámara con las 4 iniciales en una sola textura
  const tagPos = new Float32Array(16 * 3), tagCol = new Float32Array(16 * 4).fill(1), tagUv = new Float32Array(16 * 2), tagIdx: number[] = []
  for (let i = 0; i < 4; i++) {
    const v = i * 4
    tagUv.set([i / 4, 0, (i + 1) / 4, 0, (i + 1) / 4, 1, i / 4, 1], v * 2)
    tagIdx.push(v, v + 1, v + 2, v, v + 2, v + 3)
  }
  const tagGeo = new THREE.BufferGeometry()
  tagGeo.setAttribute('position', new THREE.BufferAttribute(tagPos, 3))
  tagGeo.setAttribute('color', new THREE.BufferAttribute(tagCol, 4))
  tagGeo.setAttribute('uv', new THREE.BufferAttribute(tagUv, 2))
  tagGeo.setIndex(tagIdx)
  const mTag = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide })
  const tags = new THREE.Mesh(tagGeo, mTag)
  tags.frustumCulled = false
  fx.renderOrder = 3 // PR13-04 · estelas y pulso, encima de la base oscura
  tags.renderOrder = 10 // después de los efectos aditivos que quedan detrás
  scene.add(aura, ring, fx, tags)

  type P = {
    at: THREE.Vector3; home: THREE.Vector3; side: number; i: number; prev: THREE.Vector3
    // rumbo (hacia dónde apunta el puntero), preparación del golpe, pulso del golpe, split-step y fundido de la chapa
    yaw: number; prep: number; swingT: number; splitT: number; fade: number; speed: number
    trail: THREE.Vector3[]; trailT: number
  }
  const players: P[] = [[-2.4, -1], [2.4, -1], [-2.4, 1], [2.4, 1]].map(([x, sd], i) => {
    const home = new THREE.Vector3(x, 0, sd * 7.4)
    return {
      at: home.clone(), home, side: sd, i, prev: home.clone(), yaw: sd > 0 ? 0 : Math.PI, prep: 0, swingT: -1, splitT: -1, fade: 1, speed: 0,
      trail: Array.from({ length: TRAIL_N }, () => home.clone()), trailT: 0,
    }
  })
  // el que le pega: pulso del anillo
  const swing = (pl: P) => { pl.swingT = 0 }

  let viewH = 1
  let focalPx = 800 // PR13-05 · distancia focal en px de la pantalla (se calcula en resize)
  // PR18-01 · Celular bajo (390x700: franja libre de ~150 px): la chapa baja a 20 px de alto (sigue legible) para que las
  // cuatro no se pisen en el plano General, que ahí queda lejos.
  const shortBand = () => !!band && band.bot - band.top < 200
  const tagPx = () => (baseR > 23 ? (shortBand() ? 20 : TAG_PX) : 30) * (TAG_TH / TAG_BODY)
  const mkM = new THREE.Matrix4(), mkQ = new THREE.Quaternion(), mkS = new THREE.Vector3(), mkSc = new THREE.Vector3(), mkY = new THREE.Vector3(0, 1, 0), mkC = new THREE.Color()
  const camR = new THREE.Vector3(), camU = new THREE.Vector3(), mkSide = new THREE.Vector3(), mkDir = new THREE.Vector3(), mkView = new THREE.Vector3()
  /** Escribe aura, anillo, estela, filete, pulso y chapa de cada jugador según su estado y la cámara actual */
  const drawMarkers = () => {
    camR.setFromMatrixColumn(camera.matrixWorld, 0)
    camU.setFromMatrixColumn(camera.matrixWorld, 1)
    for (const pl of players) {
      const { x, z } = pl.at
      const v0 = pl.i * (FX_V / 4)
      // escala del anillo: se cierra al preparar, split-step (se achica en el salto y se abre al caer), pulso del golpe
      let sc = 1 - pl.prep * 0.08, glow = 0.8 + pl.prep * 0.35 + Math.min(1, pl.speed / 3) * 0.15
      if (pl.splitT >= 0) {
        sc *= pl.splitT < 0.2 ? 1 - Math.sin(Math.PI * pl.splitT / 0.2) * 0.2 : 1 + Math.sin(Math.PI * Math.min(1, (pl.splitT - 0.2) / 0.25)) * 0.16
      }
      let pulse = 0
      if (pl.swingT >= 0) {
        pulse = pl.swingT / 0.6
        const hit = Math.exp(-pl.swingT * 7)
        sc *= 1 + Math.sin(Math.PI * Math.min(1, pl.swingT / 0.22)) * 0.2
        glow += hit * 1.6
      }
      mkQ.setFromAxisAngle(mkY, pl.yaw)
      ring.setMatrixAt(pl.i, mkM.compose(mkS.set(x, 0, z), mkQ, mkSc.set(sc, 1, sc)))
      ring.setColorAt(pl.i, mkC.copy(accentC).multiplyScalar(glow))
      aura.setMatrixAt(pl.i, mkM.compose(mkS.set(x, 0, z), mkQ, mkSc.set(sc, 1, sc)))
      aura.setColorAt(pl.i, mkC.setScalar(0.85 + (glow - 0.8) * 0.3)) // PR13-04 · la textura ya trae sus colores
      // estela del recorrido: se afina y se apaga hacia atrás; no se dibuja adentro del anillo
      for (let k = 0; k < TRAIL_N; k++) {
        const p = pl.trail[k]
        mkDir.subVectors(pl.trail[Math.max(0, k - 1)], pl.trail[Math.min(TRAIL_N - 1, k + 1)])
        mkSide.set(-mkDir.z, 0, mkDir.x)
        const len = mkSide.length(), u = 1 - k / (TRAIL_N - 1)
        mkSide.multiplyScalar(len > 1e-5 ? (0.012 + 0.03 * u) / len : 0)
        fxPos.set([p.x + mkSide.x, 0.035, p.z + mkSide.z, p.x - mkSide.x, 0.035, p.z - mkSide.z], (v0 + k * 2) * 3)
        const out = THREE.MathUtils.smoothstep(Math.hypot(p.x - x, p.z - z), MARK_R * sc + 0.02, MARK_R * sc + 0.35)
        const a = 0.75 * u * out
        fxCol.set([accentC.r, accentC.g, accentC.b, a, accentC.r, accentC.g, accentC.b, a], (v0 + k * 2) * 4)
      }
      // filete: del anillo a la chapa, de ancho fijo en pantalla (~1,5 px)
      const vs = v0 + TRAIL_N * 2
      mkView.set(x - camPos.x, 0, z - camPos.z)
      const w = Math.max(0.012, pl.at.distanceTo(camPos) * 0.0011)
      mkSide.set(-mkView.z, 0, mkView.x).normalize().multiplyScalar(w)
      const top = stemTop()
      fxPos.set([x + mkSide.x, 0.04, z + mkSide.z, x - mkSide.x, 0.04, z - mkSide.z, x + mkSide.x, top, z + mkSide.z, x - mkSide.x, top, z - mkSide.z], vs * 3)
      // PR13-05 · En el celular, la chapa que quedaría detrás del texto o del botón se apaga (también la punta del filete):
      // no compite con la letra y no se ve "cortada" por el botón.
      let hide = 1
      if (band && baseR > 23) {
        mkDir.set(x, stemTop(), z).project(camera)
        const yTop = (1 - mkDir.y) / 2 * viewH - tagPx()
        hide = mkDir.z < 1 ? THREE.MathUtils.smoothstep(yTop, band.top - 30, band.top) : 0
      }
      const vis = pl.fade * hide
      const sa = (0.5 + Math.min(1, glow - 0.8) * 0.4) * pl.fade, sb = 0.85 * vis
      fxCol.set([accentC.r, accentC.g, accentC.b, sa, accentC.r, accentC.g, accentC.b, sa, accentC.r, accentC.g, accentC.b, sb, accentC.r, accentC.g, accentC.b, sb], vs * 4)
      // pulso: un anillo que se abre desde el jugador y se apaga (solo en el golpe)
      const vp = vs + 4
      const pr = MARK_R * (1 + 1.9 * easeOut(Math.min(1, pulse))), pa = pl.swingT >= 0 && pulse < 1 ? 0.9 * (1 - pulse) ** 2 : 0
      for (let k = 0; k <= PULSE_SEG; k++) {
        const t = (k / PULSE_SEG) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t)
        fxPos.set([x + c * pr, 0.03, z + s * pr, x + c * (pr - 0.05), 0.03, z + s * (pr - 0.05)], (vp + k * 2) * 3)
        fxCol.set([accentC.r, accentC.g, accentC.b, pa, accentC.r, accentC.g, accentC.b, pa], (vp + k * 2) * 4)
      }
      // chapa de frente a la cámara. PR13-05 · Con alto fijo en pantalla (como los rótulos de la tele): antes medía 0,32 m
      // y en el plano general del celular quedaba en ~8 px, ilegible. La muesca de abajo se apoya en la punta del filete.
      const dist = mkView.set(x - camPos.x, stemTop() - camPos.y, z - camPos.z).length()
      const hh = (tagPx() / 2) * dist / focalPx, hw = hh * (TAG_TW / TAG_TH)
      const cx = x, cy = stemTop() + hh, cz = z, tv = pl.i * 4
      for (const [k, sx, sy] of [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]] as const) {
        tagPos.set([cx + camR.x * hw * sx + camU.x * hh * sy, cy + camR.y * hw * sx + camU.y * hh * sy, cz + camR.z * hw * sx + camU.z * hh * sy], (tv + k) * 3)
        tagCol[(tv + k) * 4 + 3] = vis
      }
    }
    ring.instanceMatrix.needsUpdate = true; aura.instanceMatrix.needsUpdate = true
    if (ring.instanceColor) ring.instanceColor.needsUpdate = true
    if (aura.instanceColor) aura.instanceColor.needsUpdate = true
    fxGeo.attributes.position.needsUpdate = true; fxGeo.attributes.color.needsUpdate = true
    tagGeo.attributes.position.needsUpdate = true; tagGeo.attributes.color.needsUpdate = true
  }

  /* ── Colores desde la paleta ── */
  const render = () => renderer.render(scene, camera)
  const recolor = () => {
    const p = getPalette()
    const brand = new THREE.Color(p.brand)
    // PR13-07 · En el celular el césped va un 20 % más oscuro: la cancha seguía siendo un verde fluo parejo que se comía al
    // lima de los marcadores y de la pelota. Los charcos de luz de las torres (pintados) quedan, así se lee luz de estadio.
    /* PR19-02 · Grado de noche: el césped baja otro escalón (celular 0,8 → 0,64; compu 1 → 0,84). Seguía leyéndose como
     * verde de videojuego, parejo y fluo; así los charcos de luz pintados de las torres mandan y el resto cae a penumbra. */
    mGround.color.copy(brand).multiplyScalar(small ? 0.64 : 0.84)
    mApron.color.copy(brand).multiplyScalar(small ? 0.12 : 0.55)
    mBall.color.set(p.accent)
    mGlow.color.set(p.accent)
    accentC.set(p.accent) // PR12-02 · marcadores de tracking
    mTrail.color.set(0xffffff) // PR13-06 · el color va en la cinta (de blanco a lima)
    ;(scene.fog as THREE.Fog).color.set(p.night)
    mTag.map?.dispose()
    mTag.map = tagAtlas(p.accent, p.night)
    mTag.needsUpdate = true
    if (reduce && host) renderStill()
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
    const hitter = players.filter((p) => p.side === side).sort((a, b) => a.at.distanceTo(pos) - b.at.distanceTo(pos))[0]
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

  /* PR13-02 · Franja libre del celular: el lugar de la imagen que no tapan el texto y el botón (arriba) ni el zócalo EN VIVO
   * (abajo). Se mide en la portada (px desde el borde de arriba del lienzo); los planos del celular encuadran ahí la jugada. */
  let band: { top: number; bot: number; mid: number; half: number } | null = null
  let bandAt = 0
  const measureBand = () => {
    bandAt = performance.now()
    const hero = host?.parentElement
    const cta = hero?.querySelector('.h-cta'), bug = hero?.querySelector('.bug')
    if (!host || !cta || !bug) { band = null; return false }
    const r0 = host.getBoundingClientRect().top
    const top = cta.getBoundingClientRect().bottom - r0 + 6, bot = bug.getBoundingClientRect().top - r0 - 6
    const old = band
    band = bot - top >= 90 ? { top, bot, mid: (top + bot) / 2, half: (bot - top) / 2 } : null
    return !old !== !band || (!!old && !!band && (Math.abs(old.top - band.top) > 2 || Math.abs(old.bot - band.bot) > 2))
  }

  const resize = () => {
    if (!host) return
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    const desktop = w >= 900
    if (desktop) camera.setViewOffset(w, h, -w * 0.2, 0, w, h)
    else {
      // PR13-02 · El centro de la imagen cae en el medio de la franja libre (entre "Clases con profe" y el zócalo), medida
      // en la portada misma. Si no se puede medir, el corrimiento fijo de antes (PR9-03: en celulares bajos, más abajo).
      measureBand()
      camera.setViewOffset(w, h, 0, band ? -(band.mid - h / 2) : -h * (h <= 720 ? 0.27 : 0.2), w, h)
    }
    camera.fov = desktop ? 34 : 40
    camera.updateProjectionMatrix()
    viewH = h
    focalPx = (h / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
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
    const mx = (pair[0].at.x + pair[1].at.x) / 2, mz = (pair[0].at.z + pair[1].at.z) / 2
    // entre los dos jugadores (corrido medio metro hacia la cámara: la pareja queda arriba del cartel EN VIVO)
    return tmpL.set(mx + 0.5, 0.5, mz + cenSide * 0.45)
  }
  const cenStart = () => { cenSide = (Math.sign(vel.z) || 1) as number; cenT.copy(cenGoal()) }
  const cenTrack = () => { cenT.lerp(cenGoal(), 0.05); return tmp.copy(cenT) }

  /* PR13-03 · Planos del celular pensados para la franja libre (390×844: ~220 px de alto; 390×700: ~140 px).
   * Antes cada plano era una cámara fija pensada para la compu: en el celular, de cada cuadro quedaba menos de un jugador
   * en la franja; el resto, detrás del texto o fuera de cuadro. Ahora cada plano tiene un ángulo (rumbo y altura) y una
   * lista de lo que tiene que entrar (jugadores con su chapa y la pelota); la distancia se calcula para que todo entre en
   * la franja y el punto de mira se desliza suave detrás de la jugada. Corta en los mismos momentos que antes. */
  type Rig = { th: (t: number) => number; ph: number; pick: () => P[]; ball: () => boolean }
  const pairOf = (sd: number) => players.filter((p) => p.side === sd)
  const ballSide = () => (Math.sign(pos.z) || 1)
  const RIGS: Rig[] = [
    // 1 · General: alto y desde atrás del fondo de adelante, apenas en diagonal; entran los cuatro y la pelota
    // PR18-01 · En la franja baja (390x700) el general gira más hacia el costado y baja un poco: la cancha larga se
    // acuesta a lo ancho de la pantalla (que sobra) en vez de a lo alto (que falta), así entra más grande y las parejas se separan.
    { th: (t) => (shortBand() ? 0.7 : 0.3) + Math.sin(t * 0.00012) * 0.12, ph: 1.16, pick: () => players, ball: () => true },
    // 2 · Detrás del vidrio de enfrente: la pareja de ese lado, de espaldas y cerca, y la pelota si está de su lado
    { th: (t) => Math.PI - 0.16 + Math.sin(t * 0.0002) * 0.05, ph: 1.12, pick: () => pairOf(-1), ball: () => ballSide() < 0 },
    // 3 · Cenital (spidercam): en picada sobre la pareja que recibe, desde atrás y en diagonal
    { th: (t) => (cenSide > 0 ? 0.62 : Math.PI - 0.62) + Math.sin(t * 0.0003) * 0.06, ph: 0.5, pick: () => pairOf(cenSide), ball: () => ballSide() === cenSide },
    // 4 · Lateral: de costado, la pelota y la pareja hacia la que va (abre el plano mientras cruza y cierra al llegar;
    // antes de esto seguía a la pareja del lado de la pelota y, al cruzar la red, paneaba 15 m con el cuadro vacío)
    { th: (t) => Math.PI / 2 + Math.sin(t * 0.00018) * 0.08, ph: 0.98, pick: () => pairOf(Math.sign(vel.z) || 1), ball: () => true },
  ]
  const rigT = new THREE.Vector3(), rigGoal = new THREE.Vector3(), rigDir = new THREE.Vector3(), rigR = new THREE.Vector3(), rigU = new THREE.Vector3()
  const rigPos = new THREE.Vector3(), rigF = new THREE.Vector3(), rigQ = new THREE.Vector3(), UPY = new THREE.Vector3(0, 1, 0)
  let rigD = 20, rigShot = -1, rigLast = 0, rigBlend0 = 0
  const rigPts: THREE.Vector3[] = Array.from({ length: 9 }, () => new THREE.Vector3())
  /** Distancia y punto de mira del plano `i` del celular; deja la cámara en `out` y el punto de mira en tmpL */
  const mobileRig = (i: number, time: number, out: THREE.Vector3) => {
    const R = RIGS[i], b = band!
    const H = host?.clientHeight || 1, W = host?.clientWidth || 1
    const f = (H / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const th = R.th(time)
    rigDir.set(Math.sin(R.ph) * Math.sin(th), Math.cos(R.ph), Math.sin(R.ph) * Math.cos(th)) // del punto de mira a la cámara
    rigF.copy(rigDir).negate()
    rigR.crossVectors(rigF, UPY).normalize()
    rigU.crossVectors(rigR, rigF)
    // lo que tiene que entrar: anillo (con su radio) y chapa de cada jugador, y la pelota
    let n = 0
    const pk = R.pick()
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const pl of pk) {
      rigPts[n++].set(pl.at.x, 0, pl.at.z); rigPts[n++].set(pl.at.x, stemTop(), pl.at.z)
      x0 = Math.min(x0, pl.at.x); x1 = Math.max(x1, pl.at.x); z0 = Math.min(z0, pl.at.z); z1 = Math.max(z1, pl.at.z)
    }
    if (R.ball()) {
      rigPts[n++].set(pos.x, Math.min(pos.y, 3), pos.z)
      x0 = Math.min(x0, pos.x); x1 = Math.max(x1, pos.x); z0 = Math.min(z0, pos.z); z1 = Math.max(z1, pos.z)
    }
    rigGoal.set((x0 + x1) / 2, 0.8, (z0 + z1) / 2)
    const now = time, dt = rigShot === i ? Math.min(0.1, Math.max(0, (now - rigLast) / 1000)) : 0
    const snap = rigShot !== i || reduce
    rigShot = i; rigLast = now
    // distancia: cada punto tiene que caer dentro del ancho (con margen) y dentro de la franja (la chapa, con su alto).
    // Dos pasadas: la primera calcula la distancia; con esa distancia se centra lo que se ve (arriba/abajo y a los costados)
    // y la segunda vuelve a calcular la distancia desde el punto centrado.
    const hw = W / 2 - 30, hb = b.half - 8, tp = tagPx() + 2
    let need = 6
    for (let pass = 0; pass < 2; pass++) {
      need = 6
      for (let k = 0; k < n; k++) {
        rigQ.subVectors(rigPts[k], rigGoal)
        const lx = Math.abs(rigQ.dot(rigR)) + MARK_R + 0.15, ly = rigQ.dot(rigU), dz = rigQ.dot(rigF)
        const top = rigPts[k].y > 1 // punto de la chapa: le sobra el alto de la chapa en pantalla
        need = Math.max(need, (lx * f) / hw - dz)
        if (ly > 0) need = Math.max(need, (ly * f) / Math.max(20, hb - (top ? tp : 0)) - dz)
        else need = Math.max(need, (-ly - (top ? 0 : MARK_R * 0.6)) * f / hb - dz)
      }
      if (pass) break
      let yT = -Infinity, yB = Infinity, xL = Infinity, xR = -Infinity
      for (let k = 0; k < n; k++) {
        rigQ.subVectors(rigPts[k], rigGoal)
        const dd = Math.max(0.5, need + rigQ.dot(rigF)), top = rigPts[k].y > 1
        const sy = rigQ.dot(rigU) / dd, sx = rigQ.dot(rigR) / dd, mr = (MARK_R + 0.15) / dd
        yT = Math.max(yT, sy + (top ? tp / f : 0)); yB = Math.min(yB, sy - (top ? 0 : mr * 0.6))
        xL = Math.min(xL, sx - mr); xR = Math.max(xR, sx + mr)
      }
      rigGoal.addScaledVector(rigU, ((yT + yB) / 2) * need).addScaledVector(rigR, ((xL + xR) / 2) * need)
    }
    if (snap) rigT.copy(rigGoal); else rigT.lerp(rigGoal, 1 - Math.exp(-dt * 2.2))
    need = Math.min(need, 95)
    if (snap) rigD = need
    else rigD += (need - rigD) * (1 - Math.exp(-dt * (need > rigD ? 5 : 1.6)))
    out.copy(rigT).addScaledVector(rigDir, rigD)
    // detrás del vidrio: la cámara nunca entra a la cancha
    if (i === 1) out.z = Math.min(out.z, -HALF_L - 0.6)
    // la niebla acompaña la distancia (en los celulares bajos el general queda a 60-90 m y se iba a negro)
    const fog = scene.fog as THREE.Fog
    fog.near = Math.max(30, rigD + 4); fog.far = Math.max(70, rigD + 44)
    tmpL.copy(rigT)
    return out
  }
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
    // PR13-03 · En el celular (con la franja medida) los planos son los del encuadre automático; la entrada larga
    // sigue siendo el vuelo de la cámara general y, al terminar, se funde en ~0,9 s con el plano general del celular.
    const rig = baseR > 23 && band && introDone
    if (rig) {
      mobileRig(shot, time, camPos)
      camLook.copy(tmpL)
      const u = rigBlend0 ? Math.min(1, (time - rigBlend0) / 900) : 1
      if (u < 1) { const e = easeOut(u); rigPos.copy(camPos); camPos.copy(orbit(time)).lerp(rigPos, e); camLook.set(0, 0.6, 0).lerp(rigT, e) }
    } else {
      const fog = scene.fog as THREE.Fog
      fog.near = 30; fog.far = 70
      camPos.copy(S.pos(time))
      camLook.copy(S.look ? S.look() : tmpL.set(0, 0.6, 0))
    }
    // acercamiento lento dentro del plano (dolly hacia el punto que mira; en el celular, más corto: el encuadre ya es justo)
    if (introDone && !reduce) {
      const u = easeOut(Math.min(1, (time - shotT0) / (shotMax(shot) - 400)))
      camPos.lerp(camLook, (rig ? PUSH * 0.6 : PUSH) * u)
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
      // PR13-03 · En los planos del celular las torres no se dibujan: con los encuadres nuevos, las de adelante caían con el
      // cabezal quemado en medio de la cancha y las de atrás quedaban detrás del texto. La luz sigue pintada en el piso,
      // y son 16 llamadas de dibujo menos por cuadro (los encuadres más abiertos suman vidrios y carteles a la vista).
      if (rig) { g.visible = false; return }
      g.visible = !cen && !(ndc.z < 1 && ndc.y < -0.5 && Math.abs(ndc.x) < 1.15)
    })
    // los halos de los focos que quedan pegados a la cámara se apagan (era el manchón de luz de abajo)
    for (const h of halos) {
      const d = h.position.distanceTo(camPos)
      h.material.opacity = THREE.MathUtils.clamp((d - 8) / 8, 0, 1)
    }
    // igual las chapas de los jugadores: pegadas a la cámara se verían gigantes
    for (const pl of players) {
      pl.fade = THREE.MathUtils.clamp((pl.at.distanceTo(camPos) - 4) / 3, 0, 1) // PR13-05 · la chapa ya no crece al acercarse
    }
  }

  /* Jugadores: corren a la pelota y miran hacia ella.
   * PR12-03 · Mismo recorrido que antes (desplazamientos, preparación y split-step), pero ahora mueve el marcador:
   * el puntero sigue hacia dónde mira, la estela guarda el recorrido y el anillo se cierra al preparar el golpe,
   * hace el split-step como cambio de escala y late en el golpe. */
  const tmpV = new THREE.Vector3()
  const movePlayers = (dt: number) => {
    for (const pl of players) {
      const receiving = Math.sign(pos.z) === pl.side || Math.sign(vel.z) === pl.side
      const mine = (pl.home.x < 0) === (pos.x < 0)
      const tx = receiving && mine ? THREE.MathUtils.clamp(pos.x + 0.45 * pl.side, -4.4, 4.4) : pl.home.x
      const tz = receiving && mine ? THREE.MathUtils.clamp(pos.z + pl.side * 0.8, pl.side > 0 ? 3 : -9.3, pl.side > 0 ? 9.3 : -3) : pl.home.z
      pl.prev.copy(pl.at)
      pl.at.x += (tx - pl.at.x) * Math.min(1, dt * 3.2)
      pl.at.z += (tz - pl.at.z) * Math.min(1, dt * 2.4)
      const sp = dt > 0 ? tmpV.subVectors(pl.at, pl.prev).length() / dt : 0
      pl.speed += (sp - pl.speed) * Math.min(1, dt * 8)
      // estela: el primer punto es la posición actual; cada 60 ms se corre un lugar
      pl.trailT += dt
      if (pl.trailT >= TRAIL_DT) { pl.trailT = 0; const last = pl.trail.pop()!; last.copy(pl.at); pl.trail.unshift(last) } else pl.trail[0].copy(pl.at)
      // preparación: la pelota viene hacia mí, de mi lado, y ya está cerca
      const incoming = Math.sign(vel.z) === pl.side && mine && Math.abs(pos.z - pl.at.z) < 6.5 && pl.swingT < 0
      pl.prep += ((incoming ? 1 : 0) - pl.prep) * Math.min(1, dt * (incoming ? 3.5 : 6))
      if (pl.swingT >= 0) { pl.swingT += dt; if (pl.swingT > 0.75) pl.swingT = -1 }
      if (pl.splitT >= 0) { pl.splitT += dt; if (pl.splitT > 0.45) pl.splitT = -1 }
      // de frente a la red, girando un poco hacia la pelota (el frente es -z)
      const base = pl.side > 0 ? 0 : Math.PI
      const dx = pos.x - pl.at.x
      const dz = -pl.side * Math.max(1.5, Math.abs(pos.z - pl.at.z))
      const want = Math.atan2(-dx, -dz)
      const target = base + THREE.MathUtils.clamp(Math.atan2(Math.sin(want - base), Math.cos(want - base)), -0.9, 0.9)
      const diff = Math.atan2(Math.sin(target - pl.yaw), Math.cos(target - pl.yaw))
      pl.yaw += dt > 0 ? diff * Math.min(1, dt * 5) : diff
    }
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
    // PR13-02 · La franja libre se vuelve a medir cada segundo (la letra condensada y el cartel pueden cambiar su alto)
    if (baseR > 23 && now - bandAt > 1000 && measureBand()) resize()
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
    drawMarkers()
    render()
    if (!ready) { ready = true; cv.classList.remove('waiting'); host?.dispatchEvent(new CustomEvent('court-ready', { bubbles: true })) }
  }
  const loop = (now: number) => { raf = requestAnimationFrame(loop); tick(now) }
  function renderStill() {
    placeCamera(performance.now())
    drawMarkers()
    render()
  }
  shoot()
  if (reduce) {
    // cuadro quieto en un momento de juego: pelota en el aire, el de adelante con la paleta arriba
    pos.set(1.4, 1.5, 3.2)
    ball.position.copy(pos)
    shadow.position.set(pos.x, 0.015, pos.z)
    ribbon.visible = false
    players[3].at.set(2.1, 0, 7.6)
    players[1].at.set(1.8, 0, -6.8)
    movePlayers(0)
    // PR12-03 · el de adelante justo después de pegarle (pulso a medio abrir) y los dos que se movieron, con su estela
    players[3].swingT = 0.18
    const path = (pl: P, fx: number, fz: number) => pl.trail.forEach((v, k) => v.lerpVectors(pl.at, tmpV.set(fx, 0, fz), k / (TRAIL_N - 1)))
    path(players[3], 3.3, 8.6)
    path(players[1], 0.6, -7.4)
  }

  /* PR13-01 · Solo en desarrollo (Vite lo quita del build): dónde cae cada marcador en la pantalla, para medir encuadres */
  if (import.meta.env.DEV) {
    const pv = new THREE.Vector3()
    const scr = (v: THREE.Vector3) => { pv.copy(v).project(camera); const r = cv.getBoundingClientRect(); return { x: Math.round(r.left + (pv.x + 1) / 2 * r.width), y: Math.round(r.top + (1 - pv.y) / 2 * r.height), z: +pv.z.toFixed(3) } }
    ;(window as unknown as { __court: unknown }).__court = {
      probe: () => ({ shot: introDone ? shot : -1, dpr: renderer.getPixelRatio(), band, d: +rigD.toFixed(1), hostTop: host?.getBoundingClientRect().top, hostH: host?.clientHeight, players: players.map((p) => ({ ring: scr(p.at), tag: scr(tmpV.set(p.at.x, stemTop(), p.at.z)), fade: +p.fade.toFixed(2) })), ball: scr(pos) }),
    }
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
            rigBlend0 = shotT0 // PR13-03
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
