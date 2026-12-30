import logoDark from './assets/logo-dark.webp'
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import gsap from 'gsap'
import { ArrowLeft, LayoutDashboard } from 'lucide-react'
import Home from './views/Home'
import Inicio from './nexo/Inicio'
import { Cierre } from './nexo/Cierre'
import { Menu } from './nexo/Menu'
import { Pie } from './nexo/Pie'
import { actions, bookingsNow, cleanCode, findBooking, fmtCode, unpackGroup } from './store'
import { reduced } from './ui'
import './styles/fuentes.css'

/* MJ3-inicio-1 · Carga diferida del Panel: la portada (link de Instagram) no descarga el Panel (Admin, AdminOps, AdminLists,
 * Flip, la foto de cancha). Se pide al apuntar/enfocar "Panel" o al ir a #admin; la cortina espera a que esté listo, así
 * la pantalla nueva nunca sale vacía. En el archivo único (build:single) queda adentro y carga igual. */
const loadAdmin = () => import('./views/Admin')
let adminReady = false
const preloadAdmin = () => loadAdmin().then(() => { adminReady = true })
const Admin = lazy(loadAdmin)
/* R1-CELULAR-3 · Reservar, Pagar y Clases (y Join, que comparten) también van aparte, como el Panel. Se piden al tocar la
 * portada (cualquier toque: el botón "Reservar turno fijo", Clases, el menú) o en un rato libre después de cargar, y la
 * cortina espera a que estén listas (igual que adminReady), así la pantalla nueva nunca sale vacía. */
const loaders = {
  book: () => import('./views/Book'), pay: () => import('./views/Pay'), clases: () => import('./views/Classes'),
  gimnasio: () => import('./nexo/Gimnasio'), confiteria: () => import('./nexo/Confiteria'),
  panel: () => import('./nexo/PanelGeneral'), adminGym: () => import('./nexo/PanelGym'), adminBar: () => import('./nexo/PanelBar'),
}
const ready: Partial<Record<View, boolean>> = { inicio: true, home: true }
const preloadView = (v: View): Promise<unknown> => v === 'admin' ? preloadAdmin()
  : v in loaders ? loaders[v as keyof typeof loaders]().then(() => { ready[v] = true }) : Promise.resolve()
const preloadPublic = () => Promise.all((['gimnasio', 'confiteria', 'book', 'pay', 'clases'] as View[]).map(preloadView))
const preloadPanels = () => { void Promise.all((['panel', 'adminGym', 'adminBar', 'admin'] as View[]).map(preloadView)).catch(() => {}) }
const Book = lazy(loaders.book), Pay = lazy(loaders.pay), Classes = lazy(loaders.clases)
const Gimnasio = lazy(loaders.gimnasio), Confiteria = lazy(loaders.confiteria)
const PanelGeneral = lazy(loaders.panel), PanelGym = lazy(loaders.adminGym), PanelBar = lazy(loaders.adminBar)
const isReady = (v: View) => v === 'admin' ? adminReady : !!ready[v]
/** La pantalla del link (#pay-CODIGO, #book, #admin…) se pide ya, en paralelo con el resto; main.tsx la espera para arrancar. */
export const firstReady: Promise<unknown> = (() => {
  const first = location.hash.replace('#', '').split('-')[0]
  const v = first === 'join' ? 'pay' : first
  return v in loaders || v === 'admin' ? preloadView(v as View) : Promise.resolve()
})()

/* NEXO-1 · La web es el núcleo de tres sistemas: "inicio" es la portada general, "home" la de Canchas (dirección #canchas),
 * y cada sistema tiene su panel. "panel" es el resumen con los tres. */
