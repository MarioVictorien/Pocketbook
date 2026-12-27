import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { isTimeZone } from '../shared/dates.ts';
import { readPort } from '../shared/ports.ts';
import { createApp } from './app.ts';
import { RecordStore } from './recordStore.ts';

function readTimeZone(): string {
  const configuredTimeZone = process.env.TIME_ZONE;
  if (!configuredTimeZone) {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
  if (!isTimeZone(configuredTimeZone)) {
    throw new Error(`TIME_ZONE contient un fuseau inconnu : ${configuredTimeZone}`);
  }
  return configuredTimeZone;
}

const databasePath = process.env.DATABASE_PATH || 'data/pocketbook.sqlite';
mkdirSync(dirname(databasePath), { recursive: true });

const store = new RecordStore(databasePath);
const timeZone = readTimeZone();
const app = createApp({ store, timeZone, now: Date.now });

if (existsSync('dist/index.html')) {
  app.use('*', serveStatic({ root: './dist' }));
  app.get('*', serveStatic({ path: './dist/index.html' }));
}

const port = readPort(process.env, 'SERVER_PORT');
const server = serve({ fetch: app.fetch, port }, () => {
  console.log(`Serveur Pocketbook : http://localhost:${port} (fuseau ${timeZone})`);
});

function stop(): void {
  server.close();
  store.close();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
