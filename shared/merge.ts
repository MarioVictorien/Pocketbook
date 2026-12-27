import { fallbackCategoryId, SEED_VERSION } from './defaultCategories.ts';
import { findCategoryDeletionBlock, findReferenceProblem, type FindRecord } from './integrity.ts';
import type {
  Conflict,
  ConflictReason,
  Dataset,
  DeleteMutation,
  EntityContent,
  LiveRecord,
  ReplaceMutation,
  StoredRecord,
  UpsertMutation,
} from './schemas.ts';

export type MergeContext = {
  epoch: string;
  now: number;
  findRecord: FindRecord;
  isAccountUsed: (accountId: string) => boolean;
  isCategoryUsedByTransaction: (categoryId: string) => boolean;
};

export type MergeResult = {
  // Nouvel état à enregistrer, ou null si l'état du serveur ne change pas.
  record: StoredRecord | null;
  conflict: LiveRecord | null;
};

export function lostConflictId(mutationId: string): string {
  return `lost-${mutationId}`;
}

function overwrittenConflictId(mutationId: string): string {
  return `overwritten-${mutationId}`;
}

export function contentOf(record: StoredRecord | undefined): EntityContent | null {
  if (!record || record.deleted) {
    return null;
  }
  if (record.kind === 'account') {
    return { kind: 'account', data: record.data };
  }
  if (record.kind === 'category') {
    return { kind: 'category', data: record.data };
  }
  if (record.kind === 'transaction') {
    return { kind: 'transaction', data: record.data };
  }
  return null;
}

function sortKeys(_key: string, value: unknown): unknown {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return Object.fromEntries(
      Object.entries(value).sort(([left], [right]) => (left < right ? -1 : 1)),
    );
  }
  return value;
}

export function isSameContent(left: EntityContent | null, right: EntityContent | null): boolean {
  return JSON.stringify(left, sortKeys) === JSON.stringify(right, sortKeys);
}

function buildConflict(id: string, data: Conflict): LiveRecord {
  return {
    id,
    kind: 'conflict',
    version: id,
    updatedAt: data.createdAt,
    deleted: false,
    data,
  };
}

function reject(
  mutation: UpsertMutation | DeleteMutation,
  reason: ConflictReason,
  context: MergeContext,
): MergeResult {
  let discarded: EntityContent | null = null;
  if (mutation.type === 'upsert') {
    discarded = mutation.content;
  }
  const conflict = buildConflict(lostConflictId(mutation.mutationId), {
    recordId: mutation.recordId,
    reason,
    discarded,
    kept: contentOf(context.findRecord(mutation.recordId)),
    createdAt: context.now,
  });
  return { record: null, conflict };
}

function liveRecord(
  mutation: UpsertMutation,
  content: EntityContent,
  context: MergeContext,
): LiveRecord {
  return {
    ...content,
    id: mutation.recordId,
    version: mutation.mutationId,
    // Une horloge en avance ne doit pas gagner tous les conflits à venir.
    updatedAt: Math.min(mutation.updatedAt, context.now),
    deleted: false,
  };
}

function isNewerThan(mutation: UpsertMutation, current: StoredRecord, now: number): boolean {
  const updatedAt = Math.min(mutation.updatedAt, now);
  if (updatedAt !== current.updatedAt) {
    return updatedAt > current.updatedAt;
  }
  return mutation.mutationId > current.version;
}

function isBasedOn(mutation: UpsertMutation | DeleteMutation, current: StoredRecord): boolean {
  return mutation.baseVersion === current.version || current.version === SEED_VERSION;
}

function isStale(mutation: UpsertMutation | DeleteMutation, context: MergeContext): boolean {
  return mutation.epoch !== null && mutation.epoch !== context.epoch;
}

export function mergeUpsert(mutation: UpsertMutation, context: MergeContext): MergeResult {
  if (isStale(mutation, context)) {
    return reject(mutation, 'data-replaced', context);
  }
  const current = context.findRecord(mutation.recordId);
  if (current?.deleted) {
    return reject(mutation, 'deleted-elsewhere', context);
  }

  let content = mutation.content;
  const problem = findReferenceProblem(content, current, context.findRecord);
  if (problem === 'category-missing' && content.kind === 'transaction') {
    if (content.data.type !== 'transfer') {
      const categoryId = fallbackCategoryId(content.data.type);
      content = { kind: 'transaction', data: { ...content.data, categoryId } };
    }
  } else if (problem) {
    return reject(mutation, problem, context);
  }

  if (current && !isBasedOn(mutation, current)) {
    if (isSameContent(contentOf(current), content)) {
      return { record: liveRecord(mutation, content, context), conflict: null };
    }
    if (!isNewerThan(mutation, current, context.now)) {
      return reject(mutation, 'concurrent-edit', context);
    }
    const conflict = buildConflict(overwrittenConflictId(mutation.mutationId), {
      recordId: mutation.recordId,
      reason: 'concurrent-edit',
      discarded: contentOf(current),
      kept: content,
      createdAt: context.now,
    });
    return { record: liveRecord(mutation, content, context), conflict };
  }

  if (problem === 'category-missing') {
    const conflict = buildConflict(overwrittenConflictId(mutation.mutationId), {
      recordId: mutation.recordId,
      reason: 'category-missing',
      discarded: mutation.content,
      kept: content,
      createdAt: context.now,
    });
    return { record: liveRecord(mutation, content, context), conflict };
  }
  return { record: liveRecord(mutation, content, context), conflict: null };
}

