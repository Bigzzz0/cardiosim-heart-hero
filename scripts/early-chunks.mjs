// Build step: tell the browser about the files behind each page's first dynamic import, and give
// the loading cards in index.html and game.html the list that their progress bar counts.
// index.html also gets the list of the room's files, which src/course/warmRoom.ts fetches early.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { transformWithEsbuild } from 'vite';

/** PatientRoomScene.preload() asks for these. Without a hint they would wait until the engine runs. */
const roomPictures = publicDir => [
  '/assets/clinic-motion/web/bg_sky_clouds.webp', '/assets/clinic-motion/bg_curtain_left.webp', '/assets/clinic-motion/bg_curtain_right.webp',
  ...readdirSync(publicDir + '/assets/patient-bed').filter(name => /^patient_(?!monitor|pillow)/.test(name)).map(name => '/assets/patient-bed/' + name),
];

/** The nurse who talks in the room. The room itself asks for her once its panels are drawn. */
const nursePictures = () => [...readFileSync('src/constants/assets.ts', 'utf8').matchAll(/'(\/assets\/nurse-2\/[^']+\.webp)'/g)].map(match => match[1]);

const kilobytes = bytes => Math.max(1, Math.round(bytes / 1024));

/** The chunk and every chunk it imports statically. */
export function chunkFiles(bundle, fileName, found = new Set()) {
  if (found.has(fileName) || !bundle[fileName]) return found;
  found.add(fileName);
  for (const next of bundle[fileName].imports ?? []) chunkFiles(bundle, next, found);
  return found;
}

/**
 * Runs in the page before anything else. Kept free of imports: it is inlined as text.
 * `share` is the part of the bar that belongs to downloads. The rest is the room's own start.
 */
export function trackBoot(shared, routes, share) {
  const query = new URLSearchParams(location.search);
  const route = query.get('backend-admin') === '1' ? 'admin' : query.get('backend') === '1' ? 'entry' : 'first';
  const own = routes[route] ?? routes.first;
  const weights = new Map(shared.concat(own));
  for (const [url] of own) {
    const link = document.createElement('link');
    const picture = url.endsWith('.webp');
    if (!picture) link.crossOrigin = '';
    if (url.endsWith('.js')) link.rel = 'modulepreload';
    else { link.rel = 'preload'; link.as = picture ? 'image' : 'style'; }
    link.href = url;
    document.head.append(link);
  }
  let total = 0, loaded = 0, room = 0;
  for (const size of weights.values()) total += size;
  const show = () => {
    const track = document.querySelector('.boot-track');
    if (!track) return;
    track.dataset.progress = '';
    track.style.setProperty('--boot', String(Math.min(1, loaded / total * share + room * (1 - share))));
  };
  try {
    new PerformanceObserver(list => {
      for (const { name } of list.getEntries()) {
        const { origin, pathname } = new URL(name, location.href);
        if (origin !== location.origin || !weights.has(pathname)) continue;
        loaded += weights.get(pathname);
        weights.delete(pathname);
      }
      show();
    }).observe({ type: 'resource', buffered: true });
  } catch { return; /* The sweeping bar stays. */ }
  addEventListener('cardiosim:boot', event => { room = event.detail; show(); });
  document.addEventListener('readystatechange', show, { once: true });
}

/** Pictures that a page already preloads by itself. */
const preloaded = html => [...html.matchAll(/<link rel="preload" as="image" href="(\/[^"]+)"/g)].map(match => match[1]);

export function earlyChunks({ publicDir = 'public' } = {}) {
  return {
    name: 'early-chunks',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      async handler(html, { bundle, filename }) {
        if (!bundle) return;
        const room = filename.endsWith('game.html');
        const weigh = file => {
          const { code, source } = bundle[file];
          return ['/' + file, kilobytes(gzipSync(code ?? source).length)];
        };
        const weighPicture = url => [url, kilobytes(statSync(publicDir + url).size)];
        const present = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map(match => match[1]).filter(file => bundle[file]);
        // Pictures the page already preloads come from public/ and are part of the same wait.
        const pictures = preloaded(html).map(weighPicture);
        const behind = source => {
          const chunk = Object.values(bundle).find(item => item.type === 'chunk' && Object.keys(item.modules).some(id => id.endsWith(source)));
          if (!chunk) throw new Error('No chunk for ' + source);
          const files = [...chunkFiles(bundle, chunk.fileName)];
          const styles = files.flatMap(file => [...bundle[file].viteMetadata?.importedCss ?? []]);
          return [...new Set([...styles, ...files])].filter(file => !present.includes(file));
        };
        const screen = source => behind(source).filter(file => !bundle[file].isEntry).map(weigh);
        const routes = room ? { first: [...screen('/src/game/main.tsx'), ...roomPictures(publicDir).map(weighPicture)] } : {
          first: screen('/components/stages/Stage0Landing.tsx'),
          entry: screen('/backend/BackendEntry.tsx'),
          admin: screen('/backend/AdminDashboard.tsx'),
        };
        const call = `(${trackBoot})(${JSON.stringify([...present.map(weigh), ...pictures])}, ${JSON.stringify(routes)}, ${room ? .9 : 1})`;
        const boot = '<script>' + (await transformWithEsbuild(call, 'boot.js', { minify: true, sourcemap: false })).code.trim() + '</script>';
        // The loading card in index.html must not wait for the course stylesheet, so that sheet
        // moves behind it. Module scripts still wait for every sheet before they run.
        const sheets = room ? [] : html.match(/\n?\s*<link rel="stylesheet" crossorigin href="\/assets\/[^"]+">/g) ?? [];
        for (const sheet of sheets) html = html.replace(sheet, sheet.replace('rel="stylesheet"', 'rel="preload" as="style"'));
        const roomFiles = room ? [] : [...new Set([...['/src/game/entry.ts', '/src/game/main.tsx'].flatMap(behind).map(file => '/' + file),
          ...preloaded(readFileSync('game.html', 'utf8')), ...roomPictures(publicDir), ...nursePictures()])];
        if (roomFiles.length) html = html.replace('</body>', () => `  <script type="application/json" id="room-files">${JSON.stringify(roomFiles)}</script>\n  </body>`);
        return html.replace('<meta charset="UTF-8" />', match => match + '\n    ' + boot)
          .replace('</body>', () => sheets.join('').replace(/^\n/, '') + '\n  </body>');
      },
    },
  };
}
