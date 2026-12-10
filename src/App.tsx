import { useEffect, useState } from 'react'
import { Home as HomeIcon, CalendarPlus, Wallet, LayoutDashboard } from 'lucide-react'
import Home from './views/Home'
import Book from './views/Book'
import Pay from './views/Pay'
import Admin from './views/Admin'

export type View = 'home' | 'book' | 'pay' | 'admin'
const NAV: { id: View; label: string; Icon: typeof HomeIcon }[] = [
  { id: 'home', label: 'Inicio', Icon: HomeIcon },
  { id: 'book', label: 'Reservar', Icon: CalendarPlus },
  { id: 'pay', label: 'Pagar', Icon: Wallet },
  { id: 'admin', label: 'Panel', Icon: LayoutDashboard },
]

const fromHash = (): View => {
  const h = location.hash.replace('#', '') as View
  return NAV.some((n) => n.id === h) ? h : 'home'
}

export default function App() {
  const [view, setView] = useState<View>(fromHash)
  const [bookingId, setBookingId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    const on = () => setView(fromHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  const go = (v: View) => {
    if (v !== view) location.hash = v
    window.scrollTo({ top: 0 })
  }

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <div className={`app v-${view}`}>
      <header className="topbar">
        <button className="brand" onClick={() => go('home')} aria-label="Vivi Pádel, inicio">
          <span className="brand-ball" aria-hidden /> Vivi <b>Pádel</b>
        </button>
        <nav className="topnav" aria-label="Secciones">
          {NAV.map(({ id, label }) => (
            <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}>{label}</button>
          ))}
        </nav>
      </header>

      <main>
        {view === 'home' && <Home go={go} />}
        {view === 'book' && (
          <Book onBooked={(id) => { setBookingId(id); setToast('¡Turno reservado! Ahora cada uno paga su parte.'); go('pay') }} />
        )}
        {view === 'pay' && <Pay bookingId={bookingId} setBookingId={setBookingId} />}
        {view === 'admin' && <Admin />}
      </main>

      <nav className="tabbar" aria-label="Secciones">
        {NAV.map(({ id, label, Icon }) => (
          <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}>
            <Icon size={22} strokeWidth={view === id ? 2.4 : 1.8} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast}</div>
    </div>
  )
}
