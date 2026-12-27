import Dexie, { type EntityTable } from 'dexie'
import { z } from 'zod'
import { formatVersion, INITIAL_CLOCK } from '../../shared/clock'
import { generationSchema, syncRecordSchema } from '../../shared/schemas'
import type { SyncRecord } from '../../shared/types'

export type StoredRecord = SyncRecord & { key: string }

const clientStateSchema = z.object({
  key: z.literal('state'),
  deviceId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  clock: z.object({ lastMs: z.number().int().min(0), counter: z.number().int().min(0) }),
  generation: generationSchema,
  cursor: z.number().int().min(0),
  timeZone: z.string().nullable(),
  pendingReset: z.object({ generation: generationSchema, records: z.array(syncRecordSchema) }).nullable(),
})

export type ClientState = z.infer<typeof clientStateSchema>

export const db = new Dexie('pocketbook') as Dexie & {
  records: EntityTable<StoredRecord, 'key'>
  outbox: EntityTable<StoredRecord, 'key'>
  meta: EntityTable<ClientState, 'key'>
}

db.version(1).stores({
  records: '&key, kind',
  outbox: '&key',
  meta: '&key',
})

export function recordKey(record: Pick<SyncRecord, 'kind' | 'id'>): string {
  return `${record.kind}:${record.id}`
}

export function toStored(record: SyncRecord): StoredRecord {
  return { ...record, key: recordKey(record) }
}

/** Valide une ligne lue d'IndexedDB ; une ligne invalide est écartée, jamais réécrite. */
export function parseStored(value: unknown): SyncRecord | null {
  const parsed = syncRecordSchema.safeParse(value)
  if (!parsed.success) {
    return null
  }
  return parsed.data
}

export const SEED_VERSION = formatVersion(0, 0, 'seed')

/** Catégories par défaut : identifiants fixes, pour que deux appareils neufs ne créent pas de doublons. */
export function defaultCategories(): SyncRecord[] {
  const expense: Array<[string, string]> = [
    ['alimentation', 'Alimentation'],
    ['transport', 'Transport'],
    ['logement', 'Logement'],
    ['sante', 'Santé'],
    ['loisirs', 'Loisirs'],
    ['factures', 'Factures'],
  ]
  const income: Array<[string, string]> = [
    ['salaire', 'Salaire'],
    ['ventes', 'Ventes'],
    ['autres-revenus', 'Autres revenus'],
  ]
  const records: SyncRecord[] = []
  for (const [id, name] of expense) {
    records.push({ kind: 'category', id: `default-${id}`, version: SEED_VERSION, deleted: false, data: { name, kind: 'expense' } })
  }
  for (const [id, name] of income) {
    records.push({ kind: 'category', id: `default-${id}`, version: SEED_VERSION, deleted: false, data: { name, kind: 'income' } })
  }
  return records
}

function randomDeviceId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 16)
}

/** Lecture seule, utilisable dans une requête vivante (Dexie y interdit toute écriture). */
export async function readClientState(): Promise<ClientState | null> {
  const parsed = clientStateSchema.safeParse(await db.meta.get('state'))
  if (!parsed.success) {
    return null
  }
  return parsed.data
}

/** Lit l'état local ; au premier lancement, le crée et pose les catégories par défaut. */
export async function loadClientState(): Promise<ClientState> {
  return db.transaction('rw', db.meta, db.records, async () => {
    const raw = await db.meta.get('state')
    const parsed = clientStateSchema.safeParse(raw)
    if (parsed.success) {
      return parsed.data
    }
    if (raw !== undefined) {
      // État illisible : on garde les données mais on repart d'un curseur nul (resynchronisation complète).
      console.error('État local de synchronisation invalide, réinitialisation du curseur', parsed.error)
    }
    const state: ClientState = {
      key: 'state',
      deviceId: randomDeviceId(),
      clock: INITIAL_CLOCK,
      generation: 'initial',
      cursor: 0,
      timeZone: null,
      pendingReset: null,
    }
    await db.meta.put(state)
    if (raw === undefined && (await db.records.count()) === 0) {
      await db.records.bulkPut(defaultCategories().map(toStored))
    }
    return state
  })
}
