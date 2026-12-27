import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Transaction } from '../shared/schemas.ts';
import type { PocketbookDatabase } from '../src/data/database.ts';
import {
  createRecord,
  deleteRecord,
  eraseAllData,
  replaceAllData,
  updateRecord,
} from '../src/data/repository.ts';
import { synchronizeOnce } from '../src/sync/synchronizeOnce.ts';
import { createHttpTransport, SyncRefusedError, UnreachableError } from '../src/sync/transport.ts';
import { buildAccount, buildCategory, buildExpense, buildTransfer } from './builders.ts';
import {
  createDevice,
  dropResponseOnce,
  findLive,
  listConflicts,
  liveRecords,
  snapshot,
  startTestServer,
  syncAll,
  type TestServer,
} from './devices.ts';

let server: TestServer;
let phone: PocketbookDatabase;
let laptop: PocketbookDatabase;

beforeEach(() => {
  server = startTestServer();
  phone = createDevice();
  laptop = createDevice();
});

afterEach(() => {
  phone.close();
  laptop.close();
  server.store.close();
});

async function expectSameData(): Promise<void> {
  expect(await snapshot(phone)).toEqual(await snapshot(laptop));
  expect(await phone.outbox.count()).toBe(0);
  expect(await laptop.outbox.count()).toBe(0);
}

function createAccount(device: PocketbookDatabase, name = 'Banque'): Promise<string> {
  return createRecord(device, { kind: 'account', data: buildAccount(name, 'EUR') });
}

function createExpense(device: PocketbookDatabase, accountId: string, amount: number) {
  return createRecord(device, { kind: 'transaction', data: buildExpense(accountId, amount) });
}

async function editTransaction(
  device: PocketbookDatabase,
  id: string,
  changes: { amount?: number; note?: string },
): Promise<void> {
  const record = await findLive(device, id);
  if (record?.kind !== 'transaction') {
    throw new Error('Opération de test introuvable');
  }
  const data: Transaction = { ...record.data, ...changes };
  await updateRecord(device, id, record.version, { kind: 'transaction', data });
}

async function setupSharedExpense(): Promise<{ accountId: string; expenseId: string }> {
  const accountId = await createAccount(phone);
  const expenseId = await createExpense(phone, accountId, 1000);
  await syncAll(server, phone, laptop);
  return { accountId, expenseId };
}

describe('propagation', () => {
  it('fusionne deux appareils remplis avant toute synchronisation, sans doubler les catégories', async () => {
    await createExpense(phone, await createAccount(phone, 'Banque'), 100);
    await createExpense(laptop, await createAccount(laptop, 'Espèces'), 200);
    await syncAll(server, phone, laptop);
    await expectSameData();
    const kinds = (await liveRecords(phone)).map((record) => record.kind);
    expect(kinds.filter((kind) => kind === 'account')).toHaveLength(2);
    expect(kinds.filter((kind) => kind === 'transaction')).toHaveLength(2);
    expect(kinds.filter((kind) => kind === 'category')).toHaveLength(12);
    expect(await listConflicts(phone)).toHaveLength(0);
  });

  it('n’applique qu’une fois une modification renvoyée après une réponse perdue', async () => {
    const accountId = await createAccount(phone);
    const expenseId = await createExpense(phone, accountId, 100);
    const unstableTransport = dropResponseOnce(server.transport);
    await expect(synchronizeOnce(phone, unstableTransport)).rejects.toThrow(UnreachableError);
    const revisionAfterFirstSend = server.store.readState().revision;
    // La modification suivante s'appuie sur une version dont l'accusé n'est jamais arrivé.
    await editTransaction(phone, expenseId, { amount: 150 });
    await synchronizeOnce(phone, unstableTransport);
    expect(server.store.readState().revision).toBe(revisionAfterFirstSend + 1);
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await listConflicts(phone)).toHaveLength(0);
    expect(await findLive(laptop, expenseId)).toMatchObject({ data: { amount: 150 } });
  });

  it('garde une modification faite pendant un envoi', async () => {
    const { expenseId } = await setupSharedExpense();
    await editTransaction(phone, expenseId, { amount: 1100 });
    let isFirstCall = true;
    await synchronizeOnce(phone, async (request) => {
      const response = await server.transport(request);
      if (isFirstCall) {
        isFirstCall = false;
        await editTransaction(phone, expenseId, { amount: 1200 });
      }
      return response;
    });
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await findLive(laptop, expenseId)).toMatchObject({ data: { amount: 1200 } });
    expect(await listConflicts(laptop)).toHaveLength(0);
  });

  it('envoie par lots plus de modifications que la limite d’une requête', async () => {
    const accountId = await createAccount(phone);
    const entries = Array.from({ length: 510 }, (_, index) => index);
    const first = await createExpense(phone, accountId, 1);
    for (const index of entries) {
      await editTransaction(phone, first, { amount: index + 1 });
    }
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await findLive(laptop, first)).toMatchObject({ data: { amount: 510 } });
  }, 60_000);
});

