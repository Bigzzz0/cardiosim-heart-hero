import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { earlyChunks } from './scripts/early-chunks.mjs';
import { eagerStyles } from './scripts/eager-styles.mjs';
import { publicWorkbookGuard } from './scripts/privacy/public-workbooks.mjs';

/**
 * game.html gates room execution behind entry.ts's dynamic import('./main').
 * Preloading the dynamically imported JS/CSS chunks removes the serial
 * waterfall without evaluating main.tsx before the handoff check passes.
 */
function preloadGameRoomChunks(): Plugin {
  const gamePrefetchAssets = new Set<string>();
  return {
    name: 'preload-game-room-chunks',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle || !ctx.chunk) return html;
        const collectGameAssets = () => {
          const visited = new Set<string>();
          const scripts: string[] = [];
          const styles: string[] = [];
          const walk = (fileName: string) => {
            if (visited.has(fileName)) return;
            visited.add(fileName);
            const item = ctx.bundle![fileName];
            if (!item || item.type !== 'chunk') return;
            scripts.push(fileName);
            const meta = (item as { viteMetadata?: { importedCss?: Set<string> } }).viteMetadata;
            if (meta?.importedCss) {
              for (const css of meta.importedCss) {
                if (!styles.includes(css)) styles.push(css);
              }
            }
            for (const dep of item.imports) walk(dep);
          };
          const gameEntry = Object.values(ctx.bundle!).find(
            item => item.type === 'chunk' && item.isEntry && item.name === 'game',
          );
          if (gameEntry && gameEntry.type === 'chunk') {
            walk(gameEntry.fileName);
            for (const dyn of gameEntry.dynamicImports) walk(dyn);
          }
          return { scripts, styles };
        };

        if (ctx.filename.endsWith('game.html')) {
          const { scripts, styles } = collectGameAssets();
          for (const file of [...scripts, ...styles]) gamePrefetchAssets.add(`/${file}`);
          const tags = [
            ...scripts
              .filter(file => !html.includes(`/${file}`))
              .map(file => ({
                tag: 'link',
                attrs: { rel: 'modulepreload', crossorigin: '', href: `/${file}` },
                injectTo: 'head' as const,
              })),
            ...styles
              .filter(file => !html.includes(`/${file}`))
              .map(file => ({
                tag: 'link',
                attrs: { rel: 'preload', as: 'style', crossorigin: '', href: `/${file}` },
                injectTo: 'head' as const,
              })),
          ];
          return tags.length ? { html, tags } : html;
        }

        if (ctx.filename.endsWith('index.html')) {
          const { scripts, styles } = collectGameAssets();
          // Exclude chunks already loaded by index.html so prefetch only targets room-specific bundles.
          const roomOnly = [...scripts, ...styles]
            .map(file => `/${file}`)
            .filter(href => !html.includes(href));
          // Prioritize heavy room chunks (Phaser + main JS/CSS) first.
          roomOnly.sort((a, b) => {
            const rank = (u: string) =>
              u.includes('/phaser-') ? 0 : u.includes('/main-') && u.endsWith('.js') ? 1 : u.includes('/main-') ? 2 : 3;
            return rank(a) - rank(b);
          });
          if (!roomOnly.length) return html;
          return {
            html,
            tags: [{
              tag: 'meta',
              attrs: { name: 'cardiosim-game-prefetch', content: roomOnly.join(',') },
              injectTo: 'head' as const,
            }],
          };
        }

        return html;
      },
    },
  };
}

// https://vitejs.dev/config/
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
  plugins: [publicWorkbookGuard(), eagerStyles, react(), slimPhaser, earlyChunks(), preloadGameRoomChunks()],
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