export type View = 'inicio' | 'home' | 'book' | 'clases' | 'pay' | 'gimnasio' | 'confiteria' | 'panel' | 'admin' | 'adminGym' | 'adminBar'
type Item = { id: View; label: string }
// La misma barra en toda la web, en el orden del menú y del pie: pádel, gimnasio, confitería, panel
const WEB: Item[] = [{ id: 'inicio', label: 'Inicio' }, { id: 'home', label: 'Canchas' }, { id: 'book', label: 'Reservar' }, { id: 'clases', label: 'Clases' }, { id: 'pay', label: 'Pagar' }, { id: 'gimnasio', label: 'Gimnasio' }, { id: 'confiteria', label: 'Confitería' }, { id: 'panel', label: 'Panel' }]
const PANELS: Item[] = [{ id: 'panel', label: 'Hoy' }, { id: 'admin', label: 'Canchas' }, { id: 'adminGym', label: 'Gimnasio' }, { id: 'adminBar', label: 'Confitería' }, { id: 'inicio', label: 'Ver la web' }]
const isPanel = (v: View) => PANELS.some((n) => n.id === v) && v !== 'inicio'
const navOf = (v: View) => isPanel(v) ? PANELS : WEB
const VIEWS: View[] = [...new Set([...WEB, ...PANELS].map((n) => n.id))]
/** De dónde cuelga cada pantalla: ahí lleva "Volver" cuando se entró directo por un link. */
const UP: Partial<Record<View, View>> = { book: 'home', clases: 'home', pay: 'home', admin: 'panel', adminGym: 'panel', adminBar: 'panel' }
const TITLES: Record<View, string> = { inicio: 'Inicio', home: 'Canchas', book: 'Reservar', clases: 'Clases', pay: 'Pagar', gimnasio: 'Gimnasio', confiteria: 'Confitería', panel: 'Panel', admin: 'Panel de Canchas', adminGym: 'Panel del Gimnasio', adminBar: 'Panel de Confitería' }
const hashOf = (v: View) => (v === 'home' ? 'canchas' : v)
/* PR12-02 · Cada paso del historial que abre la app misma (un botón, el logo, el menú, un grupo en Pagar) queda marcado.
 * "Volver" de la cabecera hace atrás del historial solo si el paso es de la app; si la pantalla se abrió directo (el link
 * del grupo #pay-CODIGO por WhatsApp, #admin, un favorito), va a Inicio: nunca saca a nadie de la web. */
const APP_STEP = 'n46'
const isAppStep = () => !!(history.state as Record<string, unknown> | null)?.[APP_STEP]

// El hash guarda la vista y, en Pagar, el grupo abierto: #pay-K7P2QM (código) o #pay-b123 (id).
// Los links viejos #join-CODIGO también abren Pagar.
const fromHash = (): { view: View; booking: string | null } => {
  const [raw, ...rest] = location.hash.replace('#', '').split('-')
  const v = raw === 'join' ? 'pay' : raw === 'canchas' ? 'home' : raw
  const view = VIEWS.find((x) => x === v) ?? 'inicio'
  if (view !== 'pay' || !rest.length) return { view, booking: null }
  // El link puede traer el grupo adentro (#pay-CODIGO~datos): si este celular no lo tiene, lo suma
  const [ref, packed] = rest.join('-').split('~')
  if (packed) {
    const b = unpackGroup(cleanCode(ref), packed)
    if (b) actions.importBooking(b)
  }
  return { view, booking: ref }
}

