/**
 * Stars for flair: combos and mini-games. They are a keepsake on this device and
 * never touch the case score, the certificate or anything sent to the server.
 */
export type BonusKey = `combo:${string}` | `mini:${string}`;
type Book = Partial<Record<BonusKey, number>>;

const prefix = 'cardiosim.bonusStars.v1:';
const listeners = new Set<() => void>();
let slot = prefix + 'guest';
let book: Book = {};

function read(): Book {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(slot) ?? '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([key, value]) =>
      /^(combo|mini):[\w-]{1,60}$/.test(key) && Number.isInteger(value) && value >= 1 && value <= 3).slice(0, 80));
  } catch { return {}; }
}

/** Point the book at the player whose round is open. Call once before the first render. */
export function openBonusStars(owner = '') {
  // Replaying one stage has its own checkpoint, but it is still the same player's book.
  slot = prefix + (owner.replace(/:retry:\d+$/, '') || 'guest');
  book = read();
  for (const listener of listeners) listener();
}

/** Keeps the best result. Returns how many new stars this attempt added. */
export function awardBonusStars(key: BonusKey, stars: number) {
  const best = Math.max(0, Math.min(3, Math.floor(stars)));
  const before = book[key] ?? 0;
  if (!Number.isFinite(best) || best <= before) return 0;
  book = { ...book, [key]: best };
  try { localStorage.setItem(slot, JSON.stringify(book)); }
  catch { /* The stars still show until this tab closes. */ }
  for (const listener of listeners) listener();
  return best - before;
}

export const bonusStarsFor = (key: BonusKey) => book[key] ?? 0;
export const bonusStarTotal = () => Object.values(book).reduce<number>((sum, value) => sum + (value ?? 0), 0);
export const bonusStarSnapshot = () => book;
export function onBonusStars(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
