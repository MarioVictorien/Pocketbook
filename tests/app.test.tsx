// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../src/App.tsx';
import { AppDataProvider } from '../src/data/AppData.tsx';
import type { PocketbookDatabase } from '../src/data/database.ts';
import { createRecord } from '../src/data/repository.ts';
import { createSyncScheduler } from '../src/sync/syncScheduler.ts';
import { UnreachableError, type SyncTransport } from '../src/sync/transport.ts';
import { buildAccount } from './builders.ts';
import { createDevice, liveRecords, startTestServer } from './devices.ts';

let database: PocketbookDatabase;

beforeEach(() => {
  database = createDevice();
});
afterEach(() => {
  cleanup();
  database.close();
});

function renderApp(transport: SyncTransport): void {
  render(
    <MemoryRouter>
      <AppDataProvider database={database} scheduler={createSyncScheduler(database, transport)}>
        <App />
      </AppDataProvider>
    </MemoryRouter>,
  );
}

const unreachable: SyncTransport = () => Promise.reject(new UnreachableError('coupé'));

it('note une dépense au clavier, hors ligne, en signalant d’abord les erreurs', async () => {
  await createRecord(database, { kind: 'account', data: buildAccount('Banque', 'EUR', 10_000) });
  const user = userEvent.setup();
  renderApp(unreachable);
  await screen.findByRole('heading', { name: 'Tableau de bord' });

  await user.keyboard('n');
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  expect(within(dialog).getByText('Saisissez un montant.')).toBeTruthy();
  expect(within(dialog).getByText('Choisissez une catégorie.')).toBeTruthy();

  await user.type(within(dialog).getByLabelText('Montant'), '12,50');
  await user.click(within(dialog).getByLabelText('Courses'));
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  const saved = (await liveRecords(database)).find((record) => record.kind === 'transaction');
  expect(saved?.data).toMatchObject({ amount: 1250, categoryId: 'category-groceries' });
  await waitFor(() => expect(screen.getAllByText(/87,50/).length).toBeGreaterThan(0));
  expect((await screen.findAllByText('Hors ligne')).length).toBeGreaterThan(0);
});

it('passe à « Synchronisé » quand tout est envoyé, à « Erreur » si le serveur refuse', async () => {
  const server = startTestServer();
  renderApp(server.transport);
  await waitFor(() => expect(screen.getAllByText('Synchronisé').length).toBeGreaterThan(0));
  cleanup();

  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  renderApp(() => Promise.reject(new Error('panne')));
  await waitFor(() => expect(screen.getAllByText('Erreur').length).toBeGreaterThan(0));
  expect(logged).toHaveBeenCalled();
  logged.mockRestore();
  server.store.close();
});
