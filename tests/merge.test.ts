import { describe, expect, it } from 'vitest';
import { defaultCategoryRecords, OTHER_EXPENSES_ID } from '../shared/defaultCategories.ts';
import { findReferenceProblem } from '../shared/integrity.ts';
import { isSameContent, mergeDelete, mergeUpsert, type MergeContext } from '../shared/merge.ts';
import type {
  DeleteMutation,
  EntityContent,
  StoredRecord,
  UpsertMutation,
} from '../shared/schemas.ts';
import { buildAccount, buildExpense, buildTransfer } from './builders.ts';

const bank: StoredRecord = {
  id: 'bank',
  kind: 'account',
  version: 'v1',
  updatedAt: 100,
  deleted: false,
  data: buildAccount('Banque', 'EUR'),
};
const lunch: StoredRecord = {
  id: 'lunch',
  kind: 'transaction',
  version: 'v1',
  updatedAt: 100,
  deleted: false,
  data: buildExpense('bank', 1000),
};
const removed: StoredRecord = {
  id: 'removed',
  kind: 'transaction',
  version: 'v1',
  updatedAt: 100,
  deleted: true,
};

function contextWith(...records: StoredRecord[]): MergeContext {
  const recordById = new Map(
    [...defaultCategoryRecords(), ...records].map((record) => [record.id, record]),
  );
  return {
    epoch: 'current',
    now: 1000,
    findRecord: (id) => recordById.get(id),
    isAccountUsed: () => false,
    isCategoryUsedByTransaction: () => false,
  };
}

function upsert(amount: number, changes: Partial<UpsertMutation> = {}): UpsertMutation {
  return {
    type: 'upsert',
    mutationId: 'm1',
    epoch: 'current',
    updatedAt: 200,
    recordId: 'lunch',
    baseVersion: 'v1',
    content: { kind: 'transaction', data: buildExpense('bank', amount) },
    ...changes,
  };
}

function remove(changes: Partial<DeleteMutation> = {}): DeleteMutation {
  return {
    type: 'delete',
    mutationId: 'm1',
    epoch: 'current',
    updatedAt: 200,
    recordId: 'lunch',
    baseVersion: 'v1',
    kind: 'transaction',
    ...changes,
  };
}

describe('fusion d’une modification', () => {
  it('accepte sans conflit la suite directe de la version connue, même avec une horloge en retard', () => {
    const result = mergeUpsert(upsert(5, { updatedAt: 1 }), contextWith(bank, lunch));
    expect(result.record).toMatchObject({ version: 'm1', data: { amount: 5 } });
    expect(result.conflict).toBeNull();
  });

  it('départage deux modifications simultanées de la même façon dans les deux ordres', () => {
    const winners = [
      ['a', 'b'],
      ['b', 'a'],
    ].map(([first = '', second = '']) => {
      const stored: StoredRecord = { ...lunch, version: first, updatedAt: 200 };
      const mutation = upsert(5, { mutationId: second, baseVersion: 'v0' });
      const { record } = mergeUpsert(mutation, contextWith(bank, stored));
      return record?.version ?? first;
    });
    expect(winners).toEqual(['b', 'b']);
  });

  it('écarte une modification plus ancienne et garde son contenu', () => {
    const mutation = upsert(5, { baseVersion: 'v0', updatedAt: 50 });
    const result = mergeUpsert(mutation, contextWith(bank, lunch));
    expect(result.record).toBeNull();
    expect(result.conflict).toMatchObject({ data: { discarded: { data: { amount: 5 } } } });
  });

  it('ne ressuscite jamais un élément supprimé', () => {
    const mutation = upsert(5, { recordId: 'removed', updatedAt: 999 });
    expect(mergeUpsert(mutation, contextWith(bank, removed)).record).toBeNull();
  });

  it('écarte une modification antérieure à un remplacement complet', () => {
    const result = mergeUpsert(upsert(5, { epoch: 'old' }), contextWith(bank, lunch));
    expect(result.conflict).toMatchObject({ data: { reason: 'data-replaced' } });
  });
});

describe('fusion d’une suppression', () => {
  it('garde la trace d’une suppression d’élément inconnu', () => {
    const { record } = mergeDelete(remove(), contextWith());
    expect(record).toMatchObject({ id: 'lunch', deleted: true });
  });

  it('ne fait rien sur un élément déjà supprimé', () => {
    const result = mergeDelete(remove({ recordId: 'removed' }), contextWith(removed));
    expect(result).toEqual({ record: null, conflict: null });
  });

  it('après un remplacement, ne supprime pas l’élément du nouveau jeu', () => {
    const stale = remove({ epoch: 'old' });
    expect(mergeDelete(stale, contextWith()).conflict).toBeNull();
    const result = mergeDelete(stale, contextWith(lunch));
    expect(result.record).toBeNull();
    expect(result.conflict).toMatchObject({ data: { reason: 'data-replaced', discarded: null } });
  });

  it('refuse une nature incohérente et une catégorie indispensable', () => {
    const wrongKind = mergeDelete(remove({ kind: 'account' }), contextWith(lunch));
    expect(wrongKind.conflict).toMatchObject({ data: { reason: 'invalid-change' } });
    const fallback = remove({ recordId: OTHER_EXPENSES_ID, kind: 'category' });
    expect(mergeDelete(fallback, contextWith()).conflict).toMatchObject({
      data: { reason: 'category-in-use' },
    });
  });

  it('ignore la lecture d’un conflit déjà retiré', () => {
    const result = mergeDelete(remove({ kind: 'conflict', recordId: 'x' }), contextWith());
    expect(result).toEqual({ record: null, conflict: null });
  });
});

describe('références et contenus', () => {
  it('compare deux contenus sans tenir compte de l’ordre des clés', () => {
    const data = buildExpense('bank', 5);
    const reversed = Object.fromEntries(Object.entries(data).reverse()) as typeof data;
    const left: EntityContent = { kind: 'transaction', data };
    expect(isSameContent(left, { kind: 'transaction', data: reversed })).toBe(true);
    expect(isSameContent(left, null)).toBe(false);
  });

  it('refuse un virement entre devises, même envoyé par un client défaillant', () => {
    const mobile: StoredRecord = { ...bank, id: 'mobile', data: buildAccount('Mobile', 'MGA') };
    const { findRecord } = contextWith(bank, mobile);
    const problemOf = (destinationId: string) =>
      findReferenceProblem(
        { kind: 'transaction', data: buildTransfer('bank', destinationId, 5) },
        undefined,
        findRecord,
      );
    expect(problemOf('mobile')).toBe('invalid-change');
    expect(problemOf('inconnu')).toBe('account-missing');
  });
});
