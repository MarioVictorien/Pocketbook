import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AppDataProvider } from './data/AppData.tsx';
import { PocketbookDatabase } from './data/database.ts';
import './index.css';
import { registerServiceWorker } from './lib/registerServiceWorker.ts';
import { createSyncScheduler } from './sync/syncScheduler.ts';
import { createHttpTransport } from './sync/transport.ts';

const container = document.getElementById('root');
if (!container) {
  throw new Error('L’élément « root » manque dans index.html');
}

const database = new PocketbookDatabase();
const transport = createHttpTransport((url, init) => fetch(url, init));
const scheduler = createSyncScheduler(database, transport);

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <AppDataProvider database={database} scheduler={scheduler}>
          <App />
        </AppDataProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);

// Demande au navigateur de ne pas purger les données locales quand l'espace manque.
void navigator.storage?.persist?.();

registerServiceWorker().catch((error: unknown) => {
  console.error('L’app ne pourra pas se recharger sans réseau', error);
});
