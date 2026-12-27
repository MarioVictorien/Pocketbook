# Architecture

## Découpage

| Dossier | Rôle | Dépend de |
| --- | --- | --- |
| `shared/` | Types, schémas Zod, montants, dates, horloge, règle de fusion. Fonctions pures, communes au client et au serveur. | Zod |
| `src/domain/` | Calculs métier purs : soldes, totaux, budgets, filtres, règles de suppression et de virement. | `shared/` |
| `src/data/` | IndexedDB (Dexie) : état local, lecture validée, écritures (`repository.ts`). | `shared/`, `src/sync/` |
| `src/sync/` | Moteur de synchronisation : file d'envoi, échanges, état affiché. | `shared/`, `src/data/db.ts` |
| `src/ui/`, `src/App.tsx` | Composants React. Aucun calcul métier : ils appellent `src/domain`. | tout le reste |
| `server/` | `store.ts` (SQLite), `app.ts` (routes Hono), `index.ts` (point d'entrée, non testé). | `shared/` |

## Flux d'une modification

1. Le composant appelle `repository.ts` (`saveTransaction`…).
2. Une transaction Dexie écrit ensemble : l'élément avec sa nouvelle version, la même copie dans `outbox`, l'horloge avancée. L'interface se met à jour par `useLiveQuery`.
3. `requestSync()` déclenche un échange 250 ms plus tard ; sinon toutes les 10 s, au retour du réseau (`online`) ou quand l'onglet redevient visible ; après un échec, nouvel essai avec attente croissante (2 s à 60 s).
4. `POST /api/sync { generation, cursor, changes }` : le serveur applique chaque changement s'il est plus récent, lui donne un numéro de séquence, et renvoie tout ce qui a changé depuis `cursor`.
5. Le client fusionne la réponse avec la même règle, retire de `outbox` uniquement les versions envoyées (une modification faite pendant l'envoi reste en file), et avance son curseur.

## Synchronisation : règle de conflit

- **Version** : `millisecondes(15)-compteur(6)-appareil`. Longueurs fixes, donc l'ordre des chaînes est l'ordre logique.
- **Horloge logique hybride** (`shared/clock.ts`) : chaque version reçue fait avancer l'horloge locale. Une modification faite après avoir vu celle d'un autre appareil la dépasse toujours, même si l'horloge de l'appareil retarde.
- **Fusion** (`shared/merge.ts`) : on remplace seulement par une version strictement plus grande. À version égale, rien ne change (renvoi idempotent). Égalité de millisecondes et de compteur : l'identifiant d'appareil départage, identiquement partout.
- **Conséquence** : deux appareils qui ont modifié le même élément hors ligne finissent avec la version écrite en dernier (selon l'horloge hybride). L'autre modification de cet élément est écrasée ; c'est le prix assumé de la règle (voir le registre).
- **Suppression** : pierre tombale versionnée ; elle gagne contre toute version antérieure.

## Effacement et import

- Le client crée une génération (identifiant aléatoire), remplace ses données localement, et garde `pendingReset` jusqu'à l'accusé du serveur (`POST /api/reset`).
- Le serveur vide sa table, enregistre l'instantané et la nouvelle génération.
- Un appareil qui se synchronise avec une génération différente reçoit `reset: true` et l'instantané complet ; ses modifications non envoyées sont écartées et un message en donne le nombre.
- Deux remplacements concurrents : le dernier arrivé au serveur l'emporte.

## États de l'indicateur

| État | Signification |
| --- | --- |
| Synchronisé | Dernier échange réussi, file vide. |
| En attente | Des modifications locales attendent leur envoi (nombre affiché). |
| Hors ligne | Navigateur sans réseau, serveur injoignable, délai dépassé ou erreur 5xx. Nouvel essai automatique. |
| Erreur | Le serveur a refusé la requête (4xx) ou sa réponse est invalide. Détail au survol. |

## Pièges

- Écran vide au lancement : `useLiveQuery` appelait `loadClientState`, qui ouvre une transaction en écriture, interdite par Dexie dans une requête vivante. Correctif : `readClientState`, en lecture seule.
- Motif `data` dans `.gitignore` : masquait aussi `src/data`. Correctif : `/data`.
- `@apply` d'une classe maison (`btn`) refusé par Tailwind 4 : combiner les classes dans le JSX (`btn btn-primary`).
- Les tests utilisent Node, les sources client le DOM : `tsconfig.json` exclut les tests, `tsconfig.server.json` les vérifie avec les types Node.
