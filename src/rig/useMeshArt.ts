import { useEffect, useState, useSyncExternalStore } from 'react';
import { observeReducedMotion, reducedMotion } from '../course/preferences';
import { meshSupported } from './meshStage';

/** The bending art is for players who want motion, on machines that can draw it. Everyone else keeps the layered SVG. */
export function useMeshMotion() {
  const reduced = useSyncExternalStore(observeReducedMotion, reducedMotion, () => true);
  return !reduced && meshSupported();
}

const loaded = new Map<string, Promise<HTMLImageElement>>();
const ready = new Map<string, HTMLImageElement>();
function picture(url: string) {
  let wait = loaded.get(url);
  if (!wait) {
    const image = new Image();
    image.src = url;
    wait = image.decode().then(() => { ready.set(url, image); return image; });
    wait.catch(() => loaded.delete(url));
    loaded.set(url, wait);
  }
  return wait;
}

/** All pictures of one figure, or undefined until every one is here. `failed` asks for the plain art instead. */
export function useMeshArt(art: Readonly<Record<string, string>>, ids: readonly string[], wanted: boolean) {
  const have = () => ids.every(id => ready.has(art[id])) ? Object.fromEntries(ids.map(id => [id, ready.get(art[id])!])) : undefined;
  const [images, setImages] = useState(have);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!wanted || images || failed) return;
    let live = true;
    Promise.all(ids.map(id => picture(art[id]))).then(() => { if (live) setImages(have()); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [wanted, images, failed]);
  return { images, failed };
}
