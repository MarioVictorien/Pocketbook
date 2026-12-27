import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Windows : dans un terminal ouvert sur « c: » en minuscule, Vitest se charge deux fois et aucun
// test ne démarre. Passer par le chemin réel, avant son chargement, évite le problème.
process.chdir(realpathSync.native(process.cwd()));
process.argv.splice(2, 0, 'run');
await import(pathToFileURL(resolve('node_modules/vitest/vitest.mjs')).href);
