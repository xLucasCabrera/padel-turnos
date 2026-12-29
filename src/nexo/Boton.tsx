import { ArrowRight, type LucideIcon } from 'lucide-react'
import type { JSX, ReactNode } from 'react'

export type Icono = LucideIcon | ((p: { size?: number }) => JSX.Element)

/** El adentro del botón principal: ícono, texto y flecha. Sirve para <a> y para <button>. */
export const Dentro = ({ icono: I, children, flecha = true }: { icono: Icono; children: ReactNode; flecha?: boolean }) =>
  <><i className="nx-cta-i" aria-hidden><I size={24} /></i><span>{children}</span>{flecha && <ArrowRight size={22} aria-hidden />}</>
