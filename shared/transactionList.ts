import { isInMonth, type IsoDay, type IsoMonth } from './dates.ts';
import type { TransactionItem } from './schemas.ts';

export type TransactionFilters = { accountId: string; categoryId: string; search: string };

export const NO_FILTERS: TransactionFilters = { accountId: '', categoryId: '', search: '' };

export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replaceAll('œ', 'oe')
    .replaceAll('Œ', 'oe')
    .replaceAll('æ', 'ae')
    .replaceAll('Æ', 'ae')
    .replaceAll('’', "'")
    .toLowerCase()
    .trim();
}

export function compareMostRecentFirst(left: TransactionItem, right: TransactionItem): number {
  if (left.data.date !== right.data.date) {
    return left.data.date < right.data.date ? 1 : -1;
  }
  if (left.data.createdAt !== right.data.createdAt) {
    return right.data.createdAt - left.data.createdAt;
  }
  return left.id < right.id ? 1 : -1;
}

function matchesFilters(item: TransactionItem, filters: TransactionFilters): boolean {
  const transaction = item.data;
  if (filters.accountId !== '') {
    const isSource = transaction.accountId === filters.accountId;
    const isDestination =
      transaction.type === 'transfer' && transaction.toAccountId === filters.accountId;
    if (!isSource && !isDestination) {
      return false;
    }
  }
  if (filters.categoryId !== '') {
    if (transaction.type === 'transfer' || transaction.categoryId !== filters.categoryId) {
      return false;
    }
  }
  return normalizeForSearch(transaction.note).includes(normalizeForSearch(filters.search));
}

export function listMonthTransactions<Item extends TransactionItem>(
  transactions: Item[],
  month: IsoMonth,
  filters: TransactionFilters,
): Item[] {
  return transactions
    .filter((item) => isInMonth(item.data.date, month) && matchesFilters(item, filters))
    .sort(compareMostRecentFirst);
}

export type DayGroup<Item extends TransactionItem> = { day: IsoDay; items: Item[] };

export function groupByDay<Item extends TransactionItem>(
  sortedTransactions: Item[],
): DayGroup<Item>[] {
  const groups: DayGroup<Item>[] = [];
  for (const item of sortedTransactions) {
    const lastGroup = groups.at(-1);
    if (lastGroup && lastGroup.day === item.data.date) {
      lastGroup.items.push(item);
    } else {
      groups.push({ day: item.data.date, items: [item] });
    }
  }
  return groups;
}
