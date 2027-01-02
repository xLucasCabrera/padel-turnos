import { fmtDay, lateTurns, madeHere, missingParts, missText, money, oweOn, slotDate, slotOver, startOfWeek, timeOn, turnDates, turnStatus, type useStore } from './store'

/** Solo si este celular ya reservó: su próximo turno y si está pago. */
export function myTurn(s: ReturnType<typeof useStore>) {
  const now = new Date()
  const all = s.bookings.filter(madeHere).flatMap((b) => {
    const late = lateTurns(s, b, now)[0]
    const d = late ?? turnDates(b, startOfWeek(now), 5).find((x) => !slotOver(x, timeOn(b, x), 90, now) && ['open', 'confirmed'].includes(turnStatus(s, b, x, now)))
    if (!d) return []
    const miss = missingParts(s.payments, b, d).length
    return [{ code: b.code, group: b.group, at: slotDate(d, timeOn(b, d)), when: `${fmtDay(d).toLowerCase()} ${timeOn(b, d)}`, late: !!late,
      st: late ? `debés ${money(oweOn(s, b, d))}` : miss === 0 ? 'pagado' : missText(miss) }]
  })
  return all.sort((a, b) => Number(b.late) - Number(a.late) || +a.at - +b.at)[0] ?? null
}
