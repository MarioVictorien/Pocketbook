import { useLiveQuery } from 'dexie-react-hooks'
import { useSyncExternalStore } from 'react'
import type { Account, Budget, Category, Transaction } from '../../shared/types'
import { getSyncSnapshot, subscribeSync, type SyncSnapshot } from '../sync/engine'
import { db, parseStored, readClientState } from './db'

export type AppData = {
  accounts: Account[]
  categories: Category[]
  transactions: Transaction[]
  budgets: Budget[]
  timeZone: string
  deviceId: string
}

async function readAppData(): Promise<AppData> {
  const state = await readClientState()
  const rows = await db.records.toArray()
  const data: AppData = {
    accounts: [],
    categories: [],
    transactions: [],
    budgets: [],
    timeZone: state?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    deviceId: state?.deviceId ?? '',
  }
  for (const row of rows) {
    const record = parseStored(row)
    if (record === null || record.deleted) {
      continue
    }
    if (record.kind === 'account') {
      data.accounts.push({ id: record.id, ...record.data })
    } else if (record.kind === 'category') {
      data.categories.push({ id: record.id, ...record.data })
    } else if (record.kind === 'transaction') {
      data.transactions.push({ id: record.id, ...record.data })
    } else {
      data.budgets.push({ id: record.id, ...record.data })
    }
  }
  data.accounts.sort((left, right) => left.name.localeCompare(right.name, 'fr'))
  data.categories.sort((left, right) => left.name.localeCompare(right.name, 'fr'))
  return data
}

/** Données vivantes : se mettent à jour à chaque écriture locale, synchronisation ou autre onglet. */
export function useAppData(): AppData | undefined {
  return useLiveQuery(readAppData, [])
}

export function useSyncStatus(): SyncSnapshot {
  return useSyncExternalStore(subscribeSync, getSyncSnapshot)
}
