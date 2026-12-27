import { formatFrenchDate, parseFrenchDate, type IsoDay } from '../../shared/dates.ts';
import { formatAmountForInput, parseAmount } from '../../shared/money.ts';
import {
  MAX_NOTE_LENGTH,
  type AccountItem,
  type CategoryItem,
  type Transaction,
  type TransactionItem,
} from '../../shared/schemas.ts';
import { compareMostRecentFirst } from '../../shared/transactionList.ts';

export type TransactionFormValues = {
  type: Transaction['type'];
  amount: string;
  accountId: string;
  toAccountId: string;
  categoryId: string;
  date: string;
  note: string;
};

export type TransactionFormErrors = Partial<Record<keyof TransactionFormValues, string>>;

export type TransactionFormResult =
  { ok: true; transaction: Transaction } | { ok: false; errors: TransactionFormErrors };

export function findDefaultAccountId(
  accounts: AccountItem[],
  transactions: TransactionItem[],
): string {
  const activeIds = accounts.filter(({ data }) => !data.archived).map(({ id }) => id);
  const lastCreated = [...transactions]
    .filter(({ data }) => activeIds.includes(data.accountId))
    .sort(
      (left, right) =>
        right.data.createdAt - left.data.createdAt || compareMostRecentFirst(left, right),
    )
    .at(0);
  return lastCreated?.data.accountId ?? activeIds[0] ?? '';
}

export function emptyFormValues(accountId: string, today: IsoDay): TransactionFormValues {
  return {
    type: 'expense',
    amount: '',
    accountId,
    toAccountId: '',
    categoryId: '',
    date: formatFrenchDate(today),
    note: '',
  };
}

export function formValuesFrom(
  transaction: Transaction,
  isAccountAvailable: boolean,
): TransactionFormValues {
  return {
    type: transaction.type,
    amount: formatAmountForInput(transaction.amount, transaction.currency),
    accountId: isAccountAvailable ? transaction.accountId : '',
    toAccountId: transaction.type === 'transfer' ? transaction.toAccountId : '',
    categoryId: transaction.type === 'transfer' ? '' : transaction.categoryId,
    date: formatFrenchDate(transaction.date),
    note: transaction.note,
  };
}

export function listDestinationAccounts(
  accounts: AccountItem[],
  sourceAccountId: string,
  currentDestinationId: string,
): AccountItem[] {
  const source = accounts.find((account) => account.id === sourceAccountId);
  return accounts.filter(
    (account) =>
      account.id !== sourceAccountId &&
      account.data.currency === source?.data.currency &&
      (!account.data.archived || account.id === currentDestinationId),
  );
}

export function validateTransactionForm(
  values: TransactionFormValues,
  accounts: AccountItem[],
  categories: CategoryItem[],
  createdAt: number,
): TransactionFormResult {
  const errors: TransactionFormErrors = {};
  const account = accounts.find(({ id }) => id === values.accountId);
  if (!account) {
    errors.accountId = 'Choisissez un compte.';
  }

  // Sans compte, la devise est inconnue : on contrôle au moins la forme du montant.
  const amount = parseAmount(values.amount, account?.data.currency ?? 'EUR');
  if (!amount.ok) {
    errors.amount = amount.error;
  }
  const date = parseFrenchDate(values.date);
  if (!date.ok) {
    errors.date = date.error;
  }
  const note = values.note.trim();
  if (note.length > MAX_NOTE_LENGTH) {
    errors.note = `${MAX_NOTE_LENGTH} caractères au maximum.`;
  }

  if (values.type === 'transfer') {
    const destination = accounts.find(({ id }) => id === values.toAccountId);
    if (!destination) {
      errors.toAccountId = 'Choisissez le compte qui reçoit.';
    } else if (destination.id === values.accountId) {
      errors.toAccountId = 'Choisissez un autre compte que celui de départ.';
    } else if (account && destination.data.currency !== account.data.currency) {
      errors.toAccountId = 'Les deux comptes doivent avoir la même devise.';
    }
  } else {
    const category = categories.find(({ id }) => id === values.categoryId);
    if (!category || category.data.kind !== values.type) {
      errors.categoryId = 'Choisissez une catégorie.';
    }
  }

  if (Object.keys(errors).length > 0 || !account || !amount.ok || !date.ok) {
    return { ok: false, errors };
  }
  const common = {
    accountId: values.accountId,
    currency: account.data.currency,
    amount: amount.value,
    date: date.value,
    note,
    createdAt,
  };
  if (values.type === 'transfer') {
    return {
      ok: true,
      transaction: { type: 'transfer', toAccountId: values.toAccountId, ...common },
    };
  }
  return {
    ok: true,
    transaction: { type: values.type, categoryId: values.categoryId, ...common },
  };
}
