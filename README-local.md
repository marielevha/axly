# Axly en local

## Déploiement Docker sur un VPS Linux

`Dockerfile` et `compose.yaml` utilisent Node.js 22, PostgreSQL existant et un unique fichier `.env`, monté en lecture seule. Le fichier de configuration et les données locales sont exclus de l'image. Les dépendances de gestion sont conservées pour exécuter les migrations et créer un administrateur dans le conteneur.

Cette configuration utilise le réseau hôte Linux : `127.0.0.1` désigne le VPS, et non le poste de développement. PostgreSQL est accessible depuis le VPS sur `127.0.0.1:5433`, grâce au mapping Docker `127.0.0.1:5433:5432` du serveur existant. Conserver ce mapping et cette adresse dans `DATABASE_URL` : le nom `postgres:5432` concerne les conteneurs du réseau privé de PostgreSQL, pas le conteneur Axly configuré ici en réseau hôte. Aucun nouveau serveur PostgreSQL n'est créé.

Sur le VPS, depuis le dépôt cloné et avec Docker Compose v2 installé :

```bash
cp .env.example .env
nano .env
```

Renseigner les valeurs réelles dans ce fichier, notamment :

```dotenv
NEXT_PUBLIC_APP_URL=https://axly.example.com
AXLY_COMMUNITY_ONLY=true
DB_PROVIDER=postgres
DATABASE_URL=postgresql://UTILISATEUR:MOT_DE_PASSE@127.0.0.1:5433/axly
```

Remplacer le domaine et les identifiants. Encoder les caractères spéciaux du mot de passe dans l'URL PostgreSQL. Configurer aussi `AXLY_MAIL_URL` et `AXLY_MAIL_TOKEN` pour permettre les e-mails de récupération de compte. Ne pas copier une URL de tunnel propre au PC si le port réel de PostgreSQL sur le VPS est différent.

Le processus utilise l'utilisateur `node` (UID 1000). Lui permettre de lire la configuration sans la rendre accessible aux autres utilisateurs :

```bash
sudo chown 1000:1000 .env
sudo chmod 600 .env
docker compose build
```

Sauvegarder PostgreSQL avec l'outil habituel du VPS avant toute migration, puis :

```bash
docker compose run --rm --no-deps app npm run db:migrate
docker compose up -d app
docker compose ps
docker compose logs --tail=100 app
curl -I http://127.0.0.1:3100/login
```

Ne poursuivre le démarrage que si les migrations réussissent. Les comptes et contenus d'une base existante sont conservés ; aucun jeu de démonstration n'est chargé automatiquement. Pour une nouvelle installation uniquement, créer l'administrateur avant d'ouvrir le site au public :

```bash
docker compose exec app npm run admin:create -- --email admin@example.com --name "Admin Axly"
```

Le mot de passe est demandé de manière masquée. L'argument `--password` reste disponible pour l'automatisation.

### Tester avant l'achat du domaine

Pour accéder directement au site via l'IP publique du VPS, sans tunnel, configurer le même fichier `.env` sur le VPS :

```dotenv
AXLY_BIND_HOST=0.0.0.0
NEXT_PUBLIC_APP_URL=http://IP_DU_VPS:3100
```

Remplacer `IP_DU_VPS` par l'IP publique réelle, puis appliquer :

```bash
docker compose up -d --force-recreate app
```

Ouvrir ensuite `http://IP_DU_VPS:3100` depuis le PC. Le réseau hôte rend inutile un mapping `ports:` dans Compose. Autoriser TCP 3100 dans le pare-feu du VPS et, si nécessaire, celui de l'hébergeur, de préférence uniquement depuis l'IP publique du PC. Si UFW est déjà utilisé, voici la règle (remplacer `IP_PUBLIQUE_DU_PC`) :

```bash
sudo ufw allow from IP_PUBLIQUE_DU_PC to any port 3100 proto tcp
```

Cette option expose le site en HTTP : les identifiants ne sont pas chiffrés sur le réseau. Utiliser des identifiants de test et passer à HTTPS avec Caddy pour l'accès normal. La récupération et la vérification par e-mail restent indisponibles avec une URL HTTP en production. Ne pas ouvrir le port PostgreSQL 5433.

