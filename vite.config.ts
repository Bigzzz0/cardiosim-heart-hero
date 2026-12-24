import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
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
export default defineConfig({
  plugins: [publicWorkbookGuard(), react(), preloadGameRoomChunks()],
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
