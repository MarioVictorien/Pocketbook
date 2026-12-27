import { isInMonth, type IsoMonth } from './dates.ts';
import type { Currency } from './money.ts';
import type {
  Account,
  AccountItem,
  CategoryItem,
  Transaction,
  TransactionItem,
} from './schemas.ts';

export function balanceEffect(transaction: Transaction, accountId: string): number {
  if (transaction.type === 'transfer') {
    if (transaction.accountId === accountId) {
      return -transaction.amount;
    }
    if (transaction.toAccountId === accountId) {
      return transaction.amount;
    }
    return 0;
  }
  if (transaction.accountId !== accountId) {
    return 0;
  }
  if (transaction.type === 'income') {
    return transaction.amount;
  }
  return -transaction.amount;
}

export function computeBalances(
  accounts: AccountItem[],
  transactions: TransactionItem[],
): Map<string, number> {
  const balances = new Map<string, number>();
  for (const account of accounts) {
    balances.set(account.id, account.data.openingBalance);
  }
  const addToBalance = (accountId: string, effect: number) => {
    const balance = balances.get(accountId);
    if (balance !== undefined) {
      balances.set(accountId, balance + effect);
    }
  };
  for (const { data } of transactions) {
    addToBalance(data.accountId, balanceEffect(data, data.accountId));
    if (data.type === 'transfer') {
      addToBalance(data.toAccountId, balanceEffect(data, data.toAccountId));
    }
  }
  return balances;
}

export type CurrencySummary = { currency: Currency; income: number; expense: number };

function accountsById(accounts: AccountItem[]): Map<string, Account> {
  return new Map(accounts.map((account) => [account.id, account.data]));
}

// Une ligne par devise utilisée par un compte ou par une opération du mois, jamais de total commun.
export function summarizeMonth(
  accounts: AccountItem[],
  transactions: TransactionItem[],
  month: IsoMonth,
): CurrencySummary[] {
  const accountById = accountsById(accounts);
  const totals: Record<Currency, CurrencySummary> = {
    MGA: { currency: 'MGA', income: 0, expense: 0 },
    EUR: { currency: 'EUR', income: 0, expense: 0 },
  };
  const visibleCurrencies = new Set<Currency>();
  for (const { data: account } of accounts) {
    if (!account.archived) {
      visibleCurrencies.add(account.currency);
    }
  }
  for (const { data: transaction } of transactions) {
    const account = accountById.get(transaction.accountId);
    if (!account || transaction.type === 'transfer' || !isInMonth(transaction.date, month)) {
      continue;
    }
    visibleCurrencies.add(account.currency);
    totals[account.currency][transaction.type] += transaction.amount;
  }
  return [totals.MGA, totals.EUR].filter((summary) => visibleCurrencies.has(summary.currency));
}

export type CategorySpending = { categoryId: string; amount: number };

export function spendingByCategory(
  accounts: AccountItem[],
  transactions: TransactionItem[],
  month: IsoMonth,
  currency: Currency,
): CategorySpending[] {
  const accountById = accountsById(accounts);
  const amounts = new Map<string, number>();
  for (const { data: transaction } of transactions) {
    if (transaction.type !== 'expense' || !isInMonth(transaction.date, month)) {
      continue;
    }
    if (accountById.get(transaction.accountId)?.currency !== currency) {
      continue;
    }
    const previousAmount = amounts.get(transaction.categoryId) ?? 0;
    amounts.set(transaction.categoryId, previousAmount + transaction.amount);
  }
  return [...amounts]
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .sort((left, right) => right.amount - left.amount);
}

export function spendingByDay(
  accounts: AccountItem[],
  transactions: TransactionItem[],
  month: IsoMonth,
  currency: Currency,
  dayCount: number,
): number[] {
  const accountById = accountsById(accounts);
  const amounts = new Array<number>(dayCount).fill(0);
  for (const { data: transaction } of transactions) {
    if (transaction.type !== 'expense' || !isInMonth(transaction.date, month)) {
      continue;
    }
    if (accountById.get(transaction.accountId)?.currency !== currency) {
      continue;
    }
    const dayIndex = Number(transaction.date.slice(8)) - 1;
    amounts[dayIndex] = (amounts[dayIndex] ?? 0) + transaction.amount;
  }
  return amounts;
}

// Pourcentage entier arrondi à l'inférieur, sans passer par un nombre à virgule.
export function wholePercentage(part: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Number((BigInt(part) * 100n) / BigInt(total));
}

export type BudgetStatus = {
  categoryId: string;
  currency: Currency;
  budgeted: number;
  spent: number;
  remaining: number;
  percentage: number;
  isExceeded: boolean;
};

export function computeBudgets(
  categories: CategoryItem[],
  accounts: AccountItem[],
  transactions: TransactionItem[],
  month: IsoMonth,
): BudgetStatus[] {
  const spendingByCurrency: Record<Currency, CategorySpending[]> = {
    MGA: spendingByCategory(accounts, transactions, month, 'MGA'),
    EUR: spendingByCategory(accounts, transactions, month, 'EUR'),
  };
  const statuses: BudgetStatus[] = [];
  for (const category of categories) {
    const budget = category.data.budget;
    if (!budget) {
      continue;
    }
    const spending = spendingByCurrency[budget.currency].find(
      (entry) => entry.categoryId === category.id,
    );
    const spent = spending?.amount ?? 0;
    statuses.push({
      categoryId: category.id,
      currency: budget.currency,
      budgeted: budget.amount,
      spent,
      remaining: budget.amount - spent,
      percentage: wholePercentage(spent, budget.amount),
      isExceeded: spent > budget.amount,
    });
  }
  return statuses.sort((left, right) => right.percentage - left.percentage);
}
