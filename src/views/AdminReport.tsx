/* Panel · Reportes: resumen semanal o mensual para imprimir (PDF) o bajar a Excel (CSV con ;). */
import logoLight from '../assets/logo-light.webp'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, FileSpreadsheet, Printer } from 'lucide-react'
import { addDays, addMonths, buildReport, fmtDay, fromIso, iso, money, monthLabel, useStore, WEEKDAYS, type Report, type ReportKind } from '../store'

type DownloadsApi = { save: (o: { filename: string; data: string }) => Promise<unknown> }
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`
const periodLabel = (r: Report) => r.kind === 'mes' ? monthLabel(r.from.slice(0, 7)) : `Semana del ${dm(r.from)} al ${dm(r.to)}/${r.to.slice(0, 4)}`
const owedText = (r: Report) => r.debts.map((d) => ({ who: d.name, what: d.kind === 'turno' ? `${d.group} · ${d.dates.length} ${d.dates.length === 1 ? 'fecha' : 'fechas'}` : `${d.group} · ${fmtDay(d.dates[0])}`, amount: d.amount }))

const NOTES = [
  'Entró en caja: la plata que entró en el período, por día de cobro (incluye pagos adelantados o atrasados de otros turnos y clases). Es lo que da Movimientos.',
  'Esperado y % pagado: lo que valen los turnos y clases con fecha en el período, y cuánto de eso ya está pago. "Turnos" es la misma cifra que "Cobrado de turnos" del Panel.',
  'Deuda vencida al cierre: todo lo vencido e impago a la fecha de cierre, también de períodos anteriores.',
]
const dmy = (d: string) => d.split('-').reverse().join('/')

function Sheet({ r, issued }: { r: Report; issued: string }) {
  const days = r.days.filter((d) => r.kind === 'semana' || d.count)
  return (
    <article className="rep-sheet">
      <header className="rep-head">
        <img src={logoLight} alt="Nexo 46" className="rep-logo" />
        <div>
          <h3>Reporte {r.kind === 'semana' ? 'semanal' : 'mensual'}</h3>
          <p><b>{periodLabel(r)}</b> · emitido el {issued}</p>
        </div>
      </header>

      <section className="rep-kpis" aria-label="Resumen">
        <div><small>Entró en caja</small><strong>{money(r.total)}</strong><span>{money(r.cash)} efectivo · {money(r.mp)} Mercado Pago</span>
          {(r.refunds > 0 || r.spent > 0) && <span className="rep-split">Salieron: {[r.refunds ? `${money(r.refunds)} en devoluciones` : '', r.spent ? `${money(r.spent)} en gastos y retiros` : ''].filter(Boolean).join(' · ')}</span>}</div>
        <div><small>Esperado del período</small><strong>{money(r.expected)}</strong><span>{pct(r.collectedOfExpected, r.expected)}% ya pagado ({money(r.collectedOfExpected)})</span>
          <span className="rep-split">Turnos: {money(r.turns.collected)} de {money(r.turns.expected)} · Clases: {money(r.classes.amount)} de {money(r.classesExpected)}</span></div>
        <div className={r.debtTotal ? 'rep-bad' : ''}><small>Deuda vencida al cierre</small><strong>{money(r.debtTotal)}</strong><span>{r.debts.length} {r.debts.length === 1 ? 'deuda' : 'deudas'}</span></div>
      </section>

      <div className="rep-grid">
        <section>
          <h4>Turnos fijos</h4>
          <table className="rep-t"><tbody>
            <tr><td>Fechas del período</td><td>{r.fixed.total}</td></tr>
            <tr><td>Jugados</td><td>{r.fixed.played}</td></tr>
            <tr><td>Pagos</td><td>{r.fixed.full}</td></tr>
            <tr><td>Con deuda del titular</td><td>{r.fixed.late}</td></tr>
            <tr><td>Todavía a tiempo de pagar</td><td>{r.fixed.open}</td></tr>
            <tr><td>Liberados (sin pagar)</td><td>{r.fixed.released}</td></tr>
            <tr><td>Suspendidos por el club</td><td>{r.fixed.suspended}</td></tr>
          </tbody></table>
        </section>
        <section>
          <h4>Turnos únicos y clases</h4>
          <table className="rep-t"><tbody>
            <tr><td>Turnos únicos</td><td>{r.singles.count}</td></tr>
            <tr><td>Turnos únicos pagos</td><td>{r.singles.paid} · {money(r.singles.amount)}</td></tr>
            <tr><td>Clases del período</td><td>{r.classes.sessions}</td></tr>
            <tr><td>Alumnos anotados</td><td>{r.classes.students}</td></tr>
            <tr><td>Clases cobradas</td><td>{r.classes.paid} · {money(r.classes.amount)}</td></tr>
          </tbody></table>
          <h4>Ocupación por cancha</h4>
          <table className="rep-t"><tbody>
            {r.courts.map((c) => <tr key={c.id}><td>{c.name}</td><td>{pct(c.used, c.slots)}% <small>({c.used}/{c.slots})</small></td></tr>)}
          </tbody></table>
        </section>
      </div>

      <section className="rep-block">
        <h4>Quién debe al cierre</h4>
        {r.debts.length === 0 ? <p className="rep-empty">Nadie debe nada vencido.</p> : (
          <table className="rep-t rep-wide rep-debts">
            <thead><tr><th>Quién</th><th>Qué</th><th>Monto</th></tr></thead>
            <tbody>{owedText(r).map((d, i) => <tr key={i}><td>{d.who}</td><td>{d.what}</td><td>{money(d.amount)}</td></tr>)}
              <tr className="rep-total"><td>Total</td><td>{r.debts.length} {r.debts.length === 1 ? 'deuda' : 'deudas'}</td><td>{money(r.debtTotal)}</td></tr></tbody>
          </table>
        )}
      </section>

      <section className="rep-block">
        <h4>Cobros por día</h4>
        {days.length === 0 ? <p className="rep-empty">No hubo cobros en el período.</p> : (
          <table className="rep-t rep-wide">
            <thead><tr><th>Día</th><th>Efectivo</th><th>Mercado Pago</th><th>Total</th><th>Pagos</th></tr></thead>
            <tbody>{days.map((d) => <tr key={d.date}><td>{WEEKDAYS[fromIso(d.date).getDay()]} {dm(d.date)}</td><td>{money(d.cash)}</td><td>{money(d.mp)}</td><td>{money(d.cash + d.mp)}</td><td>{d.count}</td></tr>)}
            <tr className="rep-total"><td>Total</td><td>{money(r.cash)}</td><td>{money(r.mp)}</td><td>{money(r.total)}</td><td>{r.days.reduce((n, d) => n + d.count, 0)}</td></tr></tbody>
          </table>
        )}
      </section>
      <section className="rep-block rep-notes" aria-label="Cómo leer los números">
        <h4>Cómo leer los números</h4>
        <ul>{NOTES.map((n) => <li key={n}>{n}</li>)}</ul>
      </section>
      <footer className="rep-foot">Nexo 46 · Pádel · Reporte generado desde el Panel · {issued}</footer>
    </article>
  )
}

function toCsv(r: Report, issued: string) {
  const rows: (string | number)[][] = [
    ['Nexo 46', `Reporte ${r.kind === 'semana' ? 'semanal' : 'mensual'}`], ['Período', periodLabel(r)], ['Desde', dmy(r.from)], ['Hasta', dmy(r.to)], ['Emitido', dmy(iso(new Date()))], [],
    ['RESUMEN DE PLATA'], ['Concepto', 'Monto ($)'],
    ['Efectivo', r.cash], ['Mercado Pago', r.mp], ['Entró en caja', r.total], ['Devoluciones', r.refunds], ['Gastos y retiros de la caja', r.spent], [],
    ['Esperado del período', r.expected], ['Pagado de lo esperado', r.collectedOfExpected], ['% pagado', pct(r.collectedOfExpected, r.expected)],
    ['Turnos fijos y únicos: esperado', r.turns.expected], ['Turnos fijos y únicos: pagado', r.turns.collected], ['Clases: esperado', r.classesExpected], ['Clases: pagado', r.classes.amount],
    ['Deuda vencida al cierre', r.debtTotal], [],
    ['TURNOS, CLASES Y OCUPACIÓN'], ['Concepto', 'Cantidad'],
    ['Turnos fijos (fechas)', r.fixed.total], ['Jugados', r.fixed.played], ['Pagos', r.fixed.full], ['Con deuda del titular', r.fixed.late], ['A tiempo de pagar', r.fixed.open], ['Liberados', r.fixed.released], ['Suspendidos', r.fixed.suspended],
    ['Turnos únicos', r.singles.count], ['Turnos únicos pagos', r.singles.paid], ['Cobrado en turnos únicos ($)', r.singles.amount],
    ['Clases del período', r.classes.sessions], ['Alumnos anotados', r.classes.students], ['Clases cobradas', r.classes.paid], ['Cobrado clases ($)', r.classes.amount],
    ...r.courts.map((c) => [`Ocupación ${c.name} (%)`, pct(c.used, c.slots)]), [],
    ['QUIÉN DEBE AL CIERRE'], ['Quién', 'Qué', 'Monto ($)'], ...owedText(r).map((d) => [d.who, d.what, d.amount]),
    ['Total', `${r.debts.length} ${r.debts.length === 1 ? 'deuda' : 'deudas'}`, r.debtTotal], [],
    ['COBROS POR DÍA'], ['Fecha', 'Día', 'Efectivo ($)', 'Mercado Pago ($)', 'Total ($)', 'Pagos'],
    ...r.days.map((d) => [dmy(d.date), WEEKDAYS[fromIso(d.date).getDay()], d.cash, d.mp, d.cash + d.mp, d.count]),
    ['Total', '', r.cash, r.mp, r.total, r.days.reduce((n, d) => n + d.count, 0)], [],
    ['CÓMO LEER LOS NÚMEROS'], ...NOTES.map((n) => [n]),
  ]
  const cell = (c: string | number) => typeof c === 'number' ? String(c) : `"${(/^[=+\-@\t\r]/.test(c) ? `'${c}` : c).replace(/"/g, '""')}"`
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n')
}

