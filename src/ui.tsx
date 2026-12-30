import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { X } from 'lucide-react'
import { createPortal, flushSync } from 'react-dom'
import { normPhone } from './store'

export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Solo transform y opacity (nunca visibility: un título oculto no puede recibir el foco)
const CLEAR = 'transform,opacity'

/**
 * Entrada de pantalla: corta y pareja en todas las vistas.
 * - La banda negra de cabecera (.view-head / .admin-bar) queda quieta, como un zócalo de TV: solo entra su texto.
 * - El resto de los bloques [data-anim] sube 14 px con un escalonado que nunca pasa de 0,2 s en total.
 * - Si solo cambia el último dato (el mes en Pagar), no se repite la entrada: el contenido se corre
 *   hacia el lado del cambio y la cabecera y el selector no se tocan (sin parpadeo).
 */
export function useReveal<T extends HTMLElement>(deps: unknown[] = []) {
  const ref = useRef<T>(null)
  const prev = useRef<unknown[] | null>(null)
  useLayoutEffect(() => {
    const before = prev.current
    prev.current = deps
    if (!ref.current || reduced()) return
    const ctx = gsap.context(() => {
      const all = gsap.utils.toArray<HTMLElement>('[data-anim]')
      const bands = all.filter((el) => el.matches('.view-head, .admin-bar'))
      const rest = all.filter((el) => !bands.includes(el))
      const a = before?.[before.length - 1], b = deps[deps.length - 1]
      const sameView = !!before && before.length === deps.length && before.slice(0, -1).every((x, i) => x === deps[i])
      if (sameView && a !== b && (typeof a === 'string' || typeof a === 'number')) {
        const dir = (b as string | number) > a ? 1 : -1
        const moving = rest.filter((el) => !el.matches('.week-nav'))
        gsap.fromTo(moving, { x: 14 * dir, opacity: 0.25 }, { x: 0, opacity: 1, duration: 0.24, ease: 'power3.out', clearProps: CLEAR })
        return
      }
      const text = bands.flatMap((el) => Array.from(el.children))
      if (text.length) gsap.from(text, { x: -10, opacity: 0, duration: 0.28, ease: 'power3.out', stagger: { amount: 0.08 }, clearProps: CLEAR })
      if (rest.length) gsap.from(rest, { y: 14, opacity: 0, duration: 0.34, ease: 'power3.out', delay: 0.04, stagger: { amount: Math.min(0.2, 0.04 * (rest.length - 1)) }, clearProps: CLEAR })
    }, ref)
    return () => ctx.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return ref
}

/**
 * Número que cuenta hasta su valor.
 * La cuenta larga desde 0 pasa una sola vez por visita; al volver a la pantalla el número ya está.
 * Cuando el valor cambia (se cobró, cambió la semana) cuenta corto desde el número anterior.
 */
let countIntroAt = 0
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const el = useRef<HTMLSpanElement>(null)
  const last = useRef<number | null>(null)
  // Texto inicial fijo: React no lo vuelve a escribir y no pisa la cuenta
  const initial = useRef(format(countIntroAt ? value : 0)).current
  useEffect(() => {
    const node = el.current
    if (!node) return
    const from = last.current
    last.current = value
    const now = performance.now()
    const intro = from === null && (!countIntroAt || now - countIntroAt < 400)
    if (intro && !countIntroAt) countIntroAt = now
    if (reduced() || from === value || (from === null && !intro)) { node.textContent = format(value); return }
    const o = { n: from ?? 0 }
    const t = gsap.to(o, {
      n: value, duration: from === null ? 0.7 : 0.45, ease: 'power2.out',
      onUpdate: () => { node.textContent = format(Math.round(o.n)) },
    })
    return () => { t.kill(); last.current = from }
  }, [value, format])
  return <span ref={el}>{initial}</span>
}

/* ───────── Hoja inferior ───────── */
const DESK = '(min-width: 900px)' // el mismo corte que centra la hoja en styles.css
const isDesk = () => matchMedia(DESK).matches

/** Última hoja que el padre desmontó estando abierta: si en el mismo paso se abre otra, se hace un relevo en el lugar. */
let handoff: { src: HTMLElement; ghost: HTMLElement; height: number } | null = null

/**
 * Salida de una hoja que el padre desmonta de golpe ({cond && <Hoja/>}): se deja una copia sin vida
 * del último contenido y esa copia hace la salida. Así ninguna hoja corta en seco.
 */
function ghostExit(node: HTMLElement) {
  const panel = node.querySelector<HTMLElement>('.sheet')
  const bg = node.querySelector<HTMLElement>('.sheet-bg')
  if (!panel || !bg) return
  const desk = isDesk()
  const y0 = new DOMMatrixReadOnly(getComputedStyle(panel).transform).m42
  const o0 = +getComputedStyle(panel).opacity
  const bg0 = +getComputedStyle(bg).opacity
  const h = panel.offsetHeight
  if (h === 0 || (desk ? o0 < 0.02 : y0 >= h - 1)) return // ya había salido
  const ghost = node.cloneNode(true) as HTMLElement
  // La copia no trae lo que se escribió ni el scroll: se copian a mano
  const src = node.querySelectorAll<HTMLInputElement>('input, select, textarea')
  ghost.querySelectorAll<HTMLInputElement>('input, select, textarea').forEach((d, i) => {
    const s = src[i]
    if (!s) return
    if (s.type === 'checkbox' || s.type === 'radio') d.checked = s.checked
    else d.value = s.value
  })
  ghost.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'))
  for (const at of ['role', 'aria-modal', 'aria-labelledby']) ghost.removeAttribute(at)
  ghost.setAttribute('aria-hidden', 'true')
  ghost.setAttribute('inert', '')
  ghost.classList.add('sheet-ghost')
  ghost.style.pointerEvents = 'none'
  document.body.appendChild(ghost)
  const scroll = node.querySelector('.sheet-body')?.scrollTop ?? 0
  const gBody = ghost.querySelector('.sheet-body')
  if (gBody) gBody.scrollTop = scroll
  const gp = ghost.querySelector<HTMLElement>('.sheet')!
  const gbg = ghost.querySelector<HTMLElement>('.sheet-bg')!
  const left = desk ? o0 : Math.max(0.35, 1 - y0 / h) // si ya venía saliendo, termina lo que falta
  gsap.fromTo(gbg, { opacity: bg0 }, { opacity: 0, duration: 0.2 * left, ease: 'power1.out' })
  if (desk) gsap.to(gp, { opacity: 0, scale: 0.97, duration: 0.14 * left, ease: 'power2.out', onComplete: () => ghost.remove() })
  else {
    gsap.set(gp, { clearProps: 'transform' })
    gsap.fromTo(gp, { y: y0 }, { y: h + 24, duration: 0.24 * left, ease: 'power2.out', onComplete: () => ghost.remove() })
  }
  handoff = { src: node, ghost, height: h }
  // Al terminar este paso de React: si la hoja sigue en pantalla era el doble montaje de desarrollo y la copia sobra
  queueMicrotask(() => {
    if (node.isConnected) dropGhost(ghost)
    if (handoff?.ghost === ghost) handoff = null
  })
}
function dropGhost(ghost: HTMLElement) {
  gsap.killTweensOf(ghost.querySelectorAll('.sheet, .sheet-bg'))
  ghost.remove()
}

/**
 * PR9-02 · Salida corta del paso actual de una hoja (formulario → festejo): el contenido se funde y baja 8 px en 100 ms y
 * recién ahí se cambia de paso (then). Así el título y los campos nunca se cambian por el marcador en un mismo cuadro.
 * Con "reducir movimiento" o sin hoja, cambia en el acto.
 */
export function leaveStep(from: Element | null | undefined, then: () => void) {
  const panel = from?.closest<HTMLElement>('.sheet')
  if (!panel || reduced()) { then(); return }
  animating(panel, 0.5)
  const parts = panel.querySelectorAll('.sheet-head h3, .sheet-body > *, .sheet-foot')
  gsap.to(parts, { opacity: 0, y: 8, duration: 0.1, ease: 'power1.in', overwrite: 'auto', onComplete: () => { flushSync(then); const left = Array.from(parts).filter((e) => e.isConnected && !gsap.isTweening(e)); if (left.length) gsap.set(left, { clearProps: CLEAR }) } })
}

/** PR6-01 · Marca un bloque como "animando" (sin transiciones de CSS, ver p6-festejos.css) por un rato. */
function animating(el: HTMLElement, secs: number) {
  el.classList.add('is-gsap')
  const prev = Number(el.dataset.gsapUntil ?? 0), until = performance.now() + secs * 1000
  if (until <= prev) return
  el.dataset.gsapUntil = String(until)
  window.setTimeout(() => { if (Number(el.dataset.gsapUntil) <= performance.now() + 5) el.classList.remove('is-gsap') }, secs * 1000)
}

/**
 * Cambio de paso dentro de la misma hoja (formulario → "¡Listo!", Tomar lugar → Pagar):
 * el contenido nuevo entra con un fundido corto y la hoja acomoda su alto deslizando, sin salto.
 */
function stepSwap(panel: HTMLElement, oldH: number) {
  const desk = isDesk()
  const d = panel.offsetHeight - oldH
  // PR2: el momento de confirmación ([data-moment]) hace su propia entrada: así nunca queda un cuadro con la hoja vacía
  const parts = panel.querySelectorAll('.sheet-head h3, .sheet-body > :not([data-moment]), .sheet-foot')
  // PR6-01 · Mientras entra el paso nuevo, los botones no usan su transición de CSS (opacity .2s): con ella, el "oculto"
  // de GSAP se convertía en un fundido de salida y el botón se veía entero, se apagaba y volvía a entrar (parpadeo).
  animating(panel, 0.4)
  gsap.fromTo(parts, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.28, ease: 'power3.out', stagger: { amount: 0.06 }, clearProps: CLEAR, overwrite: 'auto' })
  if (!desk && oldH > 0 && Math.abs(d) > 1) {
    // Si la hoja se achica, una sombra del mismo color tapa el hueco de abajo mientras baja
    gsap.killTweensOf(panel)
    panel.style.boxShadow = ''
    if (d < 0) {
      const cs = getComputedStyle(panel)
      panel.style.boxShadow = `${cs.boxShadow !== 'none' ? cs.boxShadow + ', ' : ''}0 ${-d}px 0 0 ${cs.backgroundColor}`
    }
    // PR9-02 · El alto se acomoda desde el primer cuadro que se ve: el tween arranca en el cuadro siguiente (si arrancaba
    // acá, el render del paso nuevo se comía ~80 ms y el borde de arriba saltaba 70 px en un cuadro). Curva pareja, sin tirón.
    gsap.set(panel, { y: d, yPercent: 0 })
    requestAnimationFrame(() => {
      if (!panel.isConnected || panel.classList.contains('is-dragging')) return
      gsap.to(panel, { y: 0, duration: 0.26, ease: 'power3.out', overwrite: true, onComplete: () => { panel.style.boxShadow = '' } })
    })
  }
  // El tilde de éxito: entra seco (sin rebote) y se dibuja. Corre después de los efectos de quien usa la hoja.
  queueMicrotask(() => {
    const check = panel.querySelector<HTMLElement>('.success-check')
    if (!check) return
    const stroke = check.querySelector<SVGGeometryElement>('path, polyline')
    gsap.killTweensOf([check, stroke])
    gsap.fromTo(check, { scale: 0.86, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'power3.out', clearProps: CLEAR })
    if (stroke?.getTotalLength) {
      const len = Math.ceil(stroke.getTotalLength())
      gsap.fromTo(stroke, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.32, delay: 0.14, ease: 'power2.out' })
    }
  })
}

