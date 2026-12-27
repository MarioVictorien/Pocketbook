/**
 * Horloge logique hybride : millisecondes physiques + compteur + identifiant d'appareil.
 * Une écriture faite après avoir vu une version reçoit toujours une version plus grande,
 * même si l'horloge de l'appareil retarde.
 */
export type ClockState = { lastMs: number; counter: number }

export const INITIAL_CLOCK: ClockState = { lastMs: 0, counter: 0 }

const MS_DIGITS = 15
const COUNTER_DIGITS = 6

export function formatVersion(ms: number, counter: number, deviceId: string): string {
  return `${String(ms).padStart(MS_DIGITS, '0')}-${String(counter).padStart(COUNTER_DIGITS, '0')}-${deviceId}`
}

export function parseVersion(version: string): { ms: number; counter: number } {
  const [msText, counterText] = version.split('-')
  return { ms: Number(msText), counter: Number(counterText) }
}

export function nextVersion(
  state: ClockState,
  nowMs: number,
  deviceId: string,
): { state: ClockState; version: string } {
  let nextState: ClockState
  if (nowMs > state.lastMs) {
    nextState = { lastMs: nowMs, counter: 0 }
  } else {
    nextState = { lastMs: state.lastMs, counter: state.counter + 1 }
  }
  return { state: nextState, version: formatVersion(nextState.lastMs, nextState.counter, deviceId) }
}

export function observeVersion(state: ClockState, version: string): ClockState {
  const remote = parseVersion(version)
  if (remote.ms > state.lastMs) {
    return { lastMs: remote.ms, counter: remote.counter }
  }
  if (remote.ms === state.lastMs && remote.counter > state.counter) {
    return { lastMs: state.lastMs, counter: remote.counter }
  }
  return state
}

/** Ordre total : longueurs fixes, donc la comparaison de chaînes suit l'ordre chronologique logique. */
export function compareVersions(left: string, right: string): number {
  if (left < right) {
    return -1
  }
  if (left > right) {
    return 1
  }
  return 0
}
