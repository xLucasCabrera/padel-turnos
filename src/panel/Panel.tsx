import './panel.css'
import './viejo.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Ban, Banknote, CalendarDays, CalendarPlus, Coffee, Dumbbell, Globe, GraduationCap, Menu, Plus, Search, Settings, ShoppingBag, Sun, UserRoundPlus, UsersRound, Wallet, X, type LucideIcon } from 'lucide-react'
import logo from '../assets/logo-dark.webp'
import { COURTS, fmtCode, fmtDay, iso, scheduleText, useStore } from '../store'
import type { View } from '../App'
import { fmtPhone } from '../views/Join'
import { Sheet, shieldTaps } from '../ui'
import { UndoBar } from '../undo'
import { useGym } from '../nexo/gym'
import { plain, useBar } from '../nexo/bar'
import { today, useNow } from '../nexo/persist'
import { Notes, plural } from '../nexo/bits'
import PanelGym from '../nexo/PanelGym'
import PanelBar from '../nexo/PanelBar'
import { BlockSheet } from '../views/AdminOps'
import { EQUIPO, club, pagosDe, personasDe, pospuesta, tareasDe, useClub, type Persona } from './datos'
import { CabHoy, Hoy, link } from './Hoy'
import { Pendientes } from './Tareas'
import { Agenda } from './Agenda'
import { Dar } from './Dar'
import { Personas } from './Personas'
import { Plata } from './Plata'
import { Ajustes } from './Ajustes'
import { useRuta, type Ir, type Ruta, type Sec } from './ruta'

const MENU: { sec: Sec; t: string; I: LucideIcon }[] = [
  { sec: 'hoy', t: 'Hoy', I: Sun }, { sec: 'agenda', t: 'Canchas', I: CalendarDays },
  { sec: 'gimnasio', t: 'Gimnasio', I: Dumbbell }, { sec: 'confiteria', t: 'Confitería', I: Coffee }, { sec: 'personas', t: 'Personas', I: UsersRound }, { sec: 'plata', t: 'Caja y cobros', I: Wallet },
]
const AJUSTES = { sec: 'ajustes' as Sec, t: 'Ajustes', I: Settings }
const ABAJO: Sec[] = ['hoy', 'agenda', 'gimnasio']

/** El panel del club: uno solo para las tres cosas (plan aprobado por Lucas, 30/12). En la compu, menú fijo a la izquierda y el buscador
 *  siempre arriba; en el celular, la barra de abajo. */
