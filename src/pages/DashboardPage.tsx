import clsx from 'clsx';
import { ArrowRight, ChartColumn, Receipt, Target, TriangleAlert, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { computeBudgets, summarizeMonth, type BudgetStatus } from '../../shared/finance.ts';
import { currencySymbol, formatAmount, type Currency } from '../../shared/money.ts';
import { listMonthTransactions, NO_FILTERS } from '../../shared/transactionList.ts';
import { CategoryIcon } from '../components/CategoryIcon.tsx';
import { useInterface } from '../components/Interface.tsx';
import { MonthNavigator } from '../components/MonthNavigator.tsx';
import { CategoryChart, DailyChart } from '../components/SpendingCharts.tsx';
import { TransactionRow } from '../components/TransactionRow.tsx';
import {
  Button,
  Card,
  CardTitle,
  EmptyState,
  PageHeader,
  SegmentedControl,
} from '../components/ui.tsx';
import { useAppData } from '../data/AppData.tsx';

const RECENT_COUNT = 6;

const LINK_STYLE =
  'inline-flex min-h-8 items-center gap-1 rounded-lg text-sm font-semibold text-accent hover:underline';

export function DashboardPage() {
  const { accounts } = useAppData();
  const { openAccountForm } = useInterface();
  if (accounts.length === 0) {
    return (
      <>
        <PageHeader title="Bienvenue" />
        <Card>
          <EmptyState
            icon={<Wallet className="size-6" />}
            title="Commencez par créer un compte"
            description="Banque, espèces, mobile money : chaque compte a sa devise et son solde. Vos catégories sont déjà prêtes."
            action={
              <Button variant="primary" onClick={openAccountForm}>
                Créer un compte
              </Button>
            }
          />
        </Card>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Tableau de bord">
        <MonthNavigator />
      </PageHeader>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <MonthSummary />
          <SpendingCard />
          <RecentTransactions />
        </div>
        <div className="space-y-4 lg:col-span-2">
          <AccountBalances />
          <BudgetsCard />
        </div>
      </div>
    </>
  );
}

function MonthSummary() {
  const { accounts, transactions } = useAppData();
  const { month } = useInterface();
  const summaries = summarizeMonth(accounts, transactions, month);
  return (
    <div className="space-y-3">
      {summaries.map(({ currency, income, expense }) => (
        <Card key={currency}>
          <h2 className="sr-only">Totaux du mois en {currencySymbol(currency)}</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            <SummaryFigure label="Dépenses" value={formatAmount(expense, currency)} />
            <SummaryFigure label="Revenus" value={formatAmount(income, currency)} tone="income" />
            <SummaryFigure
              label="Écart du mois"
              value={formatAmount(income - expense, currency)}
              tone={income < expense ? 'expense' : 'neutral'}
            />
          </dl>
        </Card>
      ))}
    </div>
  );
}

type SummaryFigureProps = {
  label: string;
  value: string;
  tone?: 'neutral' | 'income' | 'expense';
};

function SummaryFigure({ label, value, tone = 'neutral' }: SummaryFigureProps) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd
        className={clsx(
          'amount mt-0.5 text-lg font-bold tracking-tight sm:text-xl',
          tone === 'income' && 'text-income',
          tone === 'expense' && 'text-expense',
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function SpendingCard() {
  const { accounts, transactions } = useAppData();
  const { month } = useInterface();
  const [view, setView] = useState<'category' | 'day'>('category');
  const [chosenCurrency, setChosenCurrency] = useState<Currency | null>(null);
  const currencies = summarizeMonth(accounts, transactions, month)
    .filter((summary) => summary.expense > 0)
    .map((summary) => summary.currency);
  const currency =
    chosenCurrency && currencies.includes(chosenCurrency) ? chosenCurrency : currencies[0];
  return (
    <Card>
      <CardTitle>Où part l’argent</CardTitle>
      {currency ? (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            <SegmentedControl
              legend="Répartition affichée"
              options={[
                { value: 'category', label: 'Par catégorie' },
                { value: 'day', label: 'Par jour' },
              ]}
              value={view}
              onChange={setView}
            />
            {currencies.length > 1 ? (
              <SegmentedControl
                legend="Devise affichée"
                options={currencies.map((option) => ({
                  value: option,
                  label: currencySymbol(option),
                }))}
                value={currency}
                onChange={setChosenCurrency}
              />
            ) : null}
          </div>
          {view === 'category' ? (
            <CategoryChart month={month} currency={currency} />
          ) : (
            <DailyChart key={month} month={month} currency={currency} />
          )}
        </>
      ) : (
        <EmptyState
          icon={<ChartColumn className="size-6" />}
          title="Aucune dépense ce mois-ci"
          description="La répartition apparaîtra dès la première dépense."
        />
      )}
    </Card>
  );
}

function RecentTransactions() {
  const { transactions } = useAppData();
  const { month, openTransactionForm } = useInterface();
  const items = listMonthTransactions(transactions, month, NO_FILTERS).slice(0, RECENT_COUNT);
  return (
    <Card>
      <CardTitle
        action={
          <Link to="/operations" className={LINK_STYLE}>
            Tout voir <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        }
      >
        Dernières opérations du mois
      </CardTitle>
      {items.length > 0 ? (
        <div className="-mx-2">
          {items.map((item) => (
            <TransactionRow key={item.id} item={item} isDateVisible />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Receipt className="size-6" />}
          title="Rien pour ce mois"
          description="Un montant, une catégorie, et c’est noté."
          action={
            <Button variant="primary" onClick={() => openTransactionForm({ mode: 'create' })}>
              Ajouter une opération
            </Button>
          }
        />
      )}
    </Card>
  );
}

function AccountBalances() {
  const { accounts, balances } = useAppData();
  const activeAccounts = accounts.filter(({ data }) => !data.archived);
  return (
    <Card>
      <CardTitle
        action={
          <Link to="/comptes" className={LINK_STYLE}>
            Gérer <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        }
      >
        Comptes
      </CardTitle>
      {activeAccounts.length === 0 ? (
        <p className="text-sm text-muted">Tous vos comptes sont archivés.</p>
      ) : null}
      <ul className="divide-y divide-line">
        {activeAccounts.map(({ id, data }) => {
          const balance = balances.get(id) ?? 0;
          return (
            <li key={id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="truncate text-sm">{data.name}</span>
              <span className={clsx('amount font-semibold', balance < 0 && 'text-expense')}>
                {formatAmount(balance, data.currency)}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function BudgetsCard() {
  const { accounts, transactions, categories } = useAppData();
  const { month } = useInterface();
  const budgets = computeBudgets(categories, accounts, transactions, month);
  return (
    <Card>
      <CardTitle
        action={
          <Link to="/categories" className={LINK_STYLE}>
            Régler <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        }
      >
        Budgets du mois
      </CardTitle>
      {budgets.length > 0 ? (
        <ul className="space-y-5">
          {budgets.map((budget) => (
            <BudgetRow key={budget.categoryId} budget={budget} />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<Target className="size-6" />}
          title="Aucun budget"
          description="Fixez un plafond mensuel sur une catégorie de dépense pour suivre ce qu’il reste."
        />
      )}
    </Card>
  );
}

function BudgetRow({ budget }: { budget: BudgetStatus }) {
  const { categories } = useAppData();
  const category = categories.find(({ id }) => id === budget.categoryId)?.data;
  const isNearLimit = !budget.isExceeded && budget.percentage >= 80;
  return (
    <li>
      <div className="flex items-center gap-2 text-sm">
        <CategoryIcon icon={category?.icon ?? 'tag'} className="size-4 shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate font-medium">{category?.name}</span>
        <span
          className={clsx('amount font-semibold', budget.isExceeded ? 'text-danger' : 'text-ink')}
        >
          {budget.percentage} %
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`Budget ${category?.name ?? ''}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(budget.percentage, 100)}
        aria-valuetext={`${budget.percentage} %`}
        className="my-2 h-2 overflow-hidden rounded-full bg-sunken"
      >
        <div
          className={clsx(
            'h-full rounded-full transition-[width] duration-300 ease-out-strong',
            budget.isExceeded && 'bg-danger',
            isNearLimit && 'bg-warning',
            !budget.isExceeded && !isNearLimit && 'bg-accent',
          )}
          style={{ width: `${Math.min(budget.percentage, 100)}%` }}
        />
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted">
        <span className="amount">
          {formatAmount(budget.spent, budget.currency)} sur{' '}
          {formatAmount(budget.budgeted, budget.currency)}
        </span>
        {budget.isExceeded ? (
          <span className="amount inline-flex items-center gap-1 font-semibold text-danger">
            <TriangleAlert aria-hidden="true" className="size-3.5" />
            Dépassé de {formatAmount(-budget.remaining, budget.currency)}
          </span>
        ) : (
          <span className="amount">Reste {formatAmount(budget.remaining, budget.currency)}</span>
        )}
      </div>
    </li>
  );
}
