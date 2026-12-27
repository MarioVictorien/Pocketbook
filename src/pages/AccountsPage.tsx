import clsx from 'clsx';
import { Archive, ArchiveRestore, Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { computeBalances } from '../../shared/finance.ts';
import { isAccountUsed } from '../../shared/integrity.ts';
import { CURRENCIES, currencyName, formatAmount } from '../../shared/money.ts';
import type { Account } from '../../shared/schemas.ts';
import { AccountForm } from '../components/AccountForm.tsx';
import { useInterface } from '../components/Interface.tsx';
import {
  Button,
  Card,
  CardTitle,
  ConfirmDialog,
  EmptyState,
  IconButton,
  PageHeader,
} from '../components/ui.tsx';
import { useAppData, type Versioned } from '../data/AppData.tsx';
import { deleteRecord, updateRecord } from '../data/repository.ts';
import { runAction } from '../lib/runAction.ts';

export function AccountsPage() {
  const { accounts } = useAppData();
  const { openAccountForm } = useInterface();
  const activeAccounts = accounts.filter(({ data }) => !data.archived);
  const archivedAccounts = accounts.filter(({ data }) => data.archived);
  return (
    <>
      <PageHeader title="Comptes">
        <Button onClick={openAccountForm}>
          <Plus className="size-4" />
          Nouveau compte
        </Button>
      </PageHeader>
      {accounts.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Wallet className="size-6" />}
            title="Aucun compte"
            description="Créez un compte par endroit où se trouve votre argent."
            action={
              <Button variant="primary" onClick={openAccountForm}>
                Créer un compte
              </Button>
            }
          />
        </Card>
      ) : null}
      <div className="space-y-4">
        {CURRENCIES.map((currency) => {
          const items = activeAccounts.filter(({ data }) => data.currency === currency);
          if (items.length === 0) {
            return null;
          }
          return (
            <AccountGroup key={currency} title={currencyName(currency)} items={items} hasTotal />
          );
        })}
        {archivedAccounts.length > 0 ? (
          <AccountGroup title="Archivés" items={archivedAccounts} hasTotal={false} />
        ) : null}
      </div>
    </>
  );
}

type AccountGroupProps = { title: string; items: Versioned<Account>[]; hasTotal: boolean };

function AccountGroup({ title, items, hasTotal }: AccountGroupProps) {
  const { transactions } = useAppData();
  const currency = items[0]?.data.currency;
  const total = [...computeBalances(items, transactions).values()].reduce(
    (sum, balance) => sum + balance,
    0,
  );
  return (
    <Card>
      <CardTitle
        action={
          hasTotal && currency && items.length > 1 ? (
            <span className="amount text-sm text-muted">Total {formatAmount(total, currency)}</span>
          ) : null
        }
      >
        {title}
      </CardTitle>
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <AccountRow key={item.id} item={item} />
        ))}
      </ul>
    </Card>
  );
}

function AccountRow({ item }: { item: Versioned<Account> }) {
  const { balances, transactions, database } = useAppData();
  const [openDialog, setOpenDialog] = useState<'edit' | 'delete' | null>(null);
  const { name, currency, archived } = item.data;
  const balance = balances.get(item.id) ?? 0;

  const toggleArchive = async () => {
    const isSaved = await runAction('Le compte n’a pas pu être modifié.', () =>
      updateRecord(database, item.id, item.version, {
        kind: 'account',
        data: { ...item.data, archived: !archived },
      }),
    );
    if (isSaved) {
      toast.success(archived ? `« ${name} » est de nouveau actif` : `« ${name} » archivé`);
    }
  };
  const remove = async () => {
    const isDeleted = await runAction('Le compte n’a pas pu être supprimé.', () =>
      deleteRecord(database, item.id),
    );
    if (isDeleted) {
      toast.success(`« ${name} » supprimé`);
    }
  };

  return (
    <li className="flex flex-wrap items-center gap-x-2 py-2">
      <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
      <span className={clsx('amount font-semibold', balance < 0 && 'text-expense')}>
        {formatAmount(balance, currency)}
      </span>
      <span className="flex w-full justify-end sm:w-auto">
        <IconButton label={`Modifier ${name}`} onClick={() => setOpenDialog('edit')}>
          <Pencil className="size-4" />
        </IconButton>
        <IconButton
          label={archived ? `Réactiver ${name}` : `Archiver ${name}`}
          onClick={() => void toggleArchive()}
        >
          {archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
        </IconButton>
        {isAccountUsed(item.id, transactions) ? null : (
          <IconButton label={`Supprimer ${name}`} onClick={() => setOpenDialog('delete')}>
            <Trash2 className="size-4" />
          </IconButton>
        )}
      </span>
      {openDialog === 'edit' ? (
        <AccountForm item={item} onClose={() => setOpenDialog(null)} />
      ) : null}
      {openDialog === 'delete' ? (
        <ConfirmDialog
          title={`Supprimer « ${name} » ?`}
          description="Ce compte n’a aucune opération. Il disparaîtra de tous vos appareils."
          confirmLabel="Supprimer"
          onConfirm={remove}
          onClose={() => setOpenDialog(null)}
        />
      ) : null}
    </li>
  );
}