export default function Panel({ go }: { go: (v: View) => void }) {
  const s = useStore(), g = useGym(), b = useBar(), c = useClub(), now = useNow(), [r, ir] = useRuta()
  const [mas, setMas] = useState(false), [nuevo, setNuevo] = useState(false), [hace, setHace] = useState<'' | 'cerrar'>(''), [busca, setBusca] = useState(false)
  const lista = useMemo(() => tareasDe(s, g, b, c, now), [s, g, b, c, now])
  const ya = useMemo(() => lista.filter((x) => !pospuesta(c, x, now)), [lista, c, now])
  const pagos = useMemo(() => pagosDe(s, g, b), [s, g, b])
  const todas = useMemo(() => personasDe(s, g, b, now, pagos), [s, g, b, now, pagos])
  const en: Sec = r.sec === 'pendientes' ? 'hoy' : r.sec, titulo = r.sec === 'dar' ? 'Dar un turno' : [...MENU, AJUSTES].find((x) => x.sec === en)!.t, urg = ya.some((x) => x.nivel === 0)
  const primera = useRef(true)
  useEffect(() => { document.title = `${titulo} · Panel de Nexo 46` }, [titulo])
  // Al cambiar de sección, el foco va al título (teclado y lector de pantalla)
  useEffect(() => { if (primera.current) { primera.current = false; return } const h = document.querySelector<HTMLElement>('.pn-main h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }) } }, [en])
  const cerrar = (f: () => void) => { setMas(false); setNuevo(false); f() }
  const punto = (sec: Sec) => sec === 'hoy' && ya.length > 0 ? <em className={urg ? 'is-urg' : ''} aria-label={plural(ya.length, 'pendiente', 'pendientes')}>{ya.length}</em> : null
  const item = ({ sec, t, I }: typeof MENU[number]) => <li key={sec}><a {...link(ir, { sec })} aria-current={en === sec ? 'page' : undefined}><I size={20} aria-hidden /><span>{t}</span>{punto(sec)}</a></li>
  const NUEVO: [string, string, LucideIcon, () => void][] = [
    ['Un turno de cancha', 'Una vez o todas las semanas', CalendarPlus, () => ir({ sec: 'dar' })],
    ['Un lugar en una clase', 'Pagando ahora o al llegar', GraduationCap, () => ir({ sec: 'dar', sub: 'clase' })],
    ['Un mes de gimnasio', 'Cobrás y le das su código', UserRoundPlus, () => ir({ sec: 'dar', sub: 'gimnasio' })],
    ['Una venta en la barra', 'Con la carta a la vista', ShoppingBag, () => ir({ sec: 'confiteria' })],
    ['Un cobro', 'Buscá a la persona y elegí qué paga', Banknote, () => ir({ sec: 'personas' })],
    ['El cierre de una cancha', 'Torneo, arreglo o evento', Ban, () => setHace('cerrar')],
  ]
  const usa = <label className="pn-yo"><span>¿Quién atiende?</span><select value={c.yo} onChange={(e) => club.soy(e.target.value)}>{EQUIPO.map((n) => <option key={n}>{n}</option>)}</select></label>
  return (
    <div className={`nx nx-panel pn s-${r.sec}`}>
      <i className="view admin" hidden />{/* las hojas de Canchas toman sus colores de acá */}
      <aside className="pn-menu">
        <a className="pn-logo" {...link(ir, { sec: 'hoy' })} aria-label="Nexo 46, ir a Hoy"><img src={logo} alt="" width={118} height={52} /></a>
        <nav aria-label="Panel"><ul>{MENU.map(item)}</ul></nav>
        <ul className="pn-aparte">{item(AJUSTES)}</ul>
        {usa}
        <button type="button" className="pn-web" onClick={() => go('inicio')}><Globe size={18} aria-hidden /> Ver la web</button>
      </aside>
      <div className="pn-cuerpo">
        <div className={`pn-barra${busca ? ' is-busca' : ''}`}>
          <strong aria-hidden>{titulo}</strong>
          <Buscador s={s} b={b} todas={todas} ir={ir} abierto={busca} abrir={setBusca} calla={r.sec === 'confiteria'} />
          <a className="nx-btn is-main pn-nuevo" {...link(ir, { sec: 'dar' })} aria-current={r.sec === 'dar' ? 'page' : undefined}><CalendarPlus size={20} aria-hidden /> Dar un turno</a>
        </div>
        <div className="pn-main" key={en}>
          {(r.sec === 'hoy' || r.sec === 'pendientes') && <CabHoy sec={r.sec} n={ya.length} now={now} ir={ir} />}
          {r.sec === 'hoy' && <Hoy s={s} g={g} b={b} c={c} now={now} lista={ya} pagos={pagos} ir={ir} />}
          {r.sec === 'pendientes' && <Pendientes lista={lista} c={c} now={now} ir={ir} />}
          {r.sec === 'dar' && <Dar s={s} g={g} todas={todas} now={now} r={r} ir={ir} />}
          {r.sec === 'agenda' && <Agenda s={s} now={now} r={r} ir={ir} />}
          {r.sec === 'gimnasio' && <PanelGym key={r.q} sub={r.sub} dar={() => ir({ sec: 'dar', sub: 'gimnasio' })} setSub={(sub) => ir({ sec: 'gimnasio', sub }, true)} />}
          {r.sec === 'confiteria' && <><header className="pn-cab"><h1>Confitería</h1></header><PanelBar sub={r.sub} setSub={(sub) => ir({ sec: 'confiteria', sub }, true)} /></>}
          {r.sec === 'personas' && <Personas todas={todas} now={now} q={r.q} ir={ir} />}
          {r.sec === 'plata' && <Plata s={s} g={g} b={b} c={c} now={now} pagos={pagos} r={r} ir={ir} />}
          {r.sec === 'ajustes' && <Ajustes r={r} ir={ir} />}
        </div>
      </div>
      <nav className="pn-abajo" aria-label="Panel">
        {ABAJO.map((sec, i) => { const x = MENU.find((y) => y.sec === sec)!; return [i === 2 && <button key="mas" type="button" className="pn-mas" onClick={() => setNuevo(true)} aria-label="Dar un turno o cobrar"><i><Plus size={26} aria-hidden /></i></button>,
          <a key={sec} {...link(ir, { sec })} aria-current={en === sec ? 'page' : undefined}><x.I size={22} aria-hidden /><span>{x.t}</span>{punto(sec)}</a>] })}
        <button type="button" aria-current={!ABAJO.includes(en) && r.sec !== 'dar' ? 'page' : undefined} onClick={() => setMas(true)}><Menu size={22} aria-hidden /><span>{ABAJO.includes(en) || r.sec === 'dar' ? 'Más' : r.sec === 'plata' ? 'Caja' : titulo}</span></button>
      </nav>
      <Sheet open={mas} onClose={() => setMas(false)} title="Más"><div className="nx nx-sheet nx-panel pn-hoja">
        <ul className="pn-op">{[...MENU, AJUSTES].filter((x) => !ABAJO.includes(x.sec)).map(({ sec, t, I }) => <li key={sec}><button type="button" aria-current={r.sec === sec ? 'page' : undefined} onClick={() => cerrar(() => ir({ sec }))}><i><I size={22} aria-hidden /></i><span><strong>{t}</strong></span></button></li>)}
          <li><button type="button" onClick={() => cerrar(() => go('inicio'))}><i><Globe size={22} aria-hidden /></i><span><strong>Ver la web</strong></span></button></li></ul>{usa}</div></Sheet>
      <Sheet open={nuevo} onClose={() => setNuevo(false)} title="¿Qué necesitás hacer?"><div className="nx nx-sheet nx-panel pn-hoja">
        <ul className="pn-op">{NUEVO.map(([t, d, I, f]) => <li key={t}><button type="button" onClick={() => { shieldTaps(); cerrar(f) }}><i><I size={22} aria-hidden /></i><span><strong>{t}</strong><small>{d}</small></span></button></li>)}</ul></div></Sheet>
      {hace === 'cerrar' && <BlockSheet onClose={() => setHace('')} />}
      <UndoBar /><Notes />
    </div>
  )
}

/** Un solo buscador para todo: nombre, teléfono, código del turno o número de venta. */
function Buscador({ s, b, todas, ir, abierto, abrir, calla }: { s: ReturnType<typeof useStore>; b: ReturnType<typeof useBar>; todas: Persona[]; ir: Ir; abierto: boolean; abrir: (x: boolean) => void; calla: boolean }) {
  const [q, setQ] = useState(''), box = useRef<HTMLDivElement>(null), inp = useRef<HTMLInputElement>(null)
  const n = plain(q.trim()), dig = q.replace(/\D/g, ''), cod = q.replace(/[^a-z0-9]/gi, '').toUpperCase()
  const hay = useMemo(() => {
    if (n.length < 2) return []
    const out: { k: string; t: string; d: string; ir: Ruta }[] = []
    for (const p of todas) if (plain(p.nombre).includes(n) || (dig.length >= 4 && p.tel.replace(/\D/g, '').includes(dig))) out.push({ k: `p${p.key}`, t: p.nombre, d: [p.fijos[0] && 'Turno fijo', p.socio?.held && 'Gimnasio'].filter(Boolean).join(', ') || (p.tel ? fmtPhone(p.tel) : 'Sin WhatsApp cargado'), ir: { sec: 'personas', q: p.key } })
    out.splice(5)
    // Quien ya salió por su nombre no se repite; por código sí, que lleva derecho al turno
    for (const x of s.bookings) if ((plain(x.group).includes(n) && !out.some((y) => y.t === x.group)) || (cod.length >= 3 && x.code.startsWith(cod))) out.push({ k: x.id, t: x.group, d: `Turno fijo, ${scheduleText(x)}. Código ${fmtCode(x.code)}`, ir: { sec: 'agenda', sub: 'fijos', q: x.group } })
    const t = today()
    for (const x of s.singles) if (x.date >= t && (plain(x.name).includes(n) || (cod.length >= 3 && !!x.code?.startsWith(cod)))) out.push({ k: x.id, t: `${x.name}, ${fmtDay(x.date).toLowerCase()} ${x.time}`, d: `Turno único, ${COURTS.find((k) => k.id === x.courtId)?.name}${x.code ? `. Código ${fmtCode(x.code)}` : ''}`, ir: { sec: 'agenda', q: `${x.date}|${x.id}` } })
    for (const x of b.tabs) if (plain(x.name).includes(n)) out.push({ k: x.id, t: x.name, d: 'Cuenta abierta en la barra', ir: { sec: 'confiteria', sub: 'cuentas' } })
    if (dig && dig === q.trim()) for (const v of b.sales) if (String(v.num) === dig) out.push({ k: v.id, t: `Venta ${v.num}`, d: `Confitería, ${fmtDay(iso(new Date(v.at))).toLowerCase()}`, ir: { sec: 'plata', q: `${iso(new Date(v.at))}|2` } })
    return out.slice(0, 9)
  }, [n, dig, cod, todas, s, b, q])
  const cerrar = () => { setQ(''); abrir(false); inp.current?.blur() }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === '/' && !calla && !(e.target as HTMLElement).closest('input,textarea,select,[role="dialog"]')) { e.preventDefault(); inp.current?.focus() } }
    const f = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) { setQ(''); abrir(false) } }
    addEventListener('keydown', k); addEventListener('pointerdown', f)
    return () => { removeEventListener('keydown', k); removeEventListener('pointerdown', f) }
  }, [calla]) // eslint-disable-line react-hooks/exhaustive-deps
  const mueve = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { cerrar(); return }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const l = [inp.current!, ...box.current!.querySelectorAll<HTMLElement>('ul button')], i = l.indexOf(document.activeElement as HTMLInputElement)
    e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus()
  }
  return <div className="pn-busca" ref={box} onKeyDown={mueve}>
    <button type="button" className="pn-ico pn-lupa" aria-label="Buscar" aria-expanded={abierto} onClick={() => { abrir(true); requestAnimationFrame(() => inp.current?.focus()) }}><Search size={22} aria-hidden /></button>
    <label className="nx-search"><Search size={20} aria-hidden /><input ref={inp} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar persona, turno o código" aria-label="Buscar persona, turno o código" autoComplete="off" spellCheck={false} enterKeyHint="search"
      onKeyDown={(e) => { if (e.key === 'Enter' && hay[0]) { const x = hay[0]; cerrar(); ir(x.ir) } }} />{(q || abierto) && <button type="button" onClick={cerrar} aria-label="Cerrar la búsqueda"><X size={18} /></button>}</label>
    {n.length > 1 && <div className="pn-hay">{hay.length ? <ul>{hay.map((x) => <li key={x.k}><button type="button" onClick={() => { cerrar(); ir(x.ir) }}><strong>{x.t}</strong><small>{x.d}</small></button></li>)}</ul> : <p>No hay nada con “{q}”. Probá con otra parte del nombre o los últimos números del teléfono.</p>}</div>}
  </div>
}
