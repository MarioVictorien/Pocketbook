import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.ts';
import { RecordStore } from '../server/recordStore.ts';
import { readPort } from '../shared/ports.ts';
import { DEFAULT_CATEGORIES } from '../shared/defaultCategories.ts';
import type { Mutation } from '../shared/schemas.ts';
import { buildAccount, buildExpense } from './builders.ts';

const NOW = 1_000_000;
let store: RecordStore;

beforeEach(() => {
  store = new RecordStore(':memory:');
});
afterEach(() => store.close());

function post(body: unknown, contentType = 'application/json'): Promise<Response> {
  const app = createApp({ store, timeZone: 'Indian/Antananarivo', now: () => NOW });
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return Promise.resolve(
    app.request('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: text,
    }),
  );
}

function request(...mutations: Mutation[]) {
  return { databaseId: null, epoch: null, revision: 0, mutations };
}

function accountMutation(changes: Partial<Mutation> = {}): Mutation {
  return {
    type: 'upsert',
    mutationId: 'm1',
    epoch: null,
    updatedAt: 500,
    recordId: 'bank',
    baseVersion: null,
    content: { kind: 'account', data: buildAccount('Banque', 'EUR') },
    ...changes,
  } as Mutation;
}

describe('API de synchronisation', () => {
  it('annonce le fuseau du serveur et les catégories par défaut', async () => {
    const response = await post(request());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ timeZone: 'Indian/Antananarivo', isFullState: true });
    expect(body.records).toHaveLength(DEFAULT_CATEGORIES.length);
  });

  it('refuse une requête invalide sans rien modifier', async () => {
    const before = store.readState();
    const invalidMutation = {
      ...accountMutation(),
      content: { kind: 'account', data: { ...buildAccount('Banque', 'EUR'), openingBalance: 1.5 } },
    };
    expect((await post('{oups')).status).toBe(400);
    expect((await post({ mutations: [] })).status).toBe(400);
    // Une seule modification invalide fait refuser tout le lot.
    const mixedBatch = { ...request(), mutations: [accountMutation(), invalidMutation] };
    expect((await post(mixedBatch)).status).toBe(400);
    expect(store.readState()).toEqual(before);
    expect(store.findRecord('bank')).toBeUndefined();
  });

  it('exige du JSON, pour qu’un autre site ne puisse pas effacer les données', async () => {
    expect((await post(request(accountMutation()), 'text/plain')).status).toBe(415);
    expect(store.findRecord('bank')).toBeUndefined();
  });

  it('refuse un remplacement incohérent', async () => {
    const response = await post(
      request({
        type: 'replace',
        mutationId: 'r1',
        epoch: null,
        updatedAt: 1,
        knownRevision: 0,
        supersededVersions: [],
        dataset: {
          accounts: [],
          categories: DEFAULT_CATEGORIES,
          transactions: [{ id: 't', data: buildExpense('inconnu', 5) }],
        },
      }),
    );
    expect(response.status).toBe(400);
  });

  it('annule toute la transaction si une étape échoue', () => {
    const before = store.readState();
    expect(() =>
      store.runInTransaction(() => {
        store.markMutationApplied('m1');
        store.replaceAll([], 'autre');
        throw new Error('coupure');
      }),
    ).toThrow('coupure');
    expect(store.readState()).toEqual(before);
    expect(store.markMutationApplied('m1')).toBe(true);
  });

  it('n’applique pas deux fois le même lot', async () => {
    await post(request(accountMutation()));
    const revision = store.readState().revision;
    await post(request(accountMutation()));
    expect(store.readState().revision).toBe(revision);
  });

  it('ramène au présent une modification datée du futur', async () => {
    await post(request(accountMutation({ updatedAt: NOW * 1000 })));
    expect(store.findRecord('bank')?.updatedAt).toBe(NOW);
  });

  it('écarte et journalise un changement de devise ou de nature', async () => {
    await post(request(accountMutation()));
    await post(
      request(
        accountMutation({
          mutationId: 'm2',
          baseVersion: 'm1',
          content: { kind: 'account', data: buildAccount('Banque', 'MGA') },
        } as Partial<Mutation>),
        accountMutation({
          mutationId: 'm3',
          baseVersion: 'm1',
          content: { kind: 'category', data: DEFAULT_CATEGORIES[0]?.data },
        } as Partial<Mutation>),
      ),
    );
    expect(store.findRecord('bank')).toMatchObject({ version: 'm1', data: { currency: 'EUR' } });
    expect(store.findRecord('lost-m2')).toMatchObject({ data: { reason: 'invalid-change' } });
    expect(store.findRecord('lost-m3')).toMatchObject({ data: { reason: 'invalid-change' } });
  });

  it('répond une erreur claire à une adresse inconnue et à une panne', async () => {
    const app = createApp({ store, timeZone: 'UTC', now: () => NOW });
    expect((await app.request('/api/health')).status).toBe(200);
    expect((await app.request('/api/inconnu')).status).toBe(404);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(store, 'runInTransaction').mockImplementation(() => {
      throw new Error('disque plein');
    });
    expect((await post(request())).status).toBe(500);
    expect(logged).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });
});

describe('ports', () => {
  it('lit un port valide et refuse le reste avec une explication', () => {
    expect(readPort({ FRONT_PORT: '4000' }, 'FRONT_PORT')).toBe(4000);
    expect(() => readPort({}, 'SERVER_PORT')).toThrow(/SERVER_PORT.*\.env/);
    expect(() => readPort({ SERVER_PORT: 'abc' }, 'SERVER_PORT')).toThrow();
  });
});
