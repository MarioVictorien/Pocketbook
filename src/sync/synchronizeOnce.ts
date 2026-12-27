import { v7 as createId } from 'uuid';
import {
  MAX_MUTATIONS_PER_REQUEST,
  type Mutation,
  type StoredRecord,
  type SyncRequest,
  type SyncResponse,
} from '../../shared/schemas.ts';
import { SEED_VERSION } from '../../shared/defaultCategories.ts';
import { contentOf } from '../../shared/merge.ts';
import {
  readMeta,
  readOutbox,
  readRecords,
  type PocketbookDatabase,
  type SyncMeta,
} from '../data/database.ts';
import { SyncRefusedError, type SyncTransport } from './transport.ts';

type AcceptedResponse = Extract<SyncResponse, { status: 'ok' }>;

const MAX_ROUNDS = 200;
const SIGNIFICANT_CLOCK_CHANGE_MS = 2_000;

export async function synchronizeOnce(
  database: PocketbookDatabase,
  transport: SyncTransport,
): Promise<void> {
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const meta = await readMeta(database);
    const { entries, unreadableCount } = await readOutbox(database);
    const request: SyncRequest = {
      databaseId: meta.databaseId,
      epoch: meta.epoch,
      revision: meta.revision,
      mutations: entries.slice(0, MAX_MUTATIONS_PER_REQUEST).map((entry) => entry.mutation),
    };
    const response = await transport(request);
    if (response.status === 'unknown-database') {
      await requeueEverything(database, meta);
      continue;
    }
    const isApplied = await applyResponse(database, request, response);
    if (!isApplied) {
      continue;
    }
    if (unreadableCount > 0) {
      throw new SyncRefusedError(
        `Modifications illisibles sur cet appareil, qui ne peuvent pas partir : ${unreadableCount}.`,
      );
    }
    if ((await database.outbox.count()) === 0) {
      return;
    }
  }
  throw new SyncRefusedError('La synchronisation n’aboutit pas : trop d’allers-retours.');
}

function isSameSyncPoint(meta: SyncMeta, request: SyncRequest): boolean {
  return (
    meta.databaseId === request.databaseId &&
    meta.epoch === request.epoch &&
    meta.revision === request.revision
  );
}

// Renvoie false si un autre onglet ou un remplacement local a rendu la réponse périmée.
async function applyResponse(
  database: PocketbookDatabase,
  request: SyncRequest,
  response: AcceptedResponse,
): Promise<boolean> {
  return database.transaction(
    'rw',
    [database.records, database.outbox, database.meta],
    async () => {
      const meta = await readMeta(database);
      if (!isSameSyncPoint(meta, request)) {
        return false;
      }

      const acknowledgedIds = new Set(response.acknowledgedMutationIds);
      const { entries } = await readOutbox(database);
      const pendingRecordIds = new Set<string>();
      const acknowledgedSequences: number[] = [];
      for (const entry of entries) {
        if (acknowledgedIds.has(entry.mutation.mutationId)) {
          acknowledgedSequences.push(entry.sequence);
          continue;
        }
        if (entry.mutation.type !== 'replace') {
          pendingRecordIds.add(entry.mutation.recordId);
        }
        if (entry.mutation.epoch === null) {
          await database.outbox.put({
            ...entry,
            mutation: { ...entry.mutation, epoch: response.epoch },
          });
        }
      }
      if (acknowledgedSequences.length > 0) {
        await database.outbox.bulkDelete(acknowledgedSequences);
      }

      // Un élément encore en file garde sa valeur locale : le serveur tranchera au tour suivant.
      const isNotPending = (recordId: string) => !pendingRecordIds.has(recordId);
      if (response.isFullState) {
        const localIds = await database.records.toCollection().primaryKeys();
        await database.records.bulkDelete(localIds.filter(isNotPending));
      }
      const missingIds = response.missingRecordIds.filter(isNotPending);
      if (missingIds.length > 0) {
        await database.records.bulkDelete(missingIds);
      }
      const receivedRecords = response.records.filter((record) => isNotPending(record.id));
      if (receivedRecords.length > 0) {
        await database.records.bulkPut(receivedRecords);
      }

      await updateMeta(database, meta, response, receivedRecords);
      return true;
    },
  );
}

async function updateMeta(
  database: PocketbookDatabase,
  meta: SyncMeta,
  response: AcceptedResponse,
  receivedRecords: StoredRecord[],
): Promise<void> {
  let clockOffset = response.serverTime - Date.now();
  if (Math.abs(clockOffset - meta.clockOffset) < SIGNIFICANT_CLOCK_CHANGE_MS) {
    clockOffset = meta.clockOffset;
  }
  let lastUpdatedAt = meta.lastUpdatedAt;
  for (const record of receivedRecords) {
    lastUpdatedAt = Math.max(lastUpdatedAt, record.updatedAt);
  }
  const newMeta: SyncMeta = {
    key: 'sync',
    databaseId: response.databaseId,
    epoch: response.epoch,
    revision: response.revision,
    clockOffset,
    lastUpdatedAt,
    timeZone: response.timeZone,
  };
  if (JSON.stringify(newMeta) !== JSON.stringify(meta)) {
    await database.meta.put(newMeta);
  }
}

// Le serveur a perdu sa base ou l'a restaurée : l'appareil lui rend tout ce qu'il connaît.
async function requeueEverything(
  database: PocketbookDatabase,
  previousMeta: SyncMeta,
): Promise<void> {
  await database.transaction('rw', [database.records, database.outbox, database.meta], async () => {
    const meta = await readMeta(database);
    if (meta.databaseId !== previousMeta.databaseId) {
      return;
    }
    const { records } = await readRecords(database);
    await database.outbox.clear();
    for (const record of sortByDependency(records)) {
      const mutation = rebuildMutation(record);
      if (mutation) {
        await database.outbox.add({ mutation });
        await database.records.put({ ...record, version: mutation.mutationId });
      }
    }
    await database.meta.put({ ...meta, databaseId: null, epoch: null, revision: 0 });
  });
}

function sortByDependency(records: StoredRecord[]): StoredRecord[] {
  const rank = { account: 0, category: 0, transaction: 1, conflict: 2 };
  // Les suppressions passent en dernier, quand plus aucune opération ne dépend d'elles.
  const rankOf = (record: StoredRecord) => (record.deleted ? 3 : rank[record.kind]);
  return [...records].sort((left, right) => rankOf(left) - rankOf(right));
}

function rebuildMutation(record: StoredRecord): Mutation | null {
  const common = {
    mutationId: createId(),
    epoch: null,
    updatedAt: record.updatedAt,
    recordId: record.id,
    baseVersion: null,
  };
  if (record.deleted) {
    return { ...common, type: 'delete', kind: record.kind };
  }
  const content = contentOf(record);
  if (!content || record.version === SEED_VERSION) {
    return null;
  }
  return { ...common, type: 'upsert', content };
}
