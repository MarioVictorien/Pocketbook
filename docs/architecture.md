# Architecture

## Flux d'une modification

1. Le formulaire valide la saisie et appelle `src/data/repository.ts`.
2. Une transaction IndexedDB vérifie les règles métier, puis écrit ensemble l'élément et une
   modification dans la file `outbox`. L'écran se met à jour aussitôt.
3. `src/sync/syncScheduler.ts` lance un échange : après chaque écriture, toutes les 5 secondes, au
   retour du réseau et au retour sur l'onglet.
4. `POST /api/sync` envoie la file (500 modifications au plus par requête) et la dernière révision
   connue. Le serveur applique tout dans une seule transaction SQLite.
5. La réponse contient les accusés et tout ce qui a changé depuis cette révision. Le client
   l'applique dans une seule transaction, sans toucher aux éléments encore en file.

## Données

Chaque élément est une enveloppe : `id`, `kind`, `version`, `updatedAt`, `deleted`, `data`.

- `version` est l'identifiant de la modification qui a produit cet état.
- Un élément supprimé reste sous forme de trace (`deleted: true`, sans contenu).
- Le budget est un champ de la catégorie. Solde, totaux et budgets sont toujours calculés.
- Les conflits sont des éléments comme les autres, créés par le serveur seul : tous les appareils
  voient le même journal.

## Identifiants de synchronisation

| Champ | Rôle |
| --- | --- |
| `mutationId` | identifie une modification ; le serveur ignore celles déjà appliquées |
| `baseVersion` | version sur laquelle la modification s'appuie ; différente de la version actuelle = conflit |
| `revision` | compteur du serveur ; permet de ne recevoir que la suite |
| `epoch` | change à chaque effacement ou import ; une modification d'une époque passée est écartée |
| `databaseId` | identifie la base du serveur ; s'il change, l'appareil renvoie tout ce qu'il connaît |

## Règle de conflit

| Situation | Résultat | Journal |
| --- | --- | --- |
| Même contenu des deux côtés | gardé tel quel | non |
| Deux modifications différentes | la plus récente gagne | oui |
| Modification contre suppression | la suppression gagne, dans les deux ordres | oui |
| Opération dont la catégorie a été supprimée ailleurs | rangée dans « Autres » | oui |
| Opération dont le compte a été supprimé ailleurs | écartée, récupérable sur un autre compte | oui |
| Suppression d'un compte utilisé entre-temps | changée en archivage | oui |
| Suppression d'une catégorie utilisée entre-temps | refusée | oui |
| Modification antérieure à un effacement ou un import | écartée | oui |

« Oui » : visible dans Réglages, « Modifications écartées », avec un bandeau sur toutes les pages.

## Frontières validées par un schéma

| Frontière | Donnée invalide |
| --- | --- |
| Lecture d'IndexedDB | ignorée, comptée et signalée par un bandeau |
| Fichier importé | refusé avec un message, rien n'est modifié |
| Requête reçue par le serveur | réponse 400, tout le lot est refusé |
| Réponse reçue par le client | ignorée, état « Erreur », la file est gardée |

## Pièges

- **Vite répond 500 quand le serveur est arrêté** : le client croirait à une erreur. Le proxy de
  `vite.config.ts` renvoie 503, lu comme « hors ligne ».
- **Fichier en cache introuvable hors ligne en développement** : Vite envoie `Vary: Origin`. Le
  service worker compare sans cet en-tête (`ignoreVary`).
- **Aucun test ne démarre sous Windows dans un terminal ouvert sur `c:` en minuscule** : Vitest est
  chargé deux fois. `scripts/run-tests.js` passe par le chemin réel.
- **Développement et production n'ont pas les mêmes données locales** : IndexedDB dépend du port.
  Elles se retrouvent par la synchronisation.
- **Imports avec l'extension `.ts`** : obligatoire, Node exécute les fichiers du serveur sans
  compilation. Pas d'`enum` ni de propriété de constructeur (`erasableSyntaxOnly`).
