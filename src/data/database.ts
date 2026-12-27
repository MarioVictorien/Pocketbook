import { Dexie, type Table } from 'dexie';
import { z } from 'zod';
import { isTimeZone } from '../../shared/dates.ts';
import { defaultCategoryRecords } from '../../shared/defaultCategories.ts';
import {
  mutationSchema,
  storedRecordSchema,
  type Mutation,
  type StoredRecord,
} from '../../shared/schemas.ts';

const syncMetaSchema = z.strictObject({
  key: z.literal('sync'),
  databaseId: z.string().nullable(),
  epoch: z.string().nullable(),
  revision: z.int().nonnegative(),
  // Écart entre l'horloge du serveur et celle de l'appareil, en millisecondes.
  clockOffset: z.int(),
  lastUpdatedAt: z.int().nonnegative(),
  timeZone: z.string().refine(isTimeZone).nullable(),
});

export type SyncMeta = z.infer<typeof syncMetaSchema>;

const outboxEntrySchema = z.strictObject({
  sequence: z.int(),
  mutation: mutationSchema,
});

export type OutboxEntry = z.infer<typeof outboxEntrySchema>;

const INITIAL_META: SyncMeta = {
  key: 'sync',
  databaseId: null,
  epoch: null,
  revision: 0,
  clockOffset: 0,
  lastUpdatedAt: 0,
  timeZone: null,
};

// Les lectures sont typées « unknown » : seul un schéma peut en faire une donnée de l'app.
export class PocketbookDatabase extends Dexie {
  records!: Table<unknown, string, StoredRecord>;
  outbox!: Table<unknown, number, { mutation: Mutation }>;
  meta!: Table<unknown, string, SyncMeta>;

  constructor(name = 'pocketbook') {
    super(name);
    this.version(1).stores({ records: 'id', outbox: '++sequence', meta: 'key' });
    this.on('populate', (transaction) => {
      transaction.table('records').bulkAdd(defaultCategoryRecords());
      transaction.table('meta').add(INITIAL_META);
    });
  }
}

export async function readMeta(database: PocketbookDatabase): Promise<SyncMeta> {
  const parsedMeta = syncMetaSchema.safeParse(await database.meta.get('sync'));
  if (parsedMeta.success) {
    return parsedMeta.data;
  }
  // Repartir de zéro provoque une resynchronisation complète, jamais une perte.
  return INITIAL_META;
}

export type LocalRecords = { records: StoredRecord[]; unreadableCount: number };

export async function readRecords(database: PocketbookDatabase): Promise<LocalRecords> {
  const records: StoredRecord[] = [];
  let unreadableCount = 0;
  for (const value of await database.records.toArray()) {
    const parsedRecord = storedRecordSchema.safeParse(value);
    if (parsedRecord.success) {
      records.push(parsedRecord.data);
    } else {
      unreadableCount += 1;
    }
  }
  return { records, unreadableCount };
}

// Lecture ciblée : enregistrer une opération ne doit pas relire tout l'historique.
export async function readRecordsById(
  database: PocketbookDatabase,
  ids: string[],
): Promise<Map<string, StoredRecord>> {
  const recordById = new Map<string, StoredRecord>();
  for (const value of await database.records.bulkGet(ids)) {
    const parsedRecord = storedRecordSchema.safeParse(value);
    if (parsedRecord.success) {
      recordById.set(parsedRecord.data.id, parsedRecord.data);
    }
  }
  return recordById;
}

export type LocalOutbox = { entries: OutboxEntry[]; unreadableCount: number };

export async function readOutbox(database: PocketbookDatabase): Promise<LocalOutbox> {
  const entries: OutboxEntry[] = [];
  let unreadableCount = 0;
  for (const value of await database.outbox.orderBy('sequence').toArray()) {
    const parsedEntry = outboxEntrySchema.safeParse(value);
    if (parsedEntry.success) {
      entries.push(parsedEntry.data);
    } else {
      unreadableCount += 1;
    }
  }
  return { entries, unreadableCount };
}
