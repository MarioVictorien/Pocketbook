import type { Currency } from '../../shared/money'
import { isInMonth, type MonthKey } from '../../shared/dates'
import type { Account, Budget, Category, Transaction } from '../../shared/types'

/** Solde = solde de départ + revenus − dépenses − virements sortants + virements entrants. */
export function accountBalance(account: Account, transactions: readonly Transaction[]): number {
  let balance = account.openingBalance
  for (const transaction of transactions) {
    if (transaction.type === 'income' && transaction.accountId === account.id) {
      balance += transaction.amount
    } else if (transaction.type === 'expense' && transaction.accountId === account.id) {
      balance -= transaction.amount
    } else if (transaction.type === 'transfer') {
      if (transaction.accountId === account.id) {
        balance -= transaction.amount
      }
      if (transaction.toAccountId === account.id) {
        balance += transaction.amount
      }
    }
  }
  return balance
}

export type CurrencyTotals = { currency: Currency; income: number; expense: number }

/** Totaux du mois par devise ; les virements n'y entrent jamais. */
export function monthTotals(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  month: MonthKey,
): CurrencyTotals[] {
  const currencyByAccount = new Map(accounts.map((account) => [account.id, account.currency]))
  const totals = new Map<Currency, CurrencyTotals>()
  for (const transaction of transactions) {
    if (transaction.type === 'transfer' || !isInMonth(transaction.date, month)) {
      continue
    }
    const currency = currencyByAccount.get(transaction.accountId)
    if (currency === undefined) {
      continue
    }
    const entry = totals.get(currency) ?? { currency, income: 0, expense: 0 }
    if (transaction.type === 'income') {
      entry.income += transaction.amount
    } else {
      entry.expense += transaction.amount
    }
    totals.set(currency, entry)
  }
  return [...totals.values()].sort((left, right) => left.currency.localeCompare(right.currency))
}

export type BudgetStatus = {
  budget: Budget
  spent: number
  remaining: number
  /** Pourcentage entier, arrondi à l'unité inférieure, calculé en entiers. */
  percent: number
  exceeded: boolean
}

/** Un budget ne compte que les dépenses de sa catégorie, dans sa devise, sur le mois. */
export function budgetStatus(
  budget: Budget,
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  month: MonthKey,
): BudgetStatus {
  const currencyByAccount = new Map(accounts.map((account) => [account.id, account.currency]))
  let spent = 0
  for (const transaction of transactions) {
    if (
      transaction.type === 'expense' &&
      transaction.categoryId === budget.categoryId &&
      isInMonth(transaction.date, month) &&
      currencyByAccount.get(transaction.accountId) === budget.currency
    ) {
      spent += transaction.amount
    }
  }
  return {
    budget,
    spent,
    remaining: budget.amount - spent,
    percent: Math.floor((spent * 100) / budget.amount),
    exceeded: spent > budget.amount,
  }
}

export type CategorySpending = { categoryId: string; name: string; amount: number }

export function expensesByCategory(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  categories: readonly Category[],
  month: MonthKey,
  currency: Currency,
): CategorySpending[] {
  const currencyByAccount = new Map(accounts.map((account) => [account.id, account.currency]))
  const nameById = new Map(categories.map((category) => [category.id, category.name]))
  const amounts = new Map<string, number>()
  for (const transaction of transactions) {
    if (
      transaction.type !== 'expense' ||
      transaction.categoryId === null ||
      !isInMonth(transaction.date, month) ||
      currencyByAccount.get(transaction.accountId) !== currency
    ) {
      continue
    }
    amounts.set(transaction.categoryId, (amounts.get(transaction.categoryId) ?? 0) + transaction.amount)
  }
  return [...amounts.entries()]
    .map(([categoryId, amount]) => ({ categoryId, name: nameById.get(categoryId) ?? 'Sans catégorie', amount }))
    .sort((left, right) => right.amount - left.amount)
}

/** Opérations du mois, la plus récente en premier (à date égale, ordre stable par identifiant). */
export function transactionsOfMonth(transactions: readonly Transaction[], month: MonthKey): Transaction[] {
  return transactions
    .filter((transaction) => isInMonth(transaction.date, month))
    .sort((left, right) => {
      if (left.date !== right.date) {
        return left.date < right.date ? 1 : -1
      }
      return left.id < right.id ? 1 : -1
    })
}

/** Minuscules et sans accents, pour une recherche « café » = « CAFE ». */
export function normalizeForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

export type TransactionFilters = { accountId: string | null; categoryId: string | null; search: string }

export function filterTransactions(
  transactions: readonly Transaction[],
  filters: TransactionFilters,
): Transaction[] {
  const needle = normalizeForSearch(filters.search.trim())
  return transactions.filter((transaction) => {
    if (
      filters.accountId !== null &&
      transaction.accountId !== filters.accountId &&
      transaction.toAccountId !== filters.accountId
    ) {
      return false
    }
    if (filters.categoryId !== null && transaction.categoryId !== filters.categoryId) {
      return false
    }
    if (needle !== '' && !normalizeForSearch(transaction.note).includes(needle)) {
      return false
    }
    return true
  })
}

export function canDeleteAccount(accountId: string, transactions: readonly Transaction[]): boolean {
  return !transactions.some(
    (transaction) => transaction.accountId === accountId || transaction.toAccountId === accountId,
  )
}

export function canDeleteCategory(
  categoryId: string,
  transactions: readonly Transaction[],
  budgets: readonly Budget[],
): boolean {
  const usedByTransaction = transactions.some((transaction) => transaction.categoryId === categoryId)
  const usedByBudget = budgets.some((budget) => budget.categoryId === categoryId)
  return !usedByTransaction && !usedByBudget
}

/** Un virement n'est permis qu'entre deux comptes distincts de même devise. */
export function transferError(from: Account | undefined, to: Account | undefined): string | null {
  if (from === undefined || to === undefined) {
    return 'Choisissez le compte de départ et le compte d’arrivée.'
  }
  if (from.id === to.id) {
    return 'Les deux comptes doivent être différents.'
  }
  if (from.currency !== to.currency) {
    return 'Un virement relie deux comptes de même devise.'
  }
  return null
}
