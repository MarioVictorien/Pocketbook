import { compareVersions } from './clock'

type Versioned = { version: string }

/**
 * Règle de fusion « la dernière écriture gagne », par élément entier.
 * Idempotente (recevoir deux fois la même version ne change rien), commutative et
 * associative : tous les appareils convergent quel que soit l'ordre d'arrivée.
 * Une suppression est une version comme une autre (pierre tombale) : elle ne revient pas.
 */
export function shouldReplace(current: Versioned | undefined, incoming: Versioned): boolean {
  if (current === undefined) {
    return true
  }
  return compareVersions(incoming.version, current.version) > 0
}

export function mergeRecords<T extends Versioned & { kind: string; id: string }>(
  existing: readonly T[],
  incoming: readonly T[],
): T[] {
  const byKey = new Map<string, T>()
  for (const record of existing) {
    byKey.set(`${record.kind}:${record.id}`, record)
  }
  for (const record of incoming) {
    const key = `${record.kind}:${record.id}`
    if (shouldReplace(byKey.get(key), record)) {
      byKey.set(key, record)
    }
  }
  return [...byKey.values()]
}