Après activation du domaine et de Caddy sur l'hôte, remettre `AXLY_BIND_HOST=127.0.0.1`, recréer le conteneur et retirer la règle du port 3100 (`sudo ufw delete allow from IP_PUBLIQUE_DU_PC to any port 3100 proto tcp` pour la règle ci-dessus).

Autre possibilité, pour conserver un accès privé sans ouvrir le port :

Laisser Axly lié à la boucle locale. Depuis le PC, ouvrir un tunnel SSH (remplacer l'utilisateur et l'adresse du VPS) :

```bash
ssh -N -L 3101:127.0.0.1:3100 utilisateur@IP_DU_VPS
```

Ouvrir `http://localhost:3101` dans le navigateur. Le port 3101 évite de concurrencer le serveur de développement local sur 3100. Ce tunnel est distinct de celui de PostgreSQL et donne un accès privé au site sans ouvrir le port 3100 à Internet. Les e-mails de récupération et de vérification demandent une URL HTTPS en production ; leur validation complète attendra le domaine et la configuration du service mail.

### Activer le domaine avec Caddy

Après l'achat du domaine, faire pointer son enregistrement DNS A vers l'IPv4 du VPS (et AAAA uniquement si IPv6 est configuré). Renseigner `NEXT_PUBLIC_APP_URL=https://votre-domaine` dans `.env`, puis recréer le conteneur Axly.

Configurer le proxy HTTPS déjà présent sur le VPS vers `127.0.0.1:3100`. Ajouter le bloc suivant au Caddyfile existant sans remplacer les autres sites, si Caddy est installé directement sur le VPS :

```caddyfile
axly.example.com {
    reverse_proxy 127.0.0.1:3100
}
```

Remplacer `axly.example.com` par le domaine réel. Pour une installation Caddy gérée par systemd avec le Caddyfile dans `/etc/caddy/Caddyfile`, valider avant de recharger :

```bash
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
```

N'exécuter le rechargement que si la validation réussit. Si Caddy fonctionne dans Docker, utiliser sa procédure de rechargement et vérifier son réseau avant d'appliquer cette adresse de destination.

Le domaine doit pointer vers le VPS et les ports 80/443 doivent être accessibles au proxy. Un proxy installé dans un autre conteneur doit avoir un accès approprié au réseau hôte ; son adresse `127.0.0.1` ne désigne pas automatiquement le VPS. Ne pas exposer PostgreSQL à Internet. Avec `AXLY_BIND_HOST=127.0.0.1` (valeur par défaut), le port 3100 est lié uniquement à la boucle locale. Le contrôle de santé vérifie la page de connexion, pas la disponibilité de PostgreSQL.

Pour mettre à jour : récupérer le code souhaité, sauvegarder la base, reconstruire l'image, appliquer les migrations, puis recréer le conteneur. Prévoir une courte interruption lors de sa recréation et vérifier la compatibilité des migrations avant une mise à jour en production.

```bash
git pull --ff-only
docker compose build
docker compose run --rm --no-deps app npm run db:migrate
docker compose up -d --force-recreate app
```

Après modification de `.env`, `docker compose up -d --force-recreate app` recharge la configuration. Ne jamais versionner ce fichier. Ne pas utiliser `docker compose down -v` comme procédure de mise à jour d'une base gérée séparément.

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

### Récupération de compte et sécurité

Le lien « Mot de passe oublié ? » ouvre `/forgot-password`. Un e-mail contient un lien à usage unique valable **30 minutes**, qui permet de définir un nouveau mot de passe sur `/reset-password`. La réponse ne révèle pas si l'adresse appartient à un compte. Les liens de vérification envoyés à l'inscription ou depuis **Paramètres → Sécurité du compte** expirent après **24 heures** ; `/verify-email` exige une confirmation explicite, sans connexion automatique. La vérification est non bloquante : les comptes existants conservent leur accès à Community.

