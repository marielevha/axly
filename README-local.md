# Axly en local

## Démarrage

Dans PowerShell : `./start-local.ps1`, puis ouvrir http://localhost:3100/login.
Node.js 22.23.5 portable est disponible dans `.tools/`. Avec une installation Node récente, `npm run dev -- --port 3100` fonctionne aussi.

SQLite est utilisé par défaut, sans installation de PostgreSQL et sans secret de session à définir. La base persistante est `.data/axly.sqlite` ; elle est créée automatiquement. Son schéma provient de `db/schema.ts`. Les données de démonstration historiques sont chargées à la première utilisation des API de l'application.

Le premier compte inscrit devient administrateur ; les suivants sont contributeurs. Aucun compte ni mot de passe prédéfini n'est fourni. Les administrateurs gèrent les rôles dans Paramètres → Comptes et rôles (`/accounts`). Les anciens cookies Keycloak ne fonctionnent plus.

Les mots de passe utilisent scrypt avec un sel aléatoire. Les sessions ont une durée de sept jours, leur jeton est conservé haché en base et la déconnexion le révoque. Les cookies sont HttpOnly/SameSite=Lax et Secure sous HTTPS. Les écritures exigent une origine identique à celle de l'application. La connexion autorise dix tentatives par adresse e-mail et par fenêtre de quinze minutes. Les inscriptions sont ouvertes : créer le premier administrateur avant de partager le serveur.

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
