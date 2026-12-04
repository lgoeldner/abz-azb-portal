import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  // Fonts stay files: the server's CSP (default-src 'self') blocks data: fonts, and the wordmark font is under 4 kB
  build: { assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined) },
  server: {
    host: '127.0.0.1',
    port: 5173,
    allowedHosts: [process.env.PUBLIC_HOST ?? 'localhost'],
    proxy: { '/api': 'http://localhost:8080', '/auth': 'http://localhost:8080' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
