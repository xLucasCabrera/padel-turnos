/** La misma regla que `normPhone` de src/store.ts (la demo): 10 dígitos de Argentina, o "+" y el número completo de otro país. */
export function telefono(raw: string): string | null {
  let d = raw.replace(/\D/g, '')
  const mas = raw.trim().startsWith('+'), afuera = mas || d.startsWith('00')
  if (afuera && !mas) d = d.slice(2)
  if (afuera && !d.startsWith('54')) return /^[1-9]\d{7,14}$/.test(d) ? `+${d}` : null
  if (d.startsWith('54')) d = d.slice(2)
  if (d.startsWith('9') && d.length === 11) d = d.slice(1)
  if (d.startsWith('0')) d = d.slice(1)
  const m = d.match(/^(\d{2,4})15(\d{6,8})$/) // 11 15 5555 0101
  if (m && (m[1] + m[2]).length === 10) d = m[1] + m[2]
  return /^(11|[23]\d)\d{8}$/.test(d) ? d : null
}
