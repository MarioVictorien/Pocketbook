export type SyncOutcome =
  | { type: 'never' }
  | { type: 'success'; at: number }
  | { type: 'unreachable' }
  | { type: 'refused'; message: string };

export type SyncStatus = 'synced' | 'pending' | 'offline' | 'error';

export function computeSyncStatus(outcome: SyncOutcome, pendingCount: number): SyncStatus {
  if (outcome.type === 'refused') {
    return 'error';
  }
  if (outcome.type === 'unreachable') {
    return 'offline';
  }
  if (outcome.type === 'never' || pendingCount > 0) {
    return 'pending';
  }
  return 'synced';
}
