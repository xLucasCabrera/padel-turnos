import foto from './assets/foto-remate.webp'
import logo from './assets/logo-dark.webp'

/** Lo que va en la imagen para compartir. Sin código ni teléfonos: una historia de Instagram la ve cualquiera. */
export type TicketInfo = { day: string; time: string; court: string; group: string }

const load = (src: string) => { const i = new Image(); i.src = src; return i.decode().then(() => i) }

/** Imagen vertical (1080 × 1920, historia de Instagram o estado de WhatsApp) con el turno recién reservado. */
export async function ticketImage(t: TicketInfo): Promise<File | null> {
  try {
    const [f, l] = await Promise.all([load(foto), load(logo), document.fonts.load('400 200px Anton'), document.fonts.load('600 40px Barlow')])
    const W = 1080, H = 1920, c = document.createElement('canvas')
    c.width = W; c.height = H
    const g = c.getContext('2d')!
    const lima = '#8bd61f', bg = '#1d2023'
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    g.imageSmoothingQuality = 'high'
    const fh = W * f.naturalHeight / f.naturalWidth
    g.drawImage(f, 0, 0, W, fh)
    const shade = g.createLinearGradient(0, 0, 0, fh)
    shade.addColorStop(0, 'rgba(29,32,35,0)'); shade.addColorStop(.4, 'rgba(29,32,35,0)'); shade.addColorStop(.55, 'rgba(29,32,35,.35)'); shade.addColorStop(.85, bg)
    g.fillStyle = shade; g.fillRect(0, 0, W, fh + 2)
    /** Escribe una línea de Anton achicándola si no entra. */
    const line = (s: string, x: number, y: number, size: number, max: number) => {
      g.font = `400 ${size}px Anton, Impact, sans-serif`
      const w = g.measureText(s).width
      if (w > max) g.font = `400 ${Math.floor(size * max / w)}px Anton, Impact, sans-serif`
      g.fillText(s, x, y)
      return Math.min(w, max)
    }
    g.drawImage(l, 760, 1520, 250, 250 * l.naturalHeight / l.naturalWidth)
    g.fillStyle = '#fff'
    line(t.day.toUpperCase(), 70, 1190, 230, W - 140)
    line(t.time, 70, 1440, 230, W - 140)
    // «Es nuestro», en la franja diagonal de la marca
    g.save()
    g.translate(0, 1650); g.rotate(-4 * Math.PI / 180)
    g.fillStyle = lima; g.fillRect(-40, -130, 740, 180)
    g.fillStyle = '#000'; line('ES NUESTRO.', 74, 14, 130, 600)
    g.restore()
    g.fillStyle = '#eceff1'; g.font = '600 46px Barlow, sans-serif'
    g.fillText(t.group.length > 34 ? `${t.group.slice(0, 33)}…` : t.group, 70, 1772)
    g.fillStyle = '#b6bdc4'; g.font = '600 38px Barlow, sans-serif'
    g.fillText(`${t.court} · Nexo 46 · todas las semanas`, 70, 1828)
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', .9))
    return blob && new File([blob], 'turno-nexo46.jpg', { type: 'image/jpeg' })
  } catch { return null }
}

/** Abre el menú de compartir del celular; donde no existe (compu), baja la imagen. */
export async function shareTicket(file: File): Promise<'shared' | 'saved' | 'no'> {
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return 'shared' }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'no'
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file); a.download = file.name
  document.body.appendChild(a); a.click(); a.remove()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  return 'saved'
}
