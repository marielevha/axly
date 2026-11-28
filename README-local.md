# Axly en local

## Démarrage

Dans PowerShell : `./start-local.ps1`, puis ouvrir http://localhost:3100/login.
Node.js 22.23.5 portable est disponible dans `.tools/`. Avec une installation Node récente, `npm run dev -- --port 3100` fonctionne aussi.

SQLite est utilisé par défaut, sans installation de PostgreSQL et sans secret de session à définir. La base persistante est `.data/axly.sqlite` ; elle est créée automatiquement. Son schéma provient de `db/schema.ts`. Les données de démonstration historiques sont chargées à la première utilisation des API de l'application.

Le premier compte inscrit devient administrateur ; les suivants sont contributeurs. Aucun compte ni mot de passe prédéfini n'est fourni. Les administrateurs gèrent les rôles dans Paramètres → Comptes et rôles (`/accounts`). Les anciens cookies Keycloak ne fonctionnent plus.

Les mots de passe utilisent scrypt avec un sel aléatoire. Les sessions ont une durée de sept jours, leur jeton est conservé haché en base et la déconnexion le révoque. Les cookies sont HttpOnly/SameSite=Lax et Secure sous HTTPS. Les écritures exigent une origine identique à celle de l'application. La connexion autorise dix tentatives par adresse e-mail et par fenêtre de quinze minutes. Les inscriptions sont ouvertes : créer le premier administrateur avant de partager le serveur.

En développement uniquement, le formulaire de connexion propose `admin@axly.local` et mémorise les identifiants après une première connexion réussie dans le stockage local du navigateur. Les ouvertures suivantes sont préremplies ; « Effacer les identifiants mémorisés » retire cette mémorisation. Le formulaire d’inscription et la version de production ne mémorisent pas les identifiants de cette manière.

