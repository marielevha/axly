# Axly en local

## Démarrage

### Déployer Community uniquement

Ajouter `AXLY_COMMUNITY_ONLY=true` dans `.env` ou dans les variables du serveur d'hébergement. Ce mode masque Teams, le sélecteur d'espace, Badge Studio, les contributions et les liens « Offrir un café ». Les pages correspondantes redirigent vers l'accueil et leurs API (y compris les webhooks de paiement) sont désactivées. Les fonctions Community, les badges communautaires et l'administration des utilisateurs restent disponibles. Aucune donnée n'est supprimée.

Pour réactiver les extensions, passer la même variable à `false`, puis redémarrer le serveur (ou redéployer sur l'hébergeur). Il s'agit d'une variable serveur lue à l'exécution ; aucune variable `NEXT_PUBLIC_` supplémentaire n'est nécessaire.

La configuration locale est centralisée dans **`.env`** : base de données, mode Community, Stripe, soutien et e-mails. `.env.example` est uniquement un modèle sans identifiants réels, à copier pour une nouvelle installation. L'application, le serveur de développement, les migrations, le script administrateur et le chargement des données de démonstration lisent cette même configuration. Ne pas recréer `.env.local` ni `.env.postgres` : un fichier local prioritaire pourrait masquer les réglages de `.env`. Les variables définies par l'hébergeur ou le processus restent prioritaires. `.env` est exclu de Git.

Dans PowerShell : `./start-local.ps1`, puis ouvrir http://localhost:3100/login.
Node.js 22.23.5 portable est disponible dans `.tools/`. Avec une installation Node récente, `npm run dev -- --port 3100` fonctionne aussi.

SQLite est utilisé par défaut, sans installation de PostgreSQL et sans secret de session à définir. La base persistante est `.data/axly.sqlite` ; elle est créée automatiquement. Son schéma provient de `db/schema.ts`. Les données de démonstration historiques sont chargées à la première utilisation des API de l'application.

Le premier compte inscrit devient administrateur ; les suivants sont contributeurs. Aucun compte ni mot de passe prédéfini n'est fourni. Les administrateurs gèrent les rôles dans Paramètres → Comptes et rôles (`/accounts`). Les anciens cookies Keycloak ne fonctionnent plus.

Pour créer directement un administrateur sans inscription, lancer `npm run admin:create -- --email admin@axly.local --name "Admin Axly" --password 'VotreMotDePasse'`. Le script charge la configuration locale de Next.js. Sans `--password`, il utilise `AXLY_ADMIN_PASSWORD` ou demande le mot de passe deux fois, sans l'afficher. Il exige 12 à 128 caractères, réutilise le hachage scrypt de l'application et fonctionne avec PostgreSQL ou SQLite. Relancer la commande ne modifie pas le mot de passe d'un administrateur existant et ne transforme pas un autre compte en administrateur. Pour une exécution automatisée, les variables `AXLY_ADMIN_EMAIL`, `AXLY_ADMIN_NAME` et `AXLY_ADMIN_PASSWORD` remplacent les saisies ; les arguments ont priorité. Ne pas enregistrer le mot de passe dans le dépôt.

Les mots de passe utilisent scrypt avec un sel aléatoire. Les sessions ont une durée de sept jours, leur jeton est conservé haché en base et la déconnexion le révoque. Les cookies sont HttpOnly/SameSite=Lax et Secure sous HTTPS. Les écritures exigent une origine identique à celle de l'application. La connexion autorise dix tentatives par adresse e-mail et par fenêtre de quinze minutes. Les inscriptions sont ouvertes : créer le premier administrateur avant de partager le serveur.

En développement uniquement, le formulaire de connexion propose `admin@axly.local` et mémorise les identifiants après une première connexion réussie dans le stockage local du navigateur. Les ouvertures suivantes sont préremplies ; « Effacer les identifiants mémorisés » retire cette mémorisation. Le formulaire d’inscription et la version de production ne mémorisent pas les identifiants de cette manière.

Le pilote utilise le module SQLite intégré de Node.js, expérimental dans Node 22 : [documentation Node.js](https://nodejs.org/download/release/latest-v22.x/docs/api/sqlite.html). Les mots de passe s'appuient sur [node:crypto](https://nodejs.org/api/crypto.html).

## Sauvegarde et schéma

La gestion des utilisateurs et rôles est disponible dans le menu administrateur, à `/accounts`. Les tables `internal_user_state` (statut et dernière connexion) et `internal_account_events` (journal d'administration) sont créées automatiquement, y compris sur une installation existante ; les comptes et contributions sont conservés.

Les e-mails transactionnels utilisent un service HTTP facultatif configuré avec `AXLY_MAIL_URL` et `AXLY_MAIL_TOKEN`. Sans ces paramètres, l'application fonctionne et les e-mails ne sont pas envoyés. Le service reçoit les champs `to`, `subject`, `html`, `text` et éventuellement `replyTo`, avec une authentification Bearer.

Arrêter le serveur avant de copier le dossier `.data/`, y compris les éventuels fichiers WAL/SHM. Ce dossier contient les comptes, sessions et données métier : il est exclu de Git. Ne pas le supprimer pour mettre à jour le code.

Les tables et index sont créés automatiquement sur une base vide. Une modification future des colonnes d'une base SQLite existante nécessitera une migration SQLite dédiée : les migrations PostgreSQL ne doivent pas être exécutées sur ce fichier.

## Retour à PostgreSQL

Configurer le processus avec `DB_PROVIDER=postgres` et une connexion `DATABASE_URL` vers la base PostgreSQL dédiée à Axly (par exemple `axly`). La connexion doit être joignable avant de basculer. Appliquer les migrations PostgreSQL conservées dans `db/migrations` avec `npm run db:migrate`, puis redémarrer le serveur. Les tables `internal_*` d'authentification sont créées automatiquement au premier accès et exclues de `db:push`.

Pour le développement local avec un tunnel SSH, placer ces variables dans `.env`, puis démarrer le tunnel avant l'application. `node scripts/seed-postgres.cjs` charge automatiquement `.env` puis le jeu de démonstration existant dans une transaction ; un jeu déjà présent n'est pas recréé. Les profils de démonstration ne sont pas des comptes de connexion.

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