Les paramètres permettent également de changer le mot de passe en fournissant le mot de passe actuel et une confirmation du nouveau (12 à 128 caractères). Une récupération ou un changement déconnecte toutes les sessions du compte. Les anciens liens sont invalidés, y compris après une réinitialisation par un administrateur. Les tentatives et renvois sont limités en base. Les jetons sont aléatoires, conservés hachés et consommés dans une transaction ; ils sont placés dans le fragment du lien pour éviter leur présence dans les journaux HTTP et les en-têtes Referer. Ouvrir un e-mail ou sa page ne consomme pas le lien.

Configurer **`AXLY_MAIL_URL`**, **`AXLY_MAIL_TOKEN`** et **`NEXT_PUBLIC_APP_URL`** dans `.env` pour l'envoi réel. L'adresse publique doit être HTTPS en production. Le service mail HTTP existant reçoit `to`, `subject`, `html`, `text` et une authentification `Authorization: Bearer …`. Sans service configuré, l'inscription et le changement de mot de passe restent disponibles, mais la récupération et le renvoi d'e-mail signalent leur indisponibilité. Aucun lien secret n'est affiché dans les réponses API ni les journaux. La migration additive `0008_account_security.sql` ajoute les tables de vérification, de jetons et de limites sans modifier les mots de passe existants.

En développement uniquement, le formulaire de connexion propose `admin@axly.local` et mémorise les identifiants après une première connexion réussie dans le stockage local du navigateur. Les ouvertures suivantes sont préremplies ; « Effacer les identifiants mémorisés » retire cette mémorisation. Le formulaire d’inscription et la version de production ne mémorisent pas les identifiants de cette manière.