describe('conflits', () => {
  it('garde la modification la plus récente et journalise l’autre sur tous les appareils', async () => {
    const { expenseId } = await setupSharedExpense();
    await editTransaction(phone, expenseId, { amount: 2000 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await editTransaction(laptop, expenseId, { amount: 3000 });
    // L'ordre d'arrivée est inverse de l'ordre des modifications.
    await synchronizeOnce(laptop, server.transport);
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await findLive(phone, expenseId)).toMatchObject({ data: { amount: 3000 } });
    const [conflict] = await listConflicts(phone);
    expect(conflict?.data).toMatchObject({
      reason: 'concurrent-edit',
      discarded: { data: { amount: 2000 } },
      kept: { data: { amount: 3000 } },
    });
  });

  it('ne signale rien quand les deux appareils ont fait la même modification', async () => {
    const { expenseId } = await setupSharedExpense();
    await editTransaction(phone, expenseId, { amount: 2000 });
    await editTransaction(laptop, expenseId, { amount: 2000 });
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await listConflicts(phone)).toHaveLength(0);
  });

  it('une suppression l’emporte dans les deux ordres d’arrivée, et la modification reste consultable', async () => {
    for (const isDeletionFirst of [true, false]) {
      const { expenseId } = await setupSharedExpense();
      await deleteRecord(phone, expenseId);
      await editTransaction(laptop, expenseId, { amount: 4242 });
      await synchronizeOnce(isDeletionFirst ? phone : laptop, server.transport);
      await syncAll(server, phone, laptop);
      await expectSameData();
      expect(await findLive(phone, expenseId)).toBeUndefined();
      const conflicts = await listConflicts(laptop);
      const conflict = conflicts.find((record) => record.data.recordId === expenseId);
      expect(conflict?.data.discarded).toMatchObject({ data: { amount: 4242 } });
    }
  });

  it('réduit une chaîne de modifications refusées à la dernière', async () => {
    const { expenseId } = await setupSharedExpense();
    await editTransaction(laptop, expenseId, { amount: 1 });
    await editTransaction(laptop, expenseId, { amount: 2 });
    await deleteRecord(phone, expenseId);
    await syncAll(server, phone, laptop);
    await expectSameData();
    const conflicts = await listConflicts(phone);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.data.discarded).toMatchObject({ data: { amount: 2 } });
  });

  it('range dans « Autres dépenses » une opération dont la catégorie a été supprimée ailleurs', async () => {
    const accountId = await createAccount(phone);
    const categoryId = await createRecord(phone, { kind: 'category', data: buildCategory('Chat') });
    await syncAll(server, phone, laptop);
    await deleteRecord(phone, categoryId);
    const expenseId = await createRecord(laptop, {
      kind: 'transaction',
      data: buildExpense(accountId, 500, '2026-12-10', categoryId),
    });
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await findLive(phone, categoryId)).toBeUndefined();
    expect(await findLive(phone, expenseId)).toMatchObject({
      data: { categoryId: 'category-other-expenses' },
    });
    expect(await listConflicts(laptop)).toHaveLength(1);
  });

  it('refuse de supprimer une catégorie utilisée entre-temps par un autre appareil', async () => {
    const accountId = await createAccount(phone);
    const categoryId = await createRecord(phone, { kind: 'category', data: buildCategory('Chat') });
    await syncAll(server, phone, laptop);
    await deleteRecord(phone, categoryId);
    await createRecord(laptop, {
      kind: 'transaction',
      data: buildExpense(accountId, 500, '2026-12-10', categoryId),
    });
    await synchronizeOnce(laptop, server.transport);
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await findLive(phone, categoryId)).toBeDefined();
    expect((await listConflicts(phone))[0]?.data.reason).toBe('category-in-use');
  });

  it('archive au lieu de supprimer un compte utilisé entre-temps', async () => {
    const accountId = await createAccount(phone);
    await syncAll(server, phone, laptop);
    await deleteRecord(phone, accountId);
    await createExpense(laptop, accountId, 500);
    await synchronizeOnce(laptop, server.transport);
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await findLive(phone, accountId)).toMatchObject({ data: { archived: true } });
  });

  it('écarte mais conserve une opération dont le compte a été supprimé ailleurs', async () => {
    const accountId = await createAccount(phone);
    await syncAll(server, phone, laptop);
    await deleteRecord(phone, accountId);
    const expenseId = await createExpense(laptop, accountId, 500);
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await findLive(laptop, accountId)).toBeUndefined();
    expect(await findLive(laptop, expenseId)).toBeUndefined();
    expect((await listConflicts(laptop))[0]?.data).toMatchObject({
      reason: 'account-missing',
      discarded: { data: { amount: 500 } },
    });
  });

  it('partage la lecture d’un conflit entre appareils', async () => {
    const { expenseId } = await setupSharedExpense();
    await editTransaction(phone, expenseId, { amount: 1 });
    await editTransaction(laptop, expenseId, { amount: 2 });
    await syncAll(server, phone, laptop);
    const [conflict] = await listConflicts(phone);
    await deleteRecord(phone, conflict?.id ?? '');
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await listConflicts(laptop)).toHaveLength(0);
  });
});

