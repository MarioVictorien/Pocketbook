import clsx from 'clsx';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import {
  CURRENCIES,
  currencyName,
  formatAmountForInput,
  parseAmount,
  type Currency,
} from '../../shared/money.ts';
import {
  categoryIconSchema,
  MAX_NAME_LENGTH,
  type Category,
  type CategoryKind,
} from '../../shared/schemas.ts';
import { useAppData, type Versioned } from '../data/AppData.tsx';
import { createRecord, updateRecord } from '../data/repository.ts';
import { runAction } from '../lib/runAction.ts';
import { CategoryIcon, iconLabel } from './CategoryIcon.tsx';
import { Button, Modal, SelectField, TextField } from './ui.tsx';

type CategoryFormProps = {
  item: Versioned<Category> | null;
  kind: CategoryKind;
  onClose: () => void;
};

export function CategoryForm({ item, kind, onClose }: CategoryFormProps) {
  const { categories, accounts, database } = useAppData();
  const [name, setName] = useState(item?.data.name ?? '');
  const [icon, setIcon] = useState(item?.data.icon ?? 'tag');
  const existingBudget = item?.data.budget ?? null;
  const [budgetCurrency, setBudgetCurrency] = useState<Currency>(
    existingBudget?.currency ?? accounts.at(0)?.data.currency ?? 'MGA',
  );
  const [budgetAmount, setBudgetAmount] = useState(
    existingBudget ? formatAmountForInput(existingBudget.amount, existingBudget.currency) : '',
  );
  const [errors, setErrors] = useState<{ name?: string; budget?: string }>({});
  const [isSaving, setIsSaving] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const newErrors: { name?: string; budget?: string } = {};
    if (trimmedName === '') {
      newErrors.name = 'Donnez un nom à la catégorie.';
    } else if (
      categories.some(
        ({ id, data }) =>
          id !== item?.id &&
          data.kind === kind &&
          data.name.toLowerCase() === trimmedName.toLowerCase(),
      )
    ) {
      newErrors.name = 'Une autre catégorie porte déjà ce nom.';
    }
    let budget: Category['budget'] = null;
    if (kind === 'expense' && budgetAmount.trim() !== '') {
      const amount = parseAmount(budgetAmount, budgetCurrency);
      if (amount.ok) {
        budget = { amount: amount.value, currency: budgetCurrency };
      } else {
        newErrors.budget = amount.error;
      }
    }
    setErrors(newErrors);
    if (newErrors.name || newErrors.budget) {
      return;
    }
    const data: Category = {
      name: trimmedName,
      kind,
      icon,
      budget,
      createdAt: item?.data.createdAt ?? Date.now(),
    };
    setIsSaving(true);
    const isSaved = await runAction('La catégorie n’a pas pu être enregistrée.', () => {
      if (item) {
        return updateRecord(database, item.id, item.version, { kind: 'category', data });
      }
      return createRecord(database, { kind: 'category', data });
    });
    setIsSaving(false);
    if (isSaved) {
      toast.success(item ? 'Catégorie modifiée' : `Catégorie « ${trimmedName} » créée`);
      onClose();
    }
  };

  const kindText = kind === 'expense' ? 'de dépense' : 'de revenu';
  return (
    <Modal
      title={item ? 'Modifier la catégorie' : `Nouvelle catégorie ${kindText}`}
      onClose={onClose}
    >
      <form onSubmit={(event) => void save(event)} noValidate className="space-y-4">
        <TextField
          label="Nom"
          data-autofocus
          maxLength={MAX_NAME_LENGTH}
          value={name}
          error={errors.name}
          onChange={(event) => setName(event.target.value)}
        />
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Icône</legend>
          <div className="flex flex-wrap gap-1.5">
            {categoryIconSchema.options.map((option) => (
              <label
                key={option}
                title={iconLabel(option)}
                className={clsx(
                  'grid size-10 cursor-pointer place-items-center rounded-xl transition',
                  'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
                  option === icon
                    ? 'bg-accent text-on-accent'
                    : 'bg-sunken text-muted hover:text-ink',
                )}
              >
                <input
                  type="radio"
                  name="icon"
                  className="sr-only"
                  aria-label={iconLabel(option)}
                  checked={option === icon}
                  onChange={() => setIcon(option)}
                />
                <CategoryIcon icon={option} className="size-5" />
              </label>
            ))}
          </div>
        </fieldset>
        {kind === 'expense' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Budget mensuel (facultatif)"
              inputMode="decimal"
              placeholder="Aucun"
              hint="Videz le champ pour retirer le budget."
              value={budgetAmount}
              error={errors.budget}
              onChange={(event) => setBudgetAmount(event.target.value)}
            />
            <SelectField
              label="Devise du budget"
              value={budgetCurrency}
              onChange={(event) => {
                const chosenCurrency = CURRENCIES.find((option) => option === event.target.value);
                if (chosenCurrency) {
                  setBudgetCurrency(chosenCurrency);
                }
              }}
            >
              {CURRENCIES.map((option) => (
                <option key={option} value={option}>
                  {currencyName(option)}
                </option>
              ))}
            </SelectField>
          </div>
        ) : null}
        <Button type="submit" variant="primary" disabled={isSaving} className="w-full">
          {item ? 'Enregistrer' : 'Créer la catégorie'}
        </Button>
      </form>
    </Modal>
  );
}