export function mergeDelete(mutation: DeleteMutation, context: MergeContext): MergeResult {
  const current = context.findRecord(mutation.recordId);
  if (mutation.kind === 'conflict') {
    if (!current || current.deleted || current.kind !== 'conflict') {
      return { record: null, conflict: null };
    }
    return { record: tombstone(mutation, context), conflict: null };
  }
  if (isStale(mutation, context)) {
    // L'élément a déjà disparu avec les anciennes données : la suppression est satisfaite.
    if (!current || current.deleted) {
      return { record: null, conflict: null };
    }
    return reject(mutation, 'data-replaced', context);
  }
  if (!current) {
    return { record: tombstone(mutation, context), conflict: null };
  }
  if (current.deleted) {
    return { record: null, conflict: null };
  }
  if (current.kind !== mutation.kind) {
    return reject(mutation, 'invalid-change', context);
  }

  if (current.kind === 'account' && context.isAccountUsed(current.id)) {
    const archivedContent: EntityContent = {
      kind: 'account',
      data: { ...current.data, archived: true },
    };
    return {
      record: {
        ...archivedContent,
        id: current.id,
        version: mutation.mutationId,
        updatedAt: Math.min(mutation.updatedAt, context.now),
        deleted: false,
      },
      conflict: buildConflict(lostConflictId(mutation.mutationId), {
        recordId: current.id,
        reason: 'account-in-use',
        discarded: null,
        kept: archivedContent,
        createdAt: context.now,
      }),
    };
  }
  if (current.kind === 'category') {
    const isUsed = context.isCategoryUsedByTransaction(current.id);
    if (findCategoryDeletionBlock(current.id, current.data, isUsed)) {
      return reject(mutation, 'category-in-use', context);
    }
  }

  if (isBasedOn(mutation, current)) {
    return { record: tombstone(mutation, context), conflict: null };
  }
  // La suppression l'emporte sur une modification concurrente, qui reste consultable.
  return {
    record: tombstone(mutation, context),
    conflict: buildConflict(overwrittenConflictId(mutation.mutationId), {
      recordId: current.id,
      reason: 'deleted-elsewhere',
      discarded: contentOf(current),
      kept: null,
      createdAt: context.now,
    }),
  };
}

function tombstone(mutation: DeleteMutation, context: MergeContext): StoredRecord {
  return {
    id: mutation.recordId,
    kind: mutation.kind,
    version: mutation.mutationId,
    updatedAt: Math.min(mutation.updatedAt, context.now),
    deleted: true,
  };
}

export function datasetToRecords(
  dataset: Dataset,
  version: string,
  updatedAt: number,
): LiveRecord[] {
  const envelope = { version, updatedAt, deleted: false } as const;
  return [
    ...dataset.accounts.map(({ id, data }): LiveRecord => ({
      ...envelope,
      id,
      kind: 'account',
      data,
    })),
    ...dataset.categories.map(({ id, data }): LiveRecord => ({
      ...envelope,
      id,
      kind: 'category',
      data,
    })),
    ...dataset.transactions.map(({ id, data }): LiveRecord => ({
      ...envelope,
      id,
      kind: 'transaction',
      data,
    })),
  ];
}

// « unseenRecords » : ce que l'appareil qui remplace tout n'avait pas encore reçu.
export function mergeReplace(
  mutation: ReplaceMutation,
  unseenRecords: StoredRecord[],
  now: number,
): StoredRecord[] {
  const updatedAt = Math.min(mutation.updatedAt, now);
  const records = datasetToRecords(mutation.dataset, mutation.mutationId, updatedAt);
  const newRecordById = new Map(records.map((record) => [record.id, record]));
  const conflicts: LiveRecord[] = [];

  for (const unseenRecord of unseenRecords) {
    const isSeed = unseenRecord.version === SEED_VERSION;
    const isOwnChange = mutation.supersededVersions.includes(unseenRecord.version);
    const discarded = contentOf(unseenRecord);
    const kept = contentOf(newRecordById.get(unseenRecord.id));
    if (isSeed || isOwnChange || discarded === null || isSameContent(discarded, kept)) {
      continue;
    }
    conflicts.push(
      buildConflict(`replaced-${mutation.mutationId}-${unseenRecord.id}`, {
        recordId: unseenRecord.id,
        reason: 'data-replaced',
        discarded,
        kept,
        createdAt: now,
      }),
    );
  }
  return [...records, ...conflicts];
}
