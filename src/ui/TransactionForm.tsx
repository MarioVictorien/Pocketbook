import { useId, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { formatFrenchDate, parseFrenchDate, todayInTimeZone } from '../../shared/dates'
import { amountToInput, parseAmount } from '../../shared/money'
import type { Transaction, TransactionData } from '../../shared/types'
import { transferError } from '../domain/finance'
import { deleteTransaction, newId, saveTransaction } from '../data/repository'
import type { AppData } from '../data/useAppData'

type TransactionType = 'expense' | 'income' | 'transfer'
type FieldErrors = { amount?: string; account?: string; toAccount?: string; category?: string; date?: string }

const LAST_ACCOUNT_KEY = 'pocketbook-last-account'

type Props = { data: AppData; editing: Transaction | null; onDone: () => void }

export function TransactionForm({ data, editing, onDone }: Props) {
  const formId = useId()
  const activeAccounts = data.accounts.filter((account) => !account.archived || account.id === editing?.accountId || account.id === editing?.toAccountId)
  const lastAccount = localStorage.getItem(LAST_ACCOUNT_KEY)
  const defaultAccount = activeAccounts.find((account) => account.id === lastAccount)?.id ?? activeAccounts[0]?.id ?? ''

  const [type, setType] = useState<TransactionType>(editing?.type ?? 'expense')
  const [accountId, setAccountId] = useState(editing?.accountId ?? defaultAccount)
  const [toAccountId, setToAccountId] = useState(editing?.toAccountId ?? '')
  const account = data.accounts.find((item) => item.id === accountId)
  const [amountText, setAmountText] = useState(editing !== null && account !== undefined ? amountToInput(editing.amount, account.currency) : '')
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '')
  const today = todayInTimeZone(data.timeZone, new Date())
  const [dateText, setDateText] = useState(formatFrenchDate(editing?.date ?? today))
  const [note, setNote] = useState(editing?.note ?? '')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [confirmDelete, setConfirmDelete] = useState(false)

  const categoryKind = type === 'income' ? 'income' : 'expense'
  const categories = data.categories.filter((category) => category.kind === categoryKind)
  const destinationAccounts = activeAccounts.filter((item) => item.id !== accountId && (account === undefined || item.currency === account.currency))

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const nextErrors: FieldErrors = {}
    if (account === undefined) {
      nextErrors.account = 'Choisissez un compte.'
    }
    let amount = 0
    if (account !== undefined) {
      const parsed = parseAmount(amountText, account.currency)
      if (parsed.ok) {
        amount = parsed.value
      } else {
        nextErrors.amount = parsed.error
      }
    }
    const parsedDate = parseFrenchDate(dateText)
    if (!parsedDate.ok) {
      nextErrors.date = parsedDate.error
    }
    if (type === 'transfer') {
      const problem = transferError(account, data.accounts.find((item) => item.id === toAccountId))
      if (problem !== null) {
        nextErrors.toAccount = problem
      }
    } else if (!categories.some((category) => category.id === categoryId)) {
      nextErrors.category = 'Choisissez une catégorie.'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0 || !parsedDate.ok) {
      return
    }
    const payload: TransactionData = {
      type,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : null,
      amount,
      date: parsedDate.value,
      categoryId: type === 'transfer' ? null : categoryId,
      note: note.trim(),
    }
    try {
      await saveTransaction(editing?.id ?? newId(), payload)
      localStorage.setItem(LAST_ACCOUNT_KEY, accountId)
      toast.success(editing === null ? 'Opération enregistrée' : 'Opération modifiée')
      onDone()
    } catch (error) {
      console.error(error)
      toast.error('Échec de l’enregistrement local de l’opération')
    }
  }

  async function handleDelete() {
    if (editing === null) {
      return
    }
    try {
      await deleteTransaction(editing.id, editing)
      toast.success('Opération supprimée')
      onDone()
    } catch (error) {
      console.error(error)
      toast.error('Échec de la suppression de l’opération')
    }
  }

  if (activeAccounts.length === 0) {
    return <p className="text-sm text-muted">Créez d’abord un compte dans l’onglet « Comptes ».</p>
  }

  const typeLabels: Array<[TransactionType, string]> = [
    ['expense', 'Dépense'],
    ['income', 'Revenu'],
    ['transfer', 'Virement'],
  ]

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
      <fieldset>
        <legend className="label">Type</legend>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
          {typeLabels.map(([value, label]) => (
            <label
              key={value}
              className={`cursor-pointer rounded-lg px-2 py-1.5 text-center text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${type === value ? 'bg-surface shadow-sm' : 'text-muted'}`}
            >
              <input type="radio" name={`${formId}-type`} value={value} checked={type === value} onChange={() => setType(value)} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor={`${formId}-amount`} className="label">
          Montant {account !== undefined && <span className="text-muted">({account.currency})</span>}
        </label>
        <input
          id={`${formId}-amount`}
          className="field text-2xl font-semibold"
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          placeholder={account?.currency === 'MGA' ? '25 000' : '12,50'}
          value={amountText}
          onChange={(event) => setAmountText(event.target.value)}
          aria-invalid={errors.amount !== undefined}
          aria-describedby={errors.amount !== undefined ? `${formId}-amount-error` : undefined}
        />
        {errors.amount !== undefined && <p id={`${formId}-amount-error`} className="error-text">{errors.amount}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${formId}-account`} className="label">
            {type === 'transfer' ? 'Depuis le compte' : 'Compte'}
          </label>
          <select id={`${formId}-account`} className="field" value={accountId} onChange={(event) => setAccountId(event.target.value)} aria-invalid={errors.account !== undefined}>
            {activeAccounts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.currency})
              </option>
            ))}
          </select>
          {errors.account !== undefined && <p className="error-text">{errors.account}</p>}
        </div>

        {type === 'transfer' ? (
          <div>
            <label htmlFor={`${formId}-to`} className="label">Vers le compte</label>
            <select
              id={`${formId}-to`}
              className="field"
              value={toAccountId}
              onChange={(event) => setToAccountId(event.target.value)}
              aria-invalid={errors.toAccount !== undefined}
              aria-describedby={errors.toAccount !== undefined ? `${formId}-to-error` : undefined}
            >
              <option value="">Choisir…</option>
              {destinationAccounts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.currency})
                </option>
              ))}
            </select>
            {errors.toAccount !== undefined && <p id={`${formId}-to-error`} className="error-text">{errors.toAccount}</p>}
            {destinationAccounts.length === 0 && errors.toAccount === undefined && (
              <p className="mt-1 text-sm text-muted">Aucun autre compte dans cette devise.</p>
            )}
          </div>
        ) : (
          <div>
            <label htmlFor={`${formId}-category`} className="label">Catégorie</label>
            <select
              id={`${formId}-category`}
              className="field"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              aria-invalid={errors.category !== undefined}
              aria-describedby={errors.category !== undefined ? `${formId}-category-error` : undefined}
            >
              <option value="">Choisir…</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            {errors.category !== undefined && <p id={`${formId}-category-error`} className="error-text">{errors.category}</p>}
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${formId}-date`} className="label">Date (JJ/MM/AAAA)</label>
          <input
            id={`${formId}-date`}
            className="field"
            inputMode="numeric"
            value={dateText}
            onChange={(event) => setDateText(event.target.value)}
            aria-invalid={errors.date !== undefined}
            aria-describedby={errors.date !== undefined ? `${formId}-date-error` : undefined}
          />
          {errors.date !== undefined && <p id={`${formId}-date-error`} className="error-text">{errors.date}</p>}
        </div>
        <div>
          <label htmlFor={`${formId}-note`} className="label">Note (facultative)</label>
          <input id={`${formId}-note`} className="field" maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        {editing !== null ? (
          confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-sm">Supprimer ?</span>
              <button type="button" className="btn btn-danger" onClick={() => void handleDelete()}>Oui, supprimer</button>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>Non</button>
            </div>
          ) : (
            <button type="button" className="btn btn-ghost text-expense" onClick={() => setConfirmDelete(true)}>Supprimer</button>
          )
        ) : (
          <span />
        )}
        <button type="submit" className="btn btn-primary">
          {editing === null ? 'Enregistrer' : 'Enregistrer les modifications'}
        </button>
      </div>
    </form>
  )
}
