/* Lo que salta cuando pega la pelota: caucho y luz en la cancha, magnesio en el disco, gotas en el café.
 * Un solo lienzo fijo que se dibuja únicamente mientras hay algo en el aire (menos de un segundo y medio). */
type P = { x: number; y: number; vx: number; vy: number; r: number; g: number; roce: number; vida: number; t: number; color: string; tipo: 'raya' | 'polvo' | 'gota' }
export type Golpe = 'junta' | 'disco' | 'cafe'
const al = (a: number, b: number) => a + Math.random() * (b - a)

function nacen(k: Golpe, x: number, y: number, m: number): P[] {
  const uno = (n: number, f: (i: number) => Omit<P, 'x' | 'y' | 't'> & { dx?: number; dy?: number }) => Array.from({ length: n }, (_, i) => { const { dx = 0, dy = 0, ...p } = f(i); return { ...p, x: x + dx, y: y + dy, t: 0 } })
  if (k === 'junta') return uno(30, (i) => { const a = i / 30 * Math.PI * 2 + al(-.12, .12), v = al(420, 1150) * m; return { vx: Math.cos(a) * v, vy: Math.sin(a) * v, dx: Math.cos(a) * 14, dy: Math.sin(a) * 14, r: al(1.2, 3), g: 500, roce: 3.4, vida: al(.35, .75), color: i % 3 ? '255,255,255' : '34,48,8', tipo: 'raya' } })
  if (k === 'disco') return [
    ...uno(20, () => { const a = al(-Math.PI, 0), v = al(40, 260) * m; return { vx: Math.cos(a) * v, vy: Math.sin(a) * v * .7, dx: al(-70, 70) * m, dy: al(20, 80) * m, r: al(14, 36) * m, g: -16, roce: 2.4, vida: al(.8, 1.4), color: '226,236,214', tipo: 'polvo' } }),
    ...uno(18, () => { const a = al(-Math.PI * .95, -Math.PI * .05), v = al(260, 700) * m; return { vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: al(.8, 2), g: 1100, roce: 1.6, vida: al(.4, .9), color: '205,255,120', tipo: 'raya' } })]
  return uno(15, () => { const a = al(-Math.PI * .82, -Math.PI * .18), v = al(130, 390) * m; return { vx: Math.cos(a) * v * .7, vy: Math.sin(a) * v, dx: al(-16, 16) * m, r: al(1.4, 4.2) * m, g: 1150, roce: .6, vida: al(.45, .75), color: '122,62,20', tipo: 'gota' } })
}

export function chispas(cv: HTMLCanvasElement) {
  const c = cv.getContext('2d')
  let ps: P[] = [], frame = 0, then = 0, sy = 0
  const dibuja = (now: number) => {
    frame = 0
    if (!c) return
    const dt = Math.min(.034, then ? (now - then) / 1000 : .016), w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, window.devicePixelRatio || 1), baja = window.scrollY - sy
    then = now; sy = window.scrollY
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d) }
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h)
    ps = ps.filter((p) => (p.t += dt) < p.vida)
    for (const p of ps) {
      const f = Math.exp(-p.roce * dt), q = 1 - p.t / p.vida
      p.vx *= f; p.vy = p.vy * f + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt - baja
      if (p.tipo === 'raya') { c.strokeStyle = `rgba(${p.color},${Math.min(1, q * 1.8)})`; c.lineWidth = p.r * (.4 + q * .6); c.lineCap = 'round'; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .035, p.y - p.vy * .035); c.stroke() }
      else if (p.tipo === 'polvo') { const r = p.r * (1.9 - q * .9), g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, `rgba(${p.color},${.26 * q})`); g.addColorStop(1, `rgba(${p.color},0)`); c.fillStyle = g; c.fillRect(p.x - r, p.y - r, r * 2, r * 2) }
      else { c.fillStyle = `rgba(${p.color},${Math.min(1, q * 3)})`; c.beginPath(); c.ellipse(p.x, p.y, p.r * .8, p.r * (1 + Math.min(.7, Math.abs(p.vy) / 500)), Math.atan2(p.vy, p.vx) - Math.PI / 2, 0, 7); c.fill(); c.fillStyle = `rgba(255,214,160,${Math.min(.8, q * 2)})`; c.beginPath(); c.arc(p.x - p.r * .25, p.y - p.r * .4, p.r * .26, 0, 7); c.fill() }
    }
    if (ps.length) frame = requestAnimationFrame(dibuja); else { then = 0; c.clearRect(0, 0, w, h) }
  }
  return {
    /** x, y: en la pantalla. */
    salta(k: Golpe, x: number, y: number) { sy = window.scrollY; const b = cv.getBoundingClientRect(); ps.push(...nacen(k, x - b.left, y - b.top, Math.min(1.7, Math.max(1, window.innerWidth / 800)))); if (!frame) frame = requestAnimationFrame(dibuja) },
    corta() { cancelAnimationFrame(frame); ps = [] },
  }
}
