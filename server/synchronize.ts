import { lostConflictId, mergeDelete, mergeReplace, mergeUpsert } from '../shared/merge.ts';
import type {
  DeleteMutation,
  ReplaceMutation,
  StoredRecord,
  SyncRequest,
  SyncResponse,
  UpsertMutation,
} from '../shared/schemas.ts';
import type { RecordStore } from './recordStore.ts';

export function synchronize(
  store: RecordStore,
  request: SyncRequest,
  now: number,
  timeZone: string,
): SyncResponse {
  // Une seule transaction : une coupure n'enregistre jamais une moitié de requête.
  return store.runInTransaction((): SyncResponse => {
    const initialState = store.readState();
    const isOtherDatabase =
      request.databaseId !== null && request.databaseId !== initialState.databaseId;
    const isAheadOfServer = request.databaseId !== null && request.revision > initialState.revision;
    if (isOtherDatabase || isAheadOfServer) {
      return { status: 'unknown-database', databaseId: initialState.databaseId };
    }

    const touchedRecordIds = new Set<string>();
    for (const mutation of request.mutations) {
      if (mutation.type !== 'replace') {
        touchedRecordIds.add(mutation.recordId);
      }
      if (!store.markMutationApplied(mutation.mutationId)) {
        continue;
      }
      if (mutation.type === 'replace') {
        applyReplace(store, mutation, now);
      } else {
        applyChange(store, mutation, now);
      }
    }

    const state = store.readState();
    const isFullState = request.databaseId === null || request.epoch !== state.epoch;
    const recordById = new Map<string, StoredRecord>();
    const missingRecordIds: string[] = [];
    for (const record of store.listRecordsAfter(isFullState ? 0 : request.revision)) {
      recordById.set(record.id, record);
    }
    for (const recordId of touchedRecordIds) {
      const record = store.findRecord(recordId);
      if (record) {
        recordById.set(recordId, record);
      } else {
        missingRecordIds.push(recordId);
      }
    }

    return {
      status: 'ok',
      databaseId: state.databaseId,
      epoch: state.epoch,
      revision: state.revision,
      isFullState,
      records: [...recordById.values()],
      missingRecordIds,
      acknowledgedMutationIds: request.mutations.map((mutation) => mutation.mutationId),
      timeZone,
      serverTime: now,
    };
  });
}

function applyChange(
  store: RecordStore,
  mutation: UpsertMutation | DeleteMutation,
  now: number,
): void {
  const context = {
    epoch: store.readState().epoch,
    now,
    findRecord: (id: string) => store.findRecord(id),
    isAccountUsed: (id: string) => store.isAccountUsed(id),
    isCategoryUsedByTransaction: (id: string) => store.isCategoryUsedByTransaction(id),
  };
  const result =
    mutation.type === 'upsert' ? mergeUpsert(mutation, context) : mergeDelete(mutation, context);
  if (result.record) {
    store.saveRecord(result.record);
  }
  if (result.conflict) {
    store.saveRecord(result.conflict);
  }
  removeSupersededConflict(store, mutation, now);
}

// Deux refus d'affilée du même appareil : seul le dernier contenu, le plus complet, est gardé.
function removeSupersededConflict(
  store: RecordStore,
  mutation: UpsertMutation | DeleteMutation,
  now: number,
): void {
  if (mutation.baseVersion === null) {
    return;
  }
  const previousConflict = store.findRecord(lostConflictId(mutation.baseVersion));
  if (previousConflict && !previousConflict.deleted) {
    store.saveRecord({
      id: previousConflict.id,
      kind: 'conflict',
      version: mutation.mutationId,
      updatedAt: now,
      deleted: true,
    });
  }
}

function applyReplace(store: RecordStore, mutation: ReplaceMutation, now: number): void {
  const isSameEpoch = mutation.epoch === store.readState().epoch;
  const unseenRecords = store.listRecordsAfter(isSameEpoch ? mutation.knownRevision : 0);
  store.replaceAll(mergeReplace(mutation, unseenRecords, now), mutation.mutationId);
}