Le pilote utilise le module SQLite intégré de Node.js, expérimental dans Node 22 : [documentation Node.js](https://nodejs.org/download/release/latest-v22.x/docs/api/sqlite.html). Les mots de passe s'appuient sur [node:crypto](https://nodejs.org/api/crypto.html).

## Sauvegarde et schéma

La gestion des utilisateurs et rôles est disponible dans le menu administrateur, à `/accounts`. Les tables `internal_user_state` (statut et dernière connexion) et `internal_account_events` (journal d'administration) sont créées automatiquement, y compris sur une installation existante ; les comptes et contributions sont conservés.

Les e-mails transactionnels utilisent un service HTTP facultatif configuré avec `AXLY_MAIL_URL` et `AXLY_MAIL_TOKEN`. Sans ces paramètres, l'application fonctionne et les e-mails ne sont pas envoyés. Le service reçoit les champs `to`, `subject`, `html`, `text` et éventuellement `replyTo`, avec une authentification Bearer.

Arrêter le serveur avant de copier le dossier `.data/`, y compris les éventuels fichiers WAL/SHM. Ce dossier contient les comptes, sessions et données métier : il est exclu de Git. Ne pas le supprimer pour mettre à jour le code.

Les tables et index sont créés automatiquement sur une base vide. Une modification future des colonnes d'une base SQLite existante nécessitera une migration SQLite dédiée : les migrations PostgreSQL ne doivent pas être exécutées sur ce fichier.

## Retour à PostgreSQL

Configurer le processus avec `DB_PROVIDER=postgres` et une connexion `DATABASE_URL` vers une base du projet dont le nom commence par `proj_`. Appliquer les migrations PostgreSQL conservées dans `db/migrations` avec `npm run db:migrate`, puis redémarrer le serveur. Les tables `internal_*` d'authentification sont créées automatiquement au premier accès et exclues de `db:push`.

L'authentification reste interne, indépendamment du moteur de base. Le changement de configuration ne transfère pas les données : exporter/importer explicitement les données métier et comptes avant de basculer, en préservant les identifiants et les hachages. Révoquer les sessions lors de cette migration. Ne pas utiliser `db:push` ou `db:migrate` pour SQLite.

## Vérifications

`npx tsc --noEmit` vérifie les types. `npm run build` valide la compilation de production.

Le test `scripts/check-local.cjs` vérifie l'inscription, les sessions, les rôles, les API principales et les opérations métier. Il efface uniquement les tables de `.tools/integration.sqlite`. Il doit cibler un serveur fraîchement démarré avec `SQLITE_PATH=.tools/integration.sqlite`, puis être lancé dans un second terminal avec cette même variable. Ne pas le lancer contre le serveur habituel. `TEST_URL` permet de sélectionner son adresse.

Après ce test, redémarrer le serveur avec la même base de test et lancer `node scripts/check-persistence.cjs` pour vérifier la persistance des données et sessions, les hachages de mots de passe et l'expiration d'une session. Les deux scripts refusent une instance qui n'utilise pas la base d'intégration isolée.
## Axly Community + Teams

Community reste accessible sans organisation et sans abonnement. Le sélecteur d’espace permet de créer un workspace (`/teams/create`) ou d’ouvrir `/w/<slug>`. Changer d’espace recharge l’application pour réinitialiser son contexte et ses caches. Les rôles Community et Teams sont indépendants.

SQLite conserve Community dans sa base actuelle et crée les contenus Teams dans des fichiers voisins : `.data/axly-workspaces/<uuid>.sqlite` avec la configuration par défaut. Sauvegarder ensemble la base principale et ces fichiers. Les migrations sont additives ; aucune publication existante n’est déplacée. La migration PostgreSQL `0005_axly_teams.sql` est incluse. Un retour à l’ancienne version conserve les tables supplémentaires ; ne pas supprimer des tables contenant des données clients.

Les prix mensuels par workspace sont 4,99 / 9,99 / 14,99 dollars. La devise initiale USD reste configurable dans l’administration globale. Les quotas, essais et prix annuels restent à configurer. Les administrateurs globaux voient les métadonnées commerciales des entreprises, sans accès implicite à leurs contenus privés.

Pour préparer Stripe, configurer côté serveur `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` et `NEXT_PUBLIC_APP_URL`, puis associer les identifiants `price_…` aux plans depuis `/accounts`, onglet entreprises/offres. Le webhook est `/api/billing/webhook` et traite les événements `checkout.session.completed` et `customer.subscription.*`. Configurer aussi le portail client Stripe. Aucun paiement réel ne fonctionne sans cette configuration. Une redirection navigateur n’active jamais l’abonnement. En production, un abonnement `configuration_pending` ne permet pas de publier.

Après `check-local.cjs` sur un serveur de test fraîchement démarré, exécuter `node scripts/check-teams.cjs`, puis `node scripts/check-teams-sharing.cjs` et `node scripts/check-teams-metrics.cjs` avec `SQLITE_PATH=.tools/integration.sqlite`. Ces deux derniers utilisent les comptes temporaires du premier. Les métriques vérifient le minimum de trois avis, la pondération, les podiums distincts et l’attribution privée des badges. `node scripts/check-billing.cjs` vérifie les signatures et transitions avec un prestataire simulé, sans réseau ni paiement. Les tests Teams ne doivent jamais cibler la base normale.

Les limites et les vérifications nécessaires avant un déploiement PostgreSQL/Stripe sont détaillées dans `TEAMS_ARCHITECTURE.md`. SQLite n’offre pas de Row Level Security native.
## Soutenir Axly

Le coin café est disponible à `/support`, avec les liens dans le menu du profil et le footer. La page de remerciement est `/support/thanks`. Les administrateurs globaux disposent de `/contributions` et d’un onglet Contributions dans `/accounts`.

Le paiement est désactivé par défaut : aucun compte prestataire n’a été fourni ni validé. Les cartes de montants et les messages restent consultables sans paiement. La configuration des adaptateurs PayPal/Stripe, les conditions pour un particulier au Maroc, la migration et les tests sont décrits dans [SUPPORT.md](SUPPORT.md). Les abonnements Teams sont indépendants de ce module.
