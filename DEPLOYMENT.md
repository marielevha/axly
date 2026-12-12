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
`AXLY_BACKUP_DIR`, `AXLY_BACKUP_KEEP`, `AXLY_LOG_DIR`, `AXLY_LOG_KEEP`, `AXLY_HEALTH_URL` et `AXLY_BRANCH` restent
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
- les nouveaux fichiers de migration et `logs.path`, qui indique le dossier
  persistant des journaux de ce déploiement.

Les 14 derniers répertoires sont conservés par défaut, après un déploiement réussi.
Les anciens fichiers `axly-*.dump` ne sont pas supprimés par cette rotation.
Les empreintes couvrent schéma, fonctions, politiques, métadonnées de base,
permissions, données et séquences exportées par pg_dump, sans dépendre de l'ordre
physique des lignes. Leur calcul lit l'intégralité de la base et peut être coûteux
sur de grosses bases ; ces traitements ont lieu pendant la maintenance.

## Journaux persistants du déploiement

Le script prépare `/var/log/axly/` (`AXLY_LOG_DIR` permet un autre chemin absolu).
Si le dossier est absent, il est créé avec le propriétaire root et les droits
`0750`. S'il existe déjà, son contenu, son propriétaire et ses permissions ne sont
pas modifiés. Un lien symbolique, un dossier non détenu par root ou accessible en
écriture au groupe/aux autres provoque un refus, sans correction automatique.

Chaque invocation produit un nouveau dossier privé `0700`, même si le dépôt est
déjà à jour ou si les vérifications préalables échouent. Son nom est
`deploy-<date UTC>-<commit>-<aléatoire>` : il porte d'abord le commit en place
au démarrage, puis il est renommé avec le **commit déployé** (7 caractères) dès
que `git fetch` l'a déterminé. `summary.json` indique `startCommit`,
`previousCommit` et `targetCommit`. Si le commit ne peut être lu, le segment vaut
`unknown`.

```text
/var/log/axly/
└── deploy-20261212T180000Z-6f04c03-a1b2c3d4/
    ├── deployment.log       # déroulement complet horodaté, erreurs incluses
    ├── summary.json         # résultat, durées, commits, services, base, sauvegarde
    ├── events.jsonl         # événements structurés début/fin d'étape
    ├── deploy.sh            # copie du script réellement exécuté
    ├── deploy-log.cjs       # outil de journalisation figé pour cette exécution
    └── steps/
        ├── 01-git-fetch.log
        ├── 02-git-history.log
        └── ...             # sauvegarde, migrations, build, santé, récupération
```

Les fichiers sont privés (`0600`). Les sorties standard et d'erreur sont réunies,
horodatées en UTC et affichées aussi dans le terminal. Chaque étape exécutée
enregistre son nom, sa durée et son code de sortie. Le résumé contient les commits
précédent/cible, la machine, la version Node, les chemins de sauvegarde et, le cas
échéant, la méthode de récupération utilisée. Les états finaux sont `success`,
`skipped`, `failed`, `rolled_back` et `recovery_failed` ; une version restaurée
conserve le code de sortie non nul de l'échec initial.

Les secrets connus du `.env`, les valeurs personnalisées longues et les
identifiants présents dans les URL sont filtrés avant enregistrement et affichage.
Les valeurs de configuration et les commandes avec leurs arguments ne sont pas
déversées dans les journaux. Les archives binaires et les données SQL ne sont pas
envoyées dans la capture des étapes. Le catalogue de l'archive peut toutefois
contenir des noms de tables ou de workspaces : ces journaux restent réservés à root.

Exemples de consultation (remplacer le nom du dossier) :

```bash
sudo tail -f /var/log/axly/deploy-.../deployment.log
sudo cat /var/log/axly/deploy-.../summary.json
sudo cat /var/log/axly/deploy-.../events.jsonl
sudo less /var/log/axly/deploy-.../steps/XX-build.log
```

Les journaux restent hors du dépôt et survivent aux mises à jour. À la fin de
chaque exécution (réussie, ignorée ou en échec), seuls les 30 dossiers
`deploy-*` les plus récents sont conservés (`AXLY_LOG_KEEP` pour changer ce
nombre). Le dossier en cours et ceux référencés par un `logs.path` d'un
répertoire `release-*` encore conservé ne sont jamais supprimés ; les autres
fichiers de `/var/log/axly/` ne sont pas touchés. Un échec de cette purge
n'affecte pas le résultat du déploiement. Les services
applicatifs continuent d'utiliser journald (`journalctl -u axly`,
`journalctl -u axly-mail-worker`, `journalctl -u caddy`) : cette évolution concerne
la trace du déploiement, pas une redirection de tous les services.
Si l'initialisation du journal échoue, aucune modification de l'application n'est
entreprise. Les erreurs précédant le démarrage du journal (arguments invalides,
absence de Node, échec de copie initiale) restent affichées dans le terminal.

