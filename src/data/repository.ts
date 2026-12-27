import { nextVersion, observeVersion } from '../../shared/clock'
import type { AccountData, BudgetData, CategoryData, SyncRecord, TransactionData } from '../../shared/types'
import { db, defaultCategories, loadClientState, toStored } from './db'
import { requestSync } from '../sync/engine'

export type RecordDraft =
  | { kind: 'account'; id: string; deleted: boolean; data: AccountData }
  | { kind: 'category'; id: string; deleted: boolean; data: CategoryData }
  | { kind: 'transaction'; id: string; deleted: boolean; data: TransactionData }
  | { kind: 'budget'; id: string; deleted: boolean; data: BudgetData }

export function newId(): string {
  return crypto.randomUUID()
}

/** Écrit d'abord en local, dans une seule transaction : l'élément, sa version et la file d'envoi. */
export async function saveRecord(draft: RecordDraft): Promise<void> {
  await loadClientState()
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    const state = await loadClientState()
    const stamped = nextVersion(state.clock, Date.now(), state.deviceId)
    const record: SyncRecord = { ...draft, version: stamped.version }
    await db.records.put(toStored(record))
    await db.outbox.put(toStored(record))
    await db.meta.put({ ...state, clock: stamped.state })
  })
  requestSync()
}

/** Plusieurs écritures en une transaction : tout est enregistré, ou rien. */
export async function saveRecords(drafts: readonly RecordDraft[]): Promise<void> {
  await loadClientState()
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    const state = await loadClientState()
    let clock = state.clock
    for (const draft of drafts) {
      const stamped = nextVersion(clock, Date.now(), state.deviceId)
      clock = stamped.state
      const record: SyncRecord = { ...draft, version: stamped.version }
      await db.records.put(toStored(record))
      await db.outbox.put(toStored(record))
    }
    await db.meta.put({ ...state, clock })
  })
  requestSync()
}

export async function saveAccount(id: string, data: AccountData): Promise<void> {
  await saveRecord({ kind: 'account', id, deleted: false, data })
}

export async function deleteAccount(id: string, data: AccountData): Promise<void> {
  await saveRecord({ kind: 'account', id, deleted: true, data })
}

export async function saveCategory(id: string, data: CategoryData): Promise<void> {
  await saveRecord({ kind: 'category', id, deleted: false, data })
}

export async function deleteCategory(id: string, data: CategoryData): Promise<void> {
  await saveRecord({ kind: 'category', id, deleted: true, data })
}

export async function saveTransaction(id: string, data: TransactionData): Promise<void> {
  await saveRecord({ kind: 'transaction', id, deleted: false, data })
}

export async function deleteTransaction(id: string, data: TransactionData): Promise<void> {
  await saveRecord({ kind: 'transaction', id, deleted: true, data })
}

export async function saveBudget(id: string, data: BudgetData): Promise<void> {
  await saveRecord({ kind: 'budget', id, deleted: false, data })
}

export async function deleteBudget(id: string, data: BudgetData): Promise<void> {
  await saveRecord({ kind: 'budget', id, deleted: true, data })
}

/**
 * Remplacement complet (import ou effacement) : nouvelle génération, appliquée tout de suite en local
 * et envoyée au serveur dès que possible, qui la propage à tous les appareils.
 */
export async function replaceAllData(records: readonly SyncRecord[]): Promise<void> {
  await loadClientState()
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    const state = await loadClientState()
    let clock = state.clock
    for (const record of records) {
      clock = observeVersion(clock, record.version)
    }
    const generation = crypto.randomUUID()
    await db.records.clear()
    await db.outbox.clear()
    await db.records.bulkPut(records.map(toStored))
    await db.meta.put({ ...state, clock, generation, cursor: 0, pendingReset: { generation, records: [...records] } })
  })
  requestSync()
}

export async function clearAllData(): Promise<void> {
  await replaceAllData(defaultCategories())
}
