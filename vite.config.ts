import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { publicWorkbookGuard } from './scripts/privacy/public-workbooks.mjs';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [publicWorkbookGuard(), react()],
  build: {
    rollupOptions: {
      input: { app: 'index.html', game: 'game.html' },
      output: {
        // Keep the shared CommonJS helpers out of Phaser. Otherwise the
        // course imports the entire engine just to initialize React.
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (id.includes('/node_modules/phaser/')) return 'phaser';
        },
      }
    }
  },
  server: {
    port: 3000,
    open: false
  }
});