describe('remplacement complet', () => {
  it('efface sur tous les appareils et signale ce qu’ils n’avaient pas envoyé', async () => {
    const { accountId, expenseId } = await setupSharedExpense();
    const unsentId = await createExpense(laptop, accountId, 777);
    await editTransaction(laptop, expenseId, { amount: 888 });
    await eraseAllData(phone);
    await syncAll(server, phone, laptop);
    await expectSameData();
    const kinds = (await liveRecords(laptop)).map((record) => record.kind);
    expect(kinds).not.toContain('transaction');
    expect(kinds).not.toContain('account');
    const discardedIds = (await listConflicts(laptop)).map((record) => record.data.recordId);
    expect(discardedIds.sort()).toEqual([expenseId, unsentId].sort());
  });

  it('signale ce que l’appareil qui efface n’avait pas encore reçu, mais pas ses propres envois', async () => {
    const { accountId } = await setupSharedExpense();
    const unseenId = await createExpense(laptop, accountId, 777);
    await synchronizeOnce(laptop, server.transport);
    await createExpense(phone, accountId, 999);
    await expect(synchronizeOnce(phone, dropResponseOnce(server.transport))).rejects.toThrow(
      UnreachableError,
    );
    await eraseAllData(phone);
    await syncAll(server, phone, laptop);
    await expectSameData();
    const conflicts = await listConflicts(phone);
    expect(conflicts.map((record) => record.data.recordId)).toEqual([unseenId]);
  });

  it('importe un jeu de données puis accepte de nouvelles modifications hors ligne', async () => {
    await setupSharedExpense();
    await replaceAllData(phone, {
      accounts: [{ id: 'imported', data: buildAccount('Importé', 'EUR', 500) }],
      categories: (await liveRecords(phone)).flatMap((record) =>
        record.kind === 'category' ? [{ id: record.id, data: record.data }] : [],
      ),
      transactions: [],
    });
    const expenseId = await createExpense(phone, 'imported', 10);
    await syncAll(server, phone, laptop);
    await expectSameData();
    expect(await findLive(laptop, expenseId)).toBeDefined();
    expect(await listConflicts(laptop)).toHaveLength(0);
  });

  it('ignore la réponse d’un envoi commencé avant l’effacement', async () => {
    await setupSharedExpense();
    let isFirstCall = true;
    await synchronizeOnce(phone, async (request) => {
      const response = await server.transport(request);
      if (isFirstCall) {
        isFirstCall = false;
        await eraseAllData(phone);
      }
      return response;
    });
    await syncAll(server, phone, laptop);
    await expectSameData();
    const kinds = (await liveRecords(laptop)).map((record) => record.kind);
    expect(kinds).not.toContain('transaction');
  });
});

