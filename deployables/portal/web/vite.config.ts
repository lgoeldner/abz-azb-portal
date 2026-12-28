import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'dev-favicon',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === '/favicon.svg') req.url = '/favicon-dev.svg';
          next();
        });
      },
    },
  ],
  optimizeDeps: {
    include: [
      '@milkdown/crepe/builder',
      '@milkdown/crepe/feature/*',
      '@milkdown/kit/plugin/upload',
      '@milkdown/kit/utils',
      '@milkdown/kit/preset/commonmark',
      '@milkdown/kit/preset/gfm',
    ],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    allowedHosts: [process.env.PUBLIC_HOST ?? 'localhost'],
    // Keep the browser's Host so Go's same-origin CSRF check sees localhost:5173.
    proxy: {
      '/api': { target: 'http://localhost:8080', changeOrigin: false },
      '/auth': { target: 'http://localhost:8080', changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
