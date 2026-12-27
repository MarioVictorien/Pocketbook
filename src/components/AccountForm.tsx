import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import {
  CURRENCIES,
  currencyName,
  currencySymbol,
  formatAmountForInput,
  parseAmount,
  type Currency,
} from '../../shared/money.ts';
import { MAX_NAME_LENGTH, type Account } from '../../shared/schemas.ts';
import { useAppData, type Versioned } from '../data/AppData.tsx';
import { createRecord, updateRecord } from '../data/repository.ts';
import { runAction } from '../lib/runAction.ts';
import { Button, Modal, SelectField, TextField } from './ui.tsx';

type AccountFormProps = { item: Versioned<Account> | null; onClose: () => void };

export function AccountForm({ item, onClose }: AccountFormProps) {
  const { accounts, database } = useAppData();
  const [name, setName] = useState(item?.data.name ?? '');
  const [currency, setCurrency] = useState<Currency>(
    item?.data.currency ?? accounts.at(-1)?.data.currency ?? 'MGA',
  );
  const [openingBalance, setOpeningBalance] = useState(
    item ? formatAmountForInput(item.data.openingBalance, item.data.currency) : '0',
  );
  const [errors, setErrors] = useState<{ name?: string; openingBalance?: string }>({});
  const [isSaving, setIsSaving] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const balance = parseAmount(openingBalance, currency, { allowZero: true, allowNegative: true });
    const newErrors: { name?: string; openingBalance?: string } = {};
    if (trimmedName === '') {
      newErrors.name = 'Donnez un nom au compte.';
    } else if (
      accounts.some(
        ({ id, data }) => id !== item?.id && data.name.toLowerCase() === trimmedName.toLowerCase(),
      )
    ) {
      newErrors.name = 'Un autre compte porte déjà ce nom.';
    }
    if (!balance.ok) {
      newErrors.openingBalance = balance.error;
    }
    setErrors(newErrors);
    if (newErrors.name || !balance.ok) {
      return;
    }
    const data: Account = {
      name: trimmedName,
      currency,
      openingBalance: balance.value,
      archived: item?.data.archived ?? false,
      createdAt: item?.data.createdAt ?? Date.now(),
    };
    setIsSaving(true);
    const isSaved = await runAction('Le compte n’a pas pu être enregistré.', () => {
      if (item) {
        return updateRecord(database, item.id, item.version, { kind: 'account', data });
      }
      return createRecord(database, { kind: 'account', data });
    });
    setIsSaving(false);
    if (isSaved) {
      toast.success(item ? 'Compte modifié' : `Compte « ${trimmedName} » créé`);
      onClose();
    }
  };

  return (
    <Modal title={item ? 'Modifier le compte' : 'Nouveau compte'} onClose={onClose}>
      <form onSubmit={(event) => void save(event)} noValidate className="space-y-4">
        <TextField
          label="Nom"
          data-autofocus
          placeholder="Banque, Espèces, Mobile money…"
          maxLength={MAX_NAME_LENGTH}
          value={name}
          error={errors.name}
          onChange={(event) => setName(event.target.value)}
        />
        <SelectField
          label="Devise"
          value={currency}
          disabled={item !== null}
          hint={item ? 'La devise est fixée à la création du compte.' : undefined}
          onChange={(event) => {
            const chosenCurrency = CURRENCIES.find((option) => option === event.target.value);
            if (chosenCurrency) {
              setCurrency(chosenCurrency);
            }
          }}
        >
          {CURRENCIES.map((option) => (
            <option key={option} value={option}>
              {currencyName(option)}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Solde de départ"
          suffix={currencySymbol(currency)}
          hint="Ce qu’il y avait sur le compte avant la première opération. Négatif si découvert."
          value={openingBalance}
          error={errors.openingBalance}
          onChange={(event) => setOpeningBalance(event.target.value)}
        />
        <Button type="submit" variant="primary" disabled={isSaving} className="w-full">
          {item ? 'Enregistrer' : 'Créer le compte'}
        </Button>
      </form>
    </Modal>
  );
}
