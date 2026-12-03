import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [react(), tailwindcss(), VitePWA({
    strategies: 'generateSW', filename: 'sw.js', injectRegister: null,
    registerType: 'autoUpdate', devOptions: { enabled: false }, manifest: false,
    workbox: {
      // Nada de API, dados de empresas ou HTML precacheado.
      globPatterns: ['assets/*.{js,css,woff2}', 'icon-*.png', 'apple-touch-icon.png', 'brasao-niteroi.png', 'favicon-32.png'],
      maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      navigateFallback: null, cleanupOutdatedCaches: true, clientsClaim: true, skipWaiting: true,
      runtimeCaching: [{
        urlPattern: ({ request, url }) => request.mode === 'navigate' && url.origin === self.location.origin && !/^\/(?:~oauth|api|auth)(?:\/|$)/.test(url.pathname),
        handler: 'NetworkFirst', options: { networkTimeoutSeconds: 5 },
      }],
    },
  })],
  server: {
    port: 5173,
    // Mesmo repasse do vercel.json, para o cruzamento com a Anatel em desenvolvimento.
    proxy: {
      '/anatel/niteroi.json': {
        target: 'https://netranking-rj.labdados.org', changeOrigin: true,
        rewrite: () => '/data/municipios/niteroi.json',
      },
    },
  },
  build: { outDir: 'dist', sourcemap: true },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
} as any);
