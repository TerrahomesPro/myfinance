import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

// Η εφαρμογή σερβίρεται από το GitHub Pages στο /myfinance/ (D-025).
export default defineConfig({
  base: '/myfinance/',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'My Finance & TerraHomes',
        short_name: 'MF TerraHomes',
        lang: 'el',
        display: 'standalone',
        background_color: '#0E0F11',
        theme_color: '#0E0F11',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,wasm,png,svg}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  test: { environment: 'node' },
});
