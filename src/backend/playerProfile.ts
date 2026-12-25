const FULL_NAME_PREFIX = 'cardiosim.player.fullName.v1:';
const ACCOUNT_OWNER_PREFIX = 'cardiosim-account:';

export const MAX_PLAYER_NAME_LENGTH = 80;
export const DEFAULT_PLAYER_NAME = 'ผู้เล่น';

export function normalizePlayerFullName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_PLAYER_NAME_LENGTH);
}

export function playerFullNameKey(userId: string): string {
  return FULL_NAME_PREFIX + userId;
}

export function readPlayerFullName(userId: string | null | undefined): string {
  if (!userId) return '';
  try {
    const raw = localStorage.getItem(playerFullNameKey(userId));
    return raw ? normalizePlayerFullName(raw) : '';
  } catch {
    return '';
  }
}

export function writePlayerFullName(userId: string, fullName: string): string {
  const normalized = normalizePlayerFullName(fullName);
  if (!normalized) throw new Error('EMPTY_NAME');
  localStorage.setItem(playerFullNameKey(userId), normalized);
  return normalized;
}

export function playerFullNameFromOwner(owner: string | null | undefined): string {
  if (!owner || !owner.startsWith(ACCOUNT_OWNER_PREFIX)) return '';
  return readPlayerFullName(owner.slice(ACCOUNT_OWNER_PREFIX.length));
}

export function isAccountOwner(owner: string | null | undefined): boolean {
  return Boolean(owner && owner.startsWith(ACCOUNT_OWNER_PREFIX));
}
