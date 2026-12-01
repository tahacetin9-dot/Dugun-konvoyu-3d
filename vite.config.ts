import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Göreli yol: GitHub Pages alt klasöründe (kullanici.github.io/repo/) ve sunucuda aynı derleme çalışır
  base: './',
  plugins: [react()],
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(5, 16).replace('T', ' ')) },
  server: {
    host: true,
    port: 5173,
    proxy: { '/ws': { target: 'ws://localhost:8787', ws: true }, '/api': 'http://localhost:8787' },
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
});