describe('robustesse', () => {
  it('rend ses données à un serveur qui a perdu sa base', async () => {
    const { accountId, expenseId } = await setupSharedExpense();
    const deletedId = await createExpense(phone, accountId, 5);
    await syncAll(server, phone, laptop);
    await deleteRecord(phone, deletedId);
    await synchronizeOnce(phone, server.transport);
    const newServer = startTestServer();
    await syncAll(newServer, phone, laptop);
    await expectSameData();
    expect(await findLive(laptop, expenseId)).toBeDefined();
    expect(await findLive(laptop, deletedId)).toBeUndefined();
    newServer.store.close();
  });

  it('converge après des échanges désordonnés entre trois appareils', async () => {
    const tablet = createDevice();
    const accountId = await createAccount(phone, 'Commun');
    const otherAccountId = await createAccount(phone, 'Épargne');
    const devices = [phone, laptop, tablet];
    await syncAll(server, ...devices);
    // Générateur déterministe : un échec doit pouvoir se rejouer.
    let seed = 42;
    const random = (limit: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * limit);
    };
    for (let step = 0; step < 150; step += 1) {
      const device = devices[random(3)] ?? phone;
      const transactions = (await liveRecords(device)).filter(
        (record) => record.kind === 'transaction',
      );
      const target = transactions[random(transactions.length)];
      const action = random(5);
      if (action === 0 || !target) {
        await createRecord(device, {
          kind: 'transaction',
          data: buildTransfer(accountId, otherAccountId, 1 + random(1000)),
        });
      } else if (action === 1) {
        await deleteRecord(device, target.id);
      } else if (action === 2) {
        await synchronizeOnce(device, server.transport);
      } else {
        await editTransaction(device, target.id, { amount: 1 + random(1000) });
      }
    }
    await syncAll(server, ...devices);
    await expectSameData();
    expect(await snapshot(tablet)).toEqual(await snapshot(phone));
    tablet.close();
  });

  it('distingue serveur injoignable, refus et réponse invalide', async () => {
    const request = { databaseId: null, epoch: null, revision: 0, mutations: [] };
    const answer = (status: number, body: string) =>
      createHttpTransport(async () => new Response(body, { status }))(request);
    await expect(answer(503, '')).rejects.toThrow(UnreachableError);
    await expect(answer(400, '{}')).rejects.toThrow(SyncRefusedError);
    await expect(answer(200, '{"status":"ok"}')).rejects.toThrow(SyncRefusedError);
    const networkFailure = createHttpTransport(vi.fn().mockRejectedValue(new TypeError('réseau')));
    await expect(networkFailure(request)).rejects.toThrow(UnreachableError);
  });

  it('ne modifie rien quand la réponse est invalide', async () => {
    await createAccount(phone);
    const before = await snapshot(phone);
    const brokenTransport = createHttpTransport(async () => new Response('{"status":"ok"}'));
    await expect(synchronizeOnce(phone, brokenTransport)).rejects.toThrow(SyncRefusedError);
    expect(await snapshot(phone)).toEqual(before);
    expect(await phone.outbox.count()).toBe(1);
  });
});
