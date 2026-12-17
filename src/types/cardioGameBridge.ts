import type { GameResult, GameTelemetry, StudentProfile } from './game';

export const GAME_RETURN_KEY = 'cardiosim.game.return.v1';

export interface PendingCaseResult {
  result: GameResult;
  elapsedSeconds: number;
  completionId?: string;
}

export interface CardioGameReturn {
  roundId?: string;
  gameStorageId?: string;
  roundRevision?: number;
  pendingResult?: PendingCaseResult;
  retryStage?: number;
  student: StudentProfile;
  telemetry: GameTelemetry;
}

function parseGameReturn(raw: string): CardioGameReturn | null {
  const data: unknown = JSON.parse(raw);
  if (typeof data !== 'object' || data === null) return null;
  const candidate = data as Partial<CardioGameReturn>;
  if (!candidate.student || typeof candidate.student.studentId !== 'string' || !candidate.telemetry || typeof candidate.telemetry !== 'object') return null;
  return candidate as CardioGameReturn;
}

export function readGameReturn(): CardioGameReturn | null {
  try {
    const raw = sessionStorage.getItem(GAME_RETURN_KEY);
    return raw ? parseGameReturn(raw) : null;
  } catch { return null; }
}

// Only for beginning a new launch in this tab. An existing game can still
// write its own handoff through writeGameReturn after checking its identity.
export function prepareFreshGameReturn(value: Omit<CardioGameReturn, 'pendingResult'>): 'ready' | 'pending' | 'unavailable' {
  try {
    const raw = sessionStorage.getItem(GAME_RETURN_KEY);
    if (raw && parseGameReturn(raw)?.pendingResult) return 'pending';
    sessionStorage.setItem(GAME_RETURN_KEY, JSON.stringify(value));
    return 'ready';
  } catch { return 'unavailable'; }
}

export function writeGameReturn(value: CardioGameReturn): boolean {
  try {
    sessionStorage.setItem(GAME_RETURN_KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function clearGameReturn(): boolean {
  try { sessionStorage.removeItem(GAME_RETURN_KEY); return true; }
  catch { return false; }
}

export function storageOwner(bridge:CardioGameReturn){
  const alias = typeof bridge.gameStorageId === 'string' && bridge.gameStorageId.trim() ? bridge.gameStorageId : undefined;
  const key=bridge.roundId?'round:'+(alias ?? bridge.roundId):bridge.student.studentId;
  return bridge.retryStage?key+':retry:'+bridge.retryStage:key;
}
