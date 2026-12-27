import Database from 'better-sqlite3'
import { shouldReplace } from '../shared/merge'
import { syncRecordSchema } from '../shared/schemas'
import type { SyncRecord } from '../shared/types'

export const INITIAL_GENERATION = 'initial'

export type RecordRow = { kind: string; id: string; version: string; deleted: number; data: string; seq: number }

export type SyncStore = {
  generation(): string
  cursor(): number
  applyChanges(records: readonly SyncRecord[]): void
  changesSince(cursor: number): SyncRecord[]
  replaceAll(generation: string, records: readonly SyncRecord[]): void
  close(): void
}

export function rowToRecord(row: RecordRow): SyncRecord | null {
  let data: unknown
  try {
    data = JSON.parse(row.data)
  } catch {
    return null
  }
  const parsed = syncRecordSchema.safeParse({
    kind: row.kind,
    id: row.id,
    version: row.version,
    deleted: row.deleted === 1,
    data,
  })
  if (!parsed.success) {
    return null
  }
  return parsed.data
}

/** Stockage serveur : une ligne par élément (dernière version connue) et un compteur de séquence. */
export function createStore(filename: string): SyncStore {
  const db = new Database(filename)
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS records (
      kind TEXT NOT NULL,
      id TEXT NOT NULL,
      version TEXT NOT NULL,
      deleted INTEGER NOT NULL,
      data TEXT NOT NULL,
      seq INTEGER NOT NULL,
      PRIMARY KEY (kind, id)
    );
    CREATE INDEX IF NOT EXISTS records_seq ON records (seq);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT OR IGNORE INTO meta (key, value) VALUES ('generation', '${INITIAL_GENERATION}'), ('seq', '0');
  `)

  const readMeta = db.prepare<[string], { value: string }>('SELECT value FROM meta WHERE key = ?')
  const writeMeta = db.prepare<[string, string]>('UPDATE meta SET value = ? WHERE key = ?')
  const readVersion = db.prepare<[string, string], { version: string }>(
    'SELECT version FROM records WHERE kind = ? AND id = ?',
  )
  const upsert = db.prepare<[string, string, string, number, string, number]>(`
    INSERT INTO records (kind, id, version, deleted, data, seq) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (kind, id) DO UPDATE SET
      version = excluded.version, deleted = excluded.deleted, data = excluded.data, seq = excluded.seq
  `)
  const selectSince = db.prepare<[number], RecordRow>('SELECT * FROM records WHERE seq > ? ORDER BY seq')
  const deleteAll = db.prepare('DELETE FROM records')

  function generation(): string {
    return readMeta.get('generation')?.value ?? INITIAL_GENERATION
  }

  function cursor(): number {
    return Number(readMeta.get('seq')?.value ?? '0')
  }

  function store(records: readonly SyncRecord[], startSeq: number): number {
    let seq = startSeq
    for (const record of records) {
      const current = readVersion.get(record.kind, record.id)
      // Une version déjà connue ou plus ancienne est ignorée : un renvoi n'a aucun effet.
      if (!shouldReplace(current, record)) {
        continue
      }
      seq += 1
      upsert.run(record.kind, record.id, record.version, record.deleted ? 1 : 0, JSON.stringify(record.data), seq)
    }
    writeMeta.run(String(seq), 'seq')
    return seq
  }

  const applyChanges = db.transaction((records: readonly SyncRecord[]) => {
    store(records, cursor())
  })

  const replaceAll = db.transaction((nextGeneration: string, records: readonly SyncRecord[]) => {
    deleteAll.run()
    writeMeta.run(nextGeneration, 'generation')
    store(records, cursor())
  })

  function changesSince(since: number): SyncRecord[] {
    const result: SyncRecord[] = []
    for (const row of selectSince.all(since)) {
      const record = rowToRecord(row)
      if (record !== null) {
        result.push(record)
      }
    }
    return result
  }

  return {
    generation,
    cursor,
    applyChanges: (records) => applyChanges(records),
    changesSince,
    replaceAll: (nextGeneration, records) => replaceAll(nextGeneration, records),
    close: () => db.close(),
  }
}
