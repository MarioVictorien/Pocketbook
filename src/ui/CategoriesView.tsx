import { Pencil, Target, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { amountToInput, formatAmount, parseAmount, type Currency } from '../../shared/money'
import type { Category } from '../../shared/types'
import { canDeleteCategory } from '../domain/finance'
import { deleteBudget, deleteCategory, newId, saveBudget, saveCategory } from '../data/repository'
import type { AppData } from '../data/useAppData'

function BudgetEditor({ category, data, onClose }: { category: Category; data: AppData; onClose: () => void }) {
  const existing = data.budgets.find((budget) => budget.categoryId === category.id)
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? 'MGA')
  const [amountText, setAmountText] = useState(existing !== undefined ? amountToInput(existing.amount, existing.currency) : '')
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseAmount(amountText, currency)
    if (!parsed.ok) {
      setError(parsed.error)
      return
    }
    await saveBudget(existing?.id ?? newId(), { categoryId: category.id, amount: parsed.value, currency })
    toast.success(`Budget mensuel de ${formatAmount(parsed.value, currency)} pour « ${category.name} »`)
    onClose()
  }

  async function handleRemove() {
    if (existing === undefined) {
      return
    }
    const { id, ...budgetData } = existing
    await deleteBudget(id, budgetData)
    toast.success('Budget retiré')
    onClose()
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate className="mt-2 grid gap-2 rounded-xl bg-surface-2 p-3 sm:grid-cols-[1fr_auto_auto] sm:items-start">
      <div>
        <label htmlFor={`budget-${category.id}`} className="label">Budget mensuel</label>
        <input id={`budget-${category.id}`} className="field" inputMode="decimal" autoFocus value={amountText} onChange={(event) => setAmountText(event.target.value)} aria-invalid={error !== null} aria-describedby={error !== null ? `budget-${category.id}-error` : undefined} />
        {error !== null && <p id={`budget-${category.id}-error`} className="error-text">{error}</p>}
      </div>
      <div>
        <label htmlFor={`budget-currency-${category.id}`} className="label">Devise</label>
        <select id={`budget-currency-${category.id}`} className="field" value={currency} onChange={(event) => setCurrency(event.target.value === 'EUR' ? 'EUR' : 'MGA')}>
          <option value="MGA">MGA</option>
          <option value="EUR">EUR</option>
        </select>
      </div>
      <div className="flex gap-2 sm:mt-6">
        <button type="submit" className="btn btn-primary">Enregistrer</button>
        {existing !== undefined && <button type="button" className="btn btn-ghost" onClick={() => void handleRemove()}>Retirer</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>Annuler</button>
      </div>
    </form>
  )
}

function CategoryRow({ category, data }: { category: Category; data: AppData }) {
  const [renaming, setRenaming] = useState(false)
  const [editingBudget, setEditingBudget] = useState(false)
  const [name, setName] = useState(category.name)
  const [error, setError] = useState<string | null>(null)
  const budget = data.budgets.find((item) => item.categoryId === category.id)
  const deletable = canDeleteCategory(category.id, data.transactions, data.budgets)
  const { id, ...categoryData } = category

  async function handleRename(event: FormEvent) {
    event.preventDefault()
    if (name.trim() === '') {
      setError('Le nom ne peut pas être vide.')
      return
    }
    await saveCategory(id, { ...categoryData, name: name.trim() })
    setRenaming(false)
    setError(null)
    toast.success('Catégorie renommée')
  }

  async function handleDelete() {
    if (!canDeleteCategory(id, data.transactions, data.budgets)) {
      toast.error('Catégorie utilisée par une opération ou un budget : suppression impossible.')
      return
    }
    await deleteCategory(id, categoryData)
    toast.success('Catégorie supprimée')
  }

  return (
    <li className="px-4 py-3">
      {renaming ? (
        <form onSubmit={(event) => void handleRename(event)} className="flex flex-wrap items-start gap-2">
          <div className="min-w-40 flex-1">
            <label htmlFor={`cat-rename-${id}`} className="sr-only">Nouveau nom</label>
            <input id={`cat-rename-${id}`} className="field" value={name} autoFocus maxLength={80} onChange={(event) => setName(event.target.value)} aria-invalid={error !== null} />
            {error !== null && <p className="error-text">{error}</p>}
          </div>
          <button type="submit" className="btn btn-primary">Valider</button>
          <button type="button" className="btn btn-ghost" onClick={() => { setRenaming(false); setName(category.name) }}>Annuler</button>
        </form>
      ) : (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{category.name}</p>
            {budget !== undefined && <p className="text-sm text-muted">Budget : {formatAmount(budget.amount, budget.currency)} / mois</p>}
          </div>
          {category.kind === 'expense' && (
            <button type="button" className="rounded-lg p-2 hover:bg-surface-2" onClick={() => setEditingBudget(!editingBudget)} aria-label={`Budget de ${category.name}`} title="Budget mensuel">
              <Target size={16} aria-hidden />
            </button>
          )}
          <button type="button" className="rounded-lg p-2 hover:bg-surface-2" onClick={() => setRenaming(true)} aria-label={`Renommer ${category.name}`} title="Renommer">
            <Pencil size={16} aria-hidden />
          </button>
          <button
            type="button"
            className="rounded-lg p-2 text-expense hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-30"
            onClick={() => void handleDelete()}
            disabled={!deletable}
            aria-label={`Supprimer ${category.name}`}
            title={deletable ? 'Supprimer' : 'Utilisée par une opération ou un budget'}
          >
            <Trash2 size={16} aria-hidden />
          </button>
        </div>
      )}
      {editingBudget && <BudgetEditor category={category} data={data} onClose={() => setEditingBudget(false)} />}
    </li>
  )
}

function CategoryColumn({ kind, data }: { kind: 'expense' | 'income'; data: AppData }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const title = kind === 'expense' ? 'Dépenses' : 'Revenus'
  const categories = data.categories.filter((category) => category.kind === kind)

  async function handleAdd(event: FormEvent) {
    event.preventDefault()
    if (name.trim() === '') {
      setError('Donnez un nom à la catégorie.')
      return
    }
    await saveCategory(newId(), { name: name.trim(), kind })
    toast.success(`Catégorie « ${name.trim()} » ajoutée`)
    setName('')
    setError(null)
  }

  return (
    <section className="space-y-3" aria-label={`Catégories de ${title.toLowerCase()}`}>
      <h3 className="font-semibold">{title}</h3>
      <form onSubmit={(event) => void handleAdd(event)} noValidate className="flex items-start gap-2">
        <div className="flex-1">
          <label htmlFor={`new-cat-${kind}`} className="sr-only">Nouvelle catégorie de {title.toLowerCase()}</label>
          <input id={`new-cat-${kind}`} className="field" placeholder="Nouvelle catégorie" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} aria-invalid={error !== null} />
          {error !== null && <p className="error-text">{error}</p>}
        </div>
        <button type="submit" className="btn btn-primary">Ajouter</button>
      </form>
      {categories.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-4 text-sm text-muted">Aucune catégorie de {title.toLowerCase()}.</p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {categories.map((category) => (
            <CategoryRow key={category.id} category={category} data={data} />
          ))}
        </ul>
      )}
    </section>
  )
}

export function CategoriesView({ data }: { data: AppData }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <CategoryColumn kind="expense" data={data} />
      <CategoryColumn kind="income" data={data} />
    </div>
  )
}
