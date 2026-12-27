import clsx from 'clsx';
import { ArrowRightLeft } from 'lucide-react';
import { formatFrenchDate } from '../../shared/dates.ts';
import { formatAmount } from '../../shared/money.ts';
import type { Transaction } from '../../shared/schemas.ts';
import { useAppData, type Versioned } from '../data/AppData.tsx';
import { CategoryIcon } from './CategoryIcon.tsx';
import { useInterface } from './Interface.tsx';

type TransactionRowProps = { item: Versioned<Transaction>; isDateVisible?: boolean };

export function TransactionRow({ item, isDateVisible = false }: TransactionRowProps) {
  const { accounts, categories } = useAppData();
  const { openTransactionForm } = useInterface();
  const transaction = item.data;
  const account = accounts.find(({ id }) => id === transaction.accountId)?.data;
  if (!account) {
    return null;
  }

  const amountText = formatAmount(transaction.amount, transaction.currency);
  let title: string;
  let details: string;
  let signedAmount: string;
  let icon = <ArrowRightLeft aria-hidden="true" className="size-5" />;
  if (transaction.type === 'transfer') {
    const destination = accounts.find(({ id }) => id === transaction.toAccountId)?.data;
    title = 'Virement';
    details = `${account.name} → ${destination?.name ?? 'compte inconnu'}`;
    signedAmount = amountText;
  } else {
    const category = categories.find(({ id }) => id === transaction.categoryId)?.data;
    title = category?.name ?? 'Catégorie inconnue';
    details = account.name;
    signedAmount = `${transaction.type === 'income' ? '+' : '\u2212'}${amountText}`;
    icon = <CategoryIcon icon={category?.icon ?? 'tag'} className="size-5" />;
  }
  if (transaction.note) {
    details = `${details} · ${transaction.note}`;
  }
  if (isDateVisible) {
    details = `${formatFrenchDate(transaction.date)} · ${details}`;
  }

  return (
    <button
      type="button"
      onClick={() => openTransactionForm({ mode: 'edit', item })}
      className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-sunken"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sunken text-muted">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{title}</span>
        <span className="block truncate text-xs text-muted">{details}</span>
      </span>
      <span
        className={clsx(
          'amount text-sm font-semibold',
          transaction.type === 'income' && 'text-income',
          transaction.type === 'transfer' && 'text-muted',
        )}
      >
        {signedAmount}
      </span>
    </button>
  );
}