// Transición entre pantallas (ver src/styles/tr-corte.css): la nueva se descubre con un corte en diagonal, para un lado al
// entrar y para el otro al volver. Sin View Transitions, o si se pidió menos movimiento: cambio directo.
type Lado = 'entra' | 'vuelve'
/** Qué tan adentro está cada pantalla: con eso se sabe si el atrás o el adelante del teléfono entra o vuelve. */
const HONDO = (v: View) => v === 'inicio' ? 0 : UP[v] ? 2 : 1
type VT = { finished: Promise<void> }
const startVT = (document as Document & { startViewTransition?: (cb: () => void | Promise<void>) => VT }).startViewTransition?.bind(document)
let vtSeq = 0
let enterTimer = 0
let fixScroll: (() => void) | null = null // vuelve a poner el scroll guardado si el alto no alcanzaba
/** La entrada de cada pantalla la hace la hoja de la transición: corta la de useReveal (el fundido que lavaba la pantalla). */
const settleReveal = () => {
  const els = document.querySelectorAll('main [data-anim], main .view-head > *, main .admin-bar > *, main .acc-body')
  if (els.length) gsap.getTweensOf(els).forEach((t) => t.progress(1).kill())
}
const swapView = (apply: () => void, lado: Lado, corta: boolean) => {
  const root = document.documentElement
  const enter = () => {
    flushSync(apply)
    settleReveal()
    root.classList.remove('vt-in'); void root.offsetWidth; root.classList.add('vt-in')
    clearTimeout(enterTimer)
    enterTimer = window.setTimeout(() => root.classList.remove('vt-in'), 480)
  }
  if (!startVT || document.hidden) { enter(); return }
  const n = ++vtSeq
  // PR5-05 · La foto de la pantalla vieja se toma con la cortina invisible (si un toque rápido corta otra cortina a medias,
  // vt-cut quedaba puesto y la franja salía quieta en la foto)
  root.classList.remove('vt-cut')
  root.classList.toggle('vt-atras', lado === 'vuelve'); root.classList.toggle('vt-corta', corta)
  root.classList.add('vt-run')
  // La pantalla nueva se fotografía cuando ya volvió a su scroll (la portada termina de armar su alto un instante después)
  const t = startVT(() => { root.classList.add('vt-cut'); enter(); return new Promise<void>((r) => setTimeout(() => { fixScroll?.(); r() })) })
  t.finished.finally(() => { if (n === vtSeq) root.classList.remove('vt-run', 'vt-cut', 'vt-atras', 'vt-corta') })
}

/* PR6-01 · Inicio queda armado. Volver a Inicio trababa ~100 ms (300 ms con la CPU 4× más lenta): la portada se armaba de
 * cero (cartel de paletas, historia con pin, cancha) dentro del toque, antes de que pudiera salir la cortina. Ahora la
 * portada se arma una vez y, al irte a otra pestaña, queda oculta (display: none) con todo puesto; al volver solo se
 * muestra. */
/* PR11-01 · La cancha 3D se pausa en el mismo toque que sale de Inicio (antes de que arranque la cortina) y vuelve al
 * mostrarse otra vez la portada. Va por evento para no traer el código de la cancha (se carga aparte). */
const holdCourt = (on: boolean) => window.dispatchEvent(new CustomEvent('court-hold', { detail: on }))

/** Brillo del logo: se vuelve a disparar en cada toque (quitar la clase, forzar el estilo y volver a ponerla) */
const shine = (el: HTMLElement) => { el.classList.remove('lg-go'); void el.offsetWidth; el.classList.add('lg-go') }
const SPARKS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 + 0.3, r = 36 + (i % 3) * 11
  return { ['--x' as string]: `${Math.round(Math.cos(a) * r * 1.4)}px`, ['--y' as string]: `${Math.round(Math.sin(a) * r * 0.8)}px` } as React.CSSProperties
})

