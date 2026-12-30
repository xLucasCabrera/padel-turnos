/** La montaña del logo, dibujada (Lucas, 30/12): va de fondo en la portada, detrás del título y de la jugadora.
 * Los trazos salen de logo-dark.webp, así que son los mismos del logo; en SVG se ve nítida en grande y no suma una foto. */
const CUERPO = 'M36.9 133L102.2 92L118.4 94.8L163.9 53.9L185.2 69.1L265.8 2.5L333.1 71L353.5 53L404.8 98.8L417.5 95.4L476.9 127.1L488.5 135L488.5 175L36.9 175Z'
const NIEVE = 'M135.1 127.1L136.1 128.1L177.1 107.0L228.4 136.1L176.5 88.6ZM268.5 48.6L291.5 107.0L292.9 85.9L314.8 109.6L352.5 135.0L295.9 68.9ZM488.5 135.0L476.9 127.1L417.5 95.4L404.8 98.8L353.5 53.0L333.1 71.0L265.8 2.5L185.2 69.1L163.9 53.9L118.4 94.8L102.2 92.0L36.9 133.0L38.0 134.0L104.5 103.2L125.6 105.6L164.4 64.5L193.6 89.8L192.8 84.4L231.8 47.9L222.1 73.9L222.9 75.9L262.0 14.6L264.8 13.5L329.9 75.0L326.6 78.0L311.8 68.9L341.1 111.6L342.1 110.6L335.9 91.5L342.5 82.2L348.6 78.9L363.6 90.8L354.5 74.8L353.8 64.5L355.2 63.2L405.8 104.6L415.5 104.0L416.5 111.6Z'
const VERDE = 'M407.8 104.9L416.2 110.8L415.5 104.1ZM347.5 79.2L342.5 82.4L336.1 89.9L341.8 109.5L342.9 108.9L343.1 94.1L346.4 93.4ZM164.6 65.0L151.2 77.4L123.9 108.1L105.0 103.2L94.9 109.0L117.2 115.2L111.0 124.8L112.0 125.9L140.4 105.0L156.5 84.8L164.9 95.4ZM354.4 63.6L355.1 76.2L365.1 92.9L399.4 118.8ZM223.2 59.0L193.6 86.9L195.2 91.6L213.9 111.2L214.9 110.1L205.9 91.1ZM264.2 13.8L260.1 17.6L219.9 80.0L218.8 83.9L238.8 64.4L263.6 36.0L280.6 46.6L264.6 23.6Z'

export const Montana = () => (
  <svg className="ld-monte" data-capa aria-hidden viewBox="30 0 465 175">
    <defs>
      <linearGradient id="mt-c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3b434a" /><stop offset=".8" stopColor="#1d2023" stopOpacity="0" /></linearGradient>
    </defs>
    <path fill="url(#mt-c)" d={CUERPO} />
    <path className="is-nieve" d={NIEVE} />
    <path className="is-verde" d={VERDE} />
  </svg>
)
