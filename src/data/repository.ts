import { v7 as createId } from 'uuid';
import { DEFAULT_CATEGORIES } from '../../shared/defaultCategories.ts';
import {
  findCategoryDeletionBlock,
  findDatasetProblem,
  findReferenceProblem,
  isAccountUsed,
  isCategoryUsedByTransaction,
} from '../../shared/integrity.ts';
import { datasetToRecords } from '../../shared/merge.ts';
import {
  datasetSchema,
  entityContentSchema,
  type Dataset,
  type EntityContent,
  type Mutation,
  type StoredRecord,
  type TransactionItem,
} from '../../shared/schemas.ts';
import {
  readMeta,
  readOutbox,
  readRecords,
  readRecordsById,
  type PocketbookDatabase,
  type SyncMeta,
} from './database.ts';

// Refus explicable à l'utilisateur, par opposition à une panne.
export class BusinessError extends Error {}

function nextTimestamp(meta: SyncMeta): number {
  // Toujours croissant, même si l'horloge de l'appareil recule.
  return Math.max(Date.now() + meta.clockOffset, meta.lastUpdatedAt + 1);
}

function writeTransaction<Result>(
  database: PocketbookDatabase,
  action: () => Promise<Result>,
): Promise<Result> {
  return database.transaction(
    'rw',
    [database.records, database.outbox, database.meta],
    action,
  );
}

function transactionsOf(records: StoredRecord[]): TransactionItem[] {
  const transactions: TransactionItem[] = [];
  for (const record of records) {
    if (!record.deleted && record.kind === 'transaction') {
      transactions.push({ id: record.id, data: record.data });
    }
  }
  return transactions;
}

async function enqueue(
  database: PocketbookDatabase,
  meta: SyncMeta,
  mutation: Mutation,
): Promise<void> {
  await database.outbox.add({ mutation });
  await database.meta.put({ ...meta, lastUpdatedAt: mutation.updatedAt });
}

function listReferencedIds(content: EntityContent): string[] {
  if (content.kind !== 'transaction') {
    return [];
  }
  if (content.data.type === 'transfer') {
    return [content.data.accountId, content.data.toAccountId];
  }
  return [content.data.accountId, content.data.categoryId];
}

async function saveContent(
  database: PocketbookDatabase,
  recordId: string,
  baseVersion: string | null,
  content: EntityContent,
): Promise<void> {
  const parsedContent = entityContentSchema.safeParse(content);
  if (!parsedContent.success) {
    throw new BusinessError('Certaines informations sont invalides. Rien n’a été enregistré.');
  }
  await writeTransaction(database, async () => {
    const recordById = await readRecordsById(database, [
      recordId,
      ...listReferencedIds(parsedContent.data),
    ]);
    const current = recordById.get(recordId);
    if (current?.deleted || (baseVersion !== null && !current)) {
      throw new BusinessError('Cet élément a été supprimé entre-temps. Rien n’a été enregistré.');
    }
    const problem = findReferenceProblem(parsedContent.data, current, (id) => recordById.get(id));
    if (problem === 'account-missing') {
      throw new BusinessError('Le compte choisi n’existe plus.');
    }
    if (problem === 'category-missing') {
      throw new BusinessError('La catégorie choisie n’existe plus.');
    }
    if (problem === 'invalid-change') {
      throw new BusinessError('Les comptes ou la catégorie ne correspondent pas à ce type.');
    }

    const meta = await readMeta(database);
    const mutationId = createId();
    const updatedAt = nextTimestamp(meta);
    await database.records.put({
      ...parsedContent.data,
      id: recordId,
      version: mutationId,
      updatedAt,
      deleted: false,
    });
    await enqueue(database, meta, {
      type: 'upsert',
      mutationId,
      epoch: meta.epoch,
      updatedAt,
      recordId,
      baseVersion,
      content: parsedContent.data,
    });
  });
}

export async function createRecord(
  database: PocketbookDatabase,
  content: EntityContent,
): Promise<string> {
  const recordId = createId();
  await saveContent(database, recordId, null, content);
  return recordId;
}

// « baseVersion » est la version affichée à l'ouverture du formulaire : elle révèle les conflits.
export async function updateRecord(
  database: PocketbookDatabase,
  recordId: string,
  baseVersion: string,
  content: EntityContent,
): Promise<void> {
  await saveContent(database, recordId, baseVersion, content);
}

export async function deleteRecord(
  database: PocketbookDatabase,
  recordId: string,
): Promise<void> {
  await writeTransaction(database, async () => {
    const { records } = await readRecords(database);
    const current = records.find((record) => record.id === recordId);
    if (!current || current.deleted) {
      return;
    }
    if (current.kind === 'account' && isAccountUsed(recordId, transactionsOf(records))) {
      throw new BusinessError('Ce compte a des opérations : il peut seulement être archivé.');
    }
    if (current.kind === 'category') {
      const isUsed = isCategoryUsedByTransaction(recordId, transactionsOf(records));
      const block = findCategoryDeletionBlock(recordId, current.data, isUsed);
      if (block === 'protected') {
        throw new BusinessError('Cette catégorie est indispensable : elle peut être renommée.');
      }
      if (block === 'transactions') {
        throw new BusinessError('Cette catégorie est utilisée par des opérations.');
      }
      if (block === 'budget') {
        throw new BusinessError('Cette catégorie a un budget : retirez-le d’abord.');
      }
    }

    const meta = await readMeta(database);
    const mutationId = createId();
    const updatedAt = nextTimestamp(meta);
    await database.records.put({
      id: recordId,
      kind: current.kind,
      version: mutationId,
      updatedAt,
      deleted: true,
    });
    await enqueue(database, meta, {
      type: 'delete',
      mutationId,
      epoch: meta.epoch,
      updatedAt,
      recordId,
      baseVersion: current.version,
      kind: current.kind,
    });
  });
}

export async function replaceAllData(
  database: PocketbookDatabase,
  dataset: Dataset,
): Promise<void> {
  const parsedDataset = datasetSchema.safeParse(dataset);
  if (!parsedDataset.success) {
    throw new BusinessError('Les données sont invalides. Rien n’a été remplacé.');
  }
  const problem = findDatasetProblem(parsedDataset.data);
  if (problem) {
    throw new BusinessError(`${problem} Rien n’a été remplacé.`);
  }
  await writeTransaction(database, async () => {
    const meta = await readMeta(database);
    const { entries } = await readOutbox(database);
    const mutationId = createId();
    const updatedAt = nextTimestamp(meta);
    await database.records.clear();
    await database.outbox.clear();
    await database.records.bulkPut(datasetToRecords(parsedDataset.data, mutationId, updatedAt));
    await enqueue(
      database,
      // L'identifiant du remplacement devient celui du nouveau jeu de données.
      { ...meta, epoch: mutationId },
      {
        type: 'replace',
        mutationId,
        epoch: meta.epoch,
        updatedAt,
        knownRevision: meta.revision,
        supersededVersions: entries.map((entry) => entry.mutation.mutationId),
        dataset: parsedDataset.data,
      },
    );
  });
}

export async function eraseAllData(database: PocketbookDatabase): Promise<void> {
  await replaceAllData(database, {
    accounts: [],
    categories: DEFAULT_CATEGORIES,
    transactions: [],
  });
}
