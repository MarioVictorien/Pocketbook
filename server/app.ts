import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { findDatasetProblem } from '../shared/integrity.ts';
import { syncRequestSchema, type SyncRequest } from '../shared/schemas.ts';
import type { RecordStore } from './recordStore.ts';
import { synchronize } from './synchronize.ts';

const MAX_BODY_BYTES = 50 * 1024 * 1024;

export type AppOptions = { store: RecordStore; timeZone: string; now: () => number };

export function createApp({ store, timeZone, now }: AppOptions): Hono {
  const app = new Hono();

  app.get('/api/health', (context) => context.json({ status: 'ok', timeZone }));

  app.post(
    '/api/sync',
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (context) => context.json({ error: 'Requête de synchronisation trop lourde.' }, 413),
    }),
    async (context) => {
      // Exiger du JSON force le contrôle CORS du navigateur : un autre site ne peut rien envoyer.
      if (!context.req.header('Content-Type')?.startsWith('application/json')) {
        return context.json({ error: 'Le corps de la requête doit être du JSON.' }, 415);
      }
      let body: unknown;
      try {
        body = await context.req.json();
      } catch {
        return context.json({ error: 'Le corps de la requête n’est pas du JSON valide.' }, 400);
      }
      const parsedRequest = syncRequestSchema.safeParse(body);
      if (!parsedRequest.success) {
        return context.json(
          { error: 'La requête de synchronisation ne respecte pas le schéma.' },
          400,
        );
      }
      const datasetProblem = findReplaceProblem(parsedRequest.data);
      if (datasetProblem) {
        return context.json({ error: `Remplacement refusé. ${datasetProblem}` }, 400);
      }
      return context.json(synchronize(store, parsedRequest.data, now(), timeZone));
    },
  );

  app.all('/api/*', (context) => context.json({ error: 'Adresse inconnue.' }, 404));

  app.onError((error, context) => {
    console.error('Échec du traitement de la requête', error);
    return context.json({ error: 'Le serveur n’a pas pu traiter la requête.' }, 500);
  });

  return app;
}

function findReplaceProblem(request: SyncRequest): string | null {
  for (const mutation of request.mutations) {
    if (mutation.type === 'replace') {
      const problem = findDatasetProblem(mutation.dataset);
      if (problem) {
        return problem;
      }
    }
  }
  return null;
}
