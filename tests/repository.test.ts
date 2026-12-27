import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Transaction } from '../shared/schemas.ts';
import { buildBackup, parseBackup } from '../src/data/backup.ts';
import { readMeta, readRecords, type PocketbookDatabase } from '../src/data/database.ts';
import {
  BusinessError,
  createRecord,
  deleteRecord,
  eraseAllData,
  replaceAllData,
  updateRecord,
} from '../src/data/repository.ts';
import { buildAccount, buildCategory, buildExpense, buildTransfer } from './builders.ts';
import { createDevice, findLive, liveRecords, snapshot } from './devices.ts';

let database: PocketbookDatabase;

beforeEach(() => {
  database = createDevice();
});
afterEach(() => database.close());

const createAccount = (name: string, currency: 'MGA' | 'EUR') =>
  createRecord(database, { kind: 'account', data: buildAccount(name, currency) });
const createTransaction = (data: Transaction) =>
  createRecord(database, { kind: 'transaction', data });

async function expectRefusal(action: Promise<unknown>, message: RegExp): Promise<void> {
  await expect(action).rejects.toThrow(BusinessError);
  await expect(action).rejects.toThrow(message);
}

describe('règles métier à l’enregistrement', () => {
  it('refuse un virement entre deux devises ou vers le même compte', async () => {
    const euro = await createAccount('Banque', 'EUR');
    const ariary = await createAccount('Mobile', 'MGA');
    await expectRefusal(createTransaction(buildTransfer(euro, ariary, 5)), /correspondent pas/);
    await expectRefusal(createTransaction(buildTransfer(euro, euro, 5)), /invalides/);
    await expectRefusal(createTransaction(buildTransfer(euro, 'inconnu', 5)), /n’existe plus/);
    expect(await database.outbox.count()).toBe(2);
  });

  it('refuse un montant à virgule, nul ou dans une autre devise que le compte', async () => {
    const euro = await createAccount('Banque', 'EUR');
    await expectRefusal(createTransaction(buildExpense(euro, 1.5)), /invalides/);
    await expectRefusal(createTransaction(buildExpense(euro, 0)), /invalides/);
    const inAriary: Transaction = { ...buildExpense(euro, 5), currency: 'MGA' };
    await expectRefusal(createTransaction(inAriary), /correspondent pas/);
  });

  it('refuse une catégorie inconnue ou du mauvais type', async () => {
    const euro = await createAccount('Banque', 'EUR');
    await expectRefusal(
      createTransaction(buildExpense(euro, 5, '2026-12-01', 'inconnue')),
      /catégorie choisie/,
    );
    await expectRefusal(
      createTransaction(buildExpense(euro, 5, '2026-12-01', 'category-salary')),
      /correspondent pas/,
    );
  });

  it('protège un compte utilisé, même par un virement reçu', async () => {
    const from = await createAccount('Banque', 'EUR');
    const to = await createAccount('Espèces', 'EUR');
    const transferId = await createTransaction(buildTransfer(from, to, 5));
    await expectRefusal(deleteRecord(database, to), /archivé/);
    await deleteRecord(database, transferId);
    await deleteRecord(database, to);
    expect(await findLive(database, to)).toBeUndefined();
  });

  it('protège une catégorie utilisée, budgétée ou indispensable', async () => {
    const account = await createAccount('Banque', 'EUR');
    await createTransaction(buildExpense(account, 5));
    await expectRefusal(deleteRecord(database, 'category-groceries'), /opérations/);
    await expectRefusal(deleteRecord(database, 'category-other-income'), /indispensable/);
    const budgeted = await createRecord(database, {
      kind: 'category',
      data: buildCategory('Chat', { amount: 100, currency: 'EUR' }),
    });
    await expectRefusal(deleteRecord(database, budgeted), /budget/);
    await deleteRecord(database, 'category-health');
    expect(await findLive(database, 'category-health')).toBeUndefined();
  });

  it('refuse de modifier un élément supprimé et ignore une double suppression', async () => {
    const account = await createAccount('Banque', 'EUR');
    const record = await findLive(database, account);
    await deleteRecord(database, account);
    await deleteRecord(database, account);
    expect(await database.outbox.count()).toBe(2);
    await expectRefusal(
      updateRecord(database, account, record?.version ?? '', {
        kind: 'account',
        data: buildAccount('Retour', 'EUR'),
      }),
      /supprimé entre-temps/,
    );
  });
});

describe('lecture d’IndexedDB', () => {
  it('écarte et compte un enregistrement corrompu, et repart de zéro si le suivi est illisible', async () => {
    await database.records.bulkPut([{ id: 'cassé', kind: 'account' } as never]);
    const { records, unreadableCount } = await readRecords(database);
    expect(unreadableCount).toBe(1);
    expect(records.some((record) => record.id === 'cassé')).toBe(false);
    await database.meta.put({ key: 'sync', revision: -1 } as never);
    expect((await readMeta(database)).revision).toBe(0);
  });
});

describe('sauvegarde', () => {
  async function exportText(): Promise<string> {
    const live = await liveRecords(database);
    return JSON.stringify(
      buildBackup(
        {
          accounts: live.flatMap((item) => (item.kind === 'account' ? [item] : [])),
          categories: live.flatMap((item) => (item.kind === 'category' ? [item] : [])),
          transactions: live.flatMap((item) => (item.kind === 'transaction' ? [item] : [])),
        },
        new Date('2026-12-01T00:00:00Z'),
      ),
    );
  }

  it('se réimporte à l’identique après un effacement', async () => {
    const account = await createAccount('Banque', 'EUR');
    await createTransaction(buildExpense(account, 1234));
    const text = await exportText();
    await eraseAllData(database);
    expect(await findLive(database, account)).toBeUndefined();
    const result = parseBackup(text);
    if (!result.ok) {
      throw new Error(result.error);
    }
    await replaceAllData(database, result.backup.data);
    expect(await exportText()).toBe(text);
  });

  it('refuse un fichier invalide ou incohérent sans rien modifier', async () => {
    const account = await createAccount('Banque', 'EUR');
    await createTransaction(buildExpense(account, 1234));
    const before = await snapshot(database);
    const backup = JSON.parse(await exportText());

    expect(parseBackup('pas du json')).toMatchObject({ ok: false });
    expect(parseBackup('{}')).toMatchObject({ ok: false });
    const withoutAccounts = { ...backup, data: { ...backup.data, accounts: [] } };
    expect(parseBackup(JSON.stringify(withoutAccounts))).toMatchObject({ ok: false });
    const withoutCategories = { ...backup, data: { ...backup.data, categories: [] } };
    expect(parseBackup(JSON.stringify(withoutCategories))).toMatchObject({ ok: false });
    const duplicated = [...backup.data.accounts, ...backup.data.accounts];
    const withDuplicates = { ...backup, data: { ...backup.data, accounts: duplicated } };
    expect(parseBackup(JSON.stringify(withDuplicates))).toMatchObject({ ok: false });

    await expectRefusal(replaceAllData(database, withoutAccounts.data), /Rien n’a été remplacé/);
    await expectRefusal(replaceAllData(database, {} as never), /invalides/);
    expect(await snapshot(database)).toEqual(before);
  });
});
