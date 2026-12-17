import type { GameplayEvent } from './sync';

const databaseName = 'cardiosim.backend.events.v1';
const collection = 'events';
const scopeIndex = 'scope';
const batchSize = 100;

type Entry = { scope: string; eventId: string; event: GameplayEvent };
export interface EventJournal {
  put(scope: string, event: GameplayEvent): Promise<void>;
  list(scope: string, limit?: number, afterEventId?: string): Promise<GameplayEvent[]>;
  count(scope: string): Promise<number>;
  removeAccepted(scope: string, sent: GameplayEvent[]): Promise<void>;
}

export class EventJournalConflict extends Error {
  constructor() {
    super('A different gameplay event already has this ID');
    this.name = 'EventJournalConflict';
  }
}

function validatedScope(scope: string) {
  if (scope === 'guest') return scope;
  if (typeof scope !== 'string' || !scope.startsWith('user:') || scope.length > 791)
    throw new TypeError('Invalid event owner scope');
  const encoded = scope.slice(5);
  const owner = decodeURIComponent(encoded);
  if (owner.length <= 262 && /^[A-Za-z0-9._:-]+$/.test(owner) && encoded === encodeURIComponent(owner)) return scope;
  throw new TypeError('Invalid event owner scope');
}

function slug(text: unknown, max = 128): text is string {
  return typeof text === 'string' && text.length <= max && /^[A-Za-z0-9._:-]+$/.test(text);
}

// Keep only the gameplay fields that are part of the sync protocol. In
// particular, an email, profile, notes or raw pointer trace never enters IDB.
function eventValue(e: GameplayEvent): GameplayEvent {
  const { eventId, roundId, attemptId, caseId, stageId, kind, itemId, targetId, atMs, reason } = e;
  if (!slug(eventId) || !slug(roundId) || (attemptId !== undefined && !slug(attemptId)) ||
      !['case-01', 'case-02'].includes(caseId) || !slug(stageId) ||
      !['wrong_target', 'wrong_confirmation', 'step_success'].includes(kind) ||
      !slug(itemId, 256) || !slug(targetId, 256) || !Number.isSafeInteger(atMs) || atMs < 1 || atMs > 8_640_000_000_000_000 ||
      (reason !== undefined && (kind !== 'wrong_target' || !['out_of_order', 'wrong_tool', 'wrong_target'].includes(reason))))
    throw new TypeError('Invalid gameplay event');
  return { eventId, roundId, attemptId, caseId, stageId, kind, itemId, targetId, atMs, reason };
}
const fingerprint = (event: GameplayEvent) => JSON.stringify(eventValue(event));

export function createEventJournal(factory?: IDBFactory): EventJournal {
  let connection: Promise<IDBDatabase> | undefined;
  function database() {
    if (connection) return connection;
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      let request: IDBOpenDBRequest;
      try { request = (factory ?? globalThis.indexedDB).open(databaseName, 1); }
      catch (error) { reject(error); return; }
      let blocked = false;
      request.onupgradeneeded = () => {
        request.result.createObjectStore(collection, { keyPath: ['scope', 'eventId'] })
          .createIndex(scopeIndex, 'scope');
      };
      request.onblocked = () => {
        blocked = true;
        reject(new Error('The gameplay journal is blocked by another page'));
      };
      request.onerror = () => reject(request.error ?? new Error('Cannot open gameplay journal'));
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => {
          db.close();
          if (connection === opening) connection = undefined;
        };
        db.onclose = () => { if (connection === opening) connection = undefined; };
        resolve(db);
      };
    }).catch(error => {
      if (connection === opening) connection = undefined;
      throw error;
    });
    connection = opening;
    return opening;
  }
  async function transaction<T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore, result: (value: T) => void, abort: (error: unknown) => void) => void,
  ): Promise<T> {
    const db = await database();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(collection, mode);
      let saved: T;
      let failure: unknown;
      tx.oncomplete = () => resolve(saved);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Gameplay journal transaction aborted'));
      function abort(error: unknown) { failure = error; tx.abort(); }
      try { action(tx.objectStore(collection), result => { saved = result; }, abort); }
      catch (error) { abort(error); }
    });
  }

  return {
    async put(inputScope, input) {
      const scope = validatedScope(inputScope);
      const event = eventValue(input);
      const eventId = event.eventId;
      return transaction<void>('readwrite', (store, _, abort) => {
        const read = store.get([scope, eventId]);
        read.onsuccess = () => {
          const row = read.result as Entry | undefined;
          try {
            if (!row) store.add({ scope, eventId, event } satisfies Entry);
            else if (fingerprint(row.event) !== fingerprint(event)) abort(new EventJournalConflict());
          } catch (error) { abort(error); }
        };
      });
    },
    async list(inputScope, limit = batchSize, afterEventId) {
      const scope = validatedScope(inputScope);
      if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError('Invalid gameplay journal batch size');
      if (afterEventId !== undefined && !slug(afterEventId)) throw new TypeError('Invalid last gameplay event ID');
      if (!limit) return [];
      return transaction<GameplayEvent[]>('readonly', (store, result) => {
        // The scope index and a compound primary-key range both sort by ID
        // inside this scope. Use the latter to skip a retained rejected row.
        const cap = Math.min(limit, batchSize);
        const read = afterEventId === undefined ? store.index(scopeIndex).getAll(scope, cap)
          : store.getAll(IDBKeyRange.bound([scope, afterEventId], [scope, '\uffff'], true, true), cap);
        read.onsuccess = () => result((read.result as Entry[]).map(row => row.event));
      });
    },
    async count(inputScope) {
      const scope = validatedScope(inputScope);
      return transaction<number>('readonly', (store, result) => {
        const read = store.index(scopeIndex).count(scope);
        read.onsuccess = () => result(read.result);
      });
    },
    async removeAccepted(inputScope, sent) {
      const scope = validatedScope(inputScope);
      if (sent.length > batchSize) throw new TypeError('Invalid gameplay journal batch size');
      if (!sent.length) return;
      const known = new Map<string, string>();
      for (const event of sent) {
        const hash = fingerprint(event);
        if (known.has(event.eventId) && known.get(event.eventId) !== hash) throw new EventJournalConflict();
        known.set(event.eventId, hash);
      }
      // Both the comparison and the deletion are inside the same read/write
      // transaction. Other tabs cannot overwrite an event during acknowledgment.
      return transaction<void>('readwrite', (store, _, abort) => {
        for (const [id, hash] of known) {
          const read = store.get([scope, id]);
          read.onsuccess = () => {
            const row = read.result as Entry | undefined;
            try {
              if (row && fingerprint(row.event) === hash) store.delete([scope, id]);
            } catch (error) { abort(error); }
          };
        }
      });
    },
  };
}
