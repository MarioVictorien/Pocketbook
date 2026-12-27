import { AlertTriangle, Check, CloudOff, RefreshCw, UploadCloud } from 'lucide-react'
import { useSyncStatus } from '../data/useAppData'
import { runSync } from '../sync/engine'

export function SyncIndicator() {
  const sync = useSyncStatus()
  let label: string
  let icon
  let tone: string
  if (sync.status === 'synced') {
    label = 'Synchronisé'
    icon = <Check size={14} aria-hidden />
    tone = 'text-income'
  } else if (sync.status === 'syncing') {
    label = 'Synchronisation…'
    icon = <RefreshCw size={14} className="animate-spin motion-reduce:animate-none" aria-hidden />
    tone = 'text-accent'
  } else if (sync.status === 'pending') {
    label = sync.pendingCount > 0 ? `En attente (${sync.pendingCount})` : 'En attente'
    icon = <UploadCloud size={14} aria-hidden />
    tone = 'text-warn'
  } else if (sync.status === 'offline') {
    label = sync.pendingCount > 0 ? `Hors ligne (${sync.pendingCount} à envoyer)` : 'Hors ligne'
    icon = <CloudOff size={14} aria-hidden />
    tone = 'text-muted'
  } else {
    label = 'Erreur de synchronisation'
    icon = <AlertTriangle size={14} aria-hidden />
    tone = 'text-expense'
  }
  let title = label
  if (sync.errorMessage !== null) {
    title = `${label} : ${sync.errorMessage}`
  } else if (sync.lastSyncedAt !== null) {
    title = `${label}. Dernière synchronisation à ${new Date(sync.lastSyncedAt).toLocaleTimeString('fr-FR')}`
  }
  return (
    <button
      type="button"
      onClick={() => void runSync()}
      title={`${title}. Cliquer pour synchroniser maintenant.`}
      className={`inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium ${tone}`}
    >
      {icon}
      <span role="status" aria-live="polite">
        {label}
      </span>
    </button>
  )
}
