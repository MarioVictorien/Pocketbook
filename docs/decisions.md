# Registre des décisions

Toutes prises le 2026-12-27. Une décision remplacée reste dans la liste, marquée comme telle.

## Architecture et données

| N° | Décision | Raison | Statut |
| --- | --- | --- | --- |
| 1 | Local d'abord : l'écran ne lit et n'écrit que dans IndexedDB, le réseau vient après | L'app se comporte de la même façon avec ou sans réseau. Écarté : appeler l'API puis mettre en cache, qui oblige à deux chemins de code et casse hors ligne | Acceptée |
| 2 | Un dossier `shared/` importé par le client et le serveur | Schémas, types et règles écrits une seule fois : les deux côtés ne peuvent pas diverger. Écarté : des paquets séparés, trop lourds pour ce projet | Acceptée |
| 3 | Montants en entiers, saisie convertie par concaténation de chiffres | `0,29 * 100` donne 28,999… en virgule flottante. Montant limité à 1 000 milliards d'unités pour que les sommes restent des entiers exacts | Acceptée |
| 4 | La devise est portée par l'opération en plus du compte | Un montant sans devise est illisible quand son compte a disparu, par exemple dans le journal des conflits. L'égalité avec la devise du compte est vérifiée à chaque écriture | Acceptée |
| 5 | Devise d'un compte et nature d'une catégorie fixées à la création | Les changer rendrait faux tout l'historique et permettrait un virement entre devises | Acceptée |
| 6 | Le budget est un champ facultatif de la catégorie, un seul par catégorie | C'est la description de la mission. Écarté : une entité « budget », que deux appareils hors ligne créeraient en double | Acceptée |
| 7 | Solde de départ nul ou négatif accepté, contrairement aux opérations | Un compte neuf est vide et un compte bancaire peut être à découvert | Acceptée |
| 8 | Deux catégories « Autres » impossibles à supprimer, mais renommables | Refuge pour une opération dont la catégorie a été supprimée sur un autre appareil : l'argent reste compté | Acceptée |
| 9 | Un compte sans opération peut être supprimé | La règle n'interdit la suppression que s'il y a des opérations. Sans cela, une erreur de création resterait pour toujours | Acceptée |

## Synchronisation

| N° | Décision | Raison | Statut |
| --- | --- | --- | --- |
| 10 | File de modifications locale et un seul point d'entrée, `POST /api/sync` | Un aller-retour envoie et reçoit, dans une seule transaction de chaque côté. Écartés : une API REST par élément (ordre et coupures difficiles à garantir), une bibliothèque de CRDT (aucune dans le socle, et les règles entre éléments resteraient à écrire) | Acceptée |
| 11 | Le serveur arbitre, le client adopte son résultat | Un seul endroit décide, donc tous les appareils finissent identiques | Acceptée |
| 12 | Conflit détecté par version de base, pas par horloge | L'horloge ne dit pas si l'auteur avait vu l'autre version. La version de base le dit, même si l'accusé précédent s'est perdu | Acceptée |
| 13 | Entre deux modifications concurrentes, la plus récente gagne sur l'élément entier | Correspond à l'attente : « ma dernière correction ». Écartée : la fusion par champ, qui peut assembler un montant et un compte que personne n'a saisis ensemble. Le prix : renommer ici et archiver là-bas ne se combinent pas | Acceptée |
| 14 | La version écartée est conservée, signalée sur tous les appareils et récupérable | « La plus récente gagne » perd des données en silence dans sa forme habituelle. Le journal est lui-même synchronisé | Acceptée |
| 15 | Une suppression l'emporte toujours, et sa trace est gardée sans limite de durée | Un élément supprimé ne doit jamais réapparaître, même par un appareil resté des mois hors ligne. Annuler une suppression crée un nouvel élément. Écartée : la purge des traces, qui rouvrirait ce risque pour un gain de place négligeable | Acceptée |
| 16 | Horloges : l'appareil applique l'écart mesuré avec le serveur, et le serveur ramène au présent une date future | Un téléphone mal réglé gagnerait sinon tous les conflits. Un appareil déréglé qui n'a jamais synchronisé peut encore perdre à tort : la version écartée reste récupérable | Acceptée |
| 17 | Un compte supprimé pendant qu'un autre appareil l'utilise est archivé ; si la suppression est arrivée avant, l'opération est écartée et récupérable | Respecte à la fois « un compte utilisé ne se supprime pas » et « un élément supprimé ne réapparaît pas » | Acceptée |
| 18 | Effacement et import sont une modification qui change d'époque, et s'appliquent dans l'ordre d'arrivée au serveur | Écarté : supprimer élément par élément, car un appareil hors ligne recréerait une partie des données. Ce que l'auteur n'avait pas encore reçu est journalisé | Acceptée |
| 19 | Si la base du serveur est perdue ou restaurée, les appareils lui renvoient leurs données | Une base vide ne doit pas effacer les appareils : elle serait sinon prise pour un effacement volontaire | Acceptée |
| 20 | Interrogation toutes les 5 secondes, plus un envoi immédiat à chaque écriture | Détecte aussi le retour du serveur, sans connexion permanente à surveiller. Écartés : SSE et WebSocket, qui demandent quand même ce repli | Acceptée |
| 21 | Catégories par défaut créées des deux côtés avec les mêmes identifiants | Le premier lancement hors ligne fonctionne et deux appareils ne doublent pas la liste | Acceptée |

