# Déploiement et récupération automatique

Lancer sur le VPS :

```bash
sudo bash /opt/axly/app/scripts/deploy.sh
# Reconstruire le même commit, par exemple après changement du .env :
sudo bash /opt/axly/app/scripts/deploy.sh --force
```

Le dépôt doit être sur `main`, propre et sans modifications locales. `.env` doit
être ignoré par Git. Le script refuse une divergence Git, une base système ou un
serveur applicatif exposé hors boucle locale. Les paramètres `AXLY_APP_DIR`,
`AXLY_APP_USER`, `AXLY_SERVICE`, `AXLY_WORKER_SERVICE`, `AXLY_PG_CONTAINER`,
`AXLY_BACKUP_DIR`, `AXLY_BACKUP_KEEP`, `AXLY_HEALTH_URL` et `AXLY_BRANCH` restent
configurables. PostgreSQL doit être une base dédiée à Axly et le compte Docker
`POSTGRES_USER` doit pouvoir la sauvegarder, la supprimer et la recréer avec ses
propriétaires et permissions.

## Maintenance et sauvegarde

L'API locale de Caddy doit être disponible, par défaut sur
`http://127.0.0.1:2019` (`AXLY_CADDY_ADMIN_URL` pour la remplacer). Le script découvre
les domaines des routes reverse proxy vers l'application. Il place une réponse
503 temporaire avant leurs routes, sans changer le Caddyfile ou les autres sites.
Les modifications de configuration utilisent ETag/If-Match pour préserver les
changements concurrents. Les routes wildcard, sans domaine explicite ou les
upstreams dynamiques ne sont pas pris en charge : le script refuse de continuer
plutôt que prétendre garantir la maintenance.

Ne pas recharger/redémarrer Caddy ni modifier son Caddyfile pendant le déploiement.
La maintenance est une configuration temporaire de son API ; un redémarrage
chargeant le Caddyfile peut la supprimer. Le script vérifie sa présence avant les
opérations destructives et refuse de restaurer s'il ne peut plus la garantir.
Aucun autre service, script planifié ou client externe ne doit écrire dans la base
pendant cette fenêtre. Les connexions clientes restantes et transactions préparées
sont refusées avant sauvegarde et récupération ; déconnecter notamment les outils
SQL qui gardent une session ouverte.

L'application et le worker sont arrêtés **avant** la sauvegarde. Un répertoire
root privé `/var/backups/axly/release-*` contient :

- `app.env`, `previous-commit` et les outils de récupération figés ;
- `database.dump`, archive complète avec création de base, lue intégralement pour
  vérifier sa décompression ;
- `migrations.json`, registre Drizzle et état de sa séquence ;
- `schema.sha256` et `data.sha256`, empreintes logiques avant migration ;
- les nouveaux fichiers de migration et les journaux protégés `build.log` et
  `rollback.log`.

Les 14 derniers répertoires sont conservés par défaut, après un déploiement réussi.
Les anciens fichiers `axly-*.dump` ne sont pas supprimés par cette rotation.
Les empreintes couvrent schéma, fonctions, politiques, métadonnées de base,
permissions, données et séquences exportées par pg_dump, sans dépendre de l'ordre
physique des lignes. Leur calcul lit l'intégralité de la base et peut être coûteux
sur de grosses bases ; ces traitements ont lieu pendant la maintenance.

## Retour arrière : inverse, puis archive

En cas d'échec des migrations, de la compilation ou des contrôles privés :

1. Le script conserve la maintenance et arrête à nouveau les services.
2. Il identifie seulement les migrations ajoutées depuis la sauvegarde et prépare
   **tous** leurs inverses avant d'en exécuter un, dans l'ordre inverse. Chaque
   inverse doit être déclaré sans perte et protégé par une empreinte dans le
   manifeste. SQL et suppression des entrées Drizzle sont exécutés en transaction ;
   l'état de la séquence du registre est rétabli.
3. Il vérifie que le registre, le schéma, les données et les séquences correspondent
   à l'état sauvegardé. Un inverse qui réussit mais altère des données est refusé.
4. Si un inverse manque, n'est pas déclaré sûr, échoue ou ne restitue pas les
   empreintes, le script restaure l'archive complète. `pg_restore --clean --create`
   recrée **la base**, pour retirer aussi les tables ajoutées depuis la sauvegarde.
   Un simple `--clean` des objets de l'archive ne suffirait pas.
