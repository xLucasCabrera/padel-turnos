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
 * Jugadores con volumen (hombros, short, zapatillas), césped con paños y brillo de los focos, cenital más corto y cerrado. */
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
    let pools = 0
    for (const [sx, sz] of LAMPS) {
      const d2 = (x - sx * 2.8) ** 2 + (z - sz * 7.2) ** 2
      pools += Math.exp(-d2 / 14)
    }
    const center = Math.exp(-(x * x + z * z) / 60)
    // PR5 · Más luz y más variación: los charcos de luz de las torres pesan más y el césped tiene zonas más gastadas
    // (ruido suave de 3 a 6 m), así deja de ser un verde parejo.
    const wear = Math.sin(x * 0.9 + z * 0.37 + 1.3) * Math.sin(z * 0.55 - x * 0.42) * 0.6 + Math.sin(x * 1.7 - z * 1.1) * 0.4
    const v = (0.22 + inCourt * 1.2 + pools * 1.0 + center * 0.3) * (1 + wear * 0.1)
    // Brillo de los focos: cerca de cada torre la fibra devuelve la luz y el verde tira a lima claro.
    // Va en el color de los vértices (sube más el rojo y el azul que el verde), así no suma capas ni costo.
    let sheen = 0
    for (const [sx, sz] of LAMPS) sheen += Math.exp(-((x - sx * 3.2) ** 2 + (z - sz * 7.6) ** 2) / 5)
    sheen = Math.min(1, sheen) * inCourt
    col[i * 3] = v * (1 + sheen * 2.2)
    col[i * 3 + 1] = v * (1 + sheen * 0.45)
    col[i * 3 + 2] = v * (1 + sheen * 2.2)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

