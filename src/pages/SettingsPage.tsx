import { Download, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { BackupFile } from '../../shared/schemas.ts';
import { ConflictList } from '../components/ConflictList.tsx';
import {
  Button,
  Card,
  CardTitle,
  ConfirmDialog,
  PageHeader,
  SegmentedControl,
} from '../components/ui.tsx';
import { useAppData } from '../data/AppData.tsx';
import { buildBackup, parseBackup } from '../data/backup.ts';
import { eraseAllData, replaceAllData } from '../data/repository.ts';
import { plural } from '../lib/plural.ts';
import { runAction } from '../lib/runAction.ts';
import type { ThemeChoice } from '../lib/theme.ts';
import { computeSyncStatus } from '../sync/syncStatus.ts';

type SettingsPageProps = { theme: ThemeChoice; onThemeChange: (theme: ThemeChoice) => void };

export function SettingsPage({ theme, onThemeChange }: SettingsPageProps) {
  return (
    <>
      <PageHeader title="Réglages" />
      <div className="max-w-3xl space-y-4">
        <Card>
          <CardTitle>Apparence</CardTitle>
          <div className="max-w-sm">
            <SegmentedControl
              legend="Thème"
              options={[
                { value: 'system', label: 'Système' },
                { value: 'light', label: 'Clair' },
                { value: 'dark', label: 'Sombre' },
              ]}
              value={theme}
              onChange={onThemeChange}
            />
          </div>
        </Card>
        <SyncCard />
        <Card>
          <CardTitle>Modifications écartées</CardTitle>
          <ConflictList />
        </Card>
        <BackupCard />
      </div>
    </>
  );
}

function SyncCard() {
  const { syncOutcome, pendingCount, timeZone, isTimeZoneFromServer, requestSync } = useAppData();
  const status = computeSyncStatus(syncOutcome, pendingCount);
  let explanation = 'Toutes les modifications de cet appareil sont sur le serveur.';
  if (status === 'offline') {
    explanation =
      'Le serveur est injoignable. L’app reste utilisable : tout partira automatiquement à son retour.';
  } else if (status === 'pending') {
    explanation = 'Envoi en cours.';
  } else if (syncOutcome.type === 'refused') {
    explanation = `${syncOutcome.message} Vos données restent sur cet appareil et un nouvel essai a lieu toutes les 5 secondes.`;
  }
  return (
    <Card>
      <CardTitle action={<Button onClick={requestSync}>Synchroniser</Button>}>
        Synchronisation
      </CardTitle>
      <p className="text-sm">{explanation}</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">À envoyer</dt>
        <dd>{pendingCount}</dd>
        <dt className="text-muted">Fuseau horaire</dt>
        <dd>
          {timeZone}
          {isTimeZoneFromServer ? '' : ' (celui de cet appareil, en attendant le serveur)'}
        </dd>
      </dl>
    </Card>
  );
}

function downloadJson(content: unknown, fileName: string): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function BackupCard() {
  const { accounts, categories, transactions, database, today } = useAppData();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupToImport, setBackupToImport] = useState<BackupFile | null>(null);
  const [isEraseOpen, setIsEraseOpen] = useState(false);
  const [importError, setImportError] = useState('');

  const exportData = () => {
    downloadJson(
      buildBackup({ accounts, categories, transactions }, new Date()),
      `pocketbook-${today}.json`,
    );
    toast.success('Sauvegarde téléchargée');
  };

  const readFile = async (file: File | undefined) => {
    setImportError('');
    if (!file) {
      return;
    }
    const result = parseBackup(await file.text());
    if (result.ok) {
      setBackupToImport(result.backup);
    } else {
      setImportError(result.error);
    }
  };

  const importData = async (backup: BackupFile) => {
    const isImported = await runAction('L’import a échoué. Rien n’a été remplacé.', () =>
      replaceAllData(database, backup.data),
    );
    if (isImported) {
      toast.success('Sauvegarde importée');
    }
  };

  const eraseData = async () => {
    const isErased = await runAction('L’effacement a échoué. Rien n’a été supprimé.', () =>
      eraseAllData(database),
    );
    if (isErased) {
      toast.success('Toutes les données ont été effacées');
    }
  };

  return (
    <Card>
      <CardTitle>Données</CardTitle>
      <p className="mb-4 text-sm text-muted">
        La sauvegarde contient tous les comptes, catégories, budgets et opérations. L’import
        remplace tout.
      </p>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        aria-label="Fichier de sauvegarde à importer"
        className="hidden"
        onChange={(event) => {
          void readFile(event.target.files?.[0]);
          // Permet de choisir deux fois de suite le même fichier.
          event.target.value = '';
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button onClick={exportData}>
          <Download className="size-4" />
          Exporter
        </Button>
        <Button onClick={() => fileInputRef.current?.click()}>
          <Upload className="size-4" />
          Importer
        </Button>
        <Button variant="danger" onClick={() => setIsEraseOpen(true)}>
          <Trash2 className="size-4" />
          Tout effacer
        </Button>
      </div>
      {importError ? (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {importError}
        </p>
      ) : null}
      {backupToImport ? (
        <ConfirmDialog
          title="Remplacer toutes les données ?"
          description={`Le fichier contient ${plural(backupToImport.data.accounts.length, 'compte', 'comptes')} et ${plural(backupToImport.data.transactions.length, 'opération', 'opérations')}. Il remplacera tout ce qui existe, sur cet appareil et sur tous les appareils synchronisés.`}
          confirmLabel="Tout remplacer"
          onConfirm={() => importData(backupToImport)}
          onClose={() => setBackupToImport(null)}
        />
      ) : null}
      {isEraseOpen ? (
        <ConfirmDialog
          title="Tout effacer ?"
          description="Comptes, opérations, catégories et budgets seront effacés sur cet appareil et sur tous les appareils synchronisés. Seules les catégories par défaut reviendront. Exportez une sauvegarde avant si vous avez un doute."
          confirmLabel="Tout effacer partout"
          onConfirm={eraseData}
          onClose={() => setIsEraseOpen(false)}
        />
      ) : null}
    </Card>
  );
}
