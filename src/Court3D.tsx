import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { getPalette, usePalette } from './theme'

gsap.registerPlugin(ScrollTrigger)

/* Cancha de pádel reglamentaria: 10 × 20 m, línea de saque a 6,95 m de la red,
 * paredes de vidrio de 3 m al fondo y en los primeros 2 m de cada lateral, y malla
 * metálica en el resto. La pelota rebota con física simple (gravedad, piso, vidrios). */
const HALF_W = 5
const HALF_L = 10
const SVC = 6.95
const BALL_R = 0.2 // exagerada para que se vea
const G = -9.8

function meshTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  x.strokeStyle = 'rgba(220,230,255,0.85)'
  x.lineWidth = 2.5
  x.beginPath()
  x.moveTo(0, 0); x.lineTo(64, 64); x.moveTo(64, 0); x.lineTo(0, 64)
  x.stroke()
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

function turfTexture() {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 512
  const x = c.getContext('2d')!
  x.fillStyle = '#fff'
  x.fillRect(0, 0, 256, 512)
  for (let i = 0; i < 9000; i++) {
    const v = 200 + Math.random() * 55
    x.fillStyle = `rgb(${v},${v},${v})`
    x.fillRect(Math.random() * 256, Math.random() * 512, 1.2, 2.5)
  }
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
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      el.classList.add('no-webgl')
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(0x000000, 30, 70)
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200)

    /* ── Materiales (los colores salen de la paleta) ── */
    const mFloor = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, map: turfTexture() })
    const mApron = new THREE.MeshStandardMaterial({ roughness: 0.95 })
    const mLine = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.12 })
    const mGlass = () => new THREE.MeshPhysicalMaterial({ color: 0xcfe3ff, transparent: true, opacity: 0.14, roughness: 0.05, metalness: 0.1, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false, emissive: 0x000000 })
    const mFrame = new THREE.MeshStandardMaterial({ color: 0x1a1f2b, roughness: 0.5, metalness: 0.7 })
    const mt = meshTexture()
    const mMesh = new THREE.MeshStandardMaterial({ map: mt, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, color: 0x9fb2d9, roughness: 0.4, metalness: 0.8 })
    const mNet = new THREE.MeshStandardMaterial({ map: mt.clone(), transparent: true, alphaTest: 0.15, side: THREE.DoubleSide, color: 0xffffff })
    ;(mNet.map as THREE.Texture).repeat.set(40, 4)
    const mBall = new THREE.MeshStandardMaterial({ roughness: 0.55, emissiveIntensity: 0.45 })
    const mRing = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    const mTrail = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.25, depthWrite: false })
    const mLamp = new THREE.MeshBasicMaterial({ color: 0xfffbe8 })

    /* ── Piso y líneas ── */
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HALF_L * 2), mFloor)
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(26, 40), mApron)
    apron.rotation.x = -Math.PI / 2
    apron.position.y = -0.01
    apron.receiveShadow = true
    scene.add(apron)

    const line = (w: number, l: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, l), mLine)
      m.position.set(x, 0.006, z)
      m.receiveShadow = true
      scene.add(m)
    }
    line(0.06, HALF_L * 2, -HALF_W + 0.03, 0)
    line(0.06, HALF_L * 2, HALF_W - 0.03, 0)
    line(HALF_W * 2, 0.06, 0, -HALF_L + 0.03)
    line(HALF_W * 2, 0.06, 0, HALF_L - 0.03)
    line(HALF_W * 2, 0.05, 0, -SVC)
    line(HALF_W * 2, 0.05, 0, SVC)
    line(0.05, SVC * 2, 0, 0)

    /* ── Red ── */
    const net = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2 + 0.4, 0.88), mNet)
    net.position.set(0, 0.44, 0)
    scene.add(net)
    const netTop = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 + 0.4, 0.06, 0.03), mLine)
    netTop.position.set(0, 0.9, 0)
    netTop.castShadow = true
    scene.add(netTop)
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 12), mFrame)
      post.position.set(s * (HALF_W + 0.2), 0.5, 0)
      post.castShadow = true
      scene.add(post)
    }

    /* ── Vidrios, malla y estructura ── */
    const glassPanels: { mesh: THREE.Mesh; mat: THREE.MeshPhysicalMaterial; end: number }[] = []
    const addGlass = (w: number, h: number, pos: THREE.Vector3, rotY: number, end: number) => {
      const mat = mGlass()
      const g = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
      g.position.copy(pos)
      g.rotation.y = rotY
      g.renderOrder = 2
      scene.add(g)
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g.geometry), new THREE.LineBasicMaterial({ color: 0xbcd4ff, transparent: true, opacity: 0.5 }))
      edges.position.copy(pos); edges.rotation.y = rotY
      scene.add(edges)
      glassPanels.push({ mesh: g, mat, end })
    }
    const post = (x: number, z: number, h: number) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), mFrame)
      p.position.set(x, h / 2, z)
      p.castShadow = true
      scene.add(p)
    }
    for (const end of [-1, 1]) {
      // fondo: 4 paneles de 2,5 m
      for (let i = 0; i < 4; i++) {
        addGlass(2.48, 3, new THREE.Vector3(-HALF_W + 1.25 + i * 2.5, 1.5, end * HALF_L), 0, end)
        post(-HALF_W + i * 2.5, end * HALF_L, 3)
      }
      post(HALF_W, end * HALF_L, 3)
      // laterales de vidrio (2 m a 3 m de alto, y 2 m más a 2 m de alto)
      for (const side of [-1, 1]) {
        addGlass(2, 3, new THREE.Vector3(side * HALF_W, 1.5, end * (HALF_L - 1)), Math.PI / 2, end)
        addGlass(2, 2, new THREE.Vector3(side * HALF_W, 1, end * (HALF_L - 3)), Math.PI / 2, end)
        post(side * HALF_W, end * (HALF_L - 2), 3)
        post(side * HALF_W, end * (HALF_L - 4), 3)
      }
    }
    // malla lateral (centro de la cancha)
    for (const side of [-1, 1]) {
      const fence = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), mMesh)
      ;(fence.material as THREE.MeshStandardMaterial).map!.repeat.set(36, 9)
      fence.position.set(side * HALF_W, 1.5, 0)
      fence.rotation.y = Math.PI / 2
      scene.add(fence)
      for (let z = -4; z <= 4; z += 2) post(side * HALF_W, z, 3)
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, HALF_L * 2), mFrame)
      rail.position.set(side * HALF_W, 3, 0)
      scene.add(rail)
    }

    /* ── Luces de estadio ── */
    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x0a0f1e, 0.55))
    const lamps: THREE.SpotLight[] = []
    // torres de luz sobre las esquinas de la estructura, como en los clubes
    for (const [x, z] of [[-1, -1], [1, 1], [-1, 1], [1, -1]] as const) {
      const px = x * (HALF_W + 0.15), pz = z * (HALF_L + 0.15)
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.6, 10), mFrame)
      pole.position.set(px, 4.8, pz)
      pole.castShadow = true
      scene.add(pole)
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.1), mLamp)
      head.position.set(px, 6.6, pz)
      head.lookAt(0, 0, 0)
      scene.add(head)
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff6d8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
      glow.position.copy(head.position)
      glow.scale.set(2.6, 2.6, 1)
      scene.add(glow)
      const s = new THREE.SpotLight(0xfff4e0, 200, 40, Math.PI / 4, 0.7, 1.5)
      s.position.set(px, 6.6, pz)
      s.target.position.set(-x * 1.5, 0, -z * 3)
      scene.add(s, s.target)
      lamps.push(s)
    }
    // sombras solo en dos luces (rendimiento en celulares)
    for (const s of lamps.slice(0, 2)) {
      s.castShadow = true
      s.shadow.mapSize.set(1024, 1024)
      s.shadow.bias = -0.0005
      s.shadow.radius = 4
    }

    /* ── Pelota, estela y anillo de pique ── */
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 16), mBall)
    ball.castShadow = true
    scene.add(ball)
    const ballLight = new THREE.PointLight(0xffffff, 3, 3, 2)
    ball.add(ballLight)
    const TRAIL = 14
    const trail = Array.from({ length: TRAIL }, (_, i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * (1 - i / TRAIL) * 0.8, 12, 8), mTrail.clone())
      ;(m.material as THREE.MeshBasicMaterial).opacity = 0.32 * (1 - i / TRAIL)
      scene.add(m)
      return m
    })
    const history: THREE.Vector3[] = []
    const rings = Array.from({ length: 4 }, () => {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.28, 40), mRing.clone())
      r.rotation.x = -Math.PI / 2
      r.position.y = 0.02
      scene.add(r)
      return r
    })
    let ringI = 0
    const spawnRing = (x: number, z: number, y = 0.02, vertical = false) => {
      const r = rings[ringI++ % rings.length]
      r.position.set(x, y, z)
      r.rotation.set(vertical ? 0 : -Math.PI / 2, 0, 0)
      const m = r.material as THREE.MeshBasicMaterial
      gsap.killTweensOf([r.scale, m])
      gsap.fromTo(r.scale, { x: 0.5, y: 0.5 }, { x: 4, y: 4, duration: 0.7, ease: 'expo.out' })
      gsap.fromTo(m, { opacity: 0.9 }, { opacity: 0, duration: 0.7, ease: 'power2.out' })
    }

    /* ── Jugadores: cuerpo, cabeza y paleta con el color de cada uno ── */
    const mSkin = new THREE.MeshStandardMaterial({ color: 0xc89a7a, roughness: 0.7 })
    const mShorts = new THREE.MeshStandardMaterial({ color: 0x151a24, roughness: 0.7 })
    const mShoe = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 })
    const mShirt = [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial({ roughness: 0.55 }))
    const mPaddle = [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }))
    type P = { g: THREE.Group; arm: THREE.Group; home: THREE.Vector3; side: number; swing: gsap.core.Tween | null }
    const players: P[] = [
      [-2.5, -1], [2.5, -1], [-2.5, 1], [2.5, 1],
    ].map(([x, sd], i) => {
      const g = new THREE.Group()
      // cuerpo humano simple: torso con remera de color, short, piernas, brazos y gorra
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.42, 6, 14), mShirt[i])
      torso.position.y = 1.22
      torso.scale.set(1.15, 1, 0.75)
      const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.26, 14), mShorts)
      shorts.position.y = 0.86
      const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.62, 4, 10), mSkin)
      legL.position.set(-0.11, 0.42, 0)
      const legR = legL.clone(); legR.position.x = 0.11
      const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.26), mShoe)
      shoeL.position.set(-0.11, 0.04, 0.05)
      const shoeR = shoeL.clone(); shoeR.position.x = 0.11
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 12), mSkin)
      head.position.y = 1.66
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), mShorts)
      cap.position.y = 1.68
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.14), mShorts)
      visor.position.set(0, 1.69, 0.14)
      const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.5, 4, 8), mSkin)
      armL.position.set(-0.3, 1.18, 0.02)
      armL.rotation.z = -0.25
      const arm = new THREE.Group()
      arm.position.set(0.3, 1.45, 0)
      const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.5, 4, 8), mSkin)
      fore.position.y = -0.3
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 8), mShoe)
      handle.position.set(0, -0.64, 0)
      const paddle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 28), mPaddle[i])
      paddle.rotation.z = Math.PI / 2
      paddle.scale.set(1, 1, 1.15)
      paddle.position.set(0, -0.88, 0)
      arm.add(fore, handle, paddle)
      arm.rotation.z = 0.35
      g.add(torso, shorts, legL, legR, shoeL, shoeR, head, cap, visor, armL, arm)
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true })
      const home = new THREE.Vector3(x, 0, sd * 7.6)
      g.position.copy(home)
      g.rotation.y = sd > 0 ? Math.PI : 0
      scene.add(g)
      return { g, arm, home, side: sd, swing: null }
    })
    const swing = (pl: P) => {
      pl.swing?.kill()
      pl.swing = gsap.fromTo(pl.arm.rotation, { x: -1.2, z: 1.1 }, { x: 1.3, z: 0.4, duration: 0.28, ease: 'power3.out', yoyo: true, repeat: 1 })
    }

    /* ── Colores desde la paleta ── */
    const recolor = () => {
      const p = getPalette()
      const brand = new THREE.Color(p.brand)
      mFloor.color.copy(brand)
      mApron.color.copy(brand).lerp(new THREE.Color(p.night), 0.7)
      mBall.color.set(p.accent)
      mBall.emissive.set(p.accent)
      ballLight.color.set(p.accent)
      trail.forEach((t) => (t.material as THREE.MeshBasicMaterial).color.set(p.accent))
      rings.forEach((r) => (r.material as THREE.MeshBasicMaterial).color.set(p.accent))
      ;(scene.fog as THREE.Fog).color.set(p.night)
      glassPanels.forEach((g) => g.mat.emissive.set(p.accent))
      p.players.forEach((c, i) => { mShirt[i].color.set(c); mPaddle[i].color.set(c).lerp(new THREE.Color(0xffffff), 0.2) })
      if (reduce) render()
    }
    api.current = { recolor }
    recolor()

    /* ── Física de la pelota ── */
    const pos = new THREE.Vector3(0, 1.2, 8.5)
    const vel = new THREE.Vector3()
    let floorHits = 0
    let side = 1 // de qué lado está el que le pega
    let glassHit = false
    const shoot = () => {
      // golpe hacia el otro campo: elige dónde picar
      side = pos.z > 0 ? 1 : -1
      const hitter = players.filter((p) => p.side === side).sort((a, b) => a.g.position.distanceTo(pos) - b.g.position.distanceTo(pos))[0]
      if (hitter) swing(hitter)
      const tx = THREE.MathUtils.randFloatSpread(7)
      const tz = -side * THREE.MathUtils.randFloat(5.5, 9.2)
      const t = THREE.MathUtils.randFloat(1.0, 1.35)
      const lob = Math.random() < 0.25
      const T = lob ? t * 1.5 : t
      vel.set((tx - pos.x) / T, (0 - pos.y - 0.5 * G * T * T) / T, (tz - pos.z) / T)
      floorHits = 0
      glassHit = false
    }
    shoot()
    const flash = (end: number, x: number, y: number) => {
      glassPanels.filter((g) => g.end === end && Math.abs(g.mesh.position.x - x) < 1.4 && g.mesh.rotation.y === 0).forEach((g) => {
        gsap.fromTo(g.mat, { emissiveIntensity: 1.2, opacity: 0.4 }, { emissiveIntensity: 0, opacity: 0.14, duration: 0.6, ease: 'power2.out' })
      })
      spawnRing(x, end * (HALF_L - 0.03), y, true)
    }
    const step = (dt: number) => {
      vel.y += G * dt
      pos.addScaledVector(vel, dt)
      // piso
      if (pos.y < BALL_R && vel.y < 0) {
        pos.y = BALL_R
        vel.y = -vel.y * 0.72
        vel.x *= 0.92; vel.z *= 0.92
        floorHits++
        spawnRing(pos.x, pos.z)
      }
      // vidrio del fondo
      if (Math.abs(pos.z) > HALF_L - BALL_R && Math.sign(pos.z) === Math.sign(vel.z)) {
        pos.z = Math.sign(pos.z) * (HALF_L - BALL_R)
        vel.z = -vel.z * 0.7
        glassHit = true
        flash(Math.sign(pos.z), pos.x, pos.y)
      }
      // laterales
      if (Math.abs(pos.x) > HALF_W - BALL_R && Math.sign(pos.x) === Math.sign(vel.x)) {
        pos.x = Math.sign(pos.x) * (HALF_W - BALL_R)
        vel.x = -vel.x * 0.7
      }
      // el jugador devuelve: después del pique (y a veces después del vidrio)
      const onReceiverSide = Math.sign(pos.z) === -side
      if (onReceiverSide && floorHits >= 1) {
        const ready = (glassHit && Math.abs(pos.z) < HALF_L - 1.2 && vel.y < 0 && pos.y < 1.3) ||
          (!glassHit && Math.abs(pos.z) > 6.5 && vel.y < 0 && pos.y < 1.1 && Math.random() < 0.5) ||
          floorHits >= 2
        if (ready) { if (floorHits >= 2) pos.y = Math.max(pos.y, 0.6); shoot() }
      }
    }

    /* ── Cámara: entrada, órbita, dedo y scroll ── */
    let baseR = 23
    const cam = { r: 23, theta: 0.55, phi: 0.95 }
    const intro = { r: 38, theta: -0.6, phi: 0.12 }
    const scrollCam = { k: 0 }
    const pointer = { x: 0, y: 0 }
    const target = new THREE.Vector3()
    if (!reduce) {
      Object.assign(cam, intro)
      gsap.to(cam, { r: () => baseR, theta: 0.55, phi: 0.95, duration: 3.2, ease: 'power3.inOut', delay: 0.15 })
    }
    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX / innerWidth - 0.5
      pointer.y = e.clientY / innerHeight - 0.5
    }
    window.addEventListener('pointermove', onMove)
    const qx = { x: 0, y: 0 }
    let st: ScrollTrigger | undefined
    if (scrollTrigger && !reduce) {
      st = ScrollTrigger.create({
        trigger: scrollTrigger, start: 'top top', end: 'bottom top', scrub: true,
        onUpdate: (self) => { scrollCam.k = self.progress },
      })
    }

    /* ── Tamaño: la cancha se ubica a la derecha en escritorio y abajo en celular ── */
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      const desktop = w >= 900
      if (desktop) camera.setViewOffset(w, h, -w * 0.2, 0, w, h)
      else camera.setViewOffset(w, h, 0, -h * 0.2, w, h)
      camera.fov = desktop ? 34 : 40
      const nb = desktop ? 23 : 30
      if (cam.r === baseR) cam.r = nb
      baseR = nb
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    resize()

    /* Planos de transmisión: corta entre cámaras como en la tele */
    const SHOTS = [
      { name: 'Cámara 1 · General', pos: (t: number) => orbit(t) },
      { name: 'Cámara 2 · Detrás del vidrio', pos: (t: number) => tmp.set(Math.sin(t * 0.0002) * 1.2, 2.8, -HALF_L - 3.6 * (baseR / 23)), look: () => tmpL.set(pos.x * 0.3, 1, 2) },
      { name: 'Cámara 3 · Cenital', pos: (t: number) => tmp.set(Math.sin(t * 0.0001) * 2, 27 * (baseR / 23) * 1.1, 0.01), look: () => tmpL.set(0, 0, 0), up: true },
      { name: 'Cámara 4 · Lateral', pos: () => tmp.set(HALF_W + 9 * (baseR / 23), 6.5, THREE.MathUtils.clamp(pos.z * 0.5, -5, 5)), look: () => tmpL.set(0, 0.8, pos.z * 0.6) },
    ] as { name: string; pos: (t: number) => THREE.Vector3; look?: () => THREE.Vector3; up?: boolean }[]
    const tmp = new THREE.Vector3()
    const tmpL = new THREE.Vector3()
    const camPos = new THREE.Vector3()
    const camLook = new THREE.Vector3()
    let shot = 0
    let introDone = reduce
    const orbit = (time: number) => {
      const theta = cam.theta + Math.sin(time * 0.00012) * 0.3 + qx.x * 0.6
      const phi = THREE.MathUtils.clamp(cam.phi + qx.y * 0.25, 0.08, 1.35)
      return tmp.set(cam.r * Math.sin(phi) * Math.sin(theta), cam.r * Math.cos(phi) + 1, cam.r * Math.sin(phi) * Math.cos(theta))
    }
    const cut = (n: number) => {
      shot = n
      el.dispatchEvent(new CustomEvent('shot', { detail: SHOTS[n].name, bubbles: true }))
    }
    let cutTimer: number | undefined
    let startCuts: gsap.core.Tween | undefined
    if (!reduce) {
      startCuts = gsap.delayedCall(3.4, () => {
        introDone = true
        cutTimer = window.setInterval(() => { if (visible && scrollCam.k < 0.05) cut((shot + 1) % SHOTS.length) }, 5200)
      })
    }
    el.dispatchEvent(new CustomEvent('shot', { detail: SHOTS[0].name, bubbles: true }))

    const placeCamera = (time: number) => {
      qx.x += (pointer.x - qx.x) * 0.05
      qx.y += (pointer.y - qx.y) * 0.05
      const S = introDone ? SHOTS[shot] : SHOTS[0]
      camPos.copy(S.pos(time))
      camLook.copy(S.look ? S.look() : tmpL.set(0, 0.6, 0))
      // con el scroll la cámara sube a la vista cenital (empalma con la historia de pagos)
      const k = scrollCam.k
      if (k > 0) {
        camPos.lerp(tmp.set(0, 30, 0.01), THREE.MathUtils.smoothstep(k, 0, 1))
        camLook.lerp(tmpL.set(0, 0, 0), THREE.MathUtils.smoothstep(k, 0, 1))
      }
      camera.up.set(0, 1, 0)
      if (S.up && introDone) camera.up.set(0, 0, -1)
      camera.position.copy(camPos)
      camera.lookAt(camLook)
    }

    const render = () => renderer.render(scene, camera)

    /* ── Bucle (se pausa fuera de pantalla) ── */
    let visible = true
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    io.observe(el)
    let last = performance.now()
    let raf = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      if (!visible || document.hidden) return
      for (let i = 0; i < 3; i++) step(dt / 3 * 0.92)
      ball.position.copy(pos)
      // los del lado que recibe van hacia la pelota; los otros vuelven a su lugar
      for (const pl of players) {
        const receiving = Math.sign(pos.z) === pl.side || Math.sign(vel.z) === pl.side
        const mine = (pl.home.x < 0) === (pos.x < 0)
        const tx = receiving && mine ? THREE.MathUtils.clamp(pos.x + 0.5 * pl.side, -4.4, 4.4) : pl.home.x
        const tz = receiving && mine ? THREE.MathUtils.clamp(pos.z + pl.side * 0.8, pl.side > 0 ? 3 : -9.3, pl.side > 0 ? 9.3 : -3) : pl.home.z
        pl.g.position.x += (tx - pl.g.position.x) * Math.min(1, dt * 3.2)
        pl.g.position.z += (tz - pl.g.position.z) * Math.min(1, dt * 2.4)
        pl.g.position.y = Math.abs(Math.sin(now * 0.012 + pl.home.x)) * 0.04
      }
      ball.rotation.x += vel.z * dt * 2
      ball.rotation.z -= vel.x * dt * 2
      history.unshift(pos.clone())
      if (history.length > TRAIL * 2) history.pop()
      trail.forEach((t, i) => { const h = history[i * 2 + 2]; if (h) t.position.copy(h) })
      placeCamera(now)
      render()
    }
    if (reduce) {
      ball.position.set(1.2, BALL_R, 4)
      trail.forEach((t) => (t.visible = false))
      camera.position.set(12, 15, 16)
      camera.lookAt(0, 0, 0)
      render()
    } else {
      raf = requestAnimationFrame(loop)
    }
    el.classList.add('ready')

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      ro.disconnect(); io.disconnect(); st?.kill()
      gsap.killTweensOf(cam)
      clearInterval(cutTimer)
      startCuts?.kill()
      renderer.dispose()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose?.()
        const mat = m.material as THREE.Material | THREE.Material[] | undefined
        ;(Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose())
      })
      renderer.domElement.remove()
      api.current = null
    }
  }, [scrollTrigger])

  return <div ref={host} className="court3d" aria-hidden />
}

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.2, 'rgba(255,250,230,.6)')
  g.addColorStop(1, 'rgba(255,250,230,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}