export function Reports() {
  const s = useStore()
  const [kind, setKind] = useState<ReportKind>('semana')
  const [anchor, setAnchor] = useState(() => iso(new Date()))
  const [note, setNote] = useState('')
  const r = useMemo(() => buildReport(s, kind, anchor), [s, kind, anchor])
  const issued = new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })
  const thisPeriod = buildReportKey(kind, iso(new Date())) === buildReportKey(kind, anchor)
  const move = (n: number) => { setNote(''); setAnchor((a) => kind === 'semana' ? iso(addDays(fromIso(a), 7 * n)) : `${addMonths(a.slice(0, 7), n)}-01`) }

  useEffect(() => () => document.documentElement.classList.remove('rep-on'), [])

  const openTab = () => {
    const el = document.querySelector('.rep-print .rep-sheet'); if (!el) return false
    const css = [...document.styleSheets].map((sh) => { try { return [...sh.cssRules].map((x) => x.cssText).join('\n') } catch { return '' } }).join('\n')
    const html = `<!DOCTYPE html><html lang="es" class="rep-on rep-tab"><head><meta charset="utf-8"><base href="${location.href}"><title>Nexo 46 · ${periodLabel(r)}</title><style>${css}</style></head><body><p class="rep-tabnote">Si no se abrió la ventana de impresión, usá Ctrl+P (en la compu) o el menú del navegador → Imprimir, y elegí "Guardar como PDF".</p><div class="rep-print">${el.outerHTML}</div><script>addEventListener('load',()=>setTimeout(()=>print(),300))</script></body></html>`
    const w = window.open(URL.createObjectURL(new Blob([html], { type: 'text/html' })), '_blank')
    return !!w
  }
  const print = () => {
    setNote('')
    const framed = (() => { try { return window.self !== window.top } catch { return true } })()
    document.documentElement.classList.add('rep-on')
    const off = () => { document.documentElement.classList.remove('rep-on'); removeEventListener('afterprint', off) }
    addEventListener('afterprint', off)
    const t0 = performance.now()
    let failed = false
    try { window.print() } catch { failed = true }
    // Dentro de un visor (iframe con sandbox) print() puede volver al instante sin abrir nada: abrimos el reporte aparte
    if (failed || (framed && performance.now() - t0 < 150)) {
      off()
      if (!openTab()) setNote('Desde acá no se puede imprimir. Abrí el Panel en el navegador (fuera de esta vista) y tocá "Imprimir o guardar PDF" de nuevo, o descargá el Excel.')
      else setNote('Abrimos el reporte en una pestaña nueva. Si no aparece la ventana de impresión, usá Ctrl+P o el menú del navegador → Imprimir y elegí "Guardar como PDF".')
    }
  }
  const download = async () => {
    setNote('')
    const data = toCsv(r, issued)
    const filename = `nexo46-reporte-${kind}-${kind === 'mes' ? r.from.slice(0, 7) : r.from}.csv`
    const claude = (window as unknown as { claude?: { use?: (n: string) => Promise<DownloadsApi | null> } }).claude
    const api = claude?.use ? await claude.use('downloads').catch(() => null) : null
    if (api) {
      try { await api.save({ filename, data }) } catch (e) {
        const code = (e as { code?: string }).code
        if (code === 'host_unavailable') setNote('Desde esta app no se pueden guardar archivos. Abrilo en el navegador o en la compu.')
        else if (code !== 'declined') setNote('No se pudo descargar. Probá de nuevo en un rato.')
      }
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }))
    a.download = filename
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <section className="rep">
      <div className="rep-bar">
        <div className="rep-seg" role="group" aria-label="Período">
          {(['semana', 'mes'] as ReportKind[]).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setAnchor(iso(new Date())); setNote('') }}>{k === 'semana' ? 'Semana' : 'Mes'}</button>
          ))}
        </div>
        <div className="rep-nav">
          <button type="button" aria-label={kind === 'semana' ? 'Semana anterior' : 'Mes anterior'} onClick={() => move(-1)}><ChevronLeft size={20} /></button>
          <span aria-live="polite">{periodLabel(r)}{thisPeriod && <small> · {kind === 'semana' ? 'esta semana' : 'este mes'}</small>}</span>
          <button type="button" aria-label={kind === 'semana' ? 'Semana siguiente' : 'Mes siguiente'} onClick={() => move(1)}><ChevronRight size={20} /></button>
        </div>
      </div>
      <div className="rep-actions">
        <button type="button" className="rep-btn rep-main" onClick={print}><Printer size={18} /> Imprimir o guardar PDF</button>
        <button type="button" className="rep-btn" onClick={download}><FileSpreadsheet size={18} /> Descargar Excel</button>
      </div>
      {note && <p className="rep-note" role="status">{note}</p>}
      <div className="rep-preview"><Sheet r={r} issued={issued} /></div>
      {createPortal(<div className="rep-print" aria-hidden><Sheet r={r} issued={issued} /></div>, document.body)}
    </section>
  )
}
const buildReportKey = (k: ReportKind, d: string) => k === 'mes' ? d.slice(0, 7) : iso(addDays(fromIso(d), -((fromIso(d).getDay() + 6) % 7)))