## Journaux de l'application

Trois sources complémentaires, reliées par l'identifiant de requête `x-request-id` :

| Source | Contenu | Où |
|--------|---------|----|
| Accès HTTP (Caddy) | chaque requête : date, IP, méthode, URL, code, durée, taille, user-agent, `x-request-id` | `/var/log/caddy/axly-access.log` (JSON) |
| Application (`lib/logger.ts`) | démarrage, erreurs non gérées de toutes les routes (`instrumentation.ts`), connexions réussies/échouées, déconnexions, refus d'origine, pannes de session, e-mails (accepté, réessai, échec), webhooks, MCP, OAuth, Stripe | journald, `journalctl -u axly` |
| Worker mail | démarrage/arrêt, pause de déploiement, lots envoyés, pannes (au plus 1 ligne / 5 min) et rétablissement | journald, `journalctl -u axly-mail-worker` |

Chaque entrée applicative est un objet JSON sur une ligne :
`ts`, `level` (`debug`/`info`/`warn`/`error`), `service`, `event` (ex. `auth.login_failed`),
puis le contexte : `requestId`, `method`, `path` (sans query string), `ip`, `userId`,
`mailId`, `error` (`name`, `message`, `code`, `stack`)… Le seuil se règle avec
`AXLY_LOG_LEVEL` dans `.env` (`info` par défaut), puis redémarrage du service.

**Données sensibles.** Ne sont jamais écrits : mots de passe, tokens, clés, cookies,
en-têtes `Authorization`, valeurs secrètes du `.env`, identifiants dans les URL,
segments `/invite/<token>` et `/api/invitations/<token>`, paramètres `token`, `code`,
`state`, `ref`, `code_verifier`. Les e-mails ne sont pas journalisés : un échec de
connexion porte un `emailRef` (empreinte SHA-256 tronquée) et les envois un `mailId`.
Côté Caddy, les mêmes paramètres et segments sont masqués, et les en-têtes `Cookie`,
`Authorization`, `Referer` et `Set-Cookie` sont supprimés du journal.

**Conservation.** Caddy fait tourner le fichier à 50 Mio, garde 20 fichiers et au
plus 90 jours. journald est limité par `/etc/systemd/journald.conf.d/axly.conf`
(`SystemMaxUse=2G`, `MaxRetentionSec=90day`) — réglage commun à tout le VPS.

Configuration Caddy (dans `/etc/caddy/Caddyfile`, importée par chaque site Axly).
`/var/log/caddy/` et `axly-access.log` doivent appartenir à `caddy:caddy` : un
`caddy validate` lancé en root peut créer le fichier au nom de root et faire échouer
le rechargement (`chown caddy:caddy /var/log/caddy/axly-access.log`). Ne pas
recharger Caddy pendant un déploiement (voir la maintenance ci-dessus).

```caddy
(axly_access_log) {
	log {
		output file /var/log/caddy/axly-access.log {
			roll_size 50MiB
			roll_keep 20
			roll_keep_for 2160h
		}
		format filter {
			wrap json
			request>uri regexp "((?:/invit(?:e|ations)/)|(?:[?&](?:token|code|state|ref|code_verifier)=))[^/?&#]+" "${1}REDACTED"
			request>headers>Cookie delete
			request>headers>Authorization delete
			request>headers>Referer delete
			resp_headers>Set-Cookie delete
		}
	}
}
axly-prompt.com {
	import axly_access_log
	…
}
```

Consultation :

```bash
journalctl -u axly -f                                   # application en direct
journalctl -u axly --since "1 hour ago" -p warning      # avertissements et erreurs
journalctl -u axly -o cat | grep '"level":"error"'      # erreurs uniquement
journalctl -u axly -o cat | grep '<request-id>'         # suivre une requête
journalctl -u axly-mail-worker --since today
sudo tail -f /var/log/caddy/axly-access.log             # accès HTTP en direct
sudo grep '"status":5' /var/log/caddy/axly-access.log   # réponses 5xx
```

Avec `jq` installé, `journalctl -u axly -o cat | jq -c 'select(.level=="error")'`
filtre proprement. Les traces métier (comptes, connexions, e-mails, workspaces,
paiements) restent en plus enregistrées en base dans leurs tables d'historique.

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
npm run test:deploy:logs               # création du dossier, capture et secrets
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
le `deployment.log` indiqué par `logs.path`, les fichiers `steps/` et vérifier
l'identité de la base et de l'archive. Ne jamais rouvrir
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