## Dates

| N° | Décision | Raison | Statut |
| --- | --- | --- | --- |
| 22 | Une date est un texte `AAAA-MM-JJ`, un mois un texte `AAAA-MM` | Aucun fuseau ne peut décaler un texte : le 1er décembre reste en décembre partout. Écarté : l'objet `Date`, qui contient toujours une heure | Acceptée |
| 23 | Le fuseau de référence est celui du serveur, transmis à chaque échange et gardé localement | Il ne sert qu'à savoir quel jour on est, pour la date proposée et le mois affiché. Avant le premier échange, celui de l'appareil. Modifiable par `TIME_ZONE` | Acceptée |
| 24 | `Intl` natif, sans bibliothèque de dates | Seuls besoins : le jour dans un fuseau et des changements de mois. `date-fns` et `temporal-polyfill` retirés | Acceptée |

## Outils et dépendances

| N° | Décision | Raison | Statut |
| --- | --- | --- | --- |
| 25 | Dexie et `dexie-react-hooks` pour IndexedDB | Transactions lisibles, et l'écran se met à jour seul, y compris entre onglets. Écarté : `idb`, plus léger mais sans observation des données | Acceptée |
| 26 | Zod pour les schémas | Types déduits des schémas, unions précises, messages. Écarté : Valibot, plus petit mais moins répandu ; le poids compte peu pour une app gardée en cache | Acceptée |
| 27 | Hono et `@hono/node-server` | Une seule route utile, testable sans ouvrir de port, et fichiers statiques inclus. Écartés : Express (validation et types à ajouter), Fastify (service de fichiers absent du socle) | Acceptée |
| 28 | `better-sqlite3` pour le serveur | Transactions synchrones et durables dans un fichier. Écartés : `lowdb` (réécrit tout le fichier, pas de transaction), `node:sqlite` (API encore jeune), Drizzle (superflu pour trois tables) | Remplacée par 40 |
| 29 | Tailwind, `radix-ui` pour les fenêtres, contrôles natifs pour le reste | Identité visuelle propre et accessibilité des fenêtres déjà réglée (focus, Échap). Écartés : Mantine et React Aria, plus lourds ou à restyler | Acceptée |
| 30 | Formulaires avec l'état React et une fonction de validation pure | Trois formulaires courts, règles testables sans écran. `react-hook-form` retiré | Acceptée |
| 31 | État global par contexte React | Les données vivent dans IndexedDB : il reste le mois affiché et la fenêtre ouverte. Zustand et TanStack Query retirés | Acceptée |
| 32 | Graphiques en HTML et CSS | Deux graphiques à barres simples, lisibles par un lecteur d'écran. Recharts et Chart.js retirés | Acceptée |
| 33 | Service worker écrit à la main | Une centaine de lignes qui marchent aussi en développement, où `vite-plugin-pwa` ne garde pas les fichiers. Réseau d'abord, donc jamais de version périmée quand le réseau est là | Acceptée |
| 34 | Le serveur est exécuté par Node sans compilation | Node lit le TypeScript nativement : `tsx` et `dotenv` retirés (`--env-file`). Le prix : Node 22.18 au minimum | Acceptée |
| 35 | `react-router`, `lucide-react`, `sonner`, `uuid`, `clsx`, police Inter embarquée | Dans l'ordre : adresses et bouton Retour, icônes cohérentes, messages accessibles, identifiants hors HTTPS (où `crypto.randomUUID` manque), classes conditionnelles, chiffres alignés sans appel extérieur | Acceptée |
| 36 | Vitest, `fake-indexeddb`, Testing Library, happy-dom | Même configuration que Vite et simulation d'appareils complets en mémoire. Playwright retiré du projet : il demande un navigateur à télécharger | Acceptée |
| 37 | ESLint, Prettier et `concurrently` | Dans l'ordre : règles des hooks et interdiction de `any`, format unique, front et serveur en une commande | Acceptée |
| 38 | L'API exige du JSON | Force le contrôle CORS : sans authentification, un site tiers ouvert dans le même navigateur pourrait sinon envoyer un effacement | Acceptée |
| 39 | Documentation réduite : README, architecture, décisions | Projet court : une structure par ticket ajouterait des fichiers vides | Acceptée |
| 40 | `node:sqlite`, le SQLite intégré à Node, remplace `better-sqlite3` | Sur un clone neuf, `npm install` compilait `better-sqlite3` et échouait sans Visual Studio. Même moteur, mêmes garanties, une dépendance native en moins. Le prix : Node le signale encore comme expérimental ; seules ses fonctions de base sont utilisées, dans le seul fichier `server/recordStore.ts`, et cet avertissement est masqué | Acceptée |
