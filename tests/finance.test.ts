import { describe, expect, it } from 'vitest';
import {
  balanceEffect,
  computeBalances,
  computeBudgets,
  spendingByCategory,
  spendingByDay,
  summarizeMonth,
  wholePercentage,
} from '../shared/finance.ts';
import type { AccountItem, Transaction, TransactionItem } from '../shared/schemas.ts';
import {
  buildAccount,
  buildCategory,
  buildExpense,
  buildIncome,
  buildTransfer,
} from './builders.ts';

const accounts: AccountItem[] = [
  { id: 'bank', data: buildAccount('Banque', 'EUR', 100_00) },
  { id: 'cash', data: buildAccount('Espèces', 'EUR', 10_00) },
  { id: 'mvola', data: buildAccount('Mobile', 'MGA', 50_000) },
];

function items(...transactions: TransactionItem['data'][]): TransactionItem[] {
  return transactions.map((data, index) => ({ id: `transaction-${index}`, data }));
}

function inAriary(transaction: Transaction): Transaction {
  return { ...transaction, currency: 'MGA' };
}

describe('soldes', () => {
  it('additionne départ, revenus, dépenses et virements', () => {
    const balances = computeBalances(
      accounts,
      items(
        buildIncome('bank', 2_000_00),
        buildExpense('bank', 45_99),
        buildTransfer('bank', 'cash', 100_00),
        inAriary(buildExpense('mvola', 12_000)),
      ),
    );
    expect(balances.get('bank')).toBe(100_00 + 2_000_00 - 45_99 - 100_00);
    expect(balances.get('cash')).toBe(110_00);
    expect(balances.get('mvola')).toBe(38_000);
  });

  it('répercute la modification et la suppression d’un virement sur les deux comptes', () => {
    const changed = computeBalances(accounts, items(buildTransfer('cash', 'bank', 5_00)));
    expect([changed.get('bank'), changed.get('cash')]).toEqual([105_00, 5_00]);
    const removed = computeBalances(accounts, []);
    expect([removed.get('bank'), removed.get('cash')]).toEqual([100_00, 10_00]);
  });

  it('ignore un compte étranger à l’opération', () => {
    expect(balanceEffect(buildTransfer('bank', 'cash', 5), 'mvola')).toBe(0);
    expect(balanceEffect(buildExpense('bank', 5), 'mvola')).toBe(0);
    expect(computeBalances(accounts, items(buildExpense('inconnu', 5))).has('inconnu')).toBe(false);
  });
});

describe('totaux du mois', () => {
  const transactions = items(
    buildIncome('bank', 1_000_00, '2026-12-01'),
    buildExpense('bank', 30_00, '2026-12-31'),
    buildExpense('cash', 5_00, '2026-12-31', 'category-transport'),
    buildExpense('bank', 99_00, '2026-11-30'),
    inAriary(buildExpense('mvola', 7_000, '2026-12-02')),
    buildTransfer('bank', 'cash', 500_00, '2026-12-05'),
  );

  it('sépare les devises et ignore les virements', () => {
    expect(summarizeMonth(accounts, transactions, '2026-12')).toEqual([
      { currency: 'MGA', income: 0, expense: 7_000 },
      { currency: 'EUR', income: 1_000_00, expense: 35_00 },
    ]);
  });

  it('masque une devise dont le seul compte est archivé et sans mouvement', () => {
    const archived = accounts.map((account) =>
      account.id === 'mvola' ? { ...account, data: { ...account.data, archived: true } } : account,
    );
    const currencies = summarizeMonth(archived, [], '2026-12').map((entry) => entry.currency);
    expect(currencies).toEqual(['EUR']);
  });

  it('répartit les dépenses par catégorie et par jour', () => {
    expect(spendingByCategory(transactions, '2026-12', 'EUR')).toEqual([
      { categoryId: 'category-groceries', amount: 30_00 },
      { categoryId: 'category-transport', amount: 5_00 },
    ]);
    const days = spendingByDay(transactions, '2026-12', 'EUR', 31);
    expect(days[30]).toBe(35_00);
    expect(days.slice(0, 30).every((amount) => amount === 0)).toBe(true);
  });
});

describe('budgets', () => {
  const categories = [
    { id: 'food', data: buildCategory('Courses', { amount: 100_00, currency: 'EUR' }) },
    { id: 'fun', data: buildCategory('Loisirs', { amount: 10_000, currency: 'MGA' }) },
    { id: 'none', data: buildCategory('Sans budget') },
  ];

  it('ne compte que la catégorie, la devise et le mois', () => {
    const budgets = computeBudgets(
      categories,
      items(
        buildExpense('bank', 60_00, '2026-12-01', 'food'),
        buildExpense('cash', 40_01, '2026-12-31', 'food'),
        inAriary(buildExpense('mvola', 9_999, '2026-12-31', 'food')),
        buildExpense('bank', 80_00, '2026-11-30', 'food'),
        buildTransfer('bank', 'cash', 70_00),
      ),
      '2026-12',
    );
    expect(budgets).toHaveLength(2);
    expect(budgets[0]).toEqual({
      categoryId: 'food',
      currency: 'EUR',
      budgeted: 100_00,
      spent: 100_01,
      remaining: -1,
      percentage: 100,
      isExceeded: true,
    });
    expect(budgets[1]).toMatchObject({ spent: 0, percentage: 0, isExceeded: false });
  });

  it('n’alerte pas à 100 % pile', () => {
    const [budget] = computeBudgets(
      categories,
      items(buildExpense('bank', 100_00, '2026-12-01', 'food')),
      '2026-12',
    );
    expect(budget).toMatchObject({ percentage: 100, remaining: 0, isExceeded: false });
  });

  it('calcule un pourcentage entier', () => {
    expect(wholePercentage(2, 3)).toBe(66);
    expect(wholePercentage(5, 0)).toBe(0);
  });
});
