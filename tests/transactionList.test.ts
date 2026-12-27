import { describe, expect, it } from 'vitest';
import type { TransactionItem } from '../shared/schemas.ts';
import {
  groupByDay,
  listMonthTransactions,
  NO_FILTERS,
  normalizeForSearch,
} from '../shared/transactionList.ts';
import { buildExpense, buildTransfer } from './builders.ts';

const transactions: TransactionItem[] = [
  { id: 'a', data: buildExpense('bank', 1, '2026-12-01', 'food', 'Café à la gare') },
  { id: 'b', data: { ...buildExpense('bank', 2, '2026-12-05', 'food', 'Marché'), createdAt: 1 } },
  { id: 'c', data: { ...buildExpense('cash', 3, '2026-12-05', 'fun', 'CINÉMA'), createdAt: 9 } },
  { id: 'd', data: buildTransfer('bank', 'cash', 4, '2026-12-03') },
  { id: 'e', data: buildExpense('bank', 5, '2026-11-30', 'food', 'Café') },
];

function idsFor(filters: Partial<typeof NO_FILTERS>): string[] {
  return listMonthTransactions(transactions, '2026-12', { ...NO_FILTERS, ...filters }).map(
    (item) => item.id,
  );
}

describe('liste du mois', () => {
  it('trie de la plus récente à la plus ancienne', () => {
    expect(idsFor({})).toEqual(['c', 'b', 'd', 'a']);
  });

  it('filtre par compte, virements entrants compris, et par catégorie', () => {
    expect(idsFor({ accountId: 'cash' })).toEqual(['c', 'd']);
    expect(idsFor({ categoryId: 'food' })).toEqual(['b', 'a']);
  });

  it('cherche sans tenir compte de la casse ni des accents', () => {
    expect(idsFor({ search: 'CAFE' })).toEqual(['a']);
    expect(idsFor({ search: 'cinéma' })).toEqual(['c']);
    expect(normalizeForSearch(' Œuf d’Été ')).toBe("oeuf d'ete");
  });

  it('regroupe par jour et départage deux opérations identiques de façon stable', () => {
    const groups = groupByDay(listMonthTransactions(transactions, '2026-12', NO_FILTERS));
    expect(groups.map((group) => [group.day, group.items.length])).toEqual([
      ['2026-12-05', 2],
      ['2026-12-03', 1],
      ['2026-12-01', 1],
    ]);
    const twins = [
      { id: 'x', data: buildExpense('bank', 1) },
      { id: 'y', data: buildExpense('bank', 1) },
    ];
    const order = (list: TransactionItem[]) =>
      listMonthTransactions(list, '2026-12', NO_FILTERS).map((item) => item.id);
    expect(order(twins)).toEqual(order([...twins].reverse()));
  });
});