/** Vidrio: casi transparente, con dos reflejos en diagonal, brillo arriba y el canto claro (se suma a lo de atrás). */
function glassTexture() {
  const [c, x] = canvas(128, 256)
  const v = x.createLinearGradient(0, 0, 0, 256)
  v.addColorStop(0, 'rgba(255,255,255,.22)')
  v.addColorStop(0.35, 'rgba(255,255,255,.07)')
  v.addColorStop(1, 'rgba(255,255,255,.03)')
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
  x.fillStyle = 'rgba(255,255,255,.55)'
  x.fillRect(0, 0, 128, 3)
  x.fillStyle = 'rgba(255,255,255,.18)'
  x.fillRect(0, 0, 2, 256); x.fillRect(126, 0, 2, 256)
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
  const glassTex = glassTexture()
  const beamTex = beamTexture()
  const mt = meshTexture()

  /* Dos luces baratas, solo para el metal y los jugadores (el piso y el vidrio no las usan) */
  const hemi = new THREE.HemisphereLight(0xf2f7ee, 0x0b0f09, 1.1)
  const key = new THREE.DirectionalLight(0xffffff, 1.6)
  key.position.set(-6, 14, 10)
  // PR5 · contraluz desde el fondo: marca el borde de hombros y cabeza (silueta con volumen, no un recorte plano)
  const rim = new THREE.DirectionalLight(0xe8f5dc, 1.3)
  rim.position.set(4, 9, -14)
  scene.add(hemi, key, rim)

  /* ── Materiales (los colores de marca salen de la paleta) ── */
  const mGround = new THREE.MeshBasicMaterial({ map: turfTex, vertexColors: true })
  const mApron = new THREE.MeshBasicMaterial({ vertexColors: true })
  const mLine = new THREE.MeshBasicMaterial({ color: 0xf4f7f0 })
  const mMetal = new THREE.MeshLambertMaterial({ color: 0x1c201b })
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
  const turfGeo = groundGeometry(COURT_W, COURT_L, 22, 42)
  const uv = turfGeo.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * COURT_W / TILE, uv.getY(i) * COURT_L / TILE)
  scene.add(new THREE.Mesh(turfGeo, mGround))
  const apron = new THREE.Mesh(groundGeometry(GROUND_W, GROUND_L, 30, 44), mApron)
  apron.position.y = -0.01
  scene.add(apron)
  /* ── Líneas (una sola malla) ── */
  const lineGeos: THREE.BufferGeometry[] = []
  const line = (w: number, l: number, x: number, z: number) => {
    const g = new THREE.PlaneGeometry(w, l)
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
  scene.add(new THREE.Mesh(mergeGeometries(lineGeos), mLine))
  lineGeos.forEach((g) => g.dispose())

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
  for (const [sx, sz] of LAMPS) {
    const L = lamp(sx, sz)
    box(0.13, 6.6, 0.13, L.tx, 3.3, L.tz)
    box(1.1, 0.07, 0.07, L.tx - sx * 0.37, 6.5, L.tz - sz * 0.37, 0, L.yaw)
    box(0.62, 0.09, 0.46, L.hx, 6.42, L.hz, -0.35, L.yaw)
  }
  scene.add(new THREE.Mesh(mergeGeometries(metal), mMetal))
  metal.forEach((g) => g.dispose())

  /* ── Vidrios (cada paño con su material, para el destello del golpe) y malla ── */
  const mSideGlass = new THREE.MeshBasicMaterial({ color: 0xdfe8da, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  const glassPanels: { mat: THREE.MeshBasicMaterial; end: number; x: number; flash: { k: number } }[] = []
  const addGlass = (w: number, h: number, x: number, y: number, z: number, rotY: number, end: number) => {
    // los vidrios del fondo llevan los reflejos; los laterales, solo un brillo plano (más baratos)
    const mat = rotY === 0
      ? new THREE.MeshBasicMaterial({ map: glassTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xdfe8da })
      : mSideGlass
    const g = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
    g.position.set(x, y, z); g.rotation.y = rotY
    scene.add(g)
    if (rotY === 0) glassPanels.push({ mat, end, x, flash: { k: 0 } })
  }
  for (const end of [-1, 1]) {
    for (let i = 0; i < 4; i++) addGlass(2.46, 3, -HALF_W + 1.25 + i * 2.5, 1.5, end * HALF_L, 0, end)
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

  /* ── Focos: cara encendida, halo y cono de luz (se apagan si la cámara pasa muy cerca) ── */
  const halos: THREE.Sprite[] = []
  const beamGeo = new THREE.ConeGeometry(2.1, 4.4, 16, 1, true)
  beamGeo.translate(0, -2.2, 0) // la punta queda en el foco
  const faceGeo = new THREE.PlaneGeometry(0.54, 0.38).rotateX(Math.PI / 2)
  for (const [sx, sz] of LAMPS) {
    const L = lamp(sx, sz)
    const face = new THREE.Mesh(faceGeo, mLampFace)
    face.position.set(L.hx, 6.36, L.hz)
    face.rotation.set(0, L.yaw, -0.35)
    scene.add(face)
    const halo = new THREE.Sprite(mHalo.clone())
    halo.position.set(L.hx, 6.3, L.hz)
    halo.scale.set(2.6, 2.6, 1)
    scene.add(halo)
    halos.push(halo)
    const beam = new THREE.Mesh(beamGeo, mBeam)
    beam.position.set(L.hx, 6.34, L.hz)
    beam.rotation.set(0, L.yaw, 0.5) // primero se inclina hacia +x y después gira hacia el centro
    scene.add(beam)
  }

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
  const TRAIL = 7
  const trail = Array.from({ length: TRAIL }, (_, i) => {
    const s = new THREE.Sprite(mGlow.clone())
    const k = 1 - i / TRAIL
    s.scale.setScalar(0.42 * k)
    s.material.opacity = 0.4 * k
    scene.add(s)
    return s
  })
  const history: THREE.Vector3[] = Array.from({ length: TRAIL * 2 + 2 }, () => new THREE.Vector3())
  let histN = 0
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
  const SHIRT = 0x151a14, SHORTS = 0x080a07, SKIN = 0x1f241d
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
  type P = {
    g: THREE.Group; body: THREE.Group; legs: THREE.Group[]; knees: THREE.Group[]; arm: THREE.Group; off: THREE.Group; tag: THREE.Sprite
    home: THREE.Vector3; side: number; i: number; phase: number; prev: THREE.Vector3
  }
  const players: P[] = [[-2.4, -1], [2.4, -1], [-2.4, 1], [2.4, 1]].map(([x, sd], i) => {
    const g = new THREE.Group()
    const body = new THREE.Group()
    body.scale.setScalar(1.12)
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
    return { g, body, legs, knees, arm, off, tag, home, side: sd, i, phase: Math.random() * 6, prev: home.clone() }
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
  const swing = (pl: P) => {
    ctx.add(() => {
      gsap.killTweensOf(pl.arm.rotation)
      gsap.timeline()
        .to(pl.arm.rotation, { x: -0.5, z: 0.9, duration: 0.14, ease: 'power2.in' }) // atrás
        .to(pl.arm.rotation, { x: 2.1, z: -0.3, duration: 0.14, ease: 'power3.out' }) // golpe
        .to(pl.arm.rotation, { x: 0.55, z: 0.2, duration: 0.5, ease: 'power2.inOut' })
    })
  }

  /* ── Colores desde la paleta ── */
  const render = () => renderer.render(scene, camera)
  const recolor = () => {
    const p = getPalette()
    const brand = new THREE.Color(p.brand)
    mGround.color.copy(brand)
    mApron.color.copy(brand).multiplyScalar(0.55)
    mBall.color.set(p.accent)
    mGlow.color.set(p.accent)
    mChapa.color.set(p.accent)
    trail.forEach((t) => t.material.color.set(p.accent))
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
    else camera.setViewOffset(w, h, 0, -h * 0.2, w, h)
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
  let cutTimer: number | undefined
  let cutAt = Infinity // desde cuándo se puede cortar
  let cutting = false
  let cutCall: gsap.core.Tween | undefined
  const shotMin = (i: number) => SHOTS[i].min ?? SHOT_MIN
  const shotMax = (i: number) => SHOTS[i].max ?? SHOT_MAX
  const nextShot = () => {
    // Sigue cortando aunque se haya bajado un poco; se frena solo cuando la cámara ya pasó a la vista de arriba
    if (!host || !visible || document.hidden || scrollCam.k > 0.35) return false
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

  /* Jugadores: corren a la pelota, miran hacia ella y mueven las piernas según la velocidad */
  const tmpV = new THREE.Vector3()
  const movePlayers = (dt: number) => {
    for (const pl of players) {
      const receiving = Math.sign(pos.z) === pl.side || Math.sign(vel.z) === pl.side
      const mine = (pl.home.x < 0) === (pos.x < 0)
      const tx = receiving && mine ? THREE.MathUtils.clamp(pos.x + 0.45 * pl.side, -4.4, 4.4) : pl.home.x
      const tz = receiving && mine ? THREE.MathUtils.clamp(pos.z + pl.side * 0.8, pl.side > 0 ? 3 : -9.3, pl.side > 0 ? 9.3 : -3) : pl.home.z
      pl.prev.copy(pl.g.position)
      pl.g.position.x += (tx - pl.g.position.x) * Math.min(1, dt * 3.2)
      pl.g.position.z += (tz - pl.g.position.z) * Math.min(1, dt * 2.4)
      const speed = dt > 0 ? tmpV.subVectors(pl.g.position, pl.prev).length() / dt : 0
      const amt = Math.min(1, speed / 3)
      pl.phase += dt * (4 + speed * 3.2)
      const swingLeg = Math.sin(pl.phase) * 0.75 * amt
      pl.legs[0].rotation.x = swingLeg - 0.12
      pl.legs[1].rotation.x = -swingLeg - 0.12
      // rodillas: siempre un poco flexionadas (posición de espera) y más al correr
      pl.knees[0].rotation.x = -0.28 - Math.max(0, -Math.cos(pl.phase)) * 0.9 * amt
      pl.knees[1].rotation.x = -0.28 - Math.max(0, Math.cos(pl.phase)) * 0.9 * amt
      pl.off.rotation.x = 0.35 - swingLeg * 0.6
      pl.body.position.y = Math.abs(Math.cos(pl.phase)) * 0.05 * amt - 0.04
      // de frente a la red, girando un poco hacia la pelota (el frente del cuerpo es -z)
      const base = pl.side > 0 ? 0 : Math.PI
      const dx = pos.x - pl.g.position.x
      const dz = -pl.side * Math.max(1.5, Math.abs(pos.z - pl.g.position.z))
      const want = Math.atan2(-dx, -dz)
      const target = base + THREE.MathUtils.clamp(Math.atan2(Math.sin(want - base), Math.cos(want - base)), -0.9, 0.9)
      const diff = Math.atan2(Math.sin(target - pl.body.rotation.y), Math.cos(target - pl.body.rotation.y))
      pl.body.rotation.y += dt > 0 ? diff * Math.min(1, dt * 5) : diff
    }
    updateCross()
  }

  recolor()

  /* ── Bucle (se pausa fuera de pantalla, con la pestaña oculta o fuera de Inicio) ── */
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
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
    if (!visible || document.hidden) { paused = true; return }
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
    trail.forEach((t, i) => { t.visible = histN > i * 2 + 2; t.position.copy(history[i * 2 + 2]) })
    movePlayers(dt)
    maybeCut(now)
    placeCamera(now)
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
    trail.forEach((t) => (t.visible = false))
    players[3].g.position.set(2.1, 0, 7.6)
    players[3].arm.rotation.set(2.1, 0, -0.3)
    players[1].g.position.set(1.8, 0, -6.8)
    movePlayers(0)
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
      if (!engine) { el.classList.add('no-webgl'); return }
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
