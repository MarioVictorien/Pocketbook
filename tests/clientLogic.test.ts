import { describe, expect, it } from 'vitest';
import { previousDay } from '../shared/dates.ts';
import { DEFAULT_CATEGORIES } from '../shared/defaultCategories.ts';
import { conflictReasonSchema, type AccountItem, type TransactionItem } from '../shared/schemas.ts';
import { describeContent, describeReason } from '../src/lib/conflictText.ts';
import { plural } from '../src/lib/plural.ts';
import {
  emptyFormValues,
  findDefaultAccountId,
  formValuesFrom,
  listDestinationAccounts,
  validateTransactionForm,
  type TransactionFormValues,
} from '../src/lib/transactionForm.ts';
import { computeSyncStatus } from '../src/sync/syncStatus.ts';
import { buildAccount, buildCategory, buildExpense, buildTransfer } from './builders.ts';

const accounts: AccountItem[] = [
  { id: 'bank', data: buildAccount('Banque', 'EUR') },
  { id: 'cash', data: buildAccount('Espèces', 'EUR') },
  { id: 'old', data: { ...buildAccount('Ancien', 'EUR'), archived: true } },
  { id: 'mvola', data: buildAccount('Mobile', 'MGA') },
];

function validate(changes: Partial<TransactionFormValues>) {
  const values = { ...emptyFormValues('bank', '2026-12-01'), ...changes };
  return validateTransactionForm(values, accounts, DEFAULT_CATEGORIES, 7);
}

function errorFields(changes: Partial<TransactionFormValues>): string[] {
  const result = validate(changes);
  return result.ok ? [] : Object.keys(result.errors).sort();
}

describe('formulaire d’opération', () => {
  it('produit une opération complète', () => {
    const result = validate({ amount: '12,50', categoryId: 'category-groceries', note: ' Pain ' });
    expect(result).toEqual({
      ok: true,
      transaction: {
        type: 'expense',
        accountId: 'bank',
        currency: 'EUR',
        categoryId: 'category-groceries',
        amount: 1250,
        date: '2026-12-01',
        note: 'Pain',
        createdAt: 7,
      },
    });
    expect(validate({ type: 'transfer', amount: '5', toAccountId: 'cash' })).toMatchObject({
      ok: true,
      transaction: { type: 'transfer', toAccountId: 'cash', amount: 500 },
    });
  });

  it('signale chaque champ fautif', () => {
    expect(errorFields({ accountId: '', date: 'hier', note: 'a'.repeat(201) })).toEqual([
      'accountId',
      'amount',
      'categoryId',
      'date',
      'note',
    ]);
    // La catégorie d'un revenu ne convient pas à une dépense.
    expect(errorFields({ amount: '5', categoryId: 'category-salary' })).toEqual(['categoryId']);
    expect(
      errorFields({ accountId: 'mvola', amount: '5,5', categoryId: 'category-groceries' }),
    ).toEqual(['amount']);
    const transfer = { type: 'transfer', amount: '5' } as const;
    for (const toAccountId of ['', 'bank', 'mvola']) {
      expect(errorFields({ ...transfer, toAccountId })).toEqual(['toAccountId']);
    }
  });

  it('reprend une opération existante, sans son compte s’il a disparu', () => {
    expect(formValuesFrom(buildTransfer('bank', 'cash', 1250), true)).toMatchObject({
      amount: '12,50',
      accountId: 'bank',
      toAccountId: 'cash',
      date: '10/12/2026',
    });
    expect(formValuesFrom(buildExpense('gone', 1250), false)).toMatchObject({
      amount: '12,50',
      accountId: '',
      categoryId: 'category-groceries',
    });
  });

  it('propose le dernier compte utilisé, jamais un compte archivé', () => {
    const transactions: TransactionItem[] = [
      { id: 'a', data: { ...buildExpense('cash', 1), createdAt: 5 } },
      { id: 'b', data: { ...buildExpense('bank', 1), createdAt: 2 } },
      { id: 'c', data: { ...buildExpense('old', 1), createdAt: 9 } },
    ];
    expect(findDefaultAccountId(accounts, transactions)).toBe('cash');
    expect(findDefaultAccountId(accounts, [])).toBe('bank');
    expect(findDefaultAccountId([], [])).toBe('');
  });

  it('limite la destination d’un virement à la même devise, hors comptes archivés', () => {
    const idsFor = (currentId: string) =>
      listDestinationAccounts(accounts, 'bank', currentId).map(({ id }) => id);
    expect(idsFor('')).toEqual(['cash']);
    expect(idsFor('old')).toEqual(['cash', 'old']);
  });
});

describe('état de synchronisation', () => {
  it('donne la priorité à l’erreur, puis au hors-ligne, puis à l’attente', () => {
    expect(computeSyncStatus({ type: 'refused', message: '' }, 3)).toBe('error');
    expect(computeSyncStatus({ type: 'unreachable' }, 3)).toBe('offline');
    expect(computeSyncStatus({ type: 'success', at: 1 }, 3)).toBe('pending');
    expect(computeSyncStatus({ type: 'never' }, 0)).toBe('pending');
    expect(computeSyncStatus({ type: 'success', at: 1 }, 0)).toBe('synced');
  });
});

describe('textes', () => {
  it('explique chaque raison de conflit par une phrase différente', () => {
    const sentences = conflictReasonSchema.options.map(describeReason);
    expect(new Set(sentences).size).toBe(conflictReasonSchema.options.length);
  });

  it('décrit une version écartée, même si son compte n’existe plus', () => {
    const describeIt = (content: Parameters<typeof describeContent>[0]) =>
      describeContent(content, DEFAULT_CATEGORIES).replace(/\s/g, ' ');
    expect(describeIt(null)).toBe('suppression');
    expect(
      describeIt({
        kind: 'transaction',
        data: { ...buildExpense('gone', 1250), note: 'Pain' },
      }),
    ).toBe('Courses, 12,50 €, le 10/12/2026, « Pain »');
    expect(describeIt({ kind: 'transaction', data: buildTransfer('a', 'b', 100) })).toContain(
      'virement',
    );
    expect(
      describeIt({ kind: 'transaction', data: buildExpense('a', 1, '2026-12-01', 'gone') }),
    ).toContain('catégorie supprimée');
    const archived = { ...buildAccount('Banque', 'MGA', 5), archived: true };
    expect(describeIt({ kind: 'account', data: archived })).toBe(
      'compte « Banque », départ 5 Ar, archivé',
    );
    expect(
      describeIt({ kind: 'category', data: buildCategory('Chat', { amount: 5, currency: 'MGA' }) }),
    ).toBe('catégorie « Chat », budget 5 Ar');
  });

  it('accorde le nombre et recule d’un jour par-dessus un mois', () => {
    expect(plural(1, 'compte', 'comptes')).toBe('1 compte');
    expect(plural(2, 'compte', 'comptes')).toBe('2 comptes');
    expect(previousDay('2027-01-01')).toBe('2026-12-31');
  });
});
