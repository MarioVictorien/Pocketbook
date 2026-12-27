import { observeVersion } from '../../shared/clock'
import { shouldReplace } from '../../shared/merge'
import { resetResponseSchema, syncResponseSchema } from '../../shared/schemas'
import type { SyncRecord } from '../../shared/types'
import { db, loadClientState, parseStored, toStored } from '../data/db'

export type SyncStatus = 'synced' | 'pending' | 'syncing' | 'offline' | 'error'

export type SyncSnapshot = {
  status: SyncStatus
  pendingCount: number
  lastSyncedAt: number | null
  errorMessage: string | null
}

let snapshot: SyncSnapshot = { status: 'pending', pendingCount: 0, lastSyncedAt: null, errorMessage: null }
const listeners = new Set<() => void>()
const noticeListeners = new Set<(message: string) => void>()

function setSnapshot(next: Partial<SyncSnapshot>): void {
  snapshot = { ...snapshot, ...next }
  for (const listener of listeners) {
    listener()
  }
}

export function subscribeSync(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSyncSnapshot(): SyncSnapshot {
  return snapshot
}

export function onSyncNotice(listener: (message: string) => void): () => void {
  noticeListeners.add(listener)
  return () => noticeListeners.delete(listener)
}

function notice(message: string): void {
  for (const listener of noticeListeners) {
    listener(message)
  }
}

class ServerError extends Error {}

const REQUEST_TIMEOUT_MS = 15000
const POLL_INTERVAL_MS = 10000
const MAX_BACKOFF_MS = 60000

async function postJson(path: string, body: unknown): Promise<unknown> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) {
    let detail = `code ${response.status}`
    try {
      const payload: unknown = await response.json()
      if (typeof payload === 'object' && payload !== null && 'error' in payload && typeof payload.error === 'string') {
        detail = payload.error
      }
    } catch {
      // Corps non JSON (proxy, serveur arrêté) : le code HTTP suffit.
    }
    if (response.status >= 500) {
      throw new TypeError(`Serveur indisponible (${detail})`)
    }
    throw new ServerError(detail)
  }
  return response.json()
}

async function readOutbox(): Promise<SyncRecord[]> {
  const rows = await db.outbox.toArray()
  const valid: SyncRecord[] = []
  for (const row of rows) {
    const record = parseStored(row)
    if (record !== null) {
      valid.push(record)
    }
  }
  return valid
}

async function sendPendingReset(): Promise<void> {
  const state = await loadClientState()
  if (state.pendingReset === null) {
    return
  }
  const sentGeneration = state.pendingReset.generation
  const raw = await postJson('/api/reset', state.pendingReset)
  const parsed = resetResponseSchema.safeParse(raw)
  if (!parsed.success) {
    throw new ServerError('Réponse du serveur invalide au remplacement des données')
  }
  await db.transaction('rw', db.meta, db.records, async () => {
    const current = await loadClientState()
    if (current.pendingReset?.generation === sentGeneration) {
      await db.meta.put({ ...current, pendingReset: null, cursor: parsed.data.cursor })
    }
  })
}

async function exchangeChanges(): Promise<void> {
  const state = await loadClientState()
  const outbox = await readOutbox()
  const raw = await postJson('/api/sync', { generation: state.generation, cursor: state.cursor, changes: outbox })
  const parsed = syncResponseSchema.safeParse(raw)
  if (!parsed.success) {
    throw new ServerError('Réponse du serveur invalide à la synchronisation')
  }
  const response = parsed.data
  let discarded = 0
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    const current = await loadClientState()
    let clock = current.clock
    for (const record of response.changes) {
      clock = observeVersion(clock, record.version)
    }
    if (response.reset) {
      discarded = await db.outbox.count()
      await db.records.clear()
      await db.outbox.clear()
      await db.records.bulkPut(response.changes.map(toStored))
      await db.meta.put({
        ...current,
        clock,
        generation: response.generation,
        cursor: response.cursor,
        timeZone: response.timeZone,
        pendingReset: null,
      })
      return
    }
    for (const record of response.changes) {
      const local = parseStored(await db.records.get(toStored(record).key))
      if (shouldReplace(local ?? undefined, record)) {
        await db.records.put(toStored(record))
      }
    }
    // N'acquitter que la version envoyée : une modification faite pendant l'envoi reste en file.
    for (const sent of outbox) {
      const key = toStored(sent).key
      const queued = await db.outbox.get(key)
      if (queued !== undefined && queued.version === sent.version) {
        await db.outbox.delete(key)
      }
    }
    await db.meta.put({ ...current, clock, cursor: response.cursor, timeZone: response.timeZone })
  })
  if (response.reset) {
    let message = 'Les données ont été effacées ou remplacées depuis un autre appareil.'
    if (discarded > 0) {
      message += ` ${discarded} modification(s) locale(s) non envoyée(s) antérieure(s) à ce remplacement ont été écartées.`
    }
    notice(message)
  }
}

let running = false
let rerunRequested = false
let failures = 0
let retryTimer: ReturnType<typeof setTimeout> | null = null
let debounceTimer: ReturnType<typeof setTimeout> | null = null

async function refreshPendingCount(): Promise<number> {
  const count = await db.outbox.count()
  const state = await loadClientState()
  const total = count + (state.pendingReset === null ? 0 : 1)
  setSnapshot({ pendingCount: total })
  return total
}

function scheduleRetry(): void {
  if (retryTimer !== null) {
    clearTimeout(retryTimer)
  }
  const delay = Math.min(MAX_BACKOFF_MS, 2000 * 2 ** Math.min(failures, 5))
  retryTimer = setTimeout(() => {
    void runSync()
  }, delay)
}

export async function runSync(): Promise<void> {
  if (running) {
    rerunRequested = true
    return
  }
  running = true
  try {
    if (!navigator.onLine) {
      await refreshPendingCount()
      setSnapshot({ status: 'offline', errorMessage: null })
      return
    }
    setSnapshot({ status: 'syncing' })
    await sendPendingReset()
    await exchangeChanges()
    failures = 0
    const pending = await refreshPendingCount()
    setSnapshot({ status: pending > 0 ? 'pending' : 'synced', lastSyncedAt: Date.now(), errorMessage: null })
  } catch (error) {
    failures += 1
    await refreshPendingCount()
    if (error instanceof ServerError) {
      setSnapshot({ status: 'error', errorMessage: error.message })
    } else {
      // fetch rejette avec TypeError (réseau coupé, serveur injoignable) ou AbortError (délai dépassé).
      setSnapshot({ status: 'offline', errorMessage: null })
    }
    scheduleRetry()
  } finally {
    running = false
    if (rerunRequested) {
      rerunRequested = false
      void runSync()
    }
  }
}

/** Appelée après chaque écriture locale : l'envoi part dès que possible. */
export function requestSync(): void {
  setSnapshot({ status: snapshot.status === 'offline' ? 'offline' : 'pending' })
  void refreshPendingCount()
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer)
  }
  debounceTimer = setTimeout(() => {
    void runSync()
  }, 250)
}

let started = false

export function startSyncEngine(): void {
  if (started) {
    return
  }
  started = true
  window.addEventListener('online', () => {
    failures = 0
    void runSync()
  })
  window.addEventListener('offline', () => {
    setSnapshot({ status: 'offline' })
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void runSync()
    }
  })
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      void runSync()
    }
  }, POLL_INTERVAL_MS)
  void runSync()
}
