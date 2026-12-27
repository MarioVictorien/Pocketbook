import { Archive, ArchiveRestore, Pencil, Trash2, Wallet } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { formatAmount, parseOpeningBalance, type Currency } from '../../shared/money'
import type { Account } from '../../shared/types'
import { accountBalance, canDeleteAccount } from '../domain/finance'
import { deleteAccount, newId, saveAccount } from '../data/repository'
import type { AppData } from '../data/useAppData'
import { EmptyState } from './Modal'

function NewAccountForm() {
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState<Currency>('MGA')
  const [opening, setOpening] = useState('')
  const [errors, setErrors] = useState<{ name?: string; opening?: string }>({})

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const nextErrors: { name?: string; opening?: string } = {}
    if (name.trim() === '') {
      nextErrors.name = 'Donnez un nom au compte.'
    }
    const parsed = parseOpeningBalance(opening, currency)
    if (!parsed.ok) {
      nextErrors.opening = parsed.error
    }
    setErrors(nextErrors)
    if (!parsed.ok || nextErrors.name !== undefined) {
      return
    }
    await saveAccount(newId(), { name: name.trim(), currency, openingBalance: parsed.value, archived: false })
    toast.success(`Compte « ${name.trim()} » créé`)
    setName('')
    setOpening('')
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate className="card grid gap-3 sm:grid-cols-[2fr_1fr_1.5fr_auto] sm:items-start">
      <div>
        <label htmlFor="account-name" className="label">Nom du compte</label>
        <input id="account-name" className="field" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} aria-invalid={errors.name !== undefined} aria-describedby={errors.name !== undefined ? 'account-name-error' : undefined} placeholder="Banque, Mvola, Espèces…" />
        {errors.name !== undefined && <p id="account-name-error" className="error-text">{errors.name}</p>}
      </div>
      <div>
        <label htmlFor="account-currency" className="label">Devise</label>
        <select id="account-currency" className="field" value={currency} onChange={(event) => setCurrency(event.target.value === 'EUR' ? 'EUR' : 'MGA')}>
          <option value="MGA">MGA (Ar)</option>
          <option value="EUR">EUR (€)</option>
        </select>
      </div>
      <div>
        <label htmlFor="account-opening" className="label">Solde de départ</label>
        <input id="account-opening" className="field" inputMode="decimal" value={opening} onChange={(event) => setOpening(event.target.value)} placeholder="0" aria-invalid={errors.opening !== undefined} aria-describedby={errors.opening !== undefined ? 'account-opening-error' : undefined} />
        {errors.opening !== undefined && <p id="account-opening-error" className="error-text">{errors.opening}</p>}
      </div>
      <button type="submit" className="btn btn-primary sm:mt-6">Créer</button>
    </form>
  )
}

function AccountRow({ account, data }: { account: Account; data: AppData }) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(account.name)
  const [error, setError] = useState<string | null>(null)
  const balance = accountBalance(account, data.transactions)
  const deletable = canDeleteAccount(account.id, data.transactions)
  const { id, ...accountData } = account

  async function handleRename(event: FormEvent) {
    event.preventDefault()
    if (name.trim() === '') {
      setError('Le nom ne peut pas être vide.')
      return
    }
    await saveAccount(id, { ...accountData, name: name.trim() })
    setRenaming(false)
    setError(null)
    toast.success('Compte renommé')
  }

  async function toggleArchive() {
    await saveAccount(id, { ...accountData, archived: !account.archived })
    toast.success(account.archived ? 'Compte réactivé' : 'Compte archivé : il n’est plus proposé pour une nouvelle opération')
  }

  async function handleDelete() {
    if (!canDeleteAccount(id, data.transactions)) {
      toast.error('Ce compte a des opérations : archivez-le plutôt.')
      return
    }
    await deleteAccount(id, accountData)
    toast.success('Compte supprimé')
  }

  return (
    <li className={`flex flex-wrap items-center gap-3 px-4 py-3 ${account.archived ? 'opacity-70' : ''}`}>
      {renaming ? (
        <form onSubmit={(event) => void handleRename(event)} className="flex flex-1 flex-wrap items-start gap-2">
          <div className="min-w-40 flex-1">
            <label htmlFor={`rename-${id}`} className="sr-only">Nouveau nom</label>
            <input id={`rename-${id}`} className="field" value={name} autoFocus maxLength={80} onChange={(event) => setName(event.target.value)} aria-invalid={error !== null} />
            {error !== null && <p className="error-text">{error}</p>}
          </div>
          <button type="submit" className="btn btn-primary">Valider</button>
          <button type="button" className="btn btn-ghost" onClick={() => { setRenaming(false); setName(account.name) }}>Annuler</button>
        </form>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">
              {account.name} {account.archived && <span className="ml-1 rounded bg-surface-2 px-1.5 py-0.5 text-xs text-muted">archivé</span>}
            </p>
            <p className="text-sm text-muted">
              {account.currency} · départ {formatAmount(account.openingBalance, account.currency)}
            </p>
          </div>
          <p className={`font-semibold ${balance < 0 ? 'text-expense' : ''}`}>{formatAmount(balance, account.currency)}</p>
          <div className="flex gap-1">
            <button type="button" className="rounded-lg p-2 hover:bg-surface-2" onClick={() => setRenaming(true)} aria-label={`Renommer ${account.name}`} title="Renommer">
              <Pencil size={16} aria-hidden />
            </button>
            <button type="button" className="rounded-lg p-2 hover:bg-surface-2" onClick={() => void toggleArchive()} aria-label={account.archived ? `Réactiver ${account.name}` : `Archiver ${account.name}`} title={account.archived ? 'Réactiver' : 'Archiver'}>
              {account.archived ? <ArchiveRestore size={16} aria-hidden /> : <Archive size={16} aria-hidden />}
            </button>
            <button
              type="button"
              className="rounded-lg p-2 text-expense hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-30"
              onClick={() => void handleDelete()}
              disabled={!deletable}
              aria-label={`Supprimer ${account.name}`}
              title={deletable ? 'Supprimer' : 'Compte avec opérations : archivez-le plutôt'}
            >
              <Trash2 size={16} aria-hidden />
            </button>
          </div>
        </>
      )}
    </li>
  )
}

export function AccountsView({ data }: { data: AppData }) {
  return (
    <div className="space-y-4">
      <NewAccountForm />
      {data.accounts.length === 0 ? (
        <EmptyState icon={<Wallet size={22} aria-hidden />} title="Aucun compte pour l’instant">
          Créez un compte en ariary ou en euros pour commencer à suivre vos opérations.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {data.accounts.map((account) => (
            <AccountRow key={account.id} account={account} data={data} />
          ))}
        </ul>
      )}
    </div>
  )
}
