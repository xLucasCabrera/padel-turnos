import logoDark from './assets/logo-dark.webp'
import { useEffect, useRef, useState } from 'react'
import { Home as HomeIcon, CalendarPlus, Wallet, LayoutDashboard } from 'lucide-react'
import Home from './views/Home'
import Book from './views/Book'
import Pay from './views/Pay'
import Admin from './views/Admin'
import Join from './views/Join'
import { fmtCode } from './store'

export type View = 'home' | 'book' | 'pay' | 'admin' | 'join'
const NAV: { id: View; label: string; Icon: typeof HomeIcon }[] = [
  { id: 'home', label: 'Inicio', Icon: HomeIcon },
  { id: 'book', label: 'Reservar', Icon: CalendarPlus },
  { id: 'pay', label: 'Pagar', Icon: Wallet },
  { id: 'admin', label: 'Panel', Icon: LayoutDashboard },
]

// El hash guarda la vista y, en Pagar, el turno abierto: #pay-b123. Sumarse con código: #join-K7P2QM
const fromHash = (): { view: View; booking: string | null; code: string | null } => {
  const [v, ...rest] = location.hash.replace('#', '').split('-')
  const view = (NAV.some((n) => n.id === v) || v === 'join' ? v : 'home') as View
  const arg = rest.length ? rest.join('-') : null
  return { view, booking: view === 'pay' ? arg : null, code: view === 'join' ? arg : null }
}

export default function App() {
  const [view, setView] = useState<View>(() => fromHash().view)
  const [bookingId, setBookingIdState] = useState<string | null>(() => fromHash().booking)
  const [code, setCode] = useState<string | null>(() => fromHash().code)
  const setBookingId = (id: string) => {
    setBookingIdState(id)
    history.replaceState(null, '', `#pay-${id}`)
  }
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    const on = () => {
      const h = fromHash()
      setView(h.view)
      if (h.booking) setBookingIdState(h.booking)
      if (h.view === 'join') setCode(h.code)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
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

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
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
            <button key={id} aria-current={(view === 'join' ? 'pay' : view) === id ? 'page' : undefined} onClick={() => go(id)}>{label}</button>
          ))}
        </nav>
      </header>

      <main>
        {view === 'home' && <Home go={go} />}
        {view === 'book' && (
          <Book onBooked={(id, code) => { setBookingIdState(id); setToast(`¡Turno reservado! El código del grupo es ${fmtCode(code)}.`); go('pay', id) }} />
        )}
        {view === 'pay' && <Pay bookingId={bookingId} setBookingId={setBookingId} onJoin={() => go('join')} />}
        {view === 'join' && (
          <Join code={code} onCode={(c) => history.replaceState(null, '', `#join-${c}`)} openGroup={(id) => { setBookingIdState(id); go('pay', id) }} />
        )}
        {view === 'admin' && <Admin />}
      </main>

      <nav className="tabbar" aria-label="Secciones (barra inferior)">
        {NAV.map(({ id, label, Icon }) => (
          <button key={id} aria-current={(view === 'join' ? 'pay' : view) === id ? 'page' : undefined} onClick={() => go(id)}>
            <Icon size={22} strokeWidth={view === id ? 2.4 : 1.8} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast}</div>
    </div>
  )
}
