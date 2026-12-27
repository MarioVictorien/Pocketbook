import { RecordStore } from '../server/recordStore.ts';
import { createApp } from '../server/app.ts';
import type { LiveRecord, SyncRequest, SyncResponse } from '../shared/schemas.ts';
import { PocketbookDatabase, readRecords } from '../src/data/database.ts';
import { synchronizeOnce } from '../src/sync/synchronizeOnce.ts';
import {
  createHttpTransport,
  UnreachableError,
  type SyncTransport,
} from '../src/sync/transport.ts';

export type TestServer = { store: RecordStore; transport: SyncTransport };

// Le vrai serveur, sur une base en mémoire, appelé sans passer par le réseau.
export function startTestServer(): TestServer {
  const store = new RecordStore(':memory:');
  const app = createApp({ store, timeZone: 'Indian/Antananarivo', now: Date.now });
  const transport = createHttpTransport(async (url, init) => app.request(url, init));
  return { store, transport };
}

let deviceCount = 0;

export function createDevice(): PocketbookDatabase {
  deviceCount += 1;
  return new PocketbookDatabase(`appareil-${deviceCount}-${Date.now()}`);
}

export async function syncAll(server: TestServer, ...devices: PocketbookDatabase[]): Promise<void> {
  // Deux passages : le premier envoie tout, le second distribue ce que les autres ont envoyé.
  for (const device of [...devices, ...devices]) {
    await synchronizeOnce(device, server.transport);
  }
}

export function dropResponseOnce(transport: SyncTransport): SyncTransport {
  let isDropped = false;
  return async (request: SyncRequest): Promise<SyncResponse> => {
    const response = await transport(request);
    if (!isDropped) {
      isDropped = true;
      throw new UnreachableError('coupure après traitement');
    }
    return response;
  };
}

export async function snapshot(device: PocketbookDatabase): Promise<unknown[]> {
  const { records } = await readRecords(device);
  return records.sort((left, right) => (left.id < right.id ? -1 : 1));
}

export async function liveRecords(device: PocketbookDatabase): Promise<LiveRecord[]> {
  const { records } = await readRecords(device);
  return records.filter((record) => !record.deleted);
}

export async function findLive(
  device: PocketbookDatabase,
  id: string,
): Promise<LiveRecord | undefined> {
  return (await liveRecords(device)).find((record) => record.id === id);
}

export async function listConflicts(device: PocketbookDatabase) {
  return (await liveRecords(device)).filter((record) => record.kind === 'conflict');
}
