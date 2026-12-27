import clsx from 'clsx';
import { Trash2, Wallet } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { formatFrenchDate, monthOf, previousDay } from '../../shared/dates.ts';
import { currencySymbol, formatAmount } from '../../shared/money.ts';
import { MAX_NOTE_LENGTH, type Transaction } from '../../shared/schemas.ts';
import { useAppData } from '../data/AppData.tsx';
import { createRecord, deleteRecord, updateRecord } from '../data/repository.ts';
import { runAction } from '../lib/runAction.ts';
import {
  emptyFormValues,
  findDefaultAccountId,
  formValuesFrom,
  listDestinationAccounts,
  validateTransactionForm,
  type TransactionFormErrors,
  type TransactionFormValues,
} from '../lib/transactionForm.ts';
import { CategoryIcon } from './CategoryIcon.tsx';
import { useInterface, type TransactionFormTarget } from './Interface.tsx';
import {
  Button,
  EmptyState,
  FieldError,
  Modal,
  SegmentedControl,
  SelectField,
  TextField,
} from './ui.tsx';

const TYPE_OPTIONS: { value: Transaction['type']; label: string }[] = [
  { value: 'expense', label: 'Dépense' },
  { value: 'income', label: 'Revenu' },
  { value: 'transfer', label: 'Virement' },
];

export function transactionTypeLabel(type: Transaction['type']): string {
  if (type === 'expense') {
    return 'Dépense';
  }
  if (type === 'income') {
    return 'Revenu';
  }
  return 'Virement';
}

type TransactionFormProps = { target: TransactionFormTarget; onClose: () => void };

