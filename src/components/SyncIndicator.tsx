import clsx from 'clsx';
import { CircleAlert, CloudCheck, CloudOff, CloudUpload, type LucideIcon } from 'lucide-react';
import { useAppData } from '../data/AppData.tsx';
import { computeSyncStatus, type SyncStatus } from '../sync/syncStatus.ts';

const STATUS_DISPLAY: Record<SyncStatus, { label: string; icon: LucideIcon; style: string }> = {
  synced: { label: 'Synchronisé', icon: CloudCheck, style: 'text-income' },
  pending: { label: 'En attente', icon: CloudUpload, style: 'text-warning' },
  offline: { label: 'Hors ligne', icon: CloudOff, style: 'text-muted' },
  error: { label: 'Erreur', icon: CircleAlert, style: 'text-danger' },
};

export function SyncIndicator() {
  const { syncOutcome, pendingCount, requestSync } = useAppData();
  const status = computeSyncStatus(syncOutcome, pendingCount);
  const { label, icon: Icon, style } = STATUS_DISPLAY[status];
  let detail = '';
  if (pendingCount > 0) {
    detail = `${pendingCount} à envoyer`;
  }
  let explanation = 'Relancer la synchronisation';
  if (syncOutcome.type === 'refused') {
    explanation = syncOutcome.message;
  }
  return (
    <button
      type="button"
      onClick={requestSync}
      title={explanation}
      data-sync-status={status}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm hover:bg-sunken"
    >
      <Icon aria-hidden="true" className={clsx('size-5 shrink-0', style)} />
      <span role="status" className="text-left leading-tight">
        <span className="block font-medium">{label}</span>
        {detail ? <span className="block text-xs text-muted">{detail}</span> : null}
      </span>
    </button>
  );
}
