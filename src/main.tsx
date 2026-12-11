import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './theme'
import App from './App'
import ErrorBoundary from './ErrorBoundary'
import './styles.css'
import './styles/pasada-visual.css'
import './styles/pasada-movimiento.css'
import './styles/pasada-celular.css'
import './styles/cinco-reservar.css'
import './styles/cinco-panel.css'

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>)
