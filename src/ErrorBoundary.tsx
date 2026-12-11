import { Component, type ReactNode } from 'react'

/** Si los datos guardados en el celular quedan rotos, ofrece reiniciarlos en vez de mostrar una pantalla en blanco. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  reset = () => {
    try { Object.keys(localStorage).filter((k) => k.startsWith('nexo46')).forEach((k) => localStorage.removeItem(k)) } catch { /* sin acceso */ }
    location.hash = ''
    location.reload()
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="crash" role="alert">
        <h1>Algo salió mal</h1>
        <p>Los datos de prueba guardados en este dispositivo no se pudieron leer.</p>
        <button className="btn btn-primary btn-lg" onClick={this.reset}>Reiniciar datos</button>
      </div>
    )
  }
}
