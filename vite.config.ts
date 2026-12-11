import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Agent OS',
        short_name: 'Agent OS',
        description: 'An agent-first shell. Set up once; it composes itself around you.',
        start_url: '/',
        // Kiosk/standalone: no browser chrome. ChromeOS kiosk mode launches this URL fullscreen.
        display: 'fullscreen',
        display_override: ['fullscreen', 'standalone'],
        orientation: 'any',
        background_color: '#f3f6fa',
        theme_color: '#1f3a5f',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: {
        // Shell is cached; model calls are network-only and fall back to the heuristic provider offline.
        globPatterns: ['**/*.{js,css,html,svg}'],
        navigateFallback: '/index.html',
      },
    }),
  ],
})
