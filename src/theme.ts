import { useSyncExternalStore } from 'react'

/* ───────── Paleta del club ─────────
 * Un solo lugar para los colores. El CSS los toma como variables (--brand, --accent, …)
 * y la escena 3D, el confeti y los indicadores los leen con usePalette().
 * Cuando el club pase su paleta oficial: cambiá DEFAULT (o agregala a PRESETS).
 */
export type Palette = {
  name: string
  brand: string // color principal: piso de la cancha, botones, cabeceras
  accent: string // acento: pelota, botón principal, marcador
  night: string // fondo oscuro de la portada
  players: [string, string, string, string] // un color por jugador
}

export const PRESETS: Palette[] = [
  { name: 'Nexo 46', brand: '#2f7d12', accent: '#8bd61f', night: '#070a06', players: ['#8bd61f', '#8bd61f', '#8bd61f', '#8bd61f'] }, // sobrio: un solo verde para "pagó"
  { name: 'Noche azul', brand: '#1d3e9e', accent: '#e6f23c', night: '#070d24', players: ['#e6f23c', '#38e0c8', '#ff7a59', '#b18cff'] },
  { name: 'Verde club', brand: '#0f7a5a', accent: '#ffd447', night: '#04140f', players: ['#ffd447', '#5fd3ff', '#ff8a65', '#c3a6ff'] },
  { name: 'Violeta', brand: '#5b2bd6', accent: '#3cf2c4', night: '#0c0720', players: ['#3cf2c4', '#ffd447', '#ff6fa8', '#7fb2ff'] },
  { name: 'Rojo', brand: '#b8222c', accent: '#ffe14d', night: '#16060a', players: ['#ffe14d', '#4fd6ff', '#7dffa8', '#ffa64d'] },
  { name: 'Grafito', brand: '#2b3440', accent: '#ff6a2b', night: '#0a0c10', players: ['#ff6a2b', '#4fd6ff', '#d7f23c', '#c3a6ff'] },
]
/** Fondo de la app: la barra del teléfono, el arranque y el ícono usan el mismo grafito que las pantallas. */
export const SCREEN = '#1d2023'
export const DEFAULT = PRESETS[0] // paleta del logo de Nexo 46

const KEY = 'nexo46-palette-v2'
let current: Palette = load()
const subs = new Set<() => void>()

function load(): Palette {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...DEFAULT, ...JSON.parse(raw) }
  } catch {}
  return DEFAULT
}

export function applyPalette(p: Palette) {
  current = p
  const r = document.documentElement.style
  r.setProperty('--brand', p.brand)
  r.setProperty('--accent', p.accent)
  r.setProperty('--night', p.night)
  p.players.forEach((c, i) => r.setProperty(`--p${i + 1}`, c))
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', SCREEN)
  try { localStorage.setItem(KEY, JSON.stringify(p)) } catch {}
  subs.forEach((f) => f())
}

export const getPalette = () => current
export function usePalette() {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => current)
}

// Aplicar la paleta guardada apenas carga la página
applyPalette(current)
