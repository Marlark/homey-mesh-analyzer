import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Homey opens the page in a frame without allow-same-origin. A module script, and
 * a stylesheet with crossorigin, then need CORS headers that Homey may not send.
 * A classic script needs none, so the page is built as one file without modules.
 */
const classicScript = () => ({
  name: 'classic-script',
  enforce: 'post',
  transformIndexHtml: (html) => html
    .replace(/<script type="module" crossorigin src=/g, '<script defer src=')
    .replace(/<link rel="stylesheet" crossorigin /g, '<link rel="stylesheet" '),
});

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), classicScript()],
  build: {
    outDir: '../settings',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    modulePreload: false,
    rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } },
  },
  // The translations in ../locales are shared with the Homey app.
  server: { fs: { allow: ['..'] } },
});
