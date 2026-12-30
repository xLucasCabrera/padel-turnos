import { useState } from 'react'
import { HelpCircle, RotateCcw } from 'lucide-react'
import { POLICIES, RULES_LEAD_H, actions, addDays, classPrice, fmtDay, fmtWhen, fromIso, iso, money, priceOn, useStore, type UnpaidPolicy } from '../store'
import { MoneyInput } from '../ui'
import { useMob } from './AdminLists'
import { ConfirmButton } from './AdminOps'

/** Ajustes de Canchas: precios del turno y de la clase, plazo para pagar y qué pasa si no pagan. */
export function AjustesCanchas() {
  const { settings } = useStore()
  return (
          <div className="settings">
          <label className="field">
            <span>Precio del turno (90 minutos)</span>
            <PriceInput key={settings.pricePerSlot} kind="turno" value={settings.pricePerSlot} />
            {/* MJ3-inicio-3 · Desde cuándo rige, con fecha (antes: "desde dentro de 3 días") */}
            <More><em className="hint">Se cobra turno por turno: {money(settings.pricePerSlot)}, en un solo pago. {(() => {
              const t = iso(new Date()), next = settings.priceHistory?.find((e) => e.since > t)
              const now = priceOn(settings, t)
              return next
                ? <>Hasta el {fmtDay(iso(addDays(fromIso(next.since), -1)))} se cobra {money(now)}; desde el <b>{fmtDay(next.since)}</b>, {money(next.price)}. Lo ya pagado no cambia.</>
                : <>Si lo cambiás hoy, el precio nuevo vale para los turnos desde el <b>{fmtDay(iso(addDays(new Date(), 3)))}</b>. Los turnos de antes y lo ya pagado siguen con {money(now)}.</>
            })()}</em></More>
          </label>

          <label className="field">
            <span>Precio de la clase (1 h 30, por persona)</span>
            <PriceInput key={classPrice(settings)} kind="clase" value={classPrice(settings)} />
          </label>

          <fieldset className="policy">
            <legend>Si a la hora límite el turno no está pago…</legend>
            <More>{(Object.keys(POLICIES) as UnpaidPolicy[]).map((k) => (
              <label key={k} className={`policy-opt ${settings.policy === k ? 'on' : ''}`}>
                <input type="radio" name="policy" checked={settings.policy === k} onChange={() => actions.settings({ policy: k })} />
                <div><strong>{POLICIES[k].title}</strong><small>{POLICIES[k].desc}</small></div>
              </label>
            ))}</More>
          </fieldset>

          <label className="field">
            <span>Plazo para pagar</span>
            <select value={settings.deadlineHours} onChange={(e) => actions.settings({ deadlineHours: Number(e.target.value) })}>
              {[2, 6, 12, 24, 48].map((h) => <option key={h} value={h}>Hasta {h} horas antes</option>)}
            </select>
            <More><em className="hint">Se cuenta antes de cada turno: con {settings.deadlineHours} h, un turno del sábado a las 20:00 se paga hasta el {settings.deadlineHours >= 24 ? `${settings.deadlineHours === 48 ? 'jueves' : 'viernes'} a las 20:00` : `sábado a las ${String(20 - settings.deadlineHours).padStart(2, '0')}:00`}. {settings.policy === 'release' ? 'A esa hora, si no está paga, la fecha se libera.' : 'A esa hora, si no está paga, queda a nombre del titular.'}</em></More>
          </label>

          <div className="note card">
            <HelpCircle size={18} />
            {/* MJ3-inicio-3 · Con fecha y hora concretas, y el cambio que todavía no rige */}
            {(() => {
              const pend = settings.rulesHistory?.filter((e) => +new Date(e.at) + RULES_LEAD_H * 3600_000 > Date.now()).at(-1)
              const from = fmtWhen(new Date(Date.now() + RULES_LEAD_H * 3600_000))
              return <More><p><strong>Cuándo rigen los cambios:</strong> la regla y el plazo valen para los turnos que empiezan 48 horas después del cambio. Si cambiás algo ahora, rige para los turnos desde el <b>{from} hs</b>; los de antes siguen con la regla anterior. Lo que ya venció o ya se liberó queda como estaba.
                {pend && <> <span className="mj3-pend">Último cambio ({POLICIES[pend.policy].title.toLowerCase()}, hasta {pend.deadlineHours} h antes): rige desde el {fmtWhen(new Date(+new Date(pend.at) + RULES_LEAD_H * 3600_000))} hs.</span></>}</p></More>
            })()}
          </div>

          <div className="settings-reset">
            <ConfirmButton className="btn btn-ghost-dark" yes="¿Borrar todo y reiniciar? Sí" onConfirm={() => actions.reset()}><RotateCcw size={16} /> Reiniciar datos de la demo</ConfirmButton>
          </div>
          </div>
  )
}

/** R22 · El precio no cambia al salir del campo: muestra desde cuándo rige y pide guardar. */
export function PriceInput({ value, kind }: { value: number; kind: 'turno' | 'clase' }) {
  const [draft, setDraft] = useState<number | ''>(value)
  const n = draft === '' ? 0 : draft, turno = kind === 'turno', id = `err-price-${kind}`
  const err = turno ? (n < 1000 ? 'Ingresá un precio de al menos $ 1.000.' : '')
    : n < 500 ? 'Ingresá un precio de al menos $ 500.' : ''
  const changed = n !== value
  const save = () => { if (!err && changed) actions.settings(turno ? { pricePerSlot: n } : { classPrice: n }) }
  return (
    <>
      <MoneyInput value={draft} onChange={setDraft} aria-invalid={!!err} aria-describedby={err ? id : undefined} enterKeyHint="done"
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } else if (e.key === 'Escape') setDraft(value) }} />
      {err && <em className="field-err" id={id} role="alert">{err}</em>}
      {changed && !err && (
        <span className="r22-price" role="status">
          <span>Pasa de {money(value)} a <b>{money(n)}</b>{turno ? '' : ' por persona'} desde el {fmtDay(iso(addDays(new Date(), 3)))}. Lo ya pagado no cambia.</span>
          <span className="mj3-row"><button type="button" className="btn btn-sm btn-primary" onClick={save}>Guardar precio</button><button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => setDraft(value)}>Cancelar</button></span>
        </span>
      )}
    </>
  )
}

/* PM3-2 Ajustes en el celular: los textos largos de las reglas en una línea con "Más info" plegado. En la compu se ven enteros. */
function More({ children }: { children: React.ReactNode }) {
  const mob = useMob()
  const [o, setO] = useState(false)
  if (!mob) return <>{children}</>
  return <div className={`pm3-more ${o ? 'on' : ''}`}>{children}<button type="button" className="pm3-more-btn" aria-expanded={o} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setO(!o) }}>{o ? 'Menos info' : 'Más info'}</button></div>
}