export default function App() {
  const [view, setView] = useState<View>(() => fromHash().view)
  const [bookingId, setBookingIdState] = useState<string | null>(() => fromHash().booking)
  const setBookingId = (ref: string | null) => {
    setBookingIdState(ref)
    history.pushState({ [APP_STEP]: 1 }, '', ref ? `#pay-${ref}` : '#pay') // PR12-02
    window.scrollTo({ top: 0 })
  }
  const [toast, setToast] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  // PR2 · Cada pestaña recuerda su scroll (como en una app). La primera vez, arriba.
  const viewRef = useRef(view) // la pantalla pedida (se adelanta al render, por si llegan popstate y hashchange juntos)
  const ladoRef = useRef<Lado | null>(null) // para qué lado va el corte, si el cambio lo pidió un botón de la app
  const scrollOf = useRef<Partial<Record<View, number>>>({})
  const firstView = useRef(true)
  // PR6-01 · La portada se arma la primera vez que se la ve y después queda montada
  const homeKept = useRef(false)
  if (view === 'home') homeKept.current = true
  const homeBack = useRef(false) // ya se la vio y se volvió: la entrada del texto es la corta (.hero-again)
  useLayoutEffect(() => {
    if (view !== 'home' && homeKept.current) homeBack.current = true
    if (view === 'home') holdCourt(false) // PR11-01
    if (firstView.current) { firstView.current = false; return }
    const y = scrollOf.current[view] ?? 0
    window.scrollTo(0, y)
    // La portada arma su historia con pin después del primer render: si el alto todavía no alcanzaba, se reintenta
    fixScroll = y ? () => { if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y) } : null
    if (y) requestAnimationFrame(() => fixScroll?.())
  }, [view])

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
    // R1-CELULAR-3 · al primer toque (antes del clic) o en un rato libre, se bajan las pantallas públicas
    const warm = () => { void preloadPublic().catch(() => {}) }
    window.addEventListener('pointerdown', warm, { once: true, capture: true })
    window.addEventListener('keydown', warm, { once: true, capture: true })
    const hasIdle = typeof window.requestIdleCallback === 'function' // Safari viejo no lo tiene
    const idleId = hasIdle ? window.requestIdleCallback(warm, { timeout: 4000 }) : window.setTimeout(warm, 2500)
    // Un toque dispara dos avisos (popstate y hashchange) y la pantalla cambia recién cuando su código está bajado y se sacó la
    // foto de la que se va. Mientras tanto el segundo aviso no hace nada: antes cambiaba en el acto, a una pantalla vacía.
    const want = { current: fromHash() }
    let busy = false
    let slow = 0
    const on = (ev: Event) => {
      const h = want.current = fromHash()
      const from = viewRef.current
      const apply = () => {
        const last = want.current.view === h.view ? want.current : h
        if (last === want.current) { busy = false; clearTimeout(slow); setOpening(false) }
        setView(last.view); setBookingIdState(last.booking)
      }
      if (h.view === from) { if (!busy) apply(); return }
      busy = true
      const lado = ladoRef.current ?? (HONDO(h.view) > HONDO(from) ? 'entra' : 'vuelve'); ladoRef.current = null
      // El gesto de atrás de algunos teléfonos ya trae su propia animación: ahí no va otra encima
      const quieto = reduced() || !!(ev as Event & { hasUAVisualTransition?: boolean }).hasUAVisualTransition
      if (from === 'home') holdCourt(true) // PR11-01 · atrás/adelante del navegador
      scrollOf.current[from] = window.scrollY
      viewRef.current = h.view
      const run = () => { if (quieto) apply(); else swapView(apply, lado, isPanel(from) && isPanel(h.view)) }
      clearTimeout(slow); setOpening(false)
      // MJ3-inicio-1 · Al Panel se entra con su código ya cargado (si en el medio se pidió otra pantalla, no se pisa)
      if (!isReady(h.view)) {
        const v = h.view, mine = () => { if (viewRef.current === v) run() }
        slow = window.setTimeout(() => setOpening(true), 300) // señal lenta: se avisa que está abriendo
        preloadView(v).then(mine, mine)
        return
      }
      run()
    }
    window.addEventListener('hashchange', on)
    window.addEventListener('popstate', on)
    return () => {
      window.removeEventListener('hashchange', on); window.removeEventListener('popstate', on)
      window.removeEventListener('pointerdown', warm, { capture: true }); window.removeEventListener('keydown', warm, { capture: true })
      if (hasIdle) window.cancelIdleCallback(idleId); else clearTimeout(idleId)
    }
  }, [])

  // R1-CELULAR-4 · El barrido de luz del Panel (panel-c.css) se pausa en las tarjetas que están fuera de pantalla
  useEffect(() => {
    if (view !== 'admin' || typeof IntersectionObserver !== 'function') return
    const io = new IntersectionObserver((es) => { for (const e of es) e.target.classList.toggle('pc-fuera', !e.isIntersecting) })
    const seen = new WeakSet<Element>()
    const scan = () => document.querySelectorAll('.view.admin .pc-act.pc-foto, .view.admin .pc-aj').forEach((el) => {
      if (!seen.has(el)) { seen.add(el); io.observe(el) }
    })
    scan()
    const main = document.querySelector('main')
    const mo = new MutationObserver(scan) // el Panel llega diferido y cambia de pantalla adentro
    if (main) mo.observe(main, { childList: true, subtree: true })
    return () => { mo.disconnect(); io.disconnect() }
  }, [view])

  const go = (v: View, booking?: string) => {
    const h = booking ? `${v}-${booking}` : hashOf(v)
    const same = v === viewRef.current
    if (booking) scrollOf.current[v] = 0 // un grupo recién abierto arranca arriba
    if (!same && viewRef.current === 'home' && location.hash.replace('#', '') !== h) holdCourt(true) // PR11-01 · en el mismo toque, antes de la cortina
    if (location.hash.replace('#', '') !== h) {
      if (!same) ladoRef.current = v === 'inicio' || UP[viewRef.current] === v ? 'vuelve' : 'entra'
      location.hash = h
      history.replaceState({ [APP_STEP]: 1 }, '') // PR12-02 · el paso nuevo es de la app (el cambio de hash es inmediato)
    }
    // Tocar la pestaña en la que ya estás sube arriba
    if (same) window.scrollTo({ top: 0, behavior: reduced() || booking ? 'auto' : 'smooth' })
  }

  // PR12-02 · "Volver" de la cabecera (celular, pantallas internas)
  const back = () => { if (isAppStep()) { ladoRef.current = 'vuelve'; history.back() } else go(UP[view] ?? 'inicio') }

  // PR2 · La raya de la pestaña activa se desliza (menú de arriba)
  const topInd = useRef<HTMLSpanElement>(null)
  const placeInd = () => {
    for (const ind of [topInd.current]) {
      const btn = ind?.parentElement?.querySelector<HTMLElement>('button[aria-current="page"]')
      if (!ind || !btn || !btn.offsetWidth) continue
      ind.style.setProperty('--ind-x', `${btn.offsetLeft}px`)
      ind.style.setProperty('--ind-y', `${btn.offsetTop + btn.offsetHeight}px`)
      ind.style.setProperty('--ind-w', `${btn.offsetWidth}px`)
      if (!ind.dataset.on) requestAnimationFrame(() => { ind.dataset.on = '1' }) // la primera vez se ubica sin deslizarse
    }
  }
  useLayoutEffect(placeInd, [view])
  useEffect(() => {
    window.addEventListener('resize', placeInd)
    document.fonts?.ready.then(placeInd)
    return () => window.removeEventListener('resize', placeInd)
  }, [])

  // Al cambiar de vista, el foco va al título (lectores de pantalla y teclado)
  // (se compara con la vista anterior: en StrictMode el efecto corre dos veces al montar y el primer Tab
  // de la portada saltaba la barra de arriba)
  const prevView = useRef(view)
  useEffect(() => {
    if (prevView.current === view) return
    prevView.current = view
    // la portada oculta también tiene su h1: el que va es el de la pantalla visible
    const h1 = Array.from(document.querySelectorAll<HTMLElement>('main h1')).find((e) => e.offsetParent !== null || e.getClientRects().length > 0)
    if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }) }
  }, [view])

  // La pestaña dice en qué pantalla estás (historial, lector de pantalla)
  useEffect(() => {
    const group = view === 'pay' ? findBooking(bookingsNow(), bookingId)?.group : ''
    const name = group || TITLES[view]
    document.title = view === 'inicio' ? 'Nexo 46 · Pádel, gimnasio y confitería' : `${name} · Nexo 46`
  }, [view, bookingId])

  // Barra superior: transparente sobre la portada, con fondo al bajar
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > (view === 'inicio' ? 30 : window.innerHeight * 0.5))
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [view])

  // Las confirmaciones en rojo ("¿No va…? Sí") aparecen justo debajo del dedo: un segundo toque pegado al primero no cuenta
  useEffect(() => {
    let last = 0
    let lastBtn: Element | null = null
    let lastBtnAt = 0
    const on = (e: MouseEvent) => {
      const now = e.timeStamp
      const quick = now - last < 300
      last = now
      if (quick && (e.target as HTMLElement | null)?.closest?.('.btn-due')) { e.preventDefault(); e.stopPropagation(); return }
      // MJ2-celular-2 · Doble toque en un botón principal (Reservar, Pagar, Continuar, Anotarme): cuenta uno solo
      const btn = (e.target as HTMLElement | null)?.closest?.('.btn-primary, .btn-lg, .btn-ball') ?? null
      // NEXO-2 · También si el botón tocado ya no está: el segundo toque caía en el de WhatsApp de la confirmación
      if (btn && now - lastBtnAt < 450 && (btn === lastBtn || (lastBtn && !lastBtn.isConnected))) { e.preventDefault(); e.stopPropagation(); return }
      lastBtn = btn; lastBtnAt = now
    }
    document.addEventListener('click', on, true)
    return () => document.removeEventListener('click', on, true)
  }, [])

  // PR17-01 · En iPhone (y en el navegador de Instagram) :active no se enciende con el dedo si nadie escucha touchstart:
  // sin esto, ningún botón, día ni horario respondía al apoyar el dedo. Un oyente vacío y pasivo alcanza.
  useEffect(() => {
    const noop = () => {}
    document.addEventListener('touchstart', noop, { passive: true })
    return () => document.removeEventListener('touchstart', noop)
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
        {view !== 'inicio' && (
          <button className="p12-back" onClick={back} aria-label="Volver">
            <ArrowLeft size={20} aria-hidden /><span>Volver</span>
          </button>
        )}
        <button className="brand" onClick={(e) => { shine(e.currentTarget); go('inicio') }} aria-label="Nexo 46, ir al inicio">
          <img className="brand-logo" src={logoDark} alt="" width={100} height={44} />
          {/* Pedido de Lucas: el logo brilla al tocarlo (carga, estalla y suelta onda, rayos y chispas; ver lg-brillo.css) */}
          <span className="lg-fx" aria-hidden>
            <span className="lg-sh" style={{ ['--logo' as string]: `url(${logoDark})` }} />
            <i className="lg-onda" /><i className="lg-rayos" />
            {SPARKS.map((v, i) => <i key={i} className="lg-ch" style={v} />)}
          </span>
        </button>
        {/* Celular: en la portada los accesos ya están en la página y arriba queda solo el Panel; adentro de cada lugar, el menú */}
        {view === 'inicio'
          ? <button type="button" className="mob-entrar" onClick={() => go('panel')} onPointerDown={preloadPanels}><LayoutDashboard size={18} aria-hidden />Panel</button>
          : <Menu view={view} go={go} panel={isPanel(view)} onPanel={preloadPanels} />}
        <nav className="topnav" aria-label="Secciones">
          {navOf(view).map(({ id, label }) => (
            <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}
              onPointerEnter={isPanel(id) ? preloadPanels : undefined} onFocus={isPanel(id) ? preloadPanels : undefined}>{label}</button>
          ))}
          <span ref={topInd} className="nav-ind top-ind" aria-hidden />
        </nav>
      </header>

      <main>
        {view === 'inicio' && <Inicio go={go} />}
        {homeKept.current && (
          <div className={`keep-home${homeBack.current ? ' hero-again' : ''}`} hidden={view !== 'home'}>
            <Home go={go} />
          </div>
        )}
        <Suspense fallback={<div className="view" aria-busy="true" />}>
          {view === 'book' && (
            <Book onBooked={(id, code) => { setBookingIdState(code); setToast(`¡Turno reservado! El código del grupo es ${fmtCode(code)}.`); go('pay', code) }} />
          )}
          {view === 'pay' && <Pay bookingRef={bookingId} setBookingRef={setBookingId} />}
          {view === 'clases' && <Classes />}
          {view === 'gimnasio' && <Gimnasio />}
          {view === 'confiteria' && <Confiteria />}
          {view === 'panel' && <PanelGeneral go={go} />}
          {view === 'adminGym' && <PanelGym />}
          {view === 'adminBar' && <PanelBar />}
        </Suspense>
        {view === 'admin' && <Suspense fallback={<div className="view admin" aria-busy="true" />}><Admin /></Suspense>}
        {view === 'clases' && <div className="nx"><Cierre en="canchas" /></div>}
        {!isPanel(view) && view !== 'book' && <Pie go={go} />}
      </main>

      <div className="tr-cortina" aria-hidden><i /></div>

      <div className={`r22-open ${opening ? 'on' : ''}`} role="status">{opening ? 'Abriendo…' : ''}</div>

      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast ?? lastToast.current}</div>
    </div>
  )
}
