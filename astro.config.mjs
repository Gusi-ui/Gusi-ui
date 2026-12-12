import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import AstroPWA from '@vite-pwa/astro';

export default defineConfig({
  site: 'https://alamia.es',
  trailingSlash: 'always',
  compressHTML: true,
  integrations: [
    react(),
    sitemap({
      filter: (page) => {
        const noindexPaths = [
          '/admin/',
          '/checkout/',
          '/gracias/',
          '/mantenimiento/gestionar/',
          '/proyectos-ejemplo/',
          '/soporte/',
        ];
        return !noindexPaths.some((path) => page.includes(path));
      },
    }),
    AstroPWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'alamia',
        short_name: 'alamia',
        description: 'Webs, correo y soporte para tu negocio',
        lang: 'es',
        background_color: '#ffffff',
        theme_color: '#1d5b9e',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,ico,png,jpg,jpeg,svg,webp,avif,woff2}'],
        navigateFallback: null,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
    build: {
      cssMinify: true,
    },
  },
});
