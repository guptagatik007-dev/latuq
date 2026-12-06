import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifestFilename: 'manifest.webmanifest',
      includeAssets: [
        'favicon.ico',
        'favicon.svg',
        'favicon-16.png',
        'favicon-32.png',
        'favicon-48.png',
        'apple-touch-icon.png',
        'og-tile-1200.png',
        'brand/mark-ink.svg',
        'brand/mark-light.svg',
        'animations/logo-intro.svg',
        'animations/logo-intro-dark.svg',
        'animations/loading.svg',
        'animations/loading-dark.svg',
      ],
      manifest: {
        name: 'Latuq',
        short_name: 'Latuq',
        description: 'Multi-stage daily task planner anchored to Google Calendar.',
        start_url: '/',
        display: 'standalone',
        theme_color: '#F6F4EF',
        background_color: '#F6F4EF',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
