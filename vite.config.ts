import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// SINGLEFILE=1 genera un único index.html (para compartir la demo como archivo)
export default defineConfig({
  plugins: [react(), ...(process.env.SINGLEFILE ? [viteSingleFile()] : [])],
  // Para mostrarla desde VS Code (pestaña Puertos): Vite rechaza direcciones que no conoce, se permite la de los túneles
  server: { allowedHosts: ['.devtunnels.ms'] },
  preview: { allowedHosts: ['.devtunnels.ms'] },
})
