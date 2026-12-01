/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/',
  // Local dev: the UI runs on Vite, the API on `npm run dev:api` (wrangler, port 8787).
  // The proxy adds the dev identity header that `wrangler dev` accepts when DEV_AUTH=true
  // (localhost only, see worker/auth.ts). Production never goes through this proxy.
  // POS_API_PORT points the proxy at another wrangler port (the e2e tests use their own, see playwright.config.ts).
  server: {
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.POS_API_PORT ?? '8787'}`,
        headers: { 'X-Test-Email': process.env.POS_DEV_EMAIL ?? 'dev@example.test' },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      // The service worker must never answer /api/* from cache (sync and auth go to the network),
      // nor /cdn-cgi/* (Cloudflare Access sets its sign-in cookie at /cdn-cgi/access/authorized;
      // answering that from cache leaves the user signed out in a loop).
      workbox: { navigateFallbackDenylist: [/^\/api\//, /^\/cdn-cgi\//] },
      // Behind Access the manifest needs the sign-in cookie, or the request is redirected and install fails.
      useCredentials: true,
      manifest: {
        name: 'Personal OS',
        short_name: 'Personal OS',
        description: 'Household tasks, projects and life admin',
        theme_color: '#2f5d50',
        background_color: '#f7f7f4',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