/** Hoja inferior (bottom sheet): se monta en <body>, atrapa el foco y lo devuelve al cerrar. */
let sheetSeq = 0
/** Después de cerrar una hoja o cobrar, un segundo toque rápido no cae en lo que quedó debajo. */
let shieldTimer = 0
export function shieldTaps(ms = 420) {
  document.body.classList.add('tap-shield')
  clearTimeout(shieldTimer)
  shieldTimer = window.setTimeout(() => document.body.classList.remove('tap-shield'), ms)
}

/* ───────── PR3 · Hojas como en una app: "atrás" cierra la hoja y se arrastra para cerrar ───────── */

/**
 * Atrás (gesto o botón de Android, botón del navegador) con una hoja abierta: cierra la hoja y no se va de la pantalla.
 * Mientras haya alguna hoja abierta queda UN paso extra en el historial, con la misma dirección (el mismo hash: App.tsx
 * no cambia de pantalla). Atrás lo consume y cierra la hoja de arriba. Si la hoja se cierra de otra forma (X, fondo,
 * Escape, arrastre), la hoja saca ese paso sola. Si mientras tanto se cambió de pantalla (hash nuevo), no se toca nada.
 */
const SHEET_STATE = 'nexoSheet'
const openSheets: (() => void)[] = [] // cierres de las hojas abiertas, la de arriba al final
let ownBack = 0 // atrás que hizo la hoja misma (no hay que cerrar nada)
let histTimer = 0
const onSheetEntry = () => !!(history.state as Record<string, unknown> | null)?.[SHEET_STATE]
/** Pone o saca el paso extra según haya hojas abiertas. Se corre al final del paso (relevo de una hoja a otra = sin cambios). */
/**
 * PR9-05 · El modo de scroll del historial es de cada paso, no de la página: App.tsx lo pone en "manual" una vez y los pasos
 * nuevos (el de la hoja, cada cambio de dirección) nacían en "auto". Entonces el "atrás" que hace la hoja al cerrarse le
 * devolvía a la página el scroll que tenía cuando se abrió: después de pagar, la página saltaba ~100 px y la tarjeta pagada
 * quedaba bajo la barra. Ahora cada paso queda en "manual" (el scroll lo maneja la app).
 */
