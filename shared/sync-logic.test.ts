import { describe, expect, it } from 'vitest'
import { compareVersions, formatVersion, INITIAL_CLOCK, nextVersion, observeVersion, parseVersion } from './clock'
import { mergeRecords, shouldReplace } from './merge'

type TestRecord = { kind: string; id: string; version: string; value: string }

function record(id: string, ms: number, counter: number, device: string, value: string): TestRecord {
  return { kind: 'account', id, version: formatVersion(ms, counter, device), value }
}

describe('horloge logique hybride', () => {
  it('avance avec l’horloge physique', () => {
    const first = nextVersion(INITIAL_CLOCK, 1000, 'A')
    expect(first.version).toBe('000000000001000-000000-A')
    const second = nextVersion(first.state, 2000, 'A')
    expect(second.state).toEqual({ lastMs: 2000, counter: 0 })
  })

  it('incrémente le compteur si l’horloge stagne ou recule', () => {
    const first = nextVersion(INITIAL_CLOCK, 1000, 'A')
    const sameMs = nextVersion(first.state, 1000, 'A')
    const backwards = nextVersion(sameMs.state, 500, 'A')
    expect(sameMs.state).toEqual({ lastMs: 1000, counter: 1 })
    expect(backwards.state).toEqual({ lastMs: 1000, counter: 2 })
    expect(compareVersions(backwards.version, sameMs.version)).toBe(1)
  })

  it('une écriture après réception d’une version distante la dépasse, même horloge en retard', () => {
    const remote = formatVersion(5000, 3, 'B')
    const observed = observeVersion({ lastMs: 1000, counter: 0 }, remote)
    expect(observed).toEqual({ lastMs: 5000, counter: 3 })
    const local = nextVersion(observed, 1200, 'A')
    expect(compareVersions(local.version, remote)).toBe(1)
  })

  it('observe le compteur à milliseconde égale, ignore une version plus ancienne', () => {
    expect(observeVersion({ lastMs: 5000, counter: 1 }, formatVersion(5000, 4, 'B'))).toEqual({ lastMs: 5000, counter: 4 })
    expect(observeVersion({ lastMs: 5000, counter: 9 }, formatVersion(5000, 4, 'B'))).toEqual({ lastMs: 5000, counter: 9 })
    expect(observeVersion({ lastMs: 6000, counter: 0 }, formatVersion(5000, 4, 'B'))).toEqual({ lastMs: 6000, counter: 0 })
  })

  it('relit une version et compare', () => {
    expect(parseVersion('000000000001234-000007-X')).toEqual({ ms: 1234, counter: 7 })
    expect(compareVersions('a', 'a')).toBe(0)
    expect(compareVersions('a', 'b')).toBe(-1)
  })
})

describe('fusion « la dernière écriture gagne »', () => {
  it('remplace seulement par une version strictement plus récente', () => {
    const older = record('1', 1000, 0, 'A', 'ancien')
    const newer = record('1', 2000, 0, 'B', 'récent')
    expect(shouldReplace(undefined, older)).toBe(true)
    expect(shouldReplace(older, newer)).toBe(true)
    expect(shouldReplace(newer, older)).toBe(false)
    expect(shouldReplace(newer, newer)).toBe(false)
  })

  it('départage deux écritures simultanées par l’identifiant d’appareil, partout pareil', () => {
    const fromA = record('1', 1000, 0, 'A', 'A')
    const fromB = record('1', 1000, 0, 'B', 'B')
    expect(mergeRecords([fromA], [fromB])[0]?.value).toBe('B')
    expect(mergeRecords([fromB], [fromA])[0]?.value).toBe('B')
  })

  it('converge quel que soit l’ordre d’arrivée (commutatif)', () => {
    const changes = [
      record('1', 1000, 0, 'A', 'a1'),
      record('1', 3000, 0, 'B', 'b1'),
      record('2', 2000, 0, 'A', 'a2'),
      record('1', 2000, 0, 'A', 'a1bis'),
    ]
    const forward = mergeRecords([], changes)
    const backward = mergeRecords([], [...changes].reverse())
    const sortById = (list: TestRecord[]) => [...list].sort((left, right) => left.id.localeCompare(right.id))
    expect(sortById(forward)).toEqual(sortById(backward))
    expect(sortById(forward).map((item) => item.value)).toEqual(['b1', 'a2'])
  })

  it('est idempotente : un renvoi ne duplique ni ne modifie rien', () => {
    const change = record('1', 1000, 0, 'A', 'x')
    const once = mergeRecords([], [change])
    const twice = mergeRecords(once, [change, change])
    expect(twice).toEqual(once)
    expect(twice).toHaveLength(1)
  })

  it('une suppression plus récente l’emporte et ne réapparaît pas avec une version ancienne', () => {
    const live = { ...record('1', 1000, 0, 'A', 'x'), deleted: false }
    const tombstone = { ...record('1', 2000, 0, 'B', 'x'), deleted: true }
    const merged = mergeRecords([tombstone], [live])
    expect(merged[0]?.deleted).toBe(true)
  })
})
