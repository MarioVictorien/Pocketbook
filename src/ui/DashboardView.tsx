import { AlertTriangle, PieChart as PieIcon } from 'lucide-react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import type { MonthKey } from '../../shared/dates'
import { CURRENCIES, formatAmount, type Currency } from '../../shared/money'
import { budgetStatus, expensesByCategory, monthTotals } from '../domain/finance'
import type { AppData } from '../data/useAppData'
import { EmptyState } from './Modal'

const SLICE_COLORS = ['#0f766e', '#2563eb', '#d97706', '#db2777', '#7c3aed', '#65a30d', '#0891b2', '#dc2626']

function SpendingChart({ data, month, currency }: { data: AppData; month: MonthKey; currency: Currency }) {
  const slices = expensesByCategory(data.transactions, data.accounts, data.categories, month, currency)
  if (slices.length === 0) {
    return null
  }
  const total = slices.reduce((sum, slice) => sum + slice.amount, 0)
  return (
    <section className="card" aria-label={`Dépenses par catégorie en ${currency}`}>
      <h3 className="mb-3 font-semibold">Dépenses par catégorie · {currency}</h3>
      <div className="grid items-center gap-4 sm:grid-cols-2">
        <div className="h-52" aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={slices} dataKey="amount" nameKey="name" innerRadius="58%" outerRadius="90%" paddingAngle={2} stroke="none">
                {slices.map((slice, index) => (
                  <Cell key={slice.categoryId} fill={SLICE_COLORS[index % SLICE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(value) => formatAmount(Number(value), currency)} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="space-y-2 text-sm">
          {slices.map((slice, index) => (
            <li key={slice.categoryId} className="flex items-center gap-2">
              <span className="size-3 shrink-0 rounded-sm" style={{ background: SLICE_COLORS[index % SLICE_COLORS.length] }} aria-hidden />
              <span className="flex-1 truncate">{slice.name}</span>
              <span className="font-medium">{formatAmount(slice.amount, currency)}</span>
              <span className="w-10 text-right text-muted">{Math.round((slice.amount * 100) / total)} %</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function DashboardView({ data, month }: { data: AppData; month: MonthKey }) {
  const totals = monthTotals(data.transactions, data.accounts, month)
  const categoryById = new Map(data.categories.map((category) => [category.id, category]))
  const statuses = data.budgets.map((budget) => budgetStatus(budget, data.transactions, data.accounts, month))

  return (
    <div className="space-y-4">
      {totals.length === 0 ? (
        <EmptyState icon={<PieIcon size={22} aria-hidden />} title="Rien à résumer pour ce mois">
          Les totaux et graphiques apparaîtront dès la première dépense ou le premier revenu.
        </EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {totals.map((total) => (
            <section key={total.currency} className="card" aria-label={`Totaux en ${total.currency}`}>
              <p className="mb-2 text-sm font-medium text-muted">{total.currency}</p>
              <dl className="grid grid-cols-3 gap-2">
                <div>
                  <dt className="text-xs text-muted">Revenus</dt>
                  <dd className="font-semibold text-income">{formatAmount(total.income, total.currency)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Dépenses</dt>
                  <dd className="font-semibold text-expense">{formatAmount(total.expense, total.currency)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Solde du mois</dt>
                  <dd className="font-semibold">{formatAmount(total.income - total.expense, total.currency)}</dd>
                </div>
              </dl>
            </section>
          ))}
        </div>
      )}

      <section className="card" aria-label="Budgets du mois">
        <h3 className="mb-3 font-semibold">Budgets du mois</h3>
        {statuses.length === 0 ? (
          <p className="text-sm text-muted">Aucun budget. Définissez-en un sur une catégorie de dépense, dans l’onglet « Catégories ».</p>
        ) : (
          <ul className="space-y-4">
            {statuses.map((status) => (
              <li key={status.budget.id}>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">{categoryById.get(status.budget.categoryId)?.name ?? 'Catégorie supprimée'}</span>
                  <span className="text-muted">
                    {formatAmount(status.spent, status.budget.currency)} / {formatAmount(status.budget.amount, status.budget.currency)} · {status.percent} %
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(status.percent, 100)} aria-label="Part du budget consommée">
                  <div className={`h-full rounded-full ${status.exceeded ? 'bg-expense' : status.percent >= 80 ? 'bg-warn' : 'bg-accent'}`} style={{ width: `${Math.min(status.percent, 100)}%` }} />
                </div>
                <p className={`mt-1 flex items-center gap-1 text-sm ${status.exceeded ? 'font-medium text-expense' : 'text-muted'}`}>
                  {status.exceeded && <AlertTriangle size={14} aria-hidden />}
                  {status.exceeded
                    ? `Budget dépassé de ${formatAmount(-status.remaining, status.budget.currency)}`
                    : `Reste ${formatAmount(status.remaining, status.budget.currency)}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {CURRENCIES.map((currency) => (
        <SpendingChart key={currency} data={data} month={month} currency={currency} />
      ))}
    </div>
  )
}
