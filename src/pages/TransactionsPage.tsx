import { Receipt, Search, SearchX } from 'lucide-react';
import { useState } from 'react';
import { formatFrenchDate, formatMonth, weekdayName } from '../../shared/dates.ts';
import {
  groupByDay,
  listMonthTransactions,
  NO_FILTERS,
  type TransactionFilters,
} from '../../shared/transactionList.ts';
import { useInterface } from '../components/Interface.tsx';
import { MonthNavigator } from '../components/MonthNavigator.tsx';
import { TransactionRow } from '../components/TransactionRow.tsx';
import { Button, Card, EmptyState, PageHeader, SelectField } from '../components/ui.tsx';
import { useAppData } from '../data/AppData.tsx';
import { plural } from '../lib/plural.ts';

export function TransactionsPage() {
  const { accounts, categories, transactions } = useAppData();
  const { month, openTransactionForm } = useInterface();
  const [filters, setFilters] = useState<TransactionFilters>(NO_FILTERS);
  const visibleTransactions = listMonthTransactions(transactions, month, filters);
  const hasFilters =
    filters.accountId !== '' || filters.categoryId !== '' || filters.search.trim() !== '';
  const expenseCategories = categories.filter(({ data }) => data.kind === 'expense');
  const incomeCategories = categories.filter(({ data }) => data.kind === 'income');

  return (
    <>
      <PageHeader title="Opérations">
        <MonthNavigator />
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr]">
        <div className="relative col-span-2 sm:col-span-1">
          <label htmlFor="transaction-search" className="sr-only">
            Rechercher dans les notes
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted"
          />
          <input
            id="transaction-search"
            type="search"
            placeholder="Rechercher dans les notes"
            value={filters.search}
            onChange={(event) => setFilters({ ...filters, search: event.target.value })}
            className="h-11 w-full rounded-xl border border-control bg-surface pr-3 pl-9 text-base placeholder:text-muted sm:text-sm"
          />
        </div>
        <SelectField
          label="Filtrer par compte"
          isLabelHidden
          value={filters.accountId}
          onChange={(event) => setFilters({ ...filters, accountId: event.target.value })}
        >
          <option value="">Tous les comptes</option>
          {accounts.map(({ id, data }) => (
            <option key={id} value={id}>
              {data.name}
              {data.archived ? ' (archivé)' : ''}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Filtrer par catégorie"
          isLabelHidden
          value={filters.categoryId}
          onChange={(event) => setFilters({ ...filters, categoryId: event.target.value })}
        >
          <option value="">Toutes les catégories</option>
          <optgroup label="Dépenses">
            {expenseCategories.map(({ id, data }) => (
              <option key={id} value={id}>
                {data.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Revenus">
            {incomeCategories.map(({ id, data }) => (
              <option key={id} value={id}>
                {data.name}
              </option>
            ))}
          </optgroup>
        </SelectField>
      </div>

      {hasFilters && visibleTransactions.length > 0 ? (
        <div className="mb-3 flex items-center justify-between text-sm text-muted">
          <p role="status">
            {plural(visibleTransactions.length, 'opération trouvée', 'opérations trouvées')}
          </p>
          <Button variant="ghost" onClick={() => setFilters(NO_FILTERS)}>
            Effacer les filtres
          </Button>
        </div>
      ) : null}

      <Card>
        {visibleTransactions.length === 0 && hasFilters ? (
          <EmptyState
            icon={<SearchX className="size-6" />}
            title="Aucun résultat"
            description={`Rien ne correspond à ces filtres en ${formatMonth(month)}.`}
            action={<Button onClick={() => setFilters(NO_FILTERS)}>Effacer les filtres</Button>}
          />
        ) : null}
        {visibleTransactions.length === 0 && !hasFilters ? (
          <EmptyState
            icon={<Receipt className="size-6" />}
            title={`Rien en ${formatMonth(month)}`}
            description="Changez de mois, ou notez une première opération."
            action={
              <Button variant="primary" onClick={() => openTransactionForm({ mode: 'create' })}>
                Ajouter une opération
              </Button>
            }
          />
        ) : null}
        <div className="space-y-4">
          {groupByDay(visibleTransactions).map((group) => (
            <section key={group.day}>
              <h2 className="mb-1 text-xs font-semibold text-muted">
                <span className="inline-block first-letter:uppercase">
                  {weekdayName(group.day)}
                </span>{' '}
                {formatFrenchDate(group.day)}
              </h2>
              <div className="-mx-2">
                {group.items.map((item) => (
                  <TransactionRow key={item.id} item={item} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </Card>
    </>
  );
}
