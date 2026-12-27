import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { readPort } from './shared/ports.ts';

export default defineConfig(({ mode, command }) => {
  const environment = loadEnv(mode, process.cwd(), '');
  const isTestRun = process.env.VITEST === 'true';
  const plugins = [react(), tailwindcss()];

  if (isTestRun || command === 'build') {
    return {
      plugins,
      // Un seul fichier, voulu : l'app doit être entièrement en cache dès la première visite.
      build: { chunkSizeWarningLimit: 800 },
      test: {
        // node:sqlite s'annonce encore comme expérimental à chaque démarrage.
        execArgv: ['--disable-warning=ExperimentalWarning'],
        setupFiles: ['fake-indexeddb/auto'],
        include: ['tests/**/*.test.{ts,tsx}'],
        coverage: {
          include: ['shared/**', 'server/**', 'src/**'],
          exclude: ['server/index.ts', 'src/main.tsx'],
        },
      },
    };
  }

  const proxy = {
    '/api': {
      target: `http://127.0.0.1:${readPort(environment, 'SERVER_PORT')}`,
      configure: (server: ProxyServer) => {
        // Sans cela, Vite répond 500 quand le serveur est arrêté : le client croirait à une erreur.
        server.on('error', (_error, _request, response) => {
          if ('writeHead' in response && !response.headersSent) {
            response.writeHead(503, { 'Content-Type': 'text/plain' });
            response.end();
          }
        });
      },
    },
  };
  const port = readPort(environment, 'FRONT_PORT');

  return {
    plugins,
    server: { port, strictPort: true, proxy },
    preview: { port, strictPort: true, proxy },
  };
});

type ProxyServer = Parameters<NonNullable<import('vite').ProxyOptions['configure']>>[0];
