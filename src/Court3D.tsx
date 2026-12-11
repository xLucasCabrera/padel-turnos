import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { getPalette, usePalette } from './theme'

gsap.registerPlugin(ScrollTrigger)

/* Cancha de pádel reglamentaria: 10 × 20 m, línea de saque a 6,95 m de la red,
 * vidrio de 3 m al fondo y en los primeros metros de cada lateral, malla en el resto.
 * Liviana a propósito: sin sombras en tiempo real (la luz de los reflectores está
 * "pintada" en el piso), materiales simples y jugadores como marcadores de transmisión. */
const HALF_W = 5
const HALF_L = 10
const SVC = 6.95
const BALL_R = 0.2 // exagerada para que se vea
const G = -9.8
const SQUAD = ['M', 'J', 'N', 'F']

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return [c, c.getContext('2d')!] as const
}

/** Piso: textura de césped + charcos de luz de los reflectores, en gris (lo tiñe el color de marca). */
function floorTexture() {
  const [c, x] = canvas(256, 512)
  x.fillStyle = '#a8a8a8'
  x.fillRect(0, 0, 256, 512)
  for (const [cx, cy] of [[60, 90], [196, 90], [60, 422], [196, 422], [128, 256]]) {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, 220)
    g.addColorStop(0, 'rgba(255,255,255,.55)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(0, 0, 256, 512)
  }
  for (let i = 0; i < 7000; i++) {
    x.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`
    x.fillRect(Math.random() * 256, Math.random() * 512, 1, 2)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function meshTexture() {
  const [c, x] = canvas(64, 64)
  x.strokeStyle = 'rgba(220,230,255,0.9)'
  x.lineWidth = 2.5
  x.beginPath(); x.moveTo(0, 0); x.lineTo(64, 64); x.moveTo(64, 0); x.lineTo(0, 64); x.stroke()
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

function glowTexture() {
  const [c, x] = canvas(128, 128)
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,.5)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

/** Pin del jugador: círculo con la inicial, como los gráficos de tracking de la tele. */
function labelTexture(letter: string, color: string) {
  const [c, x] = canvas(128, 128)
  x.fillStyle = color
  x.beginPath(); x.arc(64, 64, 56, 0, Math.PI * 2); x.fill()
  x.lineWidth = 6; x.strokeStyle = 'rgba(255,255,255,.95)'; x.stroke()
  x.fillStyle = '#070a06'
  x.font = '800 64px "Barlow Condensed", system-ui, sans-serif'
  x.textAlign = 'center'; x.textBaseline = 'middle'
  x.fillText(letter, 64, 68)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export default function Court3D({ scrollTrigger }: { scrollTrigger?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<{ recolor: () => void } | null>(null)
  const palette = usePalette()

  useEffect(() => { api.current?.recolor() }, [palette])

  useEffect(() => {
    const el = host.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let renderer: THREE.WebGLRenderer
    try {
      const dpr = Math.min(window.devicePixelRatio, 1.5)
      renderer = new THREE.WebGLRenderer({ antialias: dpr < 1.5, alpha: true, powerPreference: 'high-performance' })
      renderer.setPixelRatio(dpr)
    } catch {
      el.classList.add('no-webgl')
      return
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace
    el.appendChild(renderer.domElement)
    // La cancha entra con un fundido recién cuando tiene su primer cuadro (pasada-movimiento.css)
    if (!reduce) renderer.domElement.classList.add('waiting')
    let ready = false
    const announce = () => {
      if (ready) return
      ready = true
      renderer.domElement.classList.remove('waiting')
      el.dispatchEvent(new CustomEvent('court-ready', { bubbles: true }))
    }

    const ctx = gsap.context(() => {}) // agrupa todas las animaciones de la escena para matarlas al salir
    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(0x000000, 32, 75)
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200)
    const glowTex = glowTexture()

    /* ── Materiales simples (los colores salen de la paleta) ── */
    const mFloor = new THREE.MeshBasicMaterial({ map: floorTexture() })
    const mApron = new THREE.MeshBasicMaterial()
    const mLine = new THREE.MeshBasicMaterial({ color: 0xffffff })
    const mFrame = new THREE.MeshBasicMaterial({ color: 0x1b2130 })
    const mt = meshTexture()
    mt.repeat.set(36, 9)
    const mMesh = new THREE.MeshBasicMaterial({ map: mt, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, color: 0x8ea2cc })
    const netTex = mt.clone(); netTex.repeat.set(40, 4)
    const mNet = new THREE.MeshBasicMaterial({ map: netTex, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide })
    const mBall = new THREE.MeshBasicMaterial()
    const mGlow = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    const mShadow = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false })
    const mRing = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })

    /* ── Piso y líneas ── */
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HALF_L * 2), mFloor)
    floor.rotation.x = -Math.PI / 2
    scene.add(floor)
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(30, 44), mApron)
    apron.rotation.x = -Math.PI / 2
    apron.position.y = -0.01
    scene.add(apron)
    const line = (w: number, l: number, x: number, z: number) => {
      const g = new THREE.PlaneGeometry(w, l)
      g.rotateX(-Math.PI / 2)
      g.translate(x, 0.008, z)
      scene.add(new THREE.Mesh(g, mLine))
    }
    line(0.07, HALF_L * 2, -HALF_W + 0.035, 0)
    line(0.07, HALF_L * 2, HALF_W - 0.035, 0)
    line(HALF_W * 2, 0.07, 0, -HALF_L + 0.035)
    line(HALF_W * 2, 0.07, 0, HALF_L - 0.035)
    line(HALF_W * 2, 0.06, 0, -SVC)
    line(HALF_W * 2, 0.06, 0, SVC)
    line(0.06, SVC * 2, 0, 0)

    /* ── Red ── */
    const net = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2 + 0.4, 0.88), mNet)
    net.position.set(0, 0.44, 0)
    scene.add(net)
    const netTop = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 + 0.4, 0.05, 0.02), mLine)
    netTop.position.set(0, 0.9, 0)
    scene.add(netTop)

    /* ── Vidrios, malla y estructura ── */
    const glassPanels: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; end: number }[] = []
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xbcd4ff, transparent: true, opacity: 0.45 })
    const addGlass = (w: number, h: number, pos: THREE.Vector3, rotY: number, end: number) => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xcfe3ff, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false })
      const g = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
      g.position.copy(pos); g.rotation.y = rotY
      scene.add(g)
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g.geometry), edgeMat)
      edges.position.copy(pos); edges.rotation.y = rotY
      scene.add(edges)
      glassPanels.push({ mesh: g, mat, end })
    }
    const postGeo = new THREE.BoxGeometry(0.08, 3, 0.08)
    const post = (x: number, z: number) => {
      const p = new THREE.Mesh(postGeo, mFrame)
      p.position.set(x, 1.5, z)
      scene.add(p)
    }
    for (const end of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        addGlass(2.48, 3, new THREE.Vector3(-HALF_W + 1.25 + i * 2.5, 1.5, end * HALF_L), 0, end)
        post(-HALF_W + i * 2.5, end * HALF_L)
      }
      post(HALF_W, end * HALF_L)
      for (const s of [-1, 1]) {
        addGlass(2, 3, new THREE.Vector3(s * HALF_W, 1.5, end * (HALF_L - 1)), Math.PI / 2, end)
        addGlass(2, 2, new THREE.Vector3(s * HALF_W, 1, end * (HALF_L - 3)), Math.PI / 2, end)
        post(s * HALF_W, end * (HALF_L - 2))
        post(s * HALF_W, end * (HALF_L - 4))
      }
    }
    for (const s of [-1, 1]) {
      const fence = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), mMesh)
      fence.position.set(s * HALF_W, 1.5, 0)
      fence.rotation.y = Math.PI / 2
      scene.add(fence)
      for (let z = -4; z <= 4; z += 2) post(s * HALF_W, z)
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, HALF_L * 2), mFrame)
      rail.position.set(s * HALF_W, 3, 0)
      scene.add(rail)
    }

    /* ── Reflectores (solo el brillo: la luz ya está pintada en el piso) ── */
    for (const [x, z] of [[-1, -1], [1, 1], [-1, 1], [1, -1]] as const) {
      const px = x * (HALF_W + 0.15), pz = z * (HALF_L + 0.15)
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.6, 0.08), mFrame)
      pole.position.set(px, 4.8, pz)
      scene.add(pole)
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff6d8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
      glow.position.set(px, 6.6, pz)
      glow.scale.set(2.8, 2.8, 1)
      scene.add(glow)
    }

    /* ── Pelota: esfera brillante + halo + sombra falsa + estela ── */
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 20, 12), mBall)
    scene.add(ball)
    const halo = new THREE.Sprite(mGlow)
    halo.scale.set(1.3, 1.3, 1)
    ball.add(halo)
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), mShadow)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.015
    scene.add(shadow)
    const TRAIL = 8
    const trail = Array.from({ length: TRAIL }, (_, i) => {
      const s = new THREE.Sprite(mGlow.clone())
      const k = 1 - i / TRAIL
      s.scale.setScalar(0.55 * k)
      s.material.opacity = 0.5 * k
      scene.add(s)
      return s
    })
    const history: THREE.Vector3[] = []
    const rings = Array.from({ length: 5 }, () => {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 40), mRing.clone())
      scene.add(r)
      return r
    })
    let ringI = 0
    const spawnRing = (x: number, z: number, y = 0.02, vertical = false, color?: string) => {
      const r = rings[ringI++ % rings.length]
      r.position.set(x, y, z)
      r.rotation.set(vertical ? 0 : -Math.PI / 2, 0, 0)
      const m = r.material as THREE.MeshBasicMaterial
      m.color.set(color ?? getPalette().accent)
      gsap.killTweensOf([r.scale, m])
      ctx.add(() => {
        gsap.fromTo(r.scale, { x: 0.5, y: 0.5 }, { x: 4, y: 4, duration: 0.7, ease: 'expo.out' })
        gsap.fromTo(m, { opacity: 0.9 }, { opacity: 0, duration: 0.7, ease: 'power2.out' })
      })
    }

    /* ── Jugadores como marcadores de transmisión: aro en el piso, varilla y pin con inicial ── */
    type P = { g: THREE.Group; ring: THREE.Mesh; disc: THREE.Mesh; pin: THREE.Sprite; home: THREE.Vector3; side: number; i: number }
    const players: P[] = [[-2.5, -1], [2.5, -1], [-2.5, 1], [2.5, 1]].map(([x, sd], i) => {
      const g = new THREE.Group()
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 40), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false }))
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.02
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 40), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }))
      disc.rotation.x = -Math.PI / 2
      disc.position.y = 0.018
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.7, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }))
      stem.position.y = 0.85
      const pin = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }))
      pin.position.y = 1.95
      pin.scale.set(0.62, 0.62, 1)
      g.add(ring, disc, stem, pin)
      const home = new THREE.Vector3(x, 0, sd * 7.6)
      g.position.copy(home)
      scene.add(g)
      return { g, ring, disc, pin, home, side: sd, i }
    })
    const hitFx = (pl: P) => {
      ctx.add(() => gsap.fromTo(pl.pin.scale, { x: 0.9, y: 0.9 }, { x: 0.62, y: 0.62, duration: 0.4, ease: 'expo.out' }))
      spawnRing(pl.g.position.x, pl.g.position.z, 0.03, false, getPalette().players[pl.i])
    }

    /* ── Colores desde la paleta ── */
    const render = () => renderer.render(scene, camera)
    const recolor = () => {
      const p = getPalette()
      const brand = new THREE.Color(p.brand)
      mFloor.color.copy(brand).multiplyScalar(1.2)
      mApron.color.copy(brand).lerp(new THREE.Color(p.night), 0.72)
      mBall.color.set(p.accent)
      mGlow.color.set(p.accent)
      trail.forEach((t) => t.material.color.set(p.accent))
      ;(scene.fog as THREE.Fog).color.set(p.night)
      players.forEach((pl) => {
        const c = p.players[pl.i]
        ;(pl.ring.material as THREE.MeshBasicMaterial).color.set(c)
        ;(pl.disc.material as THREE.MeshBasicMaterial).color.set(c)
        pl.pin.material.map?.dispose()
        pl.pin.material.map = labelTexture(SQUAD[pl.i], c)
        pl.pin.material.needsUpdate = true
      })
      if (reduce) render()
    }
    api.current = { recolor }

    /* ── Física de la pelota ── */
    const pos = new THREE.Vector3(0, 1.2, 8.5)
    const vel = new THREE.Vector3()
    let floorHits = 0
    let side = 1
    let glassHit = false
    const shoot = () => {
      side = pos.z > 0 ? 1 : -1
      const hitter = players.filter((p) => p.side === side).sort((a, b) => a.g.position.distanceTo(pos) - b.g.position.distanceTo(pos))[0]
      if (hitter) hitFx(hitter)
      const tx = THREE.MathUtils.randFloatSpread(7)
      const tz = -side * THREE.MathUtils.randFloat(5.5, 9.2)
      const t = THREE.MathUtils.randFloat(1.0, 1.35) * (Math.random() < 0.25 ? 1.5 : 1)
      vel.set((tx - pos.x) / t, (0 - pos.y - 0.5 * G * t * t) / t, (tz - pos.z) / t)
      floorHits = 0
      glassHit = false
    }
    const flash = (end: number, x: number, y: number) => {
      const accent = getPalette().accent
      glassPanels.filter((g) => g.end === end && g.mesh.rotation.y === 0 && Math.abs(g.mesh.position.x - x) < 1.4).forEach((g) => {
        g.mat.color.set(accent)
        ctx.add(() => gsap.fromTo(g.mat, { opacity: 0.45 }, { opacity: 0.08, duration: 0.6, ease: 'power2.out', onComplete: () => { g.mat.color.set(0xcfe3ff) } }))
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
    window.addEventListener('pointermove', onMove)
    let st: ScrollTrigger | undefined
    if (scrollTrigger && !reduce) {
      st = ScrollTrigger.create({ trigger: scrollTrigger, start: 'top top', end: 'bottom top', scrub: true, onUpdate: (self) => { scrollCam.k = self.progress } })
    }

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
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
      if (reduce) render()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    resize()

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
    const SHOTS: { name: string; pos: (t: number) => THREE.Vector3; look?: () => THREE.Vector3; up?: boolean }[] = [
      { name: 'Cámara 1 · General', pos: (t) => orbit(t) },
      { name: 'Cámara 2 · Detrás del vidrio', pos: (t) => tmp.set(Math.sin(t * 0.0002) * 1.2, 3.8, -HALF_L - 4 * (baseR / 23)), look: () => tmpL.set(pos.x * 0.3, 0.4, 3) },
      { name: 'Cámara 3 · Cenital', pos: (t) => tmp.set(Math.sin(t * 0.0001) * 2, 30 * (baseR / 23), 0.01), look: () => tmpL.set(0, 0, 0), up: true },
      { name: 'Cámara 4 · Lateral', pos: () => tmp.set(HALF_W + 9 * (baseR / 23), 6.5, THREE.MathUtils.clamp(pos.z * 0.5, -5, 5)), look: () => tmpL.set(0, 0.8, pos.z * 0.6) },
    ]
    let shot = 0
    let introDone = reduce
    if (!reduce) {
      Object.assign(cam, { r: 40, theta: -0.6, phi: 0.12 })
      gsap.to(cam, { r: () => baseR, theta: 0.55, phi: 0.95, duration: 3.2, ease: 'power3.inOut', delay: 0.15 })
    }
    let visible = true
    let cutTimer: number | undefined
    let firstCut: number | undefined
    const nextShot = () => {
      // Sigue cortando aunque se haya bajado un poco; se frena solo cuando la cámara ya pasó a la vista de arriba
      if (!visible || document.hidden || scrollCam.k > 0.35) return
      const next = (shot + 1) % SHOTS.length
      el.dispatchEvent(new CustomEvent('shot', { detail: SHOTS[next].name, bubbles: true }))
      // La cámara cambia cuando la cortina ya tapa la imagen (como un corte de transmisión)
      if (reduce) { shot = next; renderStill() } else gsap.delayedCall(0.22, () => { shot = next })
    }
    const startCuts = reduce ? undefined : gsap.delayedCall(3.4, () => {
      introDone = true
      firstCut = window.setTimeout(nextShot, 1400)
      cutTimer = window.setInterval(nextShot, 4800)
    })
    // Con "reducir animaciones" (o ahorro de batería en algunos Android) no hay movimiento,
    // pero igual se cambia de cámara cada tanto con cuadros quietos.
    if (reduce) cutTimer = window.setInterval(nextShot, 5000)
    el.dispatchEvent(new CustomEvent('shot', { detail: SHOTS[0].name, bubbles: true }))

    const placeCamera = (time: number) => {
      qx.x += (pointer.x - qx.x) * 0.05
      qx.y += (pointer.y - qx.y) * 0.05
      const S = introDone ? SHOTS[shot] : SHOTS[0]
      camPos.copy(S.pos(time))
      camLook.copy(S.look ? S.look() : tmpL.set(0, 0.6, 0))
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
    }

    recolor()

    /* ── Bucle (se pausa fuera de pantalla o con la pestaña oculta) ── */
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    io.observe(el)
    let last = performance.now()
    let raf = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      if (!visible || document.hidden) return
      step(dt * 0.46); step(dt * 0.46)
      ball.position.copy(pos)
      shadow.position.set(pos.x, 0.015, pos.z)
      const hk = THREE.MathUtils.clamp(1 - pos.y / 4, 0.2, 1)
      shadow.scale.setScalar(0.6 + (1 - hk) * 0.8)
      mShadow.opacity = 0.55 * hk
      history.unshift(pos.clone())
      if (history.length > TRAIL * 2 + 2) history.pop()
      trail.forEach((t, i) => { const h = history[i * 2 + 2]; if (h) t.position.copy(h) })
      for (const pl of players) {
        const receiving = Math.sign(pos.z) === pl.side || Math.sign(vel.z) === pl.side
        const mine = (pl.home.x < 0) === (pos.x < 0)
        const tx = receiving && mine ? THREE.MathUtils.clamp(pos.x + 0.5 * pl.side, -4.4, 4.4) : pl.home.x
        const tz = receiving && mine ? THREE.MathUtils.clamp(pos.z + pl.side * 0.8, pl.side > 0 ? 3 : -9.3, pl.side > 0 ? 9.3 : -3) : pl.home.z
        pl.g.position.x += (tx - pl.g.position.x) * Math.min(1, dt * 3.2)
        pl.g.position.z += (tz - pl.g.position.z) * Math.min(1, dt * 2.4)
      }
      placeCamera(now)
      render()
      announce()
    }
    shoot()
    function renderStill() {
      placeCamera(performance.now())
      render()
    }
    if (reduce) {
      ball.position.set(1.2, BALL_R, 4)
      pos.set(1.2, BALL_R, 4)
      shadow.position.set(1.2, 0.015, 4)
      trail.forEach((t) => (t.visible = false))
      renderStill()
      announce()
    } else {
      raf = requestAnimationFrame(loop)
    }

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      ro.disconnect(); io.disconnect(); st?.kill()
      gsap.killTweensOf(cam)
      startCuts?.kill()
      clearInterval(cutTimer)
      clearTimeout(firstCut)
      ctx.revert()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose?.()
        const mat = m.material as (THREE.Material & { map?: THREE.Texture | null }) | THREE.Material[] | undefined
        ;(Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => { (x as { map?: THREE.Texture | null }).map?.dispose(); x.dispose() })
      })
      glowTex.dispose(); mt.dispose(); netTex.dispose()
      renderer.forceContextLoss()
      renderer.dispose()
      renderer.domElement.remove()
      api.current = null
    }
  }, [scrollTrigger])

  return <div ref={host} className="court3d" aria-hidden />
}
