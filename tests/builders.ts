import type { Currency } from '../shared/money.ts';
import type { Account, Category, Transaction } from '../shared/schemas.ts';

export function buildAccount(name: string, currency: Currency, openingBalance = 0): Account {
  return { name, currency, openingBalance, archived: false, createdAt: 1 };
}

export function buildCategory(name: string, budget: Category['budget'] = null): Category {
  return { name, kind: 'expense', icon: 'tag', budget, createdAt: 1 };
}

export function buildExpense(
  accountId: string,
  amount: number,
  date = '2026-12-10',
  categoryId = 'category-groceries',
  note = '',
): Transaction {
  return {
    type: 'expense',
    accountId,
    currency: 'EUR',
    categoryId,
    amount,
    date,
    note,
    createdAt: 1,
  };
}

export function buildIncome(accountId: string, amount: number, date = '2026-12-10'): Transaction {
  return {
    type: 'income',
    currency: 'EUR',
    accountId,
    categoryId: 'category-salary',
    amount,
    date,
    note: '',
    createdAt: 1,
  };
}

export function buildTransfer(
  accountId: string,
  toAccountId: string,
  amount: number,
  date = '2026-12-10',
): Transaction {
  return {
    type: 'transfer',
    accountId,
    currency: 'EUR',
    toAccountId,
    amount,
    date,
    note: '',
    createdAt: 1,
  };
}
