import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { earlyChunks } from './scripts/early-chunks.mjs';
import { eagerStyles } from './scripts/eager-styles.mjs';
import { publicWorkbookGuard } from './scripts/privacy/public-workbooks.mjs';

/** Ship only the parts of Phaser the room uses (src/game/phaserRoom.js), without its sound manager and debugger. */
const slimPhaser = {
  name: 'slim-phaser',
  apply: 'build' as const,
  enforce: 'pre' as const,
  resolveId(id: string) {
    if (id === 'phaser') return fileURLToPath(new URL('./src/game/phaserRoom.js', import.meta.url));
  },
  transform(code: string, id: string) {
    // Phaser's own build drops optional features the same way: the flags are replaced before bundling.
    if (!id.includes('/node_modules/phaser/src/')) return;
    return { code: code.replace(/typeof (FEATURE_SOUND|PLUGIN_CAMERA3D|PLUGIN_FBINSTANT|WEBGL_DEBUG)\b/g, 'false'), map: null };
  },
};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [publicWorkbookGuard(), eagerStyles, react(), slimPhaser, earlyChunks()],
  build: {
    rollupOptions: {
      input: { app: 'index.html', game: 'game.html' },
      output: {
        // Keep the shared CommonJS helpers out of Phaser. Otherwise the
        // course imports the entire engine just to initialize React.
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (/\/node_modules\/(phaser|eventemitter3)\//.test(id) || id.endsWith('/src/game/phaserRoom.js')) return 'phaser';
          // Icons shared by two screens would otherwise become a request each.
          if (/\/node_modules\/lucide-react\//.test(id)) return 'icons';
        },
      }
    }
  },
  server: {
    port: 3000,
    open: false
  }
});
