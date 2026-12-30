import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// SINGLEFILE=1 genera un único index.html (para compartir la demo como archivo)
// En el archivo único no hay carpeta public/: se sacan los pedidos a /fonts, /favicon y la precarga (la fuente va embebida)
const singleSinPublic: Plugin = {
  name: 'single-sin-public',
  enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('fuentes.css')) return code.replace("url('/fonts/anton-400.woff2') format('woff2'), ", '')
  },
  transformIndexHtml(html) {
    return html.replace(/\s*<link rel="(?:icon|apple-touch-icon|preload)"[^>]*>/g, '')
  },
}
// LCP de la portada (R2-CELULAR-4): precarga la foto con su nombre final (solo en el build normal)
const precargaFoto: Plugin = {
  name: 'precarga-foto',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(_html, ctx) {
      if (ctx.path !== '/index.html') return // solo la portada muestra esa foto
      const f = Object.keys(ctx.bundle ?? {}).find((k) => /capa-jugadora-.*\.webp$/.test(k))
      return f ? [{ tag: 'link', attrs: { rel: 'preload', href: '/' + f, as: 'image', type: 'image/webp', fetchpriority: 'high' }, injectTo: 'head' }] : []
    },
  },
}
export default defineConfig({
  plugins: [react(), ...(process.env.SINGLEFILE ? [singleSinPublic, viteSingleFile()] : [precargaFoto])],
  // La demo sigue siendo index.html; /turno/ y /personal/ son las pantallas conectadas al servidor (etapa 2) y no entran en el archivo único
  build: process.env.SINGLEFILE ? {} : { rollupOptions: { input: ['index.html', 'turno/index.html', 'personal/index.html'] } },
  // Para mostrarla desde VS Code (pestaña Puertos): Vite rechaza direcciones que no conoce, se permite la de los túneles
  server: { allowedHosts: ['.devtunnels.ms'] },
  preview: { allowedHosts: ['.devtunnels.ms'] },
})