const manualScroll = () => { try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual' } catch { /* nada */ } }
function syncSheetHistory() {
  clearTimeout(histTimer)
  histTimer = window.setTimeout(() => {
    manualScroll()
    if (openSheets.length && !onSheetEntry()) { history.pushState({ [SHEET_STATE]: 1 }, '', location.href); manualScroll() }
    else if (!openSheets.length && onSheetEntry()) { ownBack++; history.back() }
  })
}
if (typeof window !== 'undefined') {
  // Recargar estando en el paso de una hoja: ya no hay hoja, el paso queda como uno común
  if (onSheetEntry()) history.replaceState(null, '', location.href)
  manualScroll()
  window.addEventListener('hashchange', manualScroll)
  window.addEventListener('popstate', manualScroll)
  window.addEventListener('popstate', () => {
    if (ownBack) { ownBack--; return }
    if (onSheetEntry()) {
      // Se volvió a un paso de hoja que quedó atrás (se cambió de pantalla con la hoja abierta): ya no hay hoja que mostrar
      if (!openSheets.length) history.replaceState(null, '', location.href)
      return
    }
    openSheets.at(-1)?.()
    // Si esa hoja no se dejó cerrar (ej.: un pago en curso), vuelve a poner su paso para el próximo "atrás"
    window.setTimeout(syncSheetHistory, 150)
  })
}
/**
 * Saca el paso de la hoja antes de cambiar de pantalla desde adentro de ella (ej.: Reservar → Pagar), así el historial
 * no queda con un paso vacío. Devuelve una promesa que se cumple cuando el navegador ya volvió.
 */
export function releaseSheetHistory(): Promise<void> {
  if (!onSheetEntry()) return Promise.resolve()
  clearTimeout(histTimer)
  return new Promise((done) => {
    const t = window.setTimeout(finish, 400) // por si el navegador no avisa
    function finish() { clearTimeout(t); window.removeEventListener('popstate', finish); done() }
    window.addEventListener('popstate', finish)
    ownBack++
    manualScroll()
    history.back()
  })
}

/** Vibración corta (Android); donde no existe (iPhone, escritorio) no hace nada. */
export const buzz = (pattern: number | number[] = 10) => {
  try { navigator.vibrate?.(pattern) } catch { /* sin permiso: nada */ }
}

export function Sheet({ open, onClose, title, children, footer, className = '' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null)
  const id = useRef(`sheet-${++sheetSeq}`)
  const close = useRef(onClose)
  close.current = onClose
  // Se queda montada mientras anima la salida
  const [shown, setShown] = useState(open)
  const exiting = useRef(false)
  const lastH = useRef(0)
  const lastTitle = useRef(title)
  const swapped = useRef(false)
  const relayH = useRef<number | null>(null)
  const openNow = useRef(open)
  openNow.current = open
  const fling = useRef<number | null>(null) // PR3: duración de la salida cuando se cerró con un tirón (sigue la velocidad del dedo)
  // Salida (más rápida que la entrada)
  useLayoutEffect(() => {
    if (open) { setShown(true); return }
    if (!shown || !wrap.current) return
    if (reduced()) { setShown(false); return }
    const panel = wrap.current.querySelector('.sheet')
    const bg = wrap.current.querySelector('.sheet-bg')
    exiting.current = true
    const done = () => { exiting.current = false; setShown(false) }
    const tb = gsap.to(bg, { opacity: 0, duration: 0.2, ease: 'power1.out', overwrite: true })
    const t = gsap.to(panel, isDesk()
      ? { opacity: 0, scale: 0.97, duration: 0.14, ease: 'power2.out', overwrite: true, onComplete: done }
      : { yPercent: 100, y: 0, duration: fling.current ?? 0.24, ease: fling.current ? 'power1.out' : 'power2.out', overwrite: true, onComplete: done })
    fling.current = null
    return () => { t.kill(); tb.kill() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  // Entrada
  useLayoutEffect(() => {
    if (!open || !wrap.current) return
    const panel = wrap.current.querySelector<HTMLElement>('.sheet')!
    const bg = wrap.current.querySelector('.sheet-bg')
    const relay = handoff && handoff.src !== wrap.current ? handoff : null
    panel.style.boxShadow = ''
    if (handoff) dropGhost(handoff.ghost) // la copia sobra: hay relevo, o era el doble montaje de desarrollo
    handoff = null
    if (relay) {
      relayH.current = relay.height
      queueMicrotask(() => { relayH.current = null }) // vale solo para este paso (y su repetición en desarrollo)
    }
    if (reduced()) return
    if (relayH.current !== null) {
      // Una hoja reemplaza a otra en el mismo toque: el fondo no parpadea y la hoja no vuelve a subir
      swapped.current = true
      gsap.set(bg, { opacity: 1 })
      stepSwap(panel, relayH.current)
      return
    }
    if (exiting.current) {
      // Se reabrió a mitad del cierre: sigue desde donde estaba
      exiting.current = false
      gsap.to(bg, { opacity: 1, duration: 0.2, ease: 'power1.out', overwrite: true })
      gsap.to(panel, isDesk() ? { opacity: 1, scale: 1, duration: 0.2, ease: 'power3.out', overwrite: true } : { yPercent: 0, y: 0, duration: 0.26, ease: 'expo.out', overwrite: true })
      return
    }
    gsap.fromTo(bg, { opacity: 0 }, { opacity: 1, duration: 0.24, ease: 'power1.out' })
    if (isDesk()) gsap.fromTo(panel, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.24, ease: 'power3.out' })
    // PR17-03 · Sube en 0,3 s (era 0,4): la misma arrancada seca, sin la cola larga que la hacía sentir lenta al final
    else gsap.fromTo(panel, { yPercent: 100 }, { yPercent: 0, duration: 0.3, ease: 'expo.out' })
  }, [open])
  // Cambio de paso con la hoja abierta (cambia el título): fundido del contenido y alto sin salto
  useLayoutEffect(() => {
    const panel = wrap.current?.querySelector<HTMLElement>('.sheet')
    if (!panel) return
    if (open && lastTitle.current !== title && !swapped.current && !reduced()) stepSwap(panel, lastH.current)
    swapped.current = false
    lastTitle.current = title
    lastH.current = panel.offsetHeight
  })
  // Si el padre la desmonta abierta (o a mitad de la salida), una copia hace la salida
  useLayoutEffect(() => {
    const node = wrap
    return () => { if (node.current && !reduced()) ghostExit(node.current) }
  }, [])
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const root = document.getElementById('root')
    root?.setAttribute('inert', '')
    document.body.style.overflow = 'hidden'
    const panel = wrap.current?.querySelector<HTMLElement>('.sheet')
    // En pantallas táctiles el foco va al título: así no se abre el teclado y tapa la hoja
    const touch = matchMedia('(pointer: coarse)').matches
    const first = touch ? panel?.querySelector<HTMLElement>('.sheet-head h3') : panel?.querySelector<HTMLElement>('input, select, button:not(.sheet-close)') ?? panel?.querySelector<HTMLElement>('button')
    first?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      // Un Escape que ya usó otro control (editor interno, select abierto) no cierra la hoja
      if (e.key !== 'Escape' || e.defaultPrevented || (e.target as HTMLElement)?.tagName === 'SELECT') return
      close.current()
    }
    window.addEventListener('keydown', onKey)
    /* MJ2-celular-1 · Con el teclado abierto, el campo enfocado queda a la vista dentro de la hoja (con su rótulo), nunca
       detrás del pie con "Reservar" ni del teclado. Android achica la página; iPhone no (se mide el alto visible). */
    const vv = window.visualViewport
    let fitT = 0
    const keepField = () => {
      const a = document.activeElement as HTMLElement | null
      const body = panel?.querySelector<HTMLElement>('.sheet-body')
      if (!a || !body || !body.contains(a) || !a.matches('input:not([type=radio]):not([type=checkbox]), textarea, select')) return
      const br = body.getBoundingClientRect()
      const visTop = Math.max(br.top, vv ? vv.offsetTop : 0)
      const visBot = Math.min(br.bottom, vv ? vv.offsetTop + vv.height : window.innerHeight)
      const fr = a.getBoundingClientRect()
      const lab = (a.closest('.field, label') as HTMLElement | null)?.getBoundingClientRect()
      const top = lab && fr.bottom - lab.top < visBot - visTop - 16 ? lab.top : fr.top
      if (fr.bottom + 12 > visBot) body.scrollTop += fr.bottom + 12 - visBot
      else if (top - 8 < visTop) body.scrollTop -= visTop - (top - 8)
    }
    const fitSoon = () => { clearTimeout(fitT); fitT = window.setTimeout(keepField, 60) }
    const onFocusIn = () => { fitSoon(); window.setTimeout(keepField, 320) } // y otra vez cuando terminó de subir el teclado
    panel?.addEventListener('focusin', onFocusIn)
    vv?.addEventListener('resize', fitSoon)
    window.addEventListener('resize', fitSoon)
    // PR3: "atrás" cierra esta hoja
    const closeMe = () => close.current()
    openSheets.push(closeMe)
    syncSheetHistory()
    return () => {
      const i = openSheets.lastIndexOf(closeMe)
      if (i >= 0) openSheets.splice(i, 1)
      syncSheetHistory()
      window.removeEventListener('keydown', onKey)
      clearTimeout(fitT)
      panel?.removeEventListener('focusin', onFocusIn)
      vv?.removeEventListener('resize', fitSoon)
      window.removeEventListener('resize', fitSoon)
      shieldTaps()
      root?.removeAttribute('inert')
      document.body.style.overflow = ''
      // Si el botón que abrió la hoja ya no existe (se cobró, se borró), el foco va al título de la vista
      if (prev?.isConnected) prev.focus({ preventScroll: true })
      else { const h = document.querySelector<HTMLElement>('.nx h1, .view h1, .view h2, main'); if (h && h.closest('.nx') && !h.hasAttribute('tabindex')) h.tabIndex = -1; h?.focus?.({ preventScroll: true }) }
    }
  }, [open])
  // PR3: arrastrar la hoja hacia abajo desde la manija o la cabecera para cerrarla (solo como hoja inferior)
  // PR6-04: también desde el contenido, si está arriba de todo (como en iOS): ver el efecto de toques más abajo
  const drag = useRef<{ id: number; y0: number; h: number; dy: number; pts: [number, number][] } | null>(null)
  const begin = (panel: HTMLElement, id: number, y: number, ts: number) => {
    // Si estaba entrando o acomodando su alto, sigue desde donde está
    const now = (gsap.getProperty(panel, 'y') as number) + ((gsap.getProperty(panel, 'yPercent') as number) / 100) * panel.offsetHeight
    gsap.killTweensOf(panel)
    panel.style.boxShadow = ''
    gsap.set(panel, { yPercent: 0, y: Math.max(0, now) })
    drag.current = { id, y0: y - Math.max(0, now), h: panel.offsetHeight, dy: Math.max(0, now), pts: [[ts, y]] }
    panel.classList.add('is-dragging')
  }
  const follow = (panel: HTMLElement, y: number, ts: number) => {
    const d = drag.current!
    const raw = y - d.y0
    // Hacia arriba no se va: cede un poco y frena (como una goma)
    d.dy = raw >= 0 ? raw : -12 * (1 - Math.exp(raw / 40))
    d.pts.push([ts, y])
    if (d.pts.length > 6) d.pts.shift()
    gsap.set(panel, { y: d.dy })
    const bg = wrap.current?.querySelector('.sheet-bg')
    if (bg) gsap.set(bg, { opacity: 1 - Math.max(0, d.dy) / d.h * 0.85 })
  }
  const release = (panel: HTMLElement, cancelled: boolean) => {
    const d = drag.current!
    drag.current = null
    panel.classList.remove('is-dragging')
    // Velocidad de los últimos ~100 ms (px por ms; positiva = hacia abajo)
    const last = d.pts.at(-1)!
    const first = d.pts.find(([ts]) => last[0] - ts <= 100) ?? d.pts[0]
    const v = last[0] > first[0] ? (last[1] - first[1]) / (last[0] - first[0]) : 0
    if (!cancelled && (d.dy > d.h / 3 || (v > 0.45 && d.dy > 12))) {
      // Cierra siguiendo el envión del dedo: cuanto más rápido, más corta la salida
      const left = Math.max(0, d.h - d.dy)
      fling.current = Math.min(0.26, Math.max(0.12, left / Math.max(v, 1.4) / 1000))
      if (reduced()) gsap.set(panel, { y: d.h })
      close.current()
      // Si quien usa la hoja no la cerró (ej.: está procesando un pago), vuelve a su lugar
      window.setTimeout(() => { if (openNow.current) { fling.current = null; settle(panel) } }, 80)
      return
    }
    settle(panel) // no llegó: vuelve a su lugar
  }
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement
    const panel = e.currentTarget
    if (!open || isDesk() || (e.pointerType === 'mouse' && e.button !== 0) || t.closest('button, a, input, select, textarea')) return
    if (!t.closest('.sheet-grip, .sheet-head, .sheet-drag')) return
    e.preventDefault() // con mouse, arrastrar no selecciona texto
    begin(panel, e.pointerId, e.clientY, e.timeStamp)
    panel.setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    follow(e.currentTarget, e.clientY, e.timeStamp)
  }
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    const panel = e.currentTarget
    if (panel.hasPointerCapture(e.pointerId)) panel.releasePointerCapture(e.pointerId)
    release(panel, e.type === 'pointercancel')
  }
  /* PR6-04 · Arrastre desde el contenido. Con el contenido arriba de todo, un gesto hacia abajo mueve la hoja en vez de
     "scrollear" (no hay nada más arriba); hacia arriba o de costado sigue siendo scroll. Se usan toques nativos (no pointer):
     el navegador corta los pointer events apenas decide que es un scroll, y acá hace falta frenarlo con preventDefault. */
  useEffect(() => {
    const panel = wrap.current?.querySelector<HTMLElement>('.sheet')
    const body = panel?.querySelector<HTMLElement>('.sheet-body')
    if (!open || !panel || !body) return
    const TOUCH = -1 // id del arrastre por toque (los pointer ids son ≥ 0)
    let start: { x: number; y: number; top: boolean } | null = null
    const onStart = (e: TouchEvent) => {
      const t = e.target as HTMLElement
      start = null
      if (e.touches.length !== 1 || isDesk() || drag.current || t.closest('textarea, select, [contenteditable], .sheet-noswipe')) return
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, top: body.scrollTop <= 0 }
    }
    const onTMove = (e: TouchEvent) => {
      const p = e.touches[0]
      if (drag.current?.id === TOUCH) { e.preventDefault(); follow(panel, p.clientY, e.timeStamp); return }
      if (!start) return
      const dx = p.clientX - start.x, dy = p.clientY - start.y
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return // todavía no se sabe para dónde va
      // Solo hacia abajo, más vertical que horizontal y con el contenido arriba de todo; si no, es scroll común
      if (!start.top || body.scrollTop > 0 || dy <= 0 || Math.abs(dx) > dy) { start = null; return }
      start = null
      e.preventDefault()
      ;(document.activeElement as HTMLElement | null)?.blur?.() // si había un campo con el teclado abierto, se cierra
      begin(panel, TOUCH, p.clientY - dy, e.timeStamp - 16)
      follow(panel, p.clientY, e.timeStamp)
    }
    const onEnd = (e: TouchEvent) => {
      start = null
      if (drag.current?.id === TOUCH) release(panel, e.type === 'touchcancel')
    }
    body.addEventListener('touchstart', onStart, { passive: true })
    body.addEventListener('touchmove', onTMove, { passive: false })
    body.addEventListener('touchend', onEnd)
    body.addEventListener('touchcancel', onEnd)
    return () => {
      body.removeEventListener('touchstart', onStart)
      body.removeEventListener('touchmove', onTMove)
      body.removeEventListener('touchend', onEnd)
      body.removeEventListener('touchcancel', onEnd)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const settle = (panel: HTMLElement) => {
    const bg = wrap.current?.querySelector('.sheet-bg')
    if (reduced()) { gsap.set(panel, { y: 0 }); if (bg) gsap.set(bg, { opacity: 1 }); return }
    // PR17-03 · Vuelve a su lugar sin rebote (era back.out: un resorte, fuera del tono de transmisión)
    gsap.to(panel, { y: 0, duration: 0.22, ease: 'power3.out', overwrite: true })
    if (bg) gsap.to(bg, { opacity: 1, duration: 0.24, ease: 'power1.out', overwrite: true })
  }
  if (!open && !shown) return null
  // PR9-02 · Este render cambia de paso (cambió el título): el marcador que entra espera a que la hoja acomode su alto
  const swapping = open && lastTitle.current !== title && !swapped.current
  return createPortal(
    <div ref={wrap} className="sheet-wrap" role="dialog" aria-modal="true" aria-labelledby={id.current} style={open ? undefined : { pointerEvents: 'none' }}>
      <div className="sheet-bg" onClick={onClose} aria-hidden />
      <div className={`sheet ${className}`} data-swap={swapping ? '' : undefined} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div className="sheet-grip" aria-hidden />
        <div className="sheet-head">
          <h3 id={id.current} tabIndex={-1}>{title}</h3>
          <button className="icon-btn sheet-close" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/** Anillo de progreso de pagos (n de 4). */
export function Ring({ n, total = 4, size = 56 }: { n: number; total?: number; size?: number }) {
  const r = size / 2 - 5
  const c = 2 * Math.PI * r
  const done = n >= total
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={`ring ${done ? 'done' : ''}`} aria-label={`${n} de ${total} pagaron`}>
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
      <circle
        cx={size / 2} cy={size / 2} r={r} className="ring-fill"
        strokeDasharray={c} strokeDashoffset={c * (1 - n / total)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="ring-text">{n}/{total}</text>
    </svg>
  )
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('')

export const waLink = (phone: string, text: string) => {
  const d = normPhone(phone) ?? phone.replace(/\D/g, '')
  return `https://wa.me/${d.startsWith('+') ? d.slice(1) : `549${d}`}?text=${encodeURIComponent(text)}`
}

/** Campo de plata: acepta "45.000" o "45000" y siempre muestra los miles. El cursor queda donde se estaba escribiendo. */
export function MoneyInput({ value, onChange, ...rest }: { value: number | ''; onChange: (n: number | '') => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const input = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null) // cuántos dígitos quedan a la izquierda del cursor
  const shown = value === '' ? '' : value.toLocaleString('es-AR')
  useLayoutEffect(() => {
    const el = input.current, n = caret.current
    if (!el || n === null || document.activeElement !== el) return
    caret.current = null
    let pos = 0, seen = 0
    while (pos < shown.length && seen < n) { if (/\d/.test(shown[pos])) seen++; pos++ }
    el.setSelectionRange(pos, pos)
  })
  return (
    <span className="money-input">
      <span aria-hidden>$</span>
      <input {...rest} ref={input} type="text" inputMode="numeric" autoComplete="off" value={shown}
        onKeyDown={(e) => {
          // Borrar justo después de un punto de miles borra el dígito de antes (el punto no se puede borrar solo)
          const el = e.currentTarget, at = el.selectionStart ?? 0
          if (e.key === 'Backspace' && at === el.selectionEnd && at > 0 && el.value[at - 1] === '.') el.setSelectionRange(at - 1, at - 1)
          rest.onKeyDown?.(e)
        }}
        onChange={(e) => {
          const el = e.target, at = el.selectionStart ?? el.value.length
          caret.current = el.value.slice(0, at).replace(/\D/g, '').replace(/^0+(?=\d)/, '').length
          const d = el.value.replace(/\D/g, '').slice(0, 9)
          onChange(d ? Number(d) : '')
        }} />
    </span>
  )
}

/* ───────── PR2 · Momento de confirmación como gráfico de marcador de TV ───────── */

/** Una ficha de paleta que gira de un número al siguiente (media vuelta, cambia, media vuelta). */
function FlipNum({ value }: { value: number }) {
  const tile = useRef<HTMLSpanElement>(null)
  const shown = useRef(value)
  useLayoutEffect(() => {
    const el = tile.current
    const b = el?.querySelector('b')
    if (!el || !b || shown.current === value) return
    const to = String(value), from = String(shown.current)
    shown.current = value
    if (reduced()) { b.textContent = to; return }
    b.textContent = from // React ya escribió el nuevo: vuelve el viejo hasta la media vuelta
    const tl = gsap.timeline()
      .to(el, { rotateX: -90, duration: 0.09, ease: 'power2.in' })
      .call(() => { b.textContent = to })
      .fromTo(el, { rotateX: 90 }, { rotateX: 0, duration: 0.16, ease: 'power3.out' })
    return () => { tl.kill(); b.textContent = to; gsap.set(el, { clearProps: 'transform' }) }
  }, [value])
  return <span ref={tile} className="flap-tile mo-tile"><b>{value}</b></span>
}

/**
 * Pago confirmado, lugar tomado, clase anotada: un gráfico de marcador en lugar de un tilde con confeti.
 * La cancha (4 cuartos) enciende los cuartos nuevos con un barrido, el contador gira de ficha (3/4 → 4/4)
 * y el título entra como un zócalo. Si se completa, un destello lima barre la cancha (se prenden las luces).
 * lit: lugares que ya estaban; fresh: los que se encienden ahora.
 */
export function ScoreMoment({ lit, fresh, names = [], unit, caption, celebrate = true, sello, below, children }: {
  lit: boolean[]; fresh: number[]; names?: string[]; unit: string; caption: string; celebrate?: boolean
  /** en vez de contar lugares (3/4), una palabra: el turno se paga de una sola vez */
  sello?: string
  /** PR5: algo pegado abajo del tablero, fuera de la imagen (ej.: el código del grupo en fichas) */
  below?: ReactNode; children: ReactNode
}) {
  const root = useRef<HTMLDivElement>(null)
  const cells = lit.length
  const now = lit.map((x, i) => x || fresh.includes(i))
  const before = lit.filter(Boolean).length
  const after = now.filter(Boolean).length
  const full = celebrate && after >= cells // celebrate=false: completo pero sin "luces" (ej.: lugar tomado, todavía sin pagar)
  const [n, setN] = useState(() => (reduced() ? after : before))
  // El paso anterior (y su botón) ya no está: el foco pasa al título nuevo, así el lector de pantalla lo anuncia
  useEffect(() => {
    const t = root.current?.querySelector<HTMLElement>('.mo-title')
    if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }) }
  }, [])
  const buzzed = useRef(false) // una sola vibración por momento (el doble montaje de desarrollo no la repite)
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    // PR3: vibración corta al confirmar (pago, lugar, clase); doble pulso si se completó. Android; iPhone lo ignora
    if (!buzzed.current) { buzzed.current = true; buzz(full ? [12, 70, 18] : 10) }
    if (reduced()) { setN(after); return }
    el.classList.remove('is-lit')
    // PR9-02 · Si llega en un cambio de paso de la hoja, espera a que la hoja acomode su alto (todo arranca oculto)
    const hold = holdOf(el)
    animating(el, 1.2 + hold) // PR6-01 · los botones arrancan ocultos en el mismo cuadro y entran una sola vez
    const q = (s: string) => el.querySelectorAll<HTMLElement>(s)
    const tl = gsap.timeline({ defaults: { overwrite: 'auto' }, delay: hold })
    // PR9-02 · El tablero entra entero (cancha, líneas y rótulo a la vista) con un fundido y una subida corta: antes entraba
    // recortado, o tapado por una cortina negra, y se veía un cuadro negro vacío antes del contenido
    tl.fromTo(q('.mo-board'), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.24, ease: 'power3.out', clearProps: CLEAR })
      .fromTo(q('.mo-q.is-fresh'), { clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0% 0 0 0)', duration: 0.22, ease: 'power2.out', stagger: 0.07, clearProps: 'clipPath' }, 0.16)
      .call(() => setN(after), [], 0.26)
    if (full) {
      tl.fromTo(q('.mo-sweep'), { xPercent: -100, opacity: 1 }, { xPercent: 420, duration: 0.5, ease: 'power2.inOut' }, 0.44)
        .call(() => el.classList.add('is-lit'), [], 0.6)
    }
    tl.fromTo(q('.mo-title'), { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.26, ease: 'power3.out', clearProps: 'clipPath' }, 0.3)
      .fromTo(q('.mo-rest > *'), { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.26, ease: 'power3.out', stagger: 0.05, clearProps: CLEAR }, 0.4)
    return () => { tl.kill(); el.classList.add('is-lit') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div ref={root} className={`success moment ${full ? 'is-full' : ''} ${reduced() && full ? 'is-lit' : ''}`} data-moment>
      <div className="mo-board" role="img" aria-label={sello ? `${sello}: ${unit}` : `${after} de ${cells} ${unit.toLowerCase()}`}>
        <span className="mo-cap">{caption}</span>
        <div className="mo-row">
          <div className={`mo-court ${cells === 4 ? '' : 'is-row'}`} aria-hidden>
            {now.map((on, i) => (
              <span key={i} className={`mo-q ${on ? 'is-on' : ''} ${fresh.includes(i) && !lit[i] ? 'is-fresh' : ''}`} data-i={i}>
                {names[i] ?? ''}
              </span>
            ))}
            {cells === 4 && <><i className="mo-net" /><i className="mo-svc l" /><i className="mo-svc r" /><i className="mo-mid" /></>}
            <i className="mo-sweep" />
          </div>
          <div className="mo-count" aria-hidden>
            <span className={`mo-num ${sello ? 'is-sello' : ''}`}>{sello ?? <><FlipNum value={n} /><span className="mo-of">/{cells}</span></>}</span>
            <small>{unit}</small>
          </div>
        </div>
      </div>
      {below}
      {children}
    </div>
  )
}

/** PR9-02 · Cuánto espera la entrada de un festejo que llega en un cambio de paso de la hoja (lo que tarda en acomodar su alto). */
const holdOf = (el: HTMLElement) => (el.closest('.sheet[data-swap]') ? (isDesk() ? 0.04 : 0.1) : 0)

/**
 * PR5 · El código del grupo en fichas del marcador, pegado abajo del tablero de ScoreMoment.
 * Entra como zócalo y las fichas giran de a una (la paleta de la portada). Con "reducir movimiento" aparece quieto.
 * El lector de pantalla lee el código entero, letra por letra.
 */
export function CodeTiles({ code, label = 'Código del grupo', delay = 0.18 }: { code: string; label?: string; delay?: number }) {
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = root.current
    if (!el || reduced()) return
    const tiles = el.querySelectorAll<HTMLElement>('.flap-tile:not(.gap)')
    // PR9-02 · Entra entero (rótulo y casilleros a la vista) y después giran las fichas: sin el recorte que dejaba un cuadro negro vacío
    const tl = gsap.timeline({ delay: delay + holdOf(el) })
      .fromTo(el, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.24, ease: 'power3.out', clearProps: CLEAR })
      .fromTo(tiles, { rotateX: -90, opacity: 0.4 }, { rotateX: 0, opacity: 1, duration: 0.2, ease: 'power3.out', stagger: 0.045, clearProps: CLEAR }, 0.12)
    return () => { tl.kill(); gsap.set([el, ...tiles], { clearProps: 'clipPath,transform,opacity' }) }
  }, [code, delay])
  const chars = code.split('')
  return (
    <div ref={root} className="mo-code">
      <span className="mo-code-k" aria-hidden>{label}</span>
      <span className="sr-only">{label}: {chars.filter((c) => c !== '-').join(' ')}</span>
      <span className="mo-code-v" aria-hidden>
        {chars.map((c, i) => (c === '-'
          ? <span key={i} className="flap-tile gap" aria-hidden><b>–</b></span>
          : <span key={i} className="flap-tile" aria-hidden><b>{c}</b></span>))}
      </span>
    </div>
  )
}
