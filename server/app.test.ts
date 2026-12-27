import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { formatVersion } from '../shared/clock'
import { syncResponseSchema } from '../shared/schemas'
import type { SyncRecord } from '../shared/types'
import { createApp } from './app'
import { createStore, INITIAL_GENERATION, rowToRecord, type RecordRow, type SyncStore } from './store'

function account(id: string, ms: number, device: string, name: string, deleted = false): SyncRecord {
  return {
    kind: 'account',
    id,
    version: formatVersion(ms, 0, device),
    deleted,
    data: { name, currency: 'EUR', openingBalance: 0, archived: false },
  }
}

let store: SyncStore
let app: ReturnType<typeof createApp>

beforeEach(() => {
  store = createStore(':memory:')
  app = createApp(store, 'Indian/Antananarivo')
})

afterEach(() => {
  store.close()
})

async function sync(generation: string, cursor: number, changes: SyncRecord[]) {
  const response = await app.request('/api/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ generation, cursor, changes }),
  })
  expect(response.status).toBe(200)
  return syncResponseSchema.parse(await response.json())
}

describe('API de synchronisation', () => {
  it('donne le fuseau de référence', async () => {
    const response = await app.request('/api/health')
    expect(await response.json()).toEqual({ ok: true, timeZone: 'Indian/Antananarivo' })
  })

  it('transmet les changements d’un appareil à l’autre', async () => {
    const fromA = await sync(INITIAL_GENERATION, 0, [account('1', 1000, 'A', 'Courant')])
    expect(fromA.cursor).toBe(1)
    const fromB = await sync(INITIAL_GENERATION, 0, [])
    expect(fromB.changes.map((record) => record.id)).toEqual(['1'])
    expect(fromB.reset).toBe(false)
  })

  it('un renvoi après coupure n’applique rien deux fois', async () => {
    const change = account('1', 1000, 'A', 'Courant')
    await sync(INITIAL_GENERATION, 0, [change])
    const again = await sync(INITIAL_GENERATION, 1, [change])
    expect(again.cursor).toBe(1)
    expect(again.changes).toEqual([])
    expect(store.changesSince(0)).toHaveLength(1)
  })

  it('garde la version la plus récente, quel que soit l’ordre d’arrivée', async () => {
    await sync(INITIAL_GENERATION, 0, [account('1', 2000, 'B', 'Nom de B')])
    await sync(INITIAL_GENERATION, 0, [account('1', 1000, 'A', 'Nom de A')])
    const state = store.changesSince(0)
    expect(state).toHaveLength(1)
    expect(state[0]?.data).toMatchObject({ name: 'Nom de B' })
  })

  it('une suppression ne réapparaît pas si une ancienne version revient', async () => {
    await sync(INITIAL_GENERATION, 0, [account('1', 3000, 'A', 'x', true)])
    await sync(INITIAL_GENERATION, 0, [account('1', 1000, 'B', 'x')])
    expect(store.changesSince(0)[0]?.deleted).toBe(true)
  })

  it('rejette une requête invalide sans rien modifier', async () => {
    const invalid = { ...account('1', 1000, 'A', 'x'), data: { name: '', currency: 'USD' } }
    const response = await app.request('/api/sync', {
      method: 'POST',
      body: JSON.stringify({ generation: INITIAL_GENERATION, cursor: 0, changes: [account('2', 1, 'A', 'ok'), invalid] }),
    })
    expect(response.status).toBe(400)
    expect(store.changesSince(0)).toEqual([])
    const unreadable = await app.request('/api/sync', { method: 'POST', body: '{pas du json' })
    expect(unreadable.status).toBe(400)
  })

  it('après un remplacement, un appareil de l’ancienne génération reçoit l’instantané', async () => {
    await sync(INITIAL_GENERATION, 0, [account('ancien', 1000, 'A', 'Ancien')])
    const reset = await app.request('/api/reset', {
      method: 'POST',
      body: JSON.stringify({ generation: 'g2', records: [account('neuf', 5000, 'B', 'Neuf')] }),
    })
    expect(await reset.json()).toEqual({ generation: 'g2', cursor: 2 })
    const late = await sync(INITIAL_GENERATION, 1, [account('hors-ligne', 6000, 'A', 'Perdu')])
    expect(late.reset).toBe(true)
    expect(late.generation).toBe('g2')
    expect(late.changes.map((record) => record.id)).toEqual(['neuf'])
    expect(store.changesSince(0).map((record) => record.id)).toEqual(['neuf'])
  })

  it('rejette un remplacement invalide', async () => {
    const invalid = await app.request('/api/reset', { method: 'POST', body: JSON.stringify({ generation: '' }) })
    expect(invalid.status).toBe(400)
    const unreadable = await app.request('/api/reset', { method: 'POST', body: 'x' })
    expect(unreadable.status).toBe(400)
    expect(store.generation()).toBe(INITIAL_GENERATION)
  })
})

describe('stockage', () => {
  const validRow: RecordRow = {
    kind: 'account',
    id: '1',
    version: formatVersion(1000, 0, 'A'),
    deleted: 0,
    data: JSON.stringify({ name: 'ok', currency: 'EUR', openingBalance: 0, archived: false }),
    seq: 1,
  }

  it('relit une ligne valide', () => {
    expect(rowToRecord(validRow)?.data).toMatchObject({ name: 'ok' })
  })

  it('écarte une ligne corrompue ou hors schéma à la lecture', () => {
    expect(rowToRecord({ ...validRow, data: '{cassé' })).toBeNull()
    expect(rowToRecord({ ...validRow, data: JSON.stringify({ name: 'x' }) })).toBeNull()
  })
})