export function TransactionForm({ target, onClose }: TransactionFormProps) {
  const { accounts, categories, transactions, today, database } = useAppData();
  const { openAccountForm, month, setMonth } = useInterface();
  const formRef = useRef<HTMLFormElement>(null);
  const amountId = useId();
  const categoryErrorId = useId();
  const [errors, setErrors] = useState<TransactionFormErrors>({});
  const [isSaving, setIsSaving] = useState(false);

  const editedItem = target.mode === 'create' ? null : target.item;
  const [values, setValues] = useState<TransactionFormValues>(() => {
    if (target.mode === 'create') {
      return emptyFormValues(findDefaultAccountId(accounts, transactions), today);
    }
    const transaction = target.mode === 'edit' ? target.item.data : target.transaction;
    return formValuesFrom(
      transaction,
      accounts.some(({ id }) => id === transaction.accountId),
    );
  });

  let title = 'Nouvelle opération';
  if (target.mode === 'edit') {
    title = 'Modifier l’opération';
  } else if (target.mode === 'recover') {
    title = 'Reprendre l’opération';
  }

  const selectableAccounts = accounts.filter(
    ({ id, data }) => !data.archived || id === editedItem?.data.accountId,
  );
  if (selectableAccounts.length === 0) {
    return (
      <Modal title={title} onClose={onClose}>
        <EmptyState
          icon={<Wallet className="size-6" />}
          title="D’abord, un compte"
          description="Une opération se rattache à un compte : banque, espèces ou mobile money."
          action={
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                openAccountForm();
              }}
            >
              Créer un compte
            </Button>
          }
        />
      </Modal>
    );
  }

  const change = (changes: Partial<TransactionFormValues>) => {
    setValues((previous) => ({ ...previous, ...changes }));
    setErrors((previous) => {
      const remaining = { ...previous };
      for (const field of Object.keys(changes) as (keyof TransactionFormValues)[]) {
        delete remaining[field];
      }
      return remaining;
    });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const createdAt = editedItem?.data.createdAt ?? Date.now();
    const result = validateTransactionForm(values, accounts, categories, createdAt);
    if (!result.ok) {
      setErrors(result.errors);
      // Après l'affichage des erreurs, le premier champ fautif reprend le focus.
      requestAnimationFrame(() => {
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }
    setIsSaving(true);
    const { transaction } = result;
    const isSaved = await runAction('L’opération n’a pas pu être enregistrée.', () => {
      if (editedItem) {
        return updateRecord(database, editedItem.id, editedItem.version, {
          kind: 'transaction',
          data: transaction,
        });
      }
      return createRecord(database, { kind: 'transaction', data: transaction });
    });
    setIsSaving(false);
    if (!isSaved) {
      return;
    }
    const amountText = formatAmount(transaction.amount, transaction.currency);
    const message = `${transactionTypeLabel(transaction.type)} de ${amountText} : enregistré`;
    const transactionMonth = monthOf(transaction.date);
    if (transactionMonth === month) {
      toast.success(message);
    } else {
      // L'opération n'est pas dans le mois affiché : dire où elle est partie.
      toast.success(message, {
        description: `Datée du ${formatFrenchDate(transaction.date)}`,
        action: { label: 'Voir le mois', onClick: () => setMonth(transactionMonth) },
      });
    }
    if (target.mode === 'recover') {
      target.onSaved();
    }
    onClose();
  };

  const remove = async () => {
    if (!editedItem) {
      return;
    }
    const isDeleted = await runAction('L’opération n’a pas pu être supprimée.', () =>
      deleteRecord(database, editedItem.id),
    );
    if (!isDeleted) {
      return;
    }
    onClose();
    toast.success('Opération supprimée', {
      action: {
        label: 'Annuler',
        onClick: () => {
          // Une suppression est définitive partout : la remise crée une nouvelle opération.
          void runAction('L’opération n’a pas pu être rétablie.', () =>
            createRecord(database, { kind: 'transaction', data: editedItem.data }),
          );
        },
      },
    });
  };

  const selectedAccount = accounts.find(({ id }) => id === values.accountId);
  const visibleCategories = categories.filter(({ data }) => data.kind === values.type);
  const destinationAccounts = listDestinationAccounts(
    accounts,
    values.accountId,
    values.toAccountId,
  );

  return (
    <Modal title={title} onClose={onClose}>
      <form ref={formRef} onSubmit={(event) => void save(event)} noValidate className="space-y-4">
        <SegmentedControl
          legend="Type d’opération"
          options={TYPE_OPTIONS}
          value={values.type}
          onChange={(type) => change({ type, categoryId: '', toAccountId: '' })}
        />

        <div>
          <label htmlFor={amountId} className="sr-only">
            Montant
          </label>
          <div
            className={clsx(
              'flex items-baseline justify-center gap-2 rounded-2xl border bg-sunken px-4 py-3',
              'focus-within:outline-2 focus-within:outline-accent',
              errors.amount ? 'border-danger' : 'border-transparent',
            )}
          >
            <input
              id={amountId}
              data-autofocus
              inputMode={selectedAccount?.data.currency === 'MGA' ? 'numeric' : 'decimal'}
              autoComplete="off"
              placeholder="0"
              value={values.amount}
              onChange={(event) => change({ amount: event.target.value })}
              aria-invalid={Boolean(errors.amount)}
              aria-describedby={errors.amount ? `${amountId}-error` : undefined}
              className="amount w-full min-w-0 bg-transparent text-right text-4xl font-bold outline-none placeholder:text-muted/60"
            />
            <span aria-hidden="true" className="w-1/3 text-2xl font-semibold text-muted">
              {selectedAccount ? currencySymbol(selectedAccount.data.currency) : ''}
            </span>
          </div>
          <FieldError id={`${amountId}-error`} message={errors.amount} />
        </div>

        {values.type !== 'transfer' ? (
          <fieldset aria-describedby={errors.categoryId ? categoryErrorId : undefined}>
            <legend className="mb-1.5 text-sm font-medium">Catégorie</legend>
            <div className="flex flex-wrap gap-2">
              {visibleCategories.map((category) => (
                <label
                  key={category.id}
                  className={clsx(
                    'inline-flex min-h-10 max-w-full cursor-pointer items-center gap-2 rounded-full border px-3 text-sm transition',
                    'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
                    category.id === values.categoryId
                      ? 'border-accent bg-accent font-semibold text-on-accent'
                      : 'border-line bg-surface hover:border-control',
                  )}
                >
                  <input
                    type="radio"
                    name="category"
                    className="sr-only"
                    aria-invalid={Boolean(errors.categoryId)}
                    checked={category.id === values.categoryId}
                    onChange={() => change({ categoryId: category.id })}
                  />
                  <CategoryIcon icon={category.data.icon} className="size-4 shrink-0" />
                  <span className="truncate">{category.data.name}</span>
                </label>
              ))}
            </div>
            <FieldError id={categoryErrorId} message={errors.categoryId} />
          </fieldset>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={values.type === 'transfer' ? 'Depuis' : 'Compte'}
            value={values.accountId}
            error={errors.accountId}
            onChange={(event) => change({ accountId: event.target.value, toAccountId: '' })}
          >
            <option value="" disabled>
              Choisir…
            </option>
            {selectableAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.data.name} ({currencySymbol(account.data.currency)})
                {account.data.archived ? ' : archivé' : ''}
              </option>
            ))}
          </SelectField>
          {values.type === 'transfer' ? (
            <SelectField
              label="Vers"
              value={values.toAccountId}
              error={errors.toAccountId}
              disabled={destinationAccounts.length === 0}
              hint={
                destinationAccounts.length === 0
                  ? 'Aucun autre compte actif dans cette devise.'
                  : undefined
              }
              onChange={(event) => change({ toAccountId: event.target.value })}
            >
              <option value="" disabled>
                Choisir…
              </option>
              {destinationAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.data.name}
                </option>
              ))}
            </SelectField>
          ) : null}
          <TextField
            label="Date"
            placeholder="JJ/MM/AAAA"
            inputMode="text"
            maxLength={10}
            value={values.date}
            error={errors.date}
            onChange={(event) => change({ date: event.target.value })}
            shortcuts={[
              { label: 'Aujourd’hui', onSelect: () => change({ date: formatFrenchDate(today) }) },
              {
                label: 'Hier',
                onSelect: () => change({ date: formatFrenchDate(previousDay(today)) }),
              },
            ]}
          />
        </div>

        <TextField
          label="Note (facultative)"
          maxLength={MAX_NOTE_LENGTH}
          value={values.note}
          error={errors.note}
          onChange={(event) => change({ note: event.target.value })}
        />

        <div className="sticky -bottom-5 -mx-5 -mb-5 flex gap-2 bg-surface px-5 pt-2 pb-5">
          {target.mode === 'edit' ? (
            <Button variant="danger" onClick={() => void remove()}>
              <Trash2 className="size-4" />
              Supprimer
            </Button>
          ) : null}
          <Button type="submit" variant="primary" disabled={isSaving} className="flex-1">
            Enregistrer
          </Button>
        </div>
      </form>
    </Modal>
  );
}
