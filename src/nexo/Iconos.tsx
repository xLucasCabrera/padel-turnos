/* Los íconos que lucide no trae, con el mismo trazo. */
type P = { size?: number }
const Svg = ({ size = 24, children }: P & { children: React.ReactNode }) =>
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
export const Pala = (p: P) => <Svg {...p}><path d="M9.2 15.6C5.2 13.4 4.4 8 7.6 4.9c3-2.9 8-2.4 10.6.8 2.7 3.400 1.400 8.300-2.500 9.900-2.300.9-4.200.9-6.500 0Z" /><path d="m9.200 15.600-4.700 5.400" strokeWidth={3} /><path d="M10 8h.01M13.500 7h.01M11.500 11h.01M15 10.500h.01" /></Svg>
export const Instagram = (p: P) => <Svg {...p}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17.300 6.700h.01" /></Svg>
export const WhatsApp = (p: P) => <Svg {...p}><path d="M3.500 20.500 4.700 16A9 9 0 1 1 8 19.300Z" /><path d="M9 8.300c-.4 3.400 3.300 7 6.700 6.700l.6-1.800-2.200-1-1 .9c-1-.5-1.700-1.200-2.200-2.200l.9-1-1-2.200Z" strokeWidth={1.600} /></Svg>
