import { DatabaseSync } from 'node:sqlite';
import { v7 as createId } from 'uuid';
import { z } from 'zod';
import { defaultCategoryRecords } from '../shared/defaultCategories.ts';
import { storedRecordSchema, type StoredRecord } from '../shared/schemas.ts';

const metaRowSchema = z.object({
  database_id: z.string(),
  epoch: z.string(),
  revision: z.number(),
});
const contentRowSchema = z.object({ content: z.string() });

export type ServerState = { databaseId: string; epoch: string; revision: number };

export class RecordStore {
  readonly #database: DatabaseSync;

  constructor(filePath: string) {
    this.#database = new DatabaseSync(filePath);
    this.#database.exec('PRAGMA journal_mode = WAL');
    this.#database.exec('PRAGMA synchronous = FULL');
    this.#createTables();
  }

  #createTables(): void {
    this.runInTransaction(() => {
      this.#database.exec(`
        CREATE TABLE IF NOT EXISTS meta (
          single_row INTEGER PRIMARY KEY CHECK (single_row = 1),
          database_id TEXT NOT NULL,
          epoch TEXT NOT NULL,
          revision INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS records (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          revision INTEGER NOT NULL,
          account_id TEXT,
          to_account_id TEXT,
          category_id TEXT,
          content TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS records_revision ON records (revision);
        CREATE INDEX IF NOT EXISTS records_account ON records (account_id);
        CREATE INDEX IF NOT EXISTS records_to_account ON records (to_account_id);
        CREATE INDEX IF NOT EXISTS records_category ON records (category_id);
        CREATE TABLE IF NOT EXISTS applied_mutations (id TEXT PRIMARY KEY) WITHOUT ROWID;
      `);
      const existingMeta = this.#database.prepare('SELECT single_row FROM meta').get();
      if (existingMeta === undefined) {
        this.#database
          .prepare(
            'INSERT INTO meta (single_row, database_id, epoch, revision) VALUES (1, ?, ?, 0)',
          )
          .run(createId(), createId());
        for (const record of defaultCategoryRecords()) {
          this.saveRecord(record);
        }
      }
    });
  }

  // « IMMEDIATE » prend le verrou d'écriture d'emblée : deux requêtes ne s'entrelacent jamais.
  runInTransaction<Result>(action: () => Result): Result {
    this.#database.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      this.#database.exec('COMMIT');
      return result;
    } catch (error) {
      this.#database.exec('ROLLBACK');
      throw error;
    }
  }

  readState(): ServerState {
    const row = metaRowSchema.parse(this.#database.prepare('SELECT * FROM meta').get());
    return { databaseId: row.database_id, epoch: row.epoch, revision: row.revision };
  }

  findRecord(id: string): StoredRecord | undefined {
    const row = this.#database.prepare('SELECT content FROM records WHERE id = ?').get(id);
    if (row === undefined) {
      return undefined;
    }
    return parseContent(row);
  }

  listRecordsAfter(revision: number): StoredRecord[] {
    return this.#database
      .prepare('SELECT content FROM records WHERE revision > ? ORDER BY revision')
      .all(revision)
      .map(parseContent);
  }

  saveRecord(record: StoredRecord): void {
    this.#database.prepare('UPDATE meta SET revision = revision + 1').run();
    let accountId: string | null = null;
    let toAccountId: string | null = null;
    let categoryId: string | null = null;
    if (!record.deleted && record.kind === 'transaction') {
      accountId = record.data.accountId;
      if (record.data.type === 'transfer') {
        toAccountId = record.data.toAccountId;
      } else {
        categoryId = record.data.categoryId;
      }
    }
    this.#database
      .prepare(
        `INSERT OR REPLACE INTO records
          (id, kind, revision, account_id, to_account_id, category_id, content)
         VALUES (?, ?, (SELECT revision FROM meta), ?, ?, ?, ?)`,
      )
      .run(record.id, record.kind, accountId, toAccountId, categoryId, JSON.stringify(record));
  }

  isAccountUsed(accountId: string): boolean {
    const row = this.#database
      .prepare('SELECT 1 FROM records WHERE account_id = ? OR to_account_id = ? LIMIT 1')
      .get(accountId, accountId);
    return row !== undefined;
  }

  isCategoryUsedByTransaction(categoryId: string): boolean {
    const row = this.#database
      .prepare('SELECT 1 FROM records WHERE category_id = ? LIMIT 1')
      .get(categoryId);
    return row !== undefined;
  }

  replaceAll(records: StoredRecord[], epoch: string): void {
    this.#database.prepare('DELETE FROM records').run();
    this.#database.prepare('UPDATE meta SET epoch = ?').run(epoch);
    for (const record of records) {
      this.saveRecord(record);
    }
  }

  // Renvoie false si la modification avait déjà été appliquée.
  markMutationApplied(mutationId: string): boolean {
    const result = this.#database
      .prepare('INSERT OR IGNORE INTO applied_mutations (id) VALUES (?)')
      .run(mutationId);
    return result.changes === 1;
  }

  close(): void {
    this.#database.close();
  }
}

function parseContent(row: unknown): StoredRecord {
  return storedRecordSchema.parse(JSON.parse(contentRowSchema.parse(row).content));
}
