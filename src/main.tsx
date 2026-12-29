import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './theme'
import { DEFAULT, SCREEN } from './theme'
import logoDark from './assets/logo-dark.webp'
import App, { firstReady } from './App'
import ErrorBoundary from './ErrorBoundary'
import './styles.css'
import './styles/pasada-visual.css'
import './styles/pasada-movimiento.css'
import './styles/pasada-celular.css'
import './styles/cinco-reservar.css'
import './styles/cinco-panel.css'
import './styles/premium-portada.css'
import './styles/premium-estilo.css'
import './styles/premium-transicion.css'
import './styles/premium-momentos.css'
import './styles/premium-hojas.css'
import './styles/premium-instalar.css'
import './styles/premium-cancha.css'
import './styles/premium-escritorio.css'
import './styles/premium-reserva.css'
import './styles/premium-cancha2.css'
import './styles/premium-pagar.css'
import './styles/premium-panel2.css'
import './styles/p6-festejos.css'
import './styles/p6-clases.css'
import './styles/p6-panel.css'
import './styles/p6-cancha.css'
import './styles/p7-claro.css'
import './styles/p7-escritorio.css'
import './styles/p7-iconos.css'
import './styles/p8-cancha.css'
import './styles/p8-portada.css'
import './styles/p8-escritorio.css'
import './styles/p9-panel.css'
import './styles/p9-flujo.css'
import './styles/p9-arranque.css'
import './styles/p10-escritorio.css'
import './styles/p10-formularios.css'
import './styles/p10-pulido.css'
import './styles/p11-escritorio.css'
import './styles/p11-salida.css'
import './styles/p12-nav.css'
import './styles/p12-tracking.css'
import './styles/p13-portada.css'
import './styles/p13-cancha.css'
import './styles/p14-reservar.css'
import './styles/p14-hoja.css'
import './styles/p15-clases.css'
import './styles/p15-pagar.css'
import './styles/p16-panel.css'
import './styles/p16-listas.css'
import './styles/p17-letras.css'
import './styles/p17-movimiento.css'
import './styles/p18-celular.css'
import './styles/p18-cierre.css'
import './styles/p19-portada.css'
import './styles/p19-pantallas.css'
import './styles/p20-celular.css'
import './styles/p20-panel.css'
import './styles/p21-celular.css'
import './styles/p21-compu.css'
import './styles/p22-portada.css'
import './styles/p22-clases.css'
import './styles/p23-reservar.css'
import './styles/p23-pagar.css'
import './styles/p24-panelcel.css'
import './styles/p24-panelpc.css'
import './styles/p25-celular.css'
import './styles/p25-hojas.css'
import './styles/p26-celular.css'
import './styles/p26-compu.css'
import './styles/ed-base.css'
import './styles/ed-portada.css'
import './styles/ed-reservar.css'
import './styles/ed-pagar.css'
import './styles/ed-clases.css'
import './styles/ed-panel.css'
import './styles/ed-panel-movil.css'
import './styles/ed-reportes.css'

// Con un link directo (#pay-CODIGO, #admin…) el logo de arranque se queda hasta que esa pantalla está lista
const start = () => createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>)
firstReady.then(start, start)

/* PR3-01 Instalable como app. Todo va en un solo index.html, así que el manifest no es un archivo aparte: se arma acá
 * con la dirección absoluta de la demo (un manifest en blob no tiene carpeta propia) y los íconos se dibujan en canvas
 * con el logo que ya viene en el bundle (no suma peso). En iPhone, además, la pantalla de arranque del tamaño exacto. */
function installable() {
  if (!/^https?:$/.test(location.protocol) || document.querySelector('link[rel="manifest"]')) return
  const logo = new Image()
  logo.src = logoDark
  logo.decode().then(() => {
    const night = SCREEN, lima = DEFAULT.accent
    // Logo sobre grafito con un filete lima debajo (el zócalo de la app). frac = ancho del logo sobre el lado del ícono
    const draw = (w: number, h: number, frac: number, bar = 0.21) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h
      const g = c.getContext('2d')!
      g.fillStyle = night; g.fillRect(0, 0, w, h)
      const lw = Math.round(Math.min(w, h) * frac), lh = Math.round(lw * logo.naturalHeight / logo.naturalWidth)
      const y = Math.round((h - lh) / 2 - Math.min(w, h) * 0.03)
      g.imageSmoothingQuality = 'high'
      g.drawImage(logo, Math.round((w - lw) / 2), y, lw, lh)
      const bw = Math.round(lw * bar), bh = Math.max(2, Math.round(lw * 0.029))
      g.fillStyle = lima; g.fillRect(Math.round((w - bw) / 2), y + lh + Math.round(lw * 0.08), bw, bh)
      return c.toDataURL('image/png')
    }
    const base = location.origin + location.pathname
    const manifest = {
      id: base, start_url: base, scope: base.replace(/[^/]*$/, ''),
      name: 'Nexo 46', short_name: 'NEXO 46', lang: 'es-AR', dir: 'ltr',
      description: 'Canchas de pádel, gimnasio y confitería.',
      display: 'standalone', background_color: night, theme_color: night,
      icons: [
        { src: draw(192, 192, 0.76), sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: draw(512, 512, 0.76), sizes: '512x512', type: 'image/png', purpose: 'any' },
        // Android recorta los íconos "maskable" en círculo o gota: el logo va dentro de la zona segura (80 % central)
        { src: draw(512, 512, 0.6), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    }
    const link = document.createElement('link')
    link.rel = 'manifest'
    link.href = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }))
    document.head.appendChild(link)
    // iPhone no arma la pantalla de arranque desde el manifest: le damos una del tamaño de esta pantalla
    if ('standalone' in navigator) {
      const r = devicePixelRatio || 1, w = Math.round(screen.width * r), h = Math.round(screen.height * r)
      const s = document.createElement('link')
      s.rel = 'apple-touch-startup-image'; s.href = draw(w, h, 172 / screen.width, 112 / 172) // igual a #boot de index.html
      document.head.appendChild(s)
    }
  }, () => {})
}
const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback
if (idle) idle(installable, { timeout: 1500 }); else setTimeout(installable, 300)
import './styles/dir-grafito.css'
import './styles/org-tareas.css'
import './styles/pub-grafito.css'
import './styles/botones-luz.css'
import './styles/tr-corte.css'
import './styles/lg-brillo.css'
import './styles/panel-c.css'
import './styles/fix-jugador.css' // agente A · arreglos de Pagar y Reservar (recorrido 15/12)
import './styles/fix-panel.css'
import './styles/r22-jugador.css' // 22/12 · lo nuevo y lo corregido de la parte pública
import './styles/r22-panel.css' // 22/12 · lo nuevo y lo corregido del Panel
import './styles/v5.css' // 22/12 · 5 pasadas visuales
import './styles/boton-claro.css' // 29/12 · botones claros con ícono, sin verde lleno
import './nexo/logo.css' // 29/12 · la página toma la letra, los cortes y los verdes del logo
import './nexo/nexo.css' // 29/12 · portada general, Gimnasio, Confitería y sus paneles
