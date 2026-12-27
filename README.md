# Pocketbook

Suivi de finances personnelles pour une personne et plusieurs appareils. L'app enregistre tout
localement, fonctionne sans réseau, et synchronise les appareils par un petit serveur Node.

## Prérequis

- Node 22.18 ou plus récent (le serveur est du TypeScript exécuté directement par Node).
- Un fichier `.env` à la racine, copié de `.env.example`, qui fixe les deux ports.

## Lancer

```
npm install      # installe les dépendances
npm run dev      # lance le front (FRONT_PORT) et le serveur (SERVER_PORT) ensemble
```

Ouvrir ensuite `http://localhost:<FRONT_PORT>`. Pour simuler un second appareil : une fenêtre
privée ou un autre navigateur.

Version de production, servie en entier par le serveur sur `SERVER_PORT` :

```
npm run build    # vérifie les types et construit le front dans dist/
npm start        # sert l'app et l'API
```

| Réglage | Rôle | Par défaut |
| --- | --- | --- |
| `FRONT_PORT` | port de Vite en développement | obligatoire |
| `SERVER_PORT` | port du serveur | obligatoire |
| `TIME_ZONE` | fuseau de référence | celui de la machine du serveur |
| `DATABASE_PATH` | fichier SQLite du serveur | `data/pocketbook.sqlite` |

## Tester

```
npm test                  # tous les tests
npm run test:coverage     # avec la couverture
npm run lint              # règles ESLint
npm run typecheck         # types seuls
```

122 tests. Les tests de synchronisation font dialoguer deux ou trois appareils simulés (IndexedDB en
mémoire) avec le vrai serveur : coupures après traitement, conflits dans les deux ordres d'arrivée,
effacement, import, perte de la base du serveur, échanges désordonnés.

Lignes couvertes : au moins 98 % sur `shared/`, `server/` et `src/sync/`. Les écrans sont couverts
partiellement (saisie d'une dépense et indicateur) ; les autres ont été vérifiés dans un
navigateur par des parcours automatisés et des captures, qui ne sont pas dans le dépôt.

## Organisation

| Dossier | Rôle |
| --- | --- |
| `shared/` | schémas, types et règles métier pures, communs au client et au serveur |
| `server/` | API de synchronisation et base SQLite |
| `src/data/` | IndexedDB : lecture validée, écriture avec règles métier, sauvegarde |
| `src/sync/` | envoi de la file d'attente, réception, état affiché |
| `src/lib/` | logique d'interface sans affichage (formulaire, textes, thème) |
| `src/components/`, `src/pages/` | affichage |
| `public/sw.js` | ouverture de l'app sans réseau |
| `tests/` | tests |

## Choix techniques

Consignés et défendus dans [docs/decisions.md](docs/decisions.md). Fonctionnement et pièges dans
[docs/architecture.md](docs/architecture.md).

## Ce qui manque

- **Tests automatisés de bout en bout** dans un navigateur : ils demanderaient de télécharger un
  navigateur, donc `npm test` ne marcherait pas partout.
- **Rechargement hors ligne hors de localhost sans HTTPS** : les navigateurs réservent les service
  workers aux adresses sûres. Sur un téléphone en `http://192.168.x.x`, l'app marche mais ne se
  rouvre pas sans réseau. Placer un proxy HTTPS devant le serveur lève la limite.
- **Protection de l'accès** : pas d'authentification (hors périmètre). Toute personne qui atteint le
  port du serveur lit et modifie les données : le garder sur un réseau de confiance.
- **Mise à jour en temps réel** : un appareil voit les changements des autres en 5 secondes au plus,
  par interrogation régulière.
- **Fusion champ par champ** : deux modifications simultanées du même élément ne se combinent pas,
  l'une est gardée et l'autre reste récupérable.
- **Sauvegarde automatique du serveur** : copier `data/` serveur arrêté, ou exporter depuis les
  réglages.
