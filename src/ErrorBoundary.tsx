import { Component, type ReactNode } from 'react'

/** No se pudo bajar una pantalla (se cortó la señal, o se publicó una versión nueva con la app abierta). */
const isLoadError = (e: unknown) => /dynamically imported module|importing a module script|module script failed|loading (css )?chunk|preload css|failed to fetch|load failed/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`)
const FRESH = 'nexo46-recarga' // sessionStorage: evita recargar sola más de una vez por minuto

/** Pide la página de nuevo. `ok`: hay señal. `old`: lo publicado ya no es la versión que está abierta. */
async function probe(): Promise<{ ok: boolean; old: boolean }> {
  try {
    const r = await fetch(location.pathname, { cache: 'no-store' })
    if (!r.ok) return { ok: false, old: false }
    const html = await r.text()
    const mine = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src')
    return { ok: true, old: !!mine && !html.includes(mine) }
  } catch { return { ok: false, old: false } }
}

type S = { failed: 'load' | 'data' | null; busy: boolean; still: boolean }

/** Pantalla de falla: si fue la señal, se reintenta sin tocar nada; los datos solo se ofrecen reiniciar si el error es otro. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, S> {
  state: S = { failed: null, busy: false, still: false }
  static getDerivedStateFromError(e: unknown): Partial<S> { return { failed: isLoadError(e) ? 'load' : 'data' } }
  componentDidCatch(e: unknown) {
    if (!isLoadError(e)) return
    void probe().then(({ ok, old }) => {
      try {
        if (!ok || !old || Date.now() - Number(sessionStorage.getItem(FRESH) ?? 0) < 60_000) return
        sessionStorage.setItem(FRESH, String(Date.now()))
      } catch { return }
      location.reload() // versión nueva publicada: se actualiza sola, con el mismo link
    })
  }
  retry = async () => {
    this.setState({ busy: true, still: false })
    if ((await probe()).ok) location.reload()
    else this.setState({ busy: false, still: true })
  }
  reset = () => {
    try { Object.keys(localStorage).filter((k) => k.startsWith('nexo46')).forEach((k) => localStorage.removeItem(k)) } catch { /* sin acceso */ }
    location.hash = ''
    location.reload()
  }
  render() {
    const { failed, busy, still } = this.state
    if (!failed) return this.props.children
    return failed === 'load' ? (
      <div className="crash" role="alert">
        <h1>Se cortó la señal</h1>
        <p>{still ? 'Todavía no hay conexión. Probá de nuevo en un momento.' : 'No se pudo abrir esta pantalla. Tus datos están guardados.'}</p>
        <button className="btn btn-primary btn-lg" onClick={this.retry} disabled={busy}>{busy ? 'Probando…' : 'Reintentar'}</button>
      </div>
    ) : (
      <div className="crash" role="alert">
        <h1>Algo salió mal</h1>
        <p>Volvé a cargar la página. Tus datos siguen guardados.</p>
        <button className="btn btn-primary btn-lg" onClick={() => location.reload()}>Volver a cargar</button>
        <button className="btn btn-link" onClick={this.reset}>Si sigue igual, reiniciar los datos de prueba</button>
      </div>
    )
  }
}
