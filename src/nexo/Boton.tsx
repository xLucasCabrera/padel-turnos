import { ArrowRight, type LucideIcon } from 'lucide-react'
import type { JSX, ReactNode } from 'react'

export type Icono = LucideIcon | ((p: { size?: number }) => JSX.Element)

/** El adentro del botón principal: ícono, texto y flecha. Sirve para <a> y para <button>. */
export const Dentro = ({ icono: I, children, flecha = true }: { icono: Icono; children: ReactNode; flecha?: boolean }) =>
  <><i className="nx-cta-i" aria-hidden><I size={24} /></i><span>{children}</span>{flecha && <ArrowRight size={22} aria-hidden />}</>

/** El adentro de los botones que llevan a otra pantalla (`nx-ir`): barra cortada en diagonal con el texto grande y la flecha en la punta verde (Lucas, 30/12). */
export const Corte = ({ children }: { children: ReactNode }) =>
  <span className="nx-ir-c"><b>{children}</b><i aria-hidden><svg viewBox="0 0 48 24" fill="none" stroke="currentColor" strokeWidth="3.2"><path d="M0 12h44M34 2l10 10-10 10" /></svg></i></span>
