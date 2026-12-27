import { useAutoAnimate } from '@formkit/auto-animate/react'
import { ArrowLeftRight, Plus, ReceiptText, Search } from 'lucide-react'
import { useState } from 'react'
import { formatFrenchDate, type MonthKey } from '../../shared/dates'
import { formatAmount } from '../../shared/money'
import type { Transaction } from '../../shared/types'
import { accountBalance, filterTransactions, transactionsOfMonth } from '../domain/finance'
import type { AppData } from '../data/useAppData'
import { EmptyState } from './Modal'

type Props = { data: AppData; month: MonthKey; onAdd: () => void; onEdit: (transaction: Transaction) => void }

export function TransactionsView({ data, month, onAdd, onEdit }: Props) {
  const [accountFilter, setAccountFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [search, setSearch] = useState('')
  const [listRef] = useAutoAnimate<HTMLUListElement>()

  const ofMonth = transactionsOfMonth(data.transactions, month)
  const visible = filterTransactions(ofMonth, {
    accountId: accountFilter === '' ? null : accountFilter,
    categoryId: categoryFilter === '' ? null : categoryFilter,
    search,
  })
  const accountById = new Map(data.accounts.map((account) => [account.id, account]))
  const categoryById = new Map(data.categories.map((category) => [category.id, category]))
  const filtering = accountFilter !== '' || categoryFilter !== '' || search.trim() !== ''

  return (
    <div className="space-y-4">
      <section aria-label="Soldes des comptes" className="flex gap-3 overflow-x-auto pb-1">
        {data.accounts
          .filter((account) => !account.archived)
          .map((account) => {
            const balance = accountBalance(account, data.transactions)
            return (
              <div key={account.id} className="card min-w-44 shrink-0 py-3">
                <p className="truncate text-sm text-muted">{account.name}</p>
                <p className={`text-lg font-semibold ${balance < 0 ? 'text-expense' : ''}`}>{formatAmount(balance, account.currency)}</p>
              </div>
            )
          })}
      </section>

      <div className="card grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="filter-account" className="label">Compte</label>
          <select id="filter-account" className="field" value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)}>
            <option value="">Tous les comptes</option>
            {data.accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
                {account.archived ? ' (archivé)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="filter-category" className="label">Catégorie</label>
          <select id="filter-category" className="field" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
            <option value="">Toutes les catégories</option>
            {data.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="filter-search" className="label">Rechercher dans les notes</label>
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden />
            <input id="filter-search" type="search" className="field pl-9" placeholder="café, loyer…" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        filtering ? (
          <EmptyState icon={<Search size={22} aria-hidden />} title="Aucune opération ne correspond">
            Essayez un autre compte, une autre catégorie ou un autre mot.
          </EmptyState>
        ) : (
          <EmptyState icon={<ReceiptText size={22} aria-hidden />} title="Aucune opération ce mois-ci">
            <p className="mb-4">Ajoutez votre première dépense en quelques secondes.</p>
            <button type="button" className="btn btn-primary" onClick={onAdd}>
              <Plus size={16} aria-hidden /> Nouvelle opération
            </button>
          </EmptyState>
        )
      ) : (
        <ul ref={listRef} className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {visible.map((transaction) => {
            const account = accountById.get(transaction.accountId)
            const currency = account?.currency ?? 'EUR'
            let title: string
            let amountClass: string
            let sign: string
            if (transaction.type === 'transfer') {
              title = `Virement vers ${accountById.get(transaction.toAccountId ?? '')?.name ?? 'compte inconnu'}`
              amountClass = 'text-fg'
              sign = ''
            } else {
              title = categoryById.get(transaction.categoryId ?? '')?.name ?? 'Catégorie supprimée'
              amountClass = transaction.type === 'income' ? 'text-income' : 'text-expense'
              sign = transaction.type === 'income' ? '+' : '−'
            }
            return (
              <li key={transaction.id}>
                <button type="button" onClick={() => onEdit(transaction)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2 focus-visible:-outline-offset-2">
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${transaction.type === 'transfer' ? 'bg-surface-2 text-muted' : 'bg-accent-soft text-accent'}`} aria-hidden>
                    {transaction.type === 'transfer' ? <ArrowLeftRight size={16} /> : title.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{title}</span>
                    <span className="block truncate text-sm text-muted">
                      {formatFrenchDate(transaction.date)} · {account?.name ?? 'Compte inconnu'}
                      {transaction.note !== '' ? ` · ${transaction.note}` : ''}
                    </span>
                  </span>
                  <span className={`shrink-0 font-semibold ${amountClass}`}>
                    {sign}
                    {formatAmount(transaction.amount, currency)}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
