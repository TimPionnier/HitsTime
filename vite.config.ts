import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { dailyShards } from './build/dailyShards';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        // New Year's Eve party game: its own page and bundle, not linked from the site.
        reveillon: 'reveillon/index.html',
      },
    },
  },
  server: {
    proxy: {
      // Same origin in dev, so that phones on the local network need no CORS entry.
      '/party-api': {
        target: 'http://127.0.0.1:8787',
        ws: true,
        rewrite: (path) => path.replace(/^\/party-api/, ''),
      },
    },
  },
  plugins: [react(), tailwindcss(), dailyShards()],
});
