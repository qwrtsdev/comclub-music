import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const server = 'http://localhost:3000';

export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./web/src', import.meta.url)) } },
  build: { outDir: '../dist/web', emptyOutDir: true },
  server: {
    port: 5173,
    host: true,
    // in dev, Vite serves the pages and forwards the API and live updates to the Node server
    proxy: {
      '/api': server,
      '/socket.io': { target: server, ws: true },
    },
  },
});
