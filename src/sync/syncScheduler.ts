import type { PocketbookDatabase } from '../data/database.ts';
import type { SyncOutcome } from './syncStatus.ts';
import { synchronizeOnce } from './synchronizeOnce.ts';
import { UnreachableError, type SyncTransport } from './transport.ts';

const POLLING_INTERVAL_MS = 5_000;

export type SyncScheduler = {
  requestSync: () => Promise<void>;
  start: () => () => void;
  getOutcome: () => SyncOutcome;
  subscribe: (listener: () => void) => () => void;
};

export function createSyncScheduler(
  database: PocketbookDatabase,
  transport: SyncTransport,
): SyncScheduler {
  const listeners = new Set<() => void>();
  let outcome: SyncOutcome = { type: 'never' };
  let runningSync: Promise<void> | null = null;
  let isAnotherRunNeeded = false;

  function publish(newOutcome: SyncOutcome): void {
    outcome = newOutcome;
    for (const listener of listeners) {
      listener();
    }
  }

  async function run(): Promise<void> {
    try {
      await synchronizeOnce(database, transport);
      publish({ type: 'success', at: Date.now() });
    } catch (error) {
      if (error instanceof UnreachableError) {
        publish({ type: 'unreachable' });
        return;
      }
      console.error('Échec de la synchronisation', error);
      const message = error instanceof Error ? error.message : 'Erreur inconnue.';
      publish({ type: 'refused', message });
    }
  }

  async function runUntilUpToDate(): Promise<void> {
    do {
      isAnotherRunNeeded = false;
      await run();
    } while (isAnotherRunNeeded);
  }

  function requestSync(): Promise<void> {
    if (runningSync) {
      isAnotherRunNeeded = true;
      return runningSync;
    }
    runningSync = runUntilUpToDate().finally(() => {
      runningSync = null;
    });
    return runningSync;
  }

  function start(): () => void {
    const syncNow = () => {
      void requestSync();
    };
    const goOffline = () => publish({ type: 'unreachable' });
    const interval = setInterval(syncNow, POLLING_INTERVAL_MS);
    window.addEventListener('online', syncNow);
    window.addEventListener('focus', syncNow);
    window.addEventListener('offline', goOffline);
    syncNow();
    return () => {
      clearInterval(interval);
      window.removeEventListener('online', syncNow);
      window.removeEventListener('focus', syncNow);
      window.removeEventListener('offline', goOffline);
    };
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return { requestSync, start, getOutcome: () => outcome, subscribe };
}
