import { createContext, useContext } from 'react';
import type { IsoMonth } from '../../shared/dates.ts';
import type { Transaction } from '../../shared/schemas.ts';
import type { Versioned } from '../data/AppData.tsx';

export type TransactionFormTarget =
  | { mode: 'create' }
  | { mode: 'edit'; item: Versioned<Transaction> }
  // Reprise d'une version écartée : « item » est null si l'opération n'existe plus.
  | {
      mode: 'recover';
      item: Versioned<Transaction> | null;
      transaction: Transaction;
      onSaved: () => void;
    };

export type InterfaceState = {
  month: IsoMonth;
  setMonth: (month: IsoMonth) => void;
  openTransactionForm: (target: TransactionFormTarget) => void;
  openAccountForm: () => void;
};

export const InterfaceContext = createContext<InterfaceState | null>(null);

export function useInterface(): InterfaceState {
  const state = useContext(InterfaceContext);
  if (!state) {
    throw new Error('useInterface doit être appelé dans la coquille de l’app');
  }
  return state;
}