5. Le code et le `.env` précédents sont restaurés, les dépendances réinstallées et
   l'ancienne version recompilée. Les contrôles HTTP, PostgreSQL et worker doivent
   réussir avant la réouverture publique.

Le worker de la nouvelle version reste en pause de livraison pendant les contrôles
(heartbeat uniquement via `.data/deploy-maintenance`). Le marqueur est retiré après
la levée de maintenance, sans redémarrer le worker. Cela évite qu'un e-mail envoyé
pendant les tests soit réexpédié après une restauration. Lors du retour vers une
ancienne version qui ne connaît pas cette pause, le worker est démarré seulement
après récupération complète de la base ; aucune nouvelle restauration de base
n'est alors tentée.

**Si les deux méthodes échouent, les services restent arrêtés et la maintenance
reste active.** Le déploiement échoué retourne toujours un code non nul, même si
la version précédente a été remise en ligne. Un SIGKILL ou une coupure ne permet
pas d'exécuter les pièges Bash : une intervention manuelle reste nécessaire.

## Ajouter un inverse validé

Les migrations historiques `0000` à `0013` sont déclarées `restore` dans
`db/migrations/rollback/manifest.json` : aucun inverse sans perte n'a été validé
pour elles. Le système ne fabrique pas automatiquement des `DROP` destructifs.
Cette déclaration ne change pas leurs migrations montantes ni leurs données.

Pour une nouvelle migration réversible :

1. Écrire `db/migrations/rollback/<tag>.down.sql`. Ce SQL doit annuler la migration,
   préserver les anciennes données et remettre les séquences à leur état initial.
   Ne pas inclure `BEGIN`, `COMMIT`, `ROLLBACK`, de métacommandes psql ou d'opérations
   non transactionnelles. Ne jamais y modifier le registre Drizzle lui-même.
2. Valider un cycle montée/descente sur une base de test contenant des données,
   puis enregistrer l'inverse revu :

   ```bash
   npm run db:rollback:register -- 0014_example --lossless-reviewed
   ```

3. Versionner le SQL et le manifeste. Toute modification du SQL exige un nouvel
   enregistrement de son empreinte. Les fichiers `.down.sql` utilisent LF, y compris
   sous Windows, pour garder les empreintes identiques sur le VPS.

Une migration qui transforme irréversiblement des données doit rester `restore`.
Même un inverse déclaré sans perte est vérifié contre la sauvegarde réelle.

## Vérifications reproductibles

```bash
npm run test:deploy                    # composants, Caddy simulé, pause worker
python scripts/check-deploy.py         # orchestration, erreurs, bascules down/archive
npm run test:deploy:postgres           # base PostgreSQL jetable, inverses réels
node scripts/check-deploy-caddy.cjs    # Caddy installé : instance/ports isolés
```

Le test PostgreSQL crée et supprime uniquement une base `axly_recovery_test_*`.
Avec `AXLY_DEPLOY_TEST_DOCKER_CONTAINER` défini, il vérifie aussi une vraie archive
pg_dump/pg_restore, les données, les séquences et la réapplication des migrations.
Aucun paiement ni e-mail réel n'est émis. Le test Caddy ne touche pas au service
existant : il utilise un processus, une API, des ports et un répertoire séparés.

## Intervention manuelle après échec irrécupérable

Conserver la maintenance et arrêter les services avant toute intervention. Lire
`rollback.log` et vérifier l'identité de la base et de l'archive. Ne jamais rouvrir
les accès tant que la version et la base ne sont pas cohérentes. Les outils figés
dans le répertoire `release-*` permettent de vérifier ou retirer la maintenance :

```bash
# Exécuter en root, depuis /opt/axly/app, avec le BON répertoire de sauvegarde :
NODE_PATH=/opt/axly/app/node_modules node /var/backups/axly/release-.../deploy-gate.cjs assert /var/backups/axly/release-.../maintenance.json http://127.0.0.1:3100/login
# Remplacer assert par off seulement une fois la récupération vérifiée.
```

Après retrait de la maintenance et validation des services, supprimer
`/opt/axly/app/.data/deploy-maintenance` pour autoriser les livraisons du worker.
Une restauration manuelle supprime les écritures postérieures à la sauvegarde ;
ne pas l'exécuter sur une application ouverte aux utilisateurs.
