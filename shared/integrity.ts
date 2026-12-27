import { fallbackCategoryId, isProtectedCategory } from './defaultCategories.ts';
import type {
  Account,
  Category,
  ConflictReason,
  Dataset,
  EntityContent,
  StoredRecord,
  TransactionItem,
} from './schemas.ts';

export type FindRecord = (id: string) => StoredRecord | undefined;

export type ReferenceProblem = Extract<
  ConflictReason,
  'account-missing' | 'category-missing' | 'invalid-change'
>;

function findAccount(findRecord: FindRecord, id: string): Account | undefined {
  const record = findRecord(id);
  if (record && !record.deleted && record.kind === 'account') {
    return record.data;
  }
  return undefined;
}

function findCategory(findRecord: FindRecord, id: string): Category | undefined {
  const record = findRecord(id);
  if (record && !record.deleted && record.kind === 'category') {
    return record.data;
  }
  return undefined;
}

// Règles qui dépendent des autres éléments : comptes et catégories existants, devises identiques.
export function findReferenceProblem(
  content: EntityContent,
  current: StoredRecord | undefined,
  findRecord: FindRecord,
): ReferenceProblem | null {
  if (current && current.kind !== content.kind) {
    return 'invalid-change';
  }
  if (content.kind === 'account') {
    if (current && !current.deleted && current.kind === 'account') {
      return current.data.currency === content.data.currency ? null : 'invalid-change';
    }
    return null;
  }
  if (content.kind === 'category') {
    if (current && !current.deleted && current.kind === 'category') {
      return current.data.kind === content.data.kind ? null : 'invalid-change';
    }
    return null;
  }

  const transaction = content.data;
  const account = findAccount(findRecord, transaction.accountId);
  if (!account) {
    return 'account-missing';
  }
  if (transaction.currency !== account.currency) {
    return 'invalid-change';
  }
  if (transaction.type === 'transfer') {
    const destination = findAccount(findRecord, transaction.toAccountId);
    if (!destination) {
      return 'account-missing';
    }
    return destination.currency === account.currency ? null : 'invalid-change';
  }
  const category = findCategory(findRecord, transaction.categoryId);
  if (!category) {
    return 'category-missing';
  }
  return category.kind === transaction.type ? null : 'invalid-change';
}

export function isAccountUsed(accountId: string, transactions: TransactionItem[]): boolean {
  return transactions.some(
    ({ data }) =>
      data.accountId === accountId || (data.type === 'transfer' && data.toAccountId === accountId),
  );
}

export function isCategoryUsedByTransaction(
  categoryId: string,
  transactions: TransactionItem[],
): boolean {
  return transactions.some(
    ({ data }) => data.type !== 'transfer' && data.categoryId === categoryId,
  );
}

export type CategoryDeletionBlock = 'protected' | 'budget' | 'transactions';

export function findCategoryDeletionBlock(
  categoryId: string,
  category: Category,
  isUsedByTransaction: boolean,
): CategoryDeletionBlock | null {
  if (isProtectedCategory(categoryId)) {
    return 'protected';
  }
  if (isUsedByTransaction) {
    return 'transactions';
  }
  if (category.budget !== null) {
    return 'budget';
  }
  return null;
}

export function findDatasetProblem(dataset: Dataset): string | null {
  const records = new Map<string, StoredRecord>();
  const envelope = { version: 'import', updatedAt: 0, deleted: false } as const;
  const itemCount =
    dataset.accounts.length + dataset.categories.length + dataset.transactions.length;

  for (const { id, data } of dataset.accounts) {
    records.set(id, { ...envelope, id, kind: 'account', data });
  }
  for (const { id, data } of dataset.categories) {
    records.set(id, { ...envelope, id, kind: 'category', data });
  }
  for (const { id, data } of dataset.transactions) {
    records.set(id, { ...envelope, id, kind: 'transaction', data });
  }
  if (records.size !== itemCount) {
    return 'Le fichier contient deux éléments avec le même identifiant.';
  }
  for (const kind of ['expense', 'income'] as const) {
    const fallbackCategory = records.get(fallbackCategoryId(kind));
    const isExpectedCategory =
      fallbackCategory &&
      !fallbackCategory.deleted &&
      fallbackCategory.kind === 'category' &&
      fallbackCategory.data.kind === kind;
    if (!isExpectedCategory) {
      return 'Il manque une catégorie « Autres » indispensable dans le fichier.';
    }
  }
  for (const { data } of dataset.transactions) {
    const problem = findReferenceProblem({ kind: 'transaction', data }, undefined, (id) =>
      records.get(id),
    );
    if (problem) {
      return `L’opération du ${data.date} fait référence à un compte ou à une catégorie incohérent.`;
    }
  }
  return null;
}
