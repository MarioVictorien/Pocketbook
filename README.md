# Pocketbook

Suivi de finances personnelles en ariary et en euros : comptes, opérations, virements, catégories, budgets et tableau de bord. L'application fonctionne d'abord en local (IndexedDB), hors ligne comprise, et un serveur Node synchronise les appareils.

## Prérequis

Node 24 ou plus récent (lecture native du fichier `.env`), npm 11.

## Lancer

```
npm install
npm run dev
```

`npm run dev` lance ensemble le serveur (port `SERVER_PORT`) et le front Vite (port `FRONT_PORT`), tous deux lus dans `.env`. Ouvrir `http://localhost:<FRONT_PORT>`. Le front relaie `/api` vers le serveur.

Le serveur stocke ses données dans `data/pocketbook.sqlite` (créé au démarrage, non versionné). Fuseau de référence : celui de la machine, ou `APP_TIME_ZONE` s'il est défini.

Production : `npm run build`, puis `npm run start:server` et `npm run preview`.

Pour essayer la synchronisation : ouvrir l'app dans deux navigateurs différents (ou une fenêtre privée), saisir dans l'un, voir arriver dans l'autre en moins de 10 s. Couper le serveur : l'indicateur passe à « Hors ligne », les saisies s'accumulent « à envoyer » et partent au redémarrage.

Raccourci : touche `N` pour une nouvelle opération.

Données de démonstration : Réglages, « Ajouter les données de démonstration ». Quatre comptes en euros et en ariary, trois mois d'opérations jusqu'à aujourd'hui avec virements, et trois budgets (un dépassé, un à 90 %). Elles s'ajoutent aux données existantes, se synchronisent comme une saisie, et se retirent avec « Tout effacer ».

## Tester

```
npm test
npm run lint
npm run typecheck
```

La suite couvre la saisie et l'affichage des montants, les dates et l'appartenance au mois (y compris sous des fuseaux extrêmes), les soldes avec virements, les totaux, les budgets, les filtres et la recherche sans accents, les règles de suppression, l'horloge hybride et la fusion (idempotence, commutativité, pierres tombales), et l'API du serveur sur une base SQLite en mémoire (renvoi sans doublon, ordre d'arrivée, rejet d'une requête invalide, remplacement de génération).

Couverture mesurée sur `shared/`, `src/domain/` et `server/` : 100 % des lignes, 93 % des branches. Écarts restants : replis `?? ''` sur des groupes d'expression régulière toujours présents et lectures de la table `meta` toujours remplie (cas que le système ne peut pas produire) ; reportés sciemment : la réponse 413 d'une requête de plus de 20 Mo et le libellé d'une erreur de schéma sans chemin. `server/index.ts` (point d'entrée) est exclu.

## Organisation

| Dossier | Rôle |
| ------- | ---- |
| `shared/` | Types, schémas, montants, dates, horloge et fusion, communs au client et au serveur |
| `src/domain/` | Calculs métier purs : soldes, totaux, budgets, filtres |
| `src/data/` | IndexedDB (Dexie) et écritures locales |
| `src/sync/` | Moteur de synchronisation |
| `src/ui/` | Composants de l'interface |
| `server/` | Serveur Hono et stockage SQLite |
| `docs/` | Registre des décisions et architecture |

## Choix techniques

Consignés et défendus dans `docs/decisions.md` ; règle de conflit, flux et pièges dans `docs/architecture.md`.

## Ce qui manque

- Tests d'interface et de bout en bout (deux navigateurs réels) : non écrits dans le temps imparti. Le moteur de synchronisation client (`src/sync/engine.ts`) et `src/data/` ne sont couverts que par les tests de la logique qu'ils appellent ; la vérification a été faite à la main par requêtes HTTP.
- Conflit sur un même élément : la dernière écriture gagne par élément entier, sans historique ni notification de la version écrasée.
- Invariants entre appareils : un appareil hors ligne peut supprimer une catégorie pendant qu'un autre l'utilise ; l'opération l'affiche alors « Catégorie supprimée », sans perte de montant.
- Le paquet JavaScript dépasse 500 ko (Recharts) : le tableau de bord gagnerait à être chargé à la demande.
- Pas de pagination : la liste charge toutes les opérations en mémoire, suffisant pour un usage personnel.
