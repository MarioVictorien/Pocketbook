import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

function readPort(value: string | undefined, name: string): number {
  const port = Number(value)
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`Port invalide ou absent dans .env : ${name}`)
  }
  return port
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const frontPort = readPort(env.FRONT_PORT, 'FRONT_PORT')
  const serverPort = readPort(env.SERVER_PORT, 'SERVER_PORT')
  // Le front appelle /api en même origine : le proxy évite toute configuration CORS.
  const proxy = { '/api': { target: `http://localhost:${serverPort}`, changeOrigin: true } }

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg'],
        manifest: {
          name: 'Pocketbook',
          short_name: 'Pocketbook',
          description: 'Vos finances personnelles, avec ou sans réseau',
          lang: 'fr',
          theme_color: '#0f766e',
          background_color: '#0b1120',
          display: 'standalone',
          icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,woff2}'],
          navigateFallbackDenylist: [/^\/api\//],
        },
      }),
    ],
    server: { port: frontPort, strictPort: true, proxy },
    preview: { port: frontPort, strictPort: true, proxy },
  }
})
