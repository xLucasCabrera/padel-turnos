/** Cancha vista de arriba, acostada. La misma pieza en la portada (el turno partido en cuatro), en Reservar y en cada fecha.
    Los lugares van como en el resto de la web: 1 y 2 a la izquierda de la red, 3 y 4 a la derecha. */
export function CourtArt({ techada = false, parts = false, label }: { techada?: boolean; /** solo los 4 lugares, sin líneas de saque */ parts?: boolean; label?: string }) {
  return (
    <svg className={`v5-court ${techada ? 'is-techada' : ''}`} viewBox="0 0 120 60" aria-hidden focusable="false">
      <rect className="v5-floor" x="2" y="2" width="116" height="56" />
      <path className="v5-line" d={parts ? 'M2 30h116' : 'M22 3v54M98 3v54M22 30h76'} />
      {techada && <path className="v5-roof" d="M2 16 34 2M2 32 70 2M2 48 106 2M12 58 118 12M48 58l70-30M84 58l34-14" />}
      {/* Vidrios: enteros en la panorámica; con paredes en la techada */}
      <path className="v5-glass" d={techada ? 'M2 2h116v56H2z' : 'M22 2H2v56h20M98 2h20v56H98'} />
      <path className="v5-net" d="M60 0v60" />
      {label && <text className="v5-num" x="60" y="31" textAnchor="middle" dominantBaseline="central">{label}</text>}
    </svg>
  )
}

export type Quarter = { name: string; note: string; tone: 'paid' | 'due' | 'late' | 'free' }
/** La fecha abierta como cancha grande: quién juega en cada lugar y si ya pagó. */
export function CourtBoard({ cells }: { cells: Quarter[] }) {
  return (
    <div className="v5-board">
      {cells.map((c, i) => <span key={i} className={`v5-q is-${c.tone}`}><b>{c.name}</b><small>{c.note}</small></span>)}
      <i className="v5-bnet" aria-hidden />
    </div>
  )
}
