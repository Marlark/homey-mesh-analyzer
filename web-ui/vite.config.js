import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: '../settings',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1000,
  },
  // The translations in ../locales are shared with the Homey app.
  server: { fs: { allow: ['..'] } },
});
