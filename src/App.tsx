import logoDark from './assets/logo-dark.webp'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Home as HomeIcon, CalendarPlus, Wallet, LayoutDashboard, GraduationCap } from 'lucide-react'
import Home from './views/Home'
import Book from './views/Book'
import Pay from './views/Pay'
import Admin from './views/Admin'
import Classes from './views/Classes'
import { actions, cleanCode, fmtCode, unpackGroup } from './store'

export type View = 'home' | 'book' | 'clases' | 'pay' | 'admin'
const NAV: { id: View; label: string; Icon: typeof HomeIcon }[] = [
  { id: 'home', label: 'Inicio', Icon: HomeIcon },
  { id: 'book', label: 'Reservar', Icon: CalendarPlus },
  { id: 'clases', label: 'Clases', Icon: GraduationCap },
  { id: 'pay', label: 'Pagar', Icon: Wallet },
  { id: 'admin', label: 'Panel', Icon: LayoutDashboard },
]

// El hash guarda la vista y, en Pagar, el grupo abierto: #pay-K7P2QM (código) o #pay-b123 (id).
// Los links viejos #join-CODIGO también abren Pagar.
const fromHash = (): { view: View; booking: string | null } => {
  const [raw, ...rest] = location.hash.replace('#', '').split('-')
  const v = raw === 'join' ? 'pay' : raw
  const view = (NAV.some((n) => n.id === v) ? v : 'home') as View
  if (view !== 'pay' || !rest.length) return { view, booking: null }
  // El link puede traer el grupo adentro (#pay-CODIGO~datos): si este celular no lo tiene, lo suma
  const [ref, packed] = rest.join('-').split('~')
  if (packed) {
    const b = unpackGroup(cleanCode(ref), packed)
    if (b) actions.importBooking(b)
  }
  return { view, booking: ref }
}

export default function App() {
  const [view, setView] = useState<View>(() => fromHash().view)
  const [bookingId, setBookingIdState] = useState<string | null>(() => fromHash().booking)
  const setBookingId = (ref: string | null) => {
    setBookingIdState(ref)
    history.pushState(null, '', ref ? `#pay-${ref}` : '#pay')
    window.scrollTo({ top: 0 })
  }
  const [toast, setToast] = useState<string | null>(null)
  // Cada pantalla arranca arriba (si no, la portada se abría a mitad de página)
  const firstView = useRef(true)
  useLayoutEffect(() => { if (firstView.current) { firstView.current = false; return } window.scrollTo(0, 0) }, [view])

  useEffect(() => {
    const on = () => {
      const h = fromHash()
      setView(h.view)
      setBookingIdState(h.booking)
    }
    window.addEventListener('hashchange', on)
    window.addEventListener('popstate', on)
    return () => { window.removeEventListener('hashchange', on); window.removeEventListener('popstate', on) }
  }, [])

  const go = (v: View, booking?: string) => {
    const h = booking ? `${v}-${booking}` : v
    if (location.hash.replace('#', '') !== h) location.hash = h
    window.scrollTo({ top: 0 })
  }

  // Al cambiar de vista, el foco va al título (lectores de pantalla y teclado)
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return }
    const h1 = document.querySelector<HTMLElement>('main h1')
    if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }) }
  }, [view])

  // Barra superior: transparente sobre la portada, con fondo al bajar
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > window.innerHeight * 0.5)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [view])

  // Las confirmaciones en rojo ("¿No va…? Sí") aparecen justo debajo del dedo: un segundo toque pegado al primero no cuenta
  useEffect(() => {
    let last = 0
    const on = (e: MouseEvent) => {
      const now = e.timeStamp
      const quick = now - last < 500
      last = now
      if (quick && (e.target as HTMLElement | null)?.closest?.('.btn-due')) { e.preventDefault(); e.stopPropagation() }
    }
    document.addEventListener('click', on, true)
    return () => document.removeEventListener('click', on, true)
  }, [])

  // Teclado en pantalla: en iPhone la página no se achica, así que las hojas se ajustan al alto que queda a la vista
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    const fit = () => {
      const kb = vv.scale < 1.02 && window.innerHeight - vv.height > 120
      root.classList.toggle('kb-open', kb)
      if (kb) { root.style.setProperty('--vvh', `${Math.round(vv.height)}px`); root.style.setProperty('--vvt', `${Math.round(vv.offsetTop)}px`) }
      else { root.style.removeProperty('--vvh'); root.style.removeProperty('--vvt') }
    }
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); root.classList.remove('kb-open') }
  }, [])

  // El aviso se va con su texto puesto (no vacío)
  const lastToast = useRef<string | null>(null)
  if (toast) lastToast.current = toast
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <div className={`app v-${view}`}>
      <header className={`topbar ${scrolled ? 'scrolled' : ''}`}>
        <button className="brand" onClick={() => go('home')} aria-label="Nexo 46, inicio">
          <img className="brand-logo" src={logoDark} alt="" width={100} height={44} />
        </button>
        <nav className="topnav" aria-label="Secciones (barra superior)">
          {NAV.map(({ id, label }) => (
            <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}>{label}</button>
          ))}
        </nav>
      </header>

      <main>
        {view === 'home' && <Home go={go} />}
        {view === 'book' && (
          <Book onBooked={(id, code) => { setBookingIdState(code); setToast(`¡Turno reservado! El código del grupo es ${fmtCode(code)}.`); go('pay', code) }} />
        )}
        {view === 'pay' && <Pay bookingRef={bookingId} setBookingRef={setBookingId} />}
        {view === 'clases' && <Classes />}
        {view === 'admin' && <Admin />}
      </main>

      <nav className="tabbar" aria-label="Secciones (barra inferior)">
        {NAV.map(({ id, label, Icon }) => (
          <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}>
            <Icon size={22} strokeWidth={view === id ? 2.4 : 1.8} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast ?? lastToast.current}</div>
    </div>
  )
}