Le pilote utilise le module SQLite intégré de Node.js, expérimental dans Node 22 : [documentation Node.js](https://nodejs.org/download/release/latest-v22.x/docs/api/sqlite.html). Les mots de passe s'appuient sur [node:crypto](https://nodejs.org/api/crypto.html).

## Sauvegarde et schéma

### Retours visuels des actions

Les actions explicites affichent une notification discrète après confirmation du serveur : publication/brouillon, modification ou nouvelle version, avis, commentaires/réponses, favoris, collections et gestion des comptes. La copie confirme la réussite du presse-papiers, indépendamment de son compteur statistique. Les erreurs ne produisent pas de message de succès.

Les notifications disparaissent après 4,5 secondes (8 secondes pour une erreur), restent visibles au survol ou au focus clavier et peuvent être fermées. Trois sont affichées au maximum et les répétitions rapprochées sont regroupées. Elles sont annoncées aux lecteurs d'écran sans déplacer le focus. Les sauvegardes automatiques de l'éditeur restent silencieuses ; les modales de première publication, badges et Top 3 sont conservées. `node scripts/check-action-feedback.cjs` vérifie la cohérence des messages avec les résultats serveur, notamment les versions et les paiements.

La gestion des utilisateurs et rôles est disponible dans le menu administrateur, à `/accounts`. Les tables `internal_user_state` (statut et dernière connexion) et `internal_account_events` (journal d'administration) sont créées automatiquement, y compris sur une installation existante ; les comptes et contributions sont conservés.

Les e-mails transactionnels utilisent un service HTTP facultatif configuré avec `AXLY_MAIL_URL` et `AXLY_MAIL_TOKEN`. Sans ces paramètres, l'application fonctionne et les e-mails ne sont pas envoyés. Le service reçoit les champs `to`, `subject`, `html`, `text` et éventuellement `replyTo`, avec une authentification Bearer.

Arrêter le serveur avant de copier le dossier `.data/`, y compris les éventuels fichiers WAL/SHM. Ce dossier contient les comptes, sessions et données métier : il est exclu de Git. Ne pas le supprimer pour mettre à jour le code.

Les tables et index sont créés automatiquement sur une base vide. Une modification future des colonnes d'une base SQLite existante nécessitera une migration SQLite dédiée : les migrations PostgreSQL ne doivent pas être exécutées sur ce fichier.

## Retour à PostgreSQL

Configurer le processus avec `DB_PROVIDER=postgres` et une connexion `DATABASE_URL` vers la base PostgreSQL dédiée à Axly (par exemple `axly`). La connexion doit être joignable avant de basculer. Appliquer les migrations PostgreSQL conservées dans `db/migrations` avec `npm run db:migrate`, puis redémarrer le serveur. Les tables `internal_*` d'authentification sont créées automatiquement au premier accès et exclues de `db:push`.

Pour le développement local avec un tunnel SSH, placer ces variables dans `.env`, puis démarrer le tunnel avant l'application. `node scripts/seed-postgres.cjs` charge automatiquement `.env` puis le jeu de démonstration existant dans une transaction ; un jeu déjà présent n'est pas recréé. Les profils de démonstration ne sont pas des comptes de connexion.

L'authentification reste interne, indépendamment du moteur de base. Le changement de configuration ne transfère pas les données : exporter/importer explicitement les données métier et comptes avant de basculer, en préservant les identifiants et les hachages. Révoquer les sessions lors de cette migration. Ne pas utiliser `db:push` ou `db:migrate` pour SQLite.

## Vérifications

### Indisponibilité et reprise

Les requêtes de l'interface ont un délai maximal de 20 secondes, y compris la lecture de la réponse. Les écrans Community distinguent une panne d'un résultat vide et proposent « Réessayer ». Un échec de vérification de session ne redirige pas automatiquement vers la connexion. Les erreurs de rendu disposent aussi d'un écran de secours. Les détails techniques des erreurs serveur ne sont pas affichés à l'utilisateur.

PostgreSQL utilise des délais bornés : connexion 5 secondes, requête SQL 10 secondes et attente côté pilote 12 secondes. Les connexions inactives interrompues sont retirées du pool sans arrêter l'application. Redémarrer le serveur après une mise à jour pour appliquer ces paramètres au pool existant.

`npm run test:api-errors` teste les erreurs réseau/HTTP, les réponses invalides, l'annulation et les délais. `npm run test:db-recovery` vérifie une coupure puis une reconnexion avec un proxy TCP privé devant la connexion PostgreSQL de `.env` : le tunnel réel n'est pas arrêté et seules des lectures `SELECT 1` sont effectuées. En cas de dépassement du délai d'une écriture, vérifier si l'action a été enregistrée avant de la relancer ; les écritures ne sont pas répétées automatiquement.

### Parcours Community sur PostgreSQL

`npm run test:postgres` (ou `& .\.tools\node-v22.23.5-win-x64\node.exe scripts/check-postgres.cjs` dans PowerShell) lance les tests HTTP sur une **nouvelle base temporaire** `axly_test_<identifiant aléatoire>`. La connexion est lue dans `.env` ; le tunnel doit être ouvert et le compte PostgreSQL doit pouvoir créer des bases.

La commande applique toutes les migrations, démarre sa propre instance Next.js sur le port **3102** et vérifie son identité PostgreSQL avant toute écriture de test. `--port 3103` permet de choisir un autre port libre. Le port habituel 3100 est refusé. Les comptes, mots de passe et contenus de test sont générés uniquement dans la base temporaire ; celle-ci est supprimée à la fin, y compris après un échec. Les journaux sont dans `.tools/postgres-tests/`, exclus de Git. La configuration de `.env` et les données de l'application normale ne sont pas modifiées.

La suite couvre inscription, connexion, rôles, contrôle d'origine, publication et versions, contenu privé/brouillon et accès directs aux sous-ressources, avis, commentaires/réponses/réactions, favoris, copies, collections privées, profils, administration des comptes, hachage des mots de passe et des sessions. Elle redémarre réellement le serveur de test pour contrôler la persistance puis teste l'expiration et la déconnexion. Elle vérifie aussi la récupération, la vérification d'adresse, le changement de mot de passe, les liens expirés/réutilisés/concurrents, les limites, les pannes de livraison et la révocation des sessions. Les e-mails sont capturés par un faux service HTTP local, sans envoi externe. Le mode Community reste activé. Le cache Next.js de test est séparé de celui du serveur habituel.

`npm run test:security` (ou `node scripts/check-postgres.cjs --security-only`) lance uniquement les parcours de sécurité du compte, avec la même isolation PostgreSQL.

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
