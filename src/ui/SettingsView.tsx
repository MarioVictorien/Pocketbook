import { Download, Moon, Sparkles, Sun, Trash2, Upload } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import { toast } from 'sonner'
import { todayInTimeZone } from '../../shared/dates'
import { exportFileSchema } from '../../shared/schemas'
import type { ExportFile, SyncRecord } from '../../shared/types'
import { buildDemoData } from '../domain/demoData'
import { db, parseStored } from '../data/db'
import { clearAllData, newId, replaceAllData, saveRecords } from '../data/repository'
import type { AppData } from '../data/useAppData'
import { ConfirmDialog } from './Modal'

async function buildExport(): Promise<ExportFile> {
  const records: SyncRecord[] = []
  for (const row of await db.records.toArray()) {
    const record = parseStored(row)
    if (record !== null && !record.deleted) {
      records.push(record)
    }
  }
  return { app: 'pocketbook', exportVersion: 1, exportedAt: new Date().toISOString(), records }
}

type Props = { data: AppData; dark: boolean; onToggleTheme: () => void }

export function SettingsView({ data, dark, onToggleTheme }: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [pendingImport, setPendingImport] = useState<ExportFile | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)

  async function handleExport() {
    const file = await buildExport()
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `pocketbook-${file.exportedAt.slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
    toast.success(`Export de ${file.records.length} éléments téléchargé`)
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    setImportError(null)
    if (file === undefined) {
      return
    }
    let content: unknown
    try {
      content = JSON.parse(await file.text())
    } catch {
      setImportError('Ce fichier n’est pas un JSON lisible. Aucune donnée n’a été modifiée.')
      return
    }
    const parsed = exportFileSchema.safeParse(content)
    if (!parsed.success) {
      setImportError('Ce fichier n’est pas un export Pocketbook valide. Aucune donnée n’a été modifiée.')
      return
    }
    setPendingImport(parsed.data)
  }

  async function confirmImport() {
    if (pendingImport === null) {
      return
    }
    await replaceAllData(pendingImport.records.filter((record) => !record.deleted))
    toast.success('Données importées. Elles remplaceront celles des autres appareils à la prochaine synchronisation.')
    setPendingImport(null)
  }

  async function handleDemo() {
    const drafts = buildDemoData({
      today: todayInTimeZone(data.timeZone, new Date()),
      existingCategoryIds: new Set(data.categories.map((category) => category.id)),
      budgetedCategoryIds: new Set(data.budgets.map((budget) => budget.categoryId)),
      newId,
    })
    try {
      await saveRecords(drafts)
      toast.success(`${drafts.length} éléments de démonstration ajoutés`)
    } catch (error) {
      console.error(error)
      toast.error('Échec de l’ajout des données de démonstration : rien n’a été enregistré')
    }
  }

  async function confirmClearAll() {
    await clearAllData()
    setConfirmClear(false)
    toast.success('Toutes les données ont été effacées, sur cet appareil puis sur les autres.')
  }

  return (
    <div className="space-y-4">
      <section className="card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Apparence</h3>
          <p className="text-sm text-muted">Thème {dark ? 'sombre' : 'clair'}</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onToggleTheme}>
          {dark ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
          Passer au thème {dark ? 'clair' : 'sombre'}
        </button>
      </section>

      <section className="card space-y-3">
        <h3 className="font-semibold">Sauvegarde</h3>
        <p className="text-sm text-muted">Exportez toutes vos données dans un fichier JSON, ou remplacez-les par un export précédent.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => void handleExport()}>
            <Download size={16} aria-hidden /> Exporter en JSON
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => fileInput.current?.click()}>
            <Upload size={16} aria-hidden /> Importer un fichier
          </button>
          <label htmlFor="import-file" className="sr-only">Fichier d’export Pocketbook</label>
          <input id="import-file" ref={fileInput} type="file" accept="application/json,.json" className="sr-only" onChange={(event) => void handleFile(event)} />
        </div>
        {importError !== null && <p className="error-text" role="alert">{importError}</p>}
      </section>

      <section className="card space-y-3">
        <h3 className="font-semibold">Données de démonstration</h3>
        <p className="text-sm text-muted">
          Ajoute quatre comptes (euros et ariary), trois mois d’opérations avec virements, et trois budgets. Vos données actuelles sont conservées ; tout se
          retire avec « Tout effacer ».
        </p>
        <button type="button" className="btn btn-ghost" onClick={() => void handleDemo()}>
          <Sparkles size={16} aria-hidden /> Ajouter les données de démonstration
        </button>
      </section>

      <section className="card space-y-3 border-expense/40">
        <h3 className="font-semibold text-expense">Zone sensible</h3>
        <p className="text-sm text-muted">Efface comptes, opérations, catégories et budgets, sur tous les appareils synchronisés.</p>
        <button type="button" className="btn btn-danger" onClick={() => setConfirmClear(true)}>
          <Trash2 size={16} aria-hidden /> Tout effacer
        </button>
      </section>

      <section className="card text-sm text-muted">
        <p>Fuseau horaire de référence : {data.timeZone}</p>
        <p>Identifiant de cet appareil : {data.deviceId}</p>
      </section>

      <ConfirmDialog
        open={pendingImport !== null}
        title="Remplacer toutes les données ?"
        confirmLabel="Remplacer partout"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => void confirmImport()}
        message={
          <>
            <p>
              Le fichier contient {pendingImport?.records.length ?? 0} éléments. Ils remplaceront <strong>toutes</strong> les données actuelles,
              sur cet appareil <strong>et sur tous les appareils synchronisés</strong>.
            </p>
            <p>Les modifications non encore envoyées par les autres appareils seront écartées. Pensez à exporter d’abord si besoin.</p>
          </>
        }
      />
      <ConfirmDialog
        open={confirmClear}
        title="Tout effacer ?"
        confirmLabel="Tout effacer partout"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => void confirmClearAll()}
        message={
          <>
            <p>
              Toutes les données seront effacées sur cet appareil <strong>et sur tous les appareils synchronisés</strong>. Seules les catégories par défaut
              seront recréées.
            </p>
            <p>Cette action est irréversible, sauf si vous avez un export.</p>
          </>
        }
      />
    </div>
  )
}
