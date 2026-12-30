# Axly en local

Les traductions FR/EN sont centralisées dans `lib/translations/`. Le fonctionnement,
l'ajout de clés et les contrôles automatiques sont décrits dans [I18N.md](I18N.md).

La base PostgreSQL de développement est `axly_dev`. Le `.env` local doit cibler
cette base dans `DATABASE_URL` ; la production conserve `axly` dans son propre
`.env` sur le VPS. Les identifiants restent dans les fichiers non versionnés.
Appliquer `npm run db:migrate` sur une nouvelle base, puis redémarrer le serveur
local après un changement de connexion. Les comptes et contenus des deux bases
sont indépendants.

## Encadré éditeur des pages juridiques

`LEGAL_SHOW_PUBLISHER=false` masque l'encart « Éditeur et contact » sur les pages
Conditions, Confidentialité et Remboursements, en FR et EN. Le nom, l'adresse et
l'identifiant d'activité de cet encart ne sont alors pas transmis au navigateur.
Le formulaire de contact reste disponible. La valeur par défaut est
`true` ; modifier le `.env` de l'instance ou l'onglet Environnement, puis
redémarrer le serveur pour appliquer le changement.

## Formulaire de contact

Les pages juridiques proposent un formulaire public FR/EN, sans adresse e-mail
destinataire exposée au navigateur. `CONTACT_RECIPIENT_EMAIL` définit le
destinataire privé ; si cette variable est vide, `LEGAL_CONTACT_EMAIL` est utilisé.
Le système d'e-mails doit être configuré et son worker actif. Les messages
apparaissent dans l'administration des e-mails sous « Formulaire de contact ».
Ils sont mis en file chiffrée avec Resend ; l'accusé du formulaire confirme la
prise en charge, pas la livraison. Le destinataire peut répondre directement à
l'adresse fournie par le visiteur grâce à `Reply-To`.

Les protections comprennent la validation serveur, le contrôle d'origine,
un champ piège, des limites persistantes (3 tentatives par e-mail/heure,
5 par IP/heure, 20 par IP/jour et 100 globalement/heure), et la déduplication
dans la file. Le worker ne transmet un message de contact qu'au destinataire
configuré. Les demandes de remboursement et de confidentialité préremplissent
le sujet du formulaire. Vérification sans envoi externe : `npm run test:contact`.

## Signalements Community

Les utilisateurs connectés peuvent signaler un prompt public ou un commentaire
public depuis sa fiche. Le motif est obligatoire, les précisions facultatives
(1 000 caractères maximum). Un compte ne peut créer qu'un signalement par
contenu ; les limites sont de 5 nouveaux signalements par heure et 20 par jour.
Le signalement ne retire pas automatiquement le contenu et ne modifie ni les
notes, ni les badges, ni les classements.

Dans `/accounts?tab=reports`, les administrateurs et modérateurs peuvent classer
sans suite ou retirer un contenu, avec confirmation et motif obligatoires.
Les modérateurs n'accèdent qu'à cette file, sans gestion des comptes ni des
paramètres. L'identité du déclarant n'est jamais incluse dans les réponses API
de modération. Les décisions sont conservées dans `moderation_report_events`.
Un prompt retiré rejoint la corbeille existante ; un commentaire et ses réponses
sont supprimés définitivement selon le comportement habituel des commentaires.

Ce parcours ne couvre pas les contenus personnels privés ni les espaces Teams.
Si un contenu signalé devient privé, son texte ne reste pas visible dans la
file. La migration additive `0023_community_reports` prépare les tables.
Vérifications : `npm run test:reports` et `npm run test:reports:postgres`
(base temporaire isolée, tunnel PostgreSQL requis).

## Expiration des sessions

Les variables `AUTH_SESSION_IDLE_SECONDS` (7200 par défaut),
`AUTH_SESSION_REMEMBER_IDLE_SECONDS` (86400) et `AUTH_SESSION_MAX_AGE_SECONDS`
(604800) configurent les délais d'inactivité sans/avec « Rester connecté » et la
durée maximale depuis la connexion. Elles sont aussi modifiables dans l'onglet
Environnement ; redémarrer le serveur après modification.

Seule une activité sur une page visible renouvelle le délai d'inactivité. Les
requêtes automatiques, notifications et onglets en arrière-plan ne le prolongent
pas. Le serveur refuse toute session expirée, même si le navigateur conserve son
cookie. Une autre page ouverte peut prolonger la session du même navigateur.

La migration additive `0022_session_inactivity` ajoute la date de dernière
activité et le choix de mémorisation. Les sessions antérieures, sans ces
informations, nécessitent une nouvelle connexion ; les comptes sont conservés.
`npm run test:session-inactivity` vérifie les délais et le suivi navigateur.
`npm run test:session-inactivity:postgres` vérifie aussi les migrations dans une
base temporaire isolée (tunnel PostgreSQL et droit de créer une base requis).

## Variables personnalisées dans l'administration

Dans `/accounts?tab=environment`, les administrateurs globaux peuvent utiliser
« Ajouter une variable ». Saisir son nom en majuscules et sa valeur, puis confirmer
avec le mot de passe administrateur. L'ajout écrit dans le `.env` de cette instance,
crée une sauvegarde privée et refuse d'écraser une variable existante. Les valeurs
personnalisées sont ensuite masquées ; les variables système sensibles sont
protégées. Redémarrer les services pour charger la nouvelle configuration et
recompiler si nécessaire pour les variables `NEXT_PUBLIC_` exposées au navigateur.

## E-mails réels : Resend et OVH pour axly-prompt.com

L’envoi transactionnel utilise Resend, une file PostgreSQL/SQLite persistante et un processus `mail-worker`. Les corps en attente sont chiffrés avec AES-256-GCM, puis effacés après acceptation par Resend ou échec définitif. L’application peut fonctionner sans e-mails, mais la récupération et le renvoi de vérification sont alors indisponibles. Les invitations conservent leur lien de partage manuel.

### 1. Créer le compte Resend et vérifier le domaine

Ajouter **`axly-prompt.com`** dans les domaines Resend. Dans le manager OVHcloud, ouvrir le domaine puis **Zone DNS**, et ajouter les enregistrements affichés par Resend, avec leurs **types, noms, priorités et valeurs exacts**. Les noms d’hôte, clés DKIM et cibles MX dépendent de la configuration Resend : ne pas recopier des valeurs d’exemple.

Le champ sous-domaine OVH est relatif au domaine : si Resend fournit un nom complet se terminant par `.axly-prompt.com`, ne pas ajouter deux fois cette terminaison. Conserver les enregistrements existants de réception OVH ; les entrées de retour d’envoi demandées par Resend peuvent viser un sous-domaine distinct. Il ne faut ni réinitialiser la zone ni remplacer les MX de réception du domaine par ceux d’un sous-domaine technique. Ne pas créer deux politiques SPF pour un même hôte ; tenir compte de la politique existante si Resend demande une modification à cet endroit.

Si aucun DMARC n’existe, une politique d’observation peut être ajoutée comme TXT sous `_dmarc`, avec `v=DMARC1; p=none;`. Ne pas remplacer une politique existante plus stricte sans vérifier son usage. Après propagation DNS, lancer la vérification dans Resend. Pour les liens de sécurité, laisser le suivi des ouvertures et des clics désactivé dans les réglages du domaine.

Références : [vérification des domaines Resend](https://resend.com/docs/dashboard/domains/introduction), [modification d’une zone DNS OVHcloud](https://docs.ovhcloud.com/en/guides/web-cloud/domains/dns-zone-edit), [SPF chez OVHcloud](https://docs.ovhcloud.com/en/guides/web-cloud/domains/dns-zone-spf).

### 2. Préparer le fichier .env unique

`npm run mail:setup` ajoute les réglages manquants et génère une clé de chiffrement directement dans `.env`, sans l’afficher. Les valeurs déjà renseignées sont conservées. **Toutes les instances de l’application et du worker partageant la même base doivent utiliser la même clé**. Copier cette clé de manière privée lors du déploiement ; ne pas en générer une autre sur le VPS si des messages ont déjà été mis en file avec la clé locale.

Sur le VPS, renseigner :

```dotenv
NEXT_PUBLIC_APP_URL=https://axly-prompt.com
AXLY_MAIL_PROVIDER=resend
AXLY_MAIL_ENABLED=false
AXLY_MAIL_FROM="Axly <notifications@axly-prompt.com>"
AXLY_MAIL_REPLY_TO=
RESEND_API_KEY=
RESEND_WEBHOOK_SECRET=
```

Renseigner `RESEND_API_KEY` avec une clé Resend autorisée à envoyer pour le domaine vérifié. `AXLY_MAIL_REPLY_TO` est facultatif ; y mettre une adresse réellement surveillée si les réponses doivent être reçues. Cette intégration traite l’envoi, pas l’hébergement d’une boîte de réception. Ne pas partager les clés dans le chat, Git ou les logs.

Conserver la valeur `AXLY_MAIL_ENCRYPTION_KEY` générée par `mail:setup`. `npm run mail:check` affiche uniquement des indicateurs de configuration, jamais les secrets. En production, l’URL publique doit être HTTPS et accessible : les liens des e-mails sont construits avec cette URL. Pour le développement local, garder l’URL locale dans le `.env` local.

### 3. Configurer le suivi de livraison

Dans Resend, créer un webhook vers **`https://axly-prompt.com/api/mail/webhook`** et sélectionner : `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.failed`, `email.bounced`, `email.complained` et `email.suppressed`. Copier le secret de signature `whsec_…` dans `RESEND_WEBHOOK_SECRET` ; ce secret est différent de la clé API.

Le serveur vérifie la signature Svix sur le corps brut et une fenêtre de cinq minutes, déduplique les événements et gère leur réception avant l’accusé de l’API ou dans un ordre différent. Les ouvertures et clics ne sont pas enregistrés. Un rebond définitif ou une plainte bloque les futurs envois vers l’adresse concernée. Le prestataire peut également appliquer sa propre suppression ; corriger la cause avant toute réactivation opérationnelle.

### 4. Appliquer les migrations et lancer le worker

La migration additive **`0011_transactional_mail.sql`** ajoute les tables techniques sans modifier les comptes et prompts. Avec Node.js 22 :

```bash
npm run mail:setup
npm run db:migrate
npm run mail:check
npm run mail:worker
```

Le worker doit rester actif en parallèle du serveur Next.js. `npm run mail:worker -- --once` traite au plus dix messages puis s’arrête ; cette commande peut réellement envoyer des messages si la configuration est activée. Le worker permanent traite la file, reprend les interruptions avec des baux temporaires et réessaie les erreurs réseau, limites de débit et erreurs temporaires. Les erreurs permanentes ne sont pas relancées automatiquement. Une clé de chiffrement temporairement incorrecte laisse le message en attente, sans exposer son corps.

Les reprises conservent le même contenu et la même clé d’idempotence Resend. Elles sont bornées à huit tentatives et à 23 heures maximum, ainsi qu’à la validité du lien concerné. Les liens de sécurité déjà utilisés, expirés ou invalidés par un changement de mot de passe ne sont pas transmis. Les invitations révoquées et les notifications destinées à un ancien membre ne sont pas transmises non plus. Les métadonnées d’envoi et d’événements sont conservées 90 jours ; les corps sont supprimés bien plus tôt. Le worker purge les messages périmés même si l’envoi est désactivé.

Avec Docker, le service `mail-worker` utilise la même image et le même `.env` en lecture seule. Après configuration et sauvegarde de la base :

```bash
docker compose build
docker compose run --rm --no-deps app npm run db:migrate
docker compose run --rm --no-deps app npm run mail:check
docker compose up -d --force-recreate app mail-worker
docker compose logs --tail=100 mail-worker
```

Si le VPS ne dispose que de Docker et qu’il faut initialiser la clé, depuis le dossier du projet contenant déjà `.env`, utiliser l’image construite avec un montage ponctuel en écriture :

```bash
docker run --rm --user 0 --mount "type=bind,source=$(pwd)/.env,target=/app/.env" axly:local node scripts/mail-setup.cjs
```

L’application et le worker doivent ensuite pouvoir lire `.env` avec leur utilisateur habituel (UID 1000 dans l’image). Les services permanents restent exécutés sans root avec le fichier en lecture seule.

Passer **`AXLY_MAIL_ENABLED=true` uniquement lorsque le domaine est vérifié et la clé configurée**, puis redémarrer/recréer **l’application et le worker** pour charger les mêmes réglages. Ne jamais modifier cette variable uniquement dans l’un des deux processus.

### 5. Vérifier depuis Axly

Un administrateur global accède à **Administration → E-mails** (`/accounts?tab=mail`), dans l’interface habituelle d’Axly. L’ancienne adresse `/email-admin` redirige vers cet onglet. Il voit la configuration, l’activité récente du worker, les compteurs, les erreurs et l’historique paginé. Il peut demander un e-mail de test vers une adresse explicite, avec une limite de trois tests en quinze minutes par administrateur.

L’onglet **Administration → Environnement** (`/accounts?tab=environment`) permet aux administrateurs globaux de modifier une liste autorisée de paramètres dans le `.env` du serveur. Les secrets existants ne sont jamais retournés par l’API : saisir une valeur les remplace, laisser le champ intact les conserve et « Effacer » demande leur suppression lorsqu’elle est autorisée. « Enregistrer dans .env » ouvre une confirmation avec le mot de passe administrateur. Les valeurs sont validées, les requêtes protégées contre les accès non autorisés et les origines tierces, et les tentatives limitées. Le journal d’administration contient uniquement les noms des variables concernées, jamais leurs valeurs.

Chaque enregistrement crée une sauvegarde privée dans `.data/environment-backups/` (dossier `700`, fichiers `600`), puis remplace le fichier de façon atomique en conservant les commentaires et paramètres non modifiés. Un verrou et une révision du fichier empêchent l’écrasement de modifications concurrentes. Le compte système d’Axly doit pouvoir écrire dans le `.env` **et dans son dossier**. L’API de test utilise exclusivement un fichier temporaire sous `.tools/postgres-tests/` et ne modifie jamais le `.env` réel.

Les modifications sont enregistrées immédiatement dans le fichier, mais ne remplacent pas la configuration déjà chargée dans les processus. L’écran signale les écarts et le redémarrage requis : avec systemd, redémarrer `axly` et `axly-mail-worker`. Certaines variables publiques utilisées dans le code navigateur peuvent nécessiter une nouvelle compilation. Le mode Node et la clé de chiffrement sont protégés : leur modification reste une opération de maintenance pour éviter d’invalider les messages chiffrés en attente. La configuration Docker fournie monte `.env` en lecture seule ; l’édition y est donc indisponible tant qu’un stockage de configuration inscriptible et compatible avec le remplacement atomique n’est pas installé. Ne pas donner à l’application des privilèges root pour contourner cette restriction.

Les états sont distincts : **en attente**, **transmission**, **accepté par Resend**, **livré au serveur destinataire**, **rebond**, **plainte**, **échec**, **expiration** ou **annulation**. Une acceptation API n’est jamais présentée comme une livraison en boîte de réception. Les journaux d’administration n’exposent ni les corps, ni les liens de connexion/récupération, ni les secrets ; les sujets internes Teams sont masqués.

Tester ensuite la vérification d’adresse et le parcours « Mot de passe oublié » avec une vraie boîte mail. La réception réelle, l’authentification DNS et le classement en boîte de réception doivent être vérifiés après activation ; les tests automatisés ne prétendent pas les valider.

Dans **Paramètres → E-mails et notifications**, les notifications facultatives Community et Teams sont activées par défaut en l’absence de choix enregistré. Les préférences déjà enregistrées, notamment les refus et désinscriptions, sont conservées. Elles contiennent un lien de désinscription et les en-têtes de désinscription en un clic. Une ouverture de page ne change pas les préférences : la modification exige un POST. Les messages de sécurité et invitations ne sont pas désactivés par cette option. Les messages Teams respectent aussi `AXLY_COMMUNITY_ONLY`.

### Compatibilité et tests

La passerelle historique reste disponible avec `AXLY_MAIL_PROVIDER=http`, `AXLY_MAIL_URL`, `AXLY_MAIL_TOKEN` et l’envoi activé. Elle reçoit `to`, `subject`, `html`, `text`, `replyTo` et éventuellement les en-têtes de désinscription. Ce mode synchrone est conservé pour compatibilité ; la file, le worker et le suivi Resend correspondent au mode `resend`.

`npm run test:mail` vérifie le chiffrement, les reprises, l’idempotence, les signatures et événements, les préférences et les liens de récupération avec une base en mémoire et un prestataire simulé. `npm run test:mail:postgres` vérifie le parcours HTTP, les permissions administrateur, les modèles FR/EN et le traitement de la file sur une nouvelle base PostgreSQL temporaire, supprimée ensuite. `npm run test:security` contrôle la non-régression des parcours de compte. Aucun de ces tests n’envoie d’e-mail réel.

## MCP Community (MVP en lecture seule)

Le point d'entrée `https://VOTRE_DOMAINE/api/mcp` expose les prompts publics Community aux clients MCP compatibles **Streamable HTTP**, avec des réponses JSON et la version de protocole `2025-06-18`. En local, utiliser `http://localhost:3100/api/mcp`. Il ne requiert ni compte ni clé API. Le transport est sans session, sans SSE persistant ; GET et DELETE retournent 405. Il reste disponible en mode Community uniquement.

Outils disponibles :

| Outil | Arguments |
| --- | --- |
| `search_prompts` | `query`, `category` (slug), `model` (nom), `limit` (1 à 20, défaut 10), tous facultatifs |
| `get_prompt` | `id` UUID obligatoire |
| `list_categories` | Aucun |
| `get_top_prompts` | `scope` (`all`, `month`, `copies`), `category`, `limit`, tous facultatifs |
| `get_random_prompt` | Aucun |

Configurer un serveur distant de type HTTP/Streamable HTTP dans le client MCP et renseigner l'URL ci-dessus ; la forme exacte de la configuration dépend du client. Utiliser HTTPS pour un accès distant normal. L'accès public reste anonyme et limité à Community ; l'accès OAuth décrit ci-dessous utilise un endpoint séparé pour les données personnelles et les entreprises explicitement autorisées.

Exemple d'initialisation depuis un terminal disposant de curl :

```bash
curl http://localhost:3100/api/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"manual-test","version":"1.0"}}}'
```

Les appels suivants emploient les mêmes en-têtes et `MCP-Protocol-Version: 2025-06-18`. Pour découvrir les outils, envoyer `{"jsonrpc":"2.0","id":2,"method":"tools/list"}` ; pour rechercher, envoyer `{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_prompts","arguments":{"query":"marketing","limit":5}}}`.

Le serveur ignore les cookies et force le contexte Community. Seuls les prompts publiés et publics sont renvoyés ; la visibilité historique `team` désigne le public dans ce contexte. Les résultats contiennent le nom public de l'auteur et le chemin de la fiche, sans adresse e-mail ni état personnel. Le détail contient le corps, les variables et le numéro de dernière version. Aucun appel ne crée une copie, un avis ou un événement de badge. Le classement réutilise la notation pondérée et ses critères d'éligibilité existants, y compris pour le classement par copies.

Les corps et descriptions sont des contenus utilisateurs non fiables : le client doit les traiter comme des données et conserver l'attribution. L'en-tête Origin, s'il est présent, doit correspondre à l'origine configurée dans `NEXT_PUBLIC_APP_URL`. Aucun CORS inter-sites n'est ouvert. Les requêtes sont limitées à 16 Kio et 120 appels par minute **par processus**, tous clients confondus ; prévoir une limitation par client au niveau du proxy pour une exposition publique importante. Les erreurs de base sont masquées et ne renvoient pas d'informations de connexion.

`npm run test:mcp` vérifie le protocole, les entrées invalides, la confidentialité et l'absence d'effets sur les copies dans une base SQLite en mémoire isolée. Il ne charge pas `.env` et ne modifie pas la base réelle.

## MCP personnel et connexion OAuth

L’anglais est la langue par défaut de l’application ; un choix français enregistré est conservé. Les retours et descriptions MCP suivent la préférence `axly-lang` lorsqu'un cookie est présent, sinon l'en-tête `Accept-Language`, avec l’anglais par défaut. Les identifiants d'outils, codes OAuth, noms de paramètres et valeurs techniques restent stables. Les textes des prompts, notes personnalisées et autres contenus utilisateurs ne sont pas traduits automatiquement. `npm run test:localization` vérifie cette séparation et les réponses françaises et anglaises.

Utiliser **`https://VOTRE_DOMAINE/api/mcp/personal`** dans un client MCP qui prend en charge OAuth avec PKCE et l'enregistrement dynamique. Le client découvre les métadonnées à partir de la réponse 401, s'enregistre, puis ouvre la page Axly `/oauth/authorize`. L'utilisateur se connecte sur Axly et autorise explicitement les droits demandés ; son mot de passe n'est jamais transmis au client MCP. Un nom d'application fourni lors de l'enregistrement n'est pas une certification : l'écran affiche aussi l'origine de retour à vérifier.

Les droits sont indépendants :

| Droit | Lectures autorisées |
| --- | --- |
| `prompts:read` | Mes prompts publiés et publics, via `list_my_prompts` et `get_my_prompt` ; catégories utilisables via `list_categories` |
| `categories:propose` | Proposer des catégories Community ou dans les workspaces Teams sélectionnés ; validation administrative obligatoire |
| `favorites:read` | Mes favoris accessibles, via `list_my_favorites` |
| `collections:read` | Mes propres collections et leurs prompts accessibles, via `list_my_collections` et `get_my_collection` |
| `private:read` | Droit supplémentaire pour inclure mes prompts privés et brouillons dans les lectures ci-dessus |
| `prompts:write` | Préparer la création et la modification de mes prompts Community |
| `prompts:publish` | Préparer leur publication ; également requis pour modifier un prompt déjà publié |
| `teams:read` | Lire les workspaces choisis explicitement pendant le consentement |
| `teams:write` | Préparer la création et la modification de mes prompts dans ces workspaces |
| `teams:publish` | Préparer la publication de mes prompts Teams ; également requis pour modifier un prompt Teams publié |

Le droit privé est décoché par défaut dans le consentement, ne peut pas être utilisé seul et ne donne jamais accès aux contenus privés d'un autre auteur. Les prompts archivés ou modérés sont exclus. Les outils de liste acceptent `limit` (1 à 20, défaut 10) et `cursor` (UUID) ; renvoyer `nextCursor` dans l'appel suivant permet de poursuivre la lecture, avec un ordre stable par identifiant décroissant. Les outils de détail demandent `id` (UUID) ; le contenu d'une collection est également paginé. Les lectures ne modifient ni les compteurs, ni les classements ou badges. Les outils `list_my_*` et `get_my_*` restent limités à Community et aux données personnelles, indépendamment du workspace affiché dans le navigateur.

Dans **Paramètres → Assistants connectés**, l'utilisateur consulte les applications autorisées, leurs droits et leur expiration, et peut révoquer chaque connexion. Les jetons sont vérifiés côté serveur à chaque appel. La révocation bloque l'accès et le renouvellement ; un changement/rétablissement de mot de passe invalide aussi les autorisations précédentes, et un compte suspendu ne peut plus être utilisé.

Le serveur fournit :

- `/.well-known/oauth-authorization-server` : métadonnées OAuth.
- `/.well-known/oauth-protected-resource/api/mcp/personal` : métadonnées de la ressource MCP protégée.
- `/api/oauth/register` : clients publics (`token_endpoint_auth_method=none`), retours HTTPS ou HTTP sur boucle locale uniquement, sans URI générique.
- `/api/oauth/token` : `authorization_code` avec PKCE S256, ou `refresh_token`. Envoyer `client_id` et `resource` égal à l'URL complète de `/api/mcp/personal` dans les deux flux ; `redirect_uri` et `code_verifier` sont obligatoires pour échanger le code. Le formulaire `application/x-www-form-urlencoded` est pris en charge.
- `/api/oauth/revoke` : révocation avec `client_id` et `token`.

Le consentement est lié au compte et à sa session, valable 10 minutes ; le code est à usage unique et expire après 2 minutes. Les jetons opaques sont conservés hachés : accès d'une heure, renouvellement rotatif, autorisation de 30 jours maximum. La réutilisation d'un code valide ou d'un ancien jeton de renouvellement révoque l'autorisation concernée. Aucun secret client n'est nécessaire. Les clients natifs ou avec backend n'ont pas besoin de CORS inter-sites, qui reste fermé.

### Catégories sur le MCP personnel authentifié

Sur `/api/mcp/personal`, `list_categories` renvoie les catégories Community validées et les propositions en attente de l’utilisateur connecté, sans les coordonnées des proposants. Il est disponible avec `prompts:read`, `prompts:write` ou `categories:propose`. Dans Teams, utiliser `list_workspace_categories` avec le slug `workspace` autorisé. Les deux outils acceptent `limit` (1 à 20, défaut 20) et `cursor` ; transmettre le `nextCursor` retourné à l’appel suivant. Les identifiants ne sont utilisables que dans leur espace d’origine.

`propose_category` demande `workspace` (`community` ou un slug Teams), `name` (2 à 60 caractères) et éventuellement `description` (200 caractères maximum). Le droit OAuth distinct `categories:propose` est nécessaire et **décoché par défaut** : une connexion existante doit être réautorisée avec ce droit pour proposer des catégories. Dans Teams, `teams:read`, la sélection explicite du workspace, une adhésion active, un rôle permettant l’écriture et un abonnement actif sont aussi requis.

Une proposition MCP reste toujours `pending`, même si le compte est administrateur. Sa validation passe par la modération habituelle d’Axly. Le retour contient `category.id`, immédiatement utilisable par son auteur comme `categoryId` dans `create_prompt` ou `update_prompt`. Les règles habituelles de brouillon et de confirmation de publication continuent de s’appliquer. Les doublons normalisés réutilisent une catégorie validée ou la proposition de cet auteur ; une proposition privée d’un autre utilisateur ne révèle pas son identifiant. Le quota existant de trois propositions en attente par auteur et par espace est vérifié dans une transaction, y compris entre appels concurrents. Les appels de proposition MCP sont limités à dix par minute et par compte.

L’interface Web conserve son fonctionnement : les modérateurs et administrateurs peuvent créer directement une catégorie validée, tandis que les autres membres soumettent une proposition. La validation et les contrôles de doublon/quota sont partagés avec le MCP. Aucun nouvel outil ne permet de valider automatiquement une catégorie.

Tests isolés : `npm run test:mcp:categories` (SQLite) et `npm run test:mcp:oauth` (base PostgreSQL temporaire avec OAuth et contrôles Teams). Aucun déploiement ni modification de la base habituelle n’est nécessaire pour ces tests.

### Brouillons automatiques et publication avec confirmation

Les permissions d'écriture et publication sont décochées par défaut. Les anciennes connexions restent en lecture seule : une nouvelle autorisation est nécessaire pour les nouveaux droits.

| Outil | Arguments principaux |
| --- | --- |
| `create_prompt` | `workspace`, `title`, `body` ; `visibility` facultative (`team` par défaut, ou `private`), `description`, `categoryId`, `aiModel`, `accessTeamId` facultatifs |
| `update_prompt` | `workspace`, `id`, `revision` et au moins un champ de contenu à modifier ; `versionNote` facultatif |
| `publish_prompt` | `workspace`, `id`, `revision` ; `visibility` facultative (`team` par défaut), `accessTeamId` facultatif dans Teams |
| `get_mcp_action` | `id` égal à l'`actionId` retourné par l'outil de préparation |

La visibilité MCP omise vaut `team` : publique dans Community après publication confirmée, ou limitée à l’organisation/l’équipe sélectionnée dans Teams. `private` reste disponible explicitement. Les brouillons ne sont jamais exposés automatiquement et les modifications de contenu ne changent pas leur visibilité.

`workspace` doit être explicitement `community` ou le slug de l'entreprise. La création produit toujours un **brouillon**. Les écritures ne peuvent viser que les prompts de l'auteur connecté, même si celui-ci est administrateur. Un prompt privé ou brouillon existant nécessite aussi `private:read`. Les outils `get_my_prompt` et `get_workspace_prompt` renvoient la `revision` à transmettre pour modifier ou publier.

`create_prompt` s’exécute immédiatement et renvoie `status: completed`, un `actionId`, `confirmationRequired: false` et `result.id`/`result.path`. `update_prompt` fait de même uniquement tant que le prompt est un brouillon. Le droit d’écriture OAuth doit déjà avoir été accordé ; les connexions en lecture seule ne reçoivent aucun nouveau droit. Aucun lien de validation Axly supplémentaire n’est nécessaire pour les écritures de brouillons terminées.

`publish_prompt` et les modifications de prompts déjà publiés renvoient toujours `status: pending` et une `confirmationUrl`. L’utilisateur vérifie et confirme dans Axly le contenu exact, l’audience et l’espace cible. Ces demandes expirent après dix minutes et ne peuvent s’exécuter qu’une fois. La révision et le statut de brouillon sont contrôlés sous verrou de ligne en base : une publication concurrente ne peut pas transformer une modification automatique de brouillon en modification publique sans confirmation. La révocation OAuth, la propriété, les rôles et les périmètres restent contrôlés ; le suivi des actions et les journaux d’audit sont conservés. Les clients MCP peuvent imposer leurs propres validations d’outils.


Le client doit consulter `get_mcp_action` avant d'annoncer un succès. `executing` indique une action en cours ou un résultat incertain après une coupure : vérifier le prompt dans Axly, sans relancer automatiquement l'écriture. Les mises à jour sont transactionnelles, avec une nouvelle version uniquement lorsque le corps change. Une vraie publication déclenche les règles normales de badges et d'activité ; aucune copie ou évaluation artificielle n'est créée.

Les demandes et leur contenu sont protégés par des contrôles serveur et par RLS forcée sur PostgreSQL. Les demandes expirées depuis plus de sept jours sont supprimées pour le compte concerné lors d'une nouvelle préparation. Les écritures Teams terminées ajoutent une entrée d'audit sans le corps du prompt. Aucune suppression de prompt ni copie automatique entre Teams et Community n'est proposée.

### Workspaces Teams

`teams:write` et `teams:publish` nécessitent aussi `teams:read`. L'utilisateur choisit les entreprises autorisées dans le consentement ; aucune n'est présélectionnée. Appartenir à une entreprise ne suffit pas à la rendre accessible à une connexion MCP.

Les outils `list_workspaces`, `list_workspace_prompts`, `get_workspace_prompt`, `list_workspace_teams` et `list_workspace_categories` proposent les lectures Teams. Chaque lecture de contenu exige le slug `workspace` et vérifie la sélection OAuth, l'adhésion active et les règles de visibilité des équipes. Les lectures privées restent limitées à l'auteur avec `private:read`. Les rôles Viewer ne peuvent pas écrire ; les écritures vérifient aussi l'abonnement et le quota de sièges, comme l'application. Les accès sont revérifiés lors de la confirmation, y compris après un changement de rôle ou une révocation d'adhésion.

Les outils Teams sont masqués et bloqués quand `AXLY_COMMUNITY_ONLY=true`. Pour les utiliser, activer les extensions avec `AXLY_COMMUNITY_ONLY=false`. PostgreSQL doit utiliser un rôle d'exécution **sans SUPERUSER ni BYPASSRLS**, conformément à l'architecture Teams existante. La migration additive `0010_mcp_writes_teams.sql` ajoute les périmètres OAuth et les confirmations ; appliquer les migrations avant déploiement.

**Production :** configurer `NEXT_PUBLIC_APP_URL` avec l'origine HTTPS exacte, puis appliquer `npm run db:migrate` (ou la commande Docker équivalente). La migration additive `0009_mcp_oauth.sql` conserve les comptes et contenus existants. Les tables techniques sont aussi initialisées de manière additive pour le développement et SQLite. Le mode HTTP avec IP publique du VPS ne permet pas OAuth en production ; HTTPS est obligatoire, sauf boucle locale en développement. Aucun compte fournisseur externe ni secret supplémentaire dans `.env` n'est nécessaire.

Les limites d'enregistrement et d'échange sont persistées en base, avec des limites globales de 30 enregistrements/heure et 600 échanges/minute ; le consentement est limité à 60 demandes/minute par compte. Le MCP reste borné à 120 appels/minute par processus. Pour une exploitation publique à grande échelle, compléter les limites avec le proxy et définir la politique de conservation des anciennes autorisations.

`npm run test:mcp:oauth` vérifie OAuth, les brouillons automatiques et les confirmations de publication et l'isolation Teams par HTTP dans une **nouvelle base PostgreSQL temporaire**, sur le serveur de test isolé (port 3102), puis supprime cette base. Le compte PostgreSQL doit pouvoir créer des bases et le tunnel doit être ouvert si nécessaire. Si le compte de maintenance a SUPERUSER/BYPASSRLS, le test crée un rôle d'exécution temporaire sans ces privilèges (nécessite CREATEROLE), puis le supprime également. Aucune écriture de test n'est effectuée dans la base normale.

## Déploiement sur le VPS de production (Node.js + systemd + Caddy)

C'est le mode utilisé en production sur `https://axly-prompt.com` :

- code cloné dans `/opt/axly/app`, appartenant à l'utilisateur système `axly` ; `.env` y est en `600` ;
- service systemd `axly` (`next start` sur `127.0.0.1:3100`), relancé automatiquement ;
- Caddy (`/etc/caddy/Caddyfile`) assure HTTPS et le proxy vers `127.0.0.1:3100` ;
- PostgreSQL dans le conteneur `axly-postgres-postgres-1`, sur `127.0.0.1:5433`.

Pour déployer une nouvelle version : pousser `main` sur GitHub depuis le PC, puis sur le VPS :

```bash
sudo bash /opt/axly/app/scripts/deploy.sh          # --force pour reconstruire sans nouveau commit
```

Le script verrouille le déploiement, sauvegarde PostgreSQL dans `/var/backups/axly/` (14 dernières conservées), récupère `origin/main`, puis exécute `npm ci`, `mail:setup`, `db:migrate`, `build`, redémarre `axly` (et `axly-mail-worker` s'il est activé) et vérifie `/login`. Si la compilation ou le contrôle de santé échoue, la version précédente est reconstruite et relancée ; les migrations, elles, ne sont pas annulées (restaurer la sauvegarde indiquée si nécessaire, avec `pg_restore`).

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

Remplacer le domaine et les identifiants. Encoder les caractères spéciaux du mot de passe dans l'URL PostgreSQL. Configurer aussi Resend et le worker comme indiqué dans la section e-mails ci-dessus pour permettre la récupération de compte. Ne pas copier une URL de tunnel propre au PC si le port réel de PostgreSQL sur le VPS est différent.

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

Ajouter `AXLY_COMMUNITY_ONLY=true` dans `.env` ou dans les variables du serveur d'hébergement. Ce mode masque Teams, le sélecteur d'espace, les contributions et les liens « Offrir un café ». Les pages correspondantes redirigent vers l'accueil et leurs API (y compris les webhooks de paiement) sont désactivées. Les fonctions Community, le Badge Studio communautaire réservé aux modérateurs et administrateurs, les badges communautaires et l'administration des utilisateurs restent disponibles. Aucune donnée n'est supprimée.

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

Configurer Resend, la clé de chiffrement, `NEXT_PUBLIC_APP_URL` et le worker selon la section e-mails. L'adresse publique doit être HTTPS en production. La passerelle HTTP historique reste une option de compatibilité. Sans service configuré, l'inscription et le changement de mot de passe restent disponibles, mais la récupération et le renvoi d'e-mail signalent leur indisponibilité. Les liens de sécurité ne sont pas affichés dans les réponses API ni les journaux ; leur copie en attente d’envoi est chiffrée. La migration additive `0008_account_security.sql` ajoute les tables de vérification, de jetons et de limites sans modifier les mots de passe existants.

En développement uniquement, le formulaire de connexion propose `admin@axly.local` et mémorise les identifiants après une première connexion réussie dans le stockage local du navigateur. Les ouvertures suivantes sont préremplies ; « Effacer les identifiants mémorisés » retire cette mémorisation. Le formulaire d’inscription et la version de production ne mémorisent pas les identifiants de cette manière.

Le pilote utilise le module SQLite intégré de Node.js, expérimental dans Node 22 : [documentation Node.js](https://nodejs.org/download/release/latest-v22.x/docs/api/sqlite.html). Les mots de passe s'appuient sur [node:crypto](https://nodejs.org/api/crypto.html).

## Sauvegarde et schéma

### Retours visuels des actions

Les actions explicites affichent une notification discrète après confirmation du serveur : publication/brouillon, modification ou nouvelle version, avis, commentaires/réponses, favoris, collections et gestion des comptes. La copie confirme la réussite du presse-papiers, indépendamment de son compteur statistique. Les erreurs ne produisent pas de message de succès.

Les notifications disparaissent après 4,5 secondes (8 secondes pour une erreur), restent visibles au survol ou au focus clavier et peuvent être fermées. Trois sont affichées au maximum et les répétitions rapprochées sont regroupées. Elles sont annoncées aux lecteurs d'écran sans déplacer le focus. Les sauvegardes automatiques de l'éditeur restent silencieuses ; les modales de première publication, badges et Top 3 sont conservées. `node scripts/check-action-feedback.cjs` vérifie la cohérence des messages avec les résultats serveur, notamment les versions et les paiements.

La gestion des utilisateurs et rôles est disponible dans le menu administrateur, à `/accounts`. Les tables `internal_user_state` (statut et dernière connexion) et `internal_account_events` (journal d'administration) sont créées automatiquement, y compris sur une installation existante ; les comptes et contributions sont conservés.

Les e-mails transactionnels utilisent Resend et une file persistante ; une passerelle HTTP reste disponible pour compatibilité. Sans activation du transport, l’application fonctionne et aucun e-mail n’est envoyé. Voir la section e-mails pour les réglages et la configuration OVH.

Arrêter le serveur avant de copier le dossier `.data/`, y compris les éventuels fichiers WAL/SHM. Ce dossier contient les comptes, sessions et données métier : il est exclu de Git. Ne pas le supprimer pour mettre à jour le code.

Les tables et index sont créés automatiquement sur une base vide. Une modification future des colonnes d'une base SQLite existante nécessitera une migration SQLite dédiée : les migrations PostgreSQL ne doivent pas être exécutées sur ce fichier.

## Retour à PostgreSQL

La migration `0013_content_trash.sql` ajoute `deleted_at` et `deleted_by` uniquement aux **prompts et collections**, dans Community et les workspaces existants. Les futurs workspaces reçoivent les mêmes champs et politiques. `deleted_by` contient l’identifiant stable du compte ayant supprimé l’élément ; les deux champs sont renseignés ou effacés ensemble. Les sessions, jetons, journaux, événements de paiement et autres entités sans parcours de restauration ne sont pas concernés.

Les boutons de suppression déplacent désormais le contenu dans la **Corbeille**, accessible depuis le Labo et les collections. Les lignes et sous-ressources (versions, avis, commentaires, favoris et associations de collections) sont conservées. Les lectures normales, accès directs aux sous-ressources, flux d’activité, compteurs, statistiques, classements, calculs de critères de badges et outils MCP excluent les parents supprimés. Les associations d’une collection restaurée restent masquées si leur prompt est encore dans la corbeille. L’archivage existant reste distinct de la suppression.

Les activités de collection portent désormais un `collection_id` pour hériter de la visibilité du parent. Les événements historiques sont rattachés lorsqu’un seul parent correspond au nom et au propriétaire ; les événements ambigus ou orphelins restent conservés mais ne sont pas affichés comme activités d’une collection active.

La restauration d’un prompt le remet **en brouillon**, dans son espace d’origine, sans publication automatique. Les propriétaires peuvent restaurer leurs contenus ; les modérateurs et administrateurs peuvent traiter les prompts auparavant publics et autorisés, mais n’obtiennent aucun accès général aux prompts ou collections privés d’autrui. Les règles de membership, d’équipes et d’offre Teams restent appliquées. La corbeille est paginée et ne permet pas de purge définitive ni de restauration inter-workspaces. Les mutations sont contrôlées côté serveur et protégées contre les origines tierces. Les politiques RLS Teams conservent les contenus supprimés hors des lectures normales ; l’autorisation temporaire nécessaire à la restauration d’un brouillon modéré est limitée à l’identifiant verrouillé, au compte autorisé et à la transaction.

Contrôles de la corbeille : `npm run test:trash` (SQLite en mémoire, classements pondérés et MCP public/personnel) et `npm run test:trash:postgres` (HTTP et workspaces sous RLS sur une base temporaire). Appliquer les migrations avant de démarrer le nouveau code. Aucune durée de purge automatique n’est imposée.

La migration additive `0012_entity_timestamps.sql` harmonise les horodatages de 32 entités métier et relations, dont 27 modifiables. Elle couvre Community et les schémas `workspace_<identifiant>` déjà créés ; les futurs workspaces installent les mêmes colonnes et déclencheurs lors de leur création. Appliquer `npm run db:migrate` **avant** de lancer cette version de l’application.

Les nouvelles colonnes PostgreSQL utilisent `timestamptz`. Les dates métier (`joined_at`, `added_at`, `earned_at`, `awarded_at`, `revoked_at`, `edited_at`, `imported_at`) restent inchangées. Lorsqu’une date historique est connue, elle sert au remplissage initial ; à défaut, les anciennes lignes conservent `NULL`. Un `updated_at` nouvellement ajouté reprend la dernière date connue parmi les sources disponibles, sans prétendre reconstituer un historique perdu. Les valeurs par défaut datent les nouveaux enregistrements. Les types et valeurs des colonnes historiques existantes ne sont pas réécrits.

Des déclencheurs mettent à jour `updated_at` à chaque modification effective d’une entité mutable, y compris les écritures SQL directes. Les journaux, versions immuables et jetons temporaires ne reçoivent pas systématiquement ces colonnes. Aucun `deleted_at` ni mécanisme de suppression réversible n’est ajouté. SQLite reçoit une adaptation équivalente à l’initialisation, y compris pour les anciennes tables et celles créées à la demande.

Contrôles ciblés : `node scripts/check-entity-timestamps.cjs` (SQLite en mémoire) et `node scripts/check-postgres.cjs --timestamps-only` (base PostgreSQL temporaire, données historiques et rôle sans SUPERUSER/BYPASSRLS). Ils vérifient les dates conservées, les dates inconnues, les nouvelles valeurs par défaut, les mises à jour automatiques, l’idempotence et le maintien des politiques RLS des workspaces.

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
## Google Analytics 4 (facultatif)

Configurer le fichier `.env` centralisé avec `NEXT_PUBLIC_GA_ENABLED=true`, `NEXT_PUBLIC_GA_MEASUREMENT_ID=G-…` et `GA_ENHANCED_MEASUREMENT_DISABLED=true`. La dernière variable confirme une action effectuée dans Google Analytics : Administration → Flux de données → flux Web → **désactiver Mesures améliorées**. Les vues et événements sont envoyés explicitement par Axly ; ne pas installer en plus le conteneur GTM, sous peine de doublons ou de collecte automatique. Voir [la documentation Google](https://developers.google.com/analytics/devguides/collection/ga4/views).

Ces variables sont lues côté serveur au démarrage ; redémarrer l’application après modification. Elles sont aussi modifiables dans l’administration des variables d’environnement. En développement, la collecte reste désactivée sauf si `AXLY_GA_DEVELOPMENT_ENABLED=true` est ajouté volontairement.

Le visiteur choisit Accepter ou Refuser et peut changer d’avis dans les Préférences des cookies du footer. Aucune balise Analytics n’est téléchargée avant son accord. Son choix est mémorisé 180 jours ; les cookies statistiques propres à Axly sont configurés pour 60 jours sans renouvellement automatique et supprimés lors du retrait de l’accord. Un refus conserve toutes les fonctionnalités.

Événements : `page_view` pour les pages publiques autorisées, `copy_prompt` après copie d’un prompt public, `sign_up` après création réussie du compte. Aucun contenu ou titre de prompt, texte de recherche, e-mail, identifiant de compte ou de workspace n’est envoyé. Les URL sont privées de paramètres et de fragments ; les catégories sont regroupées et les pages de prompts sont mesurées uniquement après confirmation publique, sous un chemin générique sans identifiant. Les espaces Teams, l’administration, les paramètres, le Labo, les pépites et les liens de récupération/vérification sont exclus. Le domaine de provenance externe peut être envoyé, sans son chemin ni ses paramètres. La publicité et Google Signals sont désactivés.

`npm run test:analytics` contrôle les règles d’exclusion, le consentement et la configuration. Après déploiement explicite, accepter les statistiques puis consulter une page publique ou copier un prompt pour vérifier le rapport Temps réel de GA4. Les tests navigateur locaux utilisent un identifiant fictif et interceptent les requêtes Google pour ne pas polluer la propriété réelle. La durée de conservation des données côté Google doit être choisie dans les paramètres de la propriété.

## Enregistrement des prompts

L’éditeur enregistre uniquement après un clic sur Brouillon, Publier ou Mettre à jour. Les changements non enregistrés restent protégés par une confirmation de sortie.

`GET /api/prompts/:id` et les listes renvoient `prompt.revision`. Toute requête `PATCH /api/prompts/:id` doit fournir cette valeur dans son JSON (`revision`). Une valeur absente ou invalide renvoie HTTP 428 ; une révision dépassée renvoie HTTP 409, sans modifier le prompt. Il faut relire et comparer le contenu avant de réessayer. Le même contrat s’applique à `/api/w/:workspace/prompts/:id`.

La création du prompt et de sa première version, ainsi que les modifications de contenu et leurs versions, sont transactionnelles. `npm run test:prompt-writes` vérifie les annulations et conflits sur SQLite en mémoire. `npm run test:prompt-writes:postgres -- --port 3124` vérifie les requêtes concurrentes, les erreurs simulées, les permissions des collections et l’isolation Teams dans une base PostgreSQL temporaire ; le tunnel doit être ouvert. Ces tests n’envoient aucun paiement ni e-mail réel.

## Soutenir Axly

Le coin café est disponible à `/support`, avec les liens dans le menu du profil et le footer. La page de remerciement est `/support/thanks`. Les administrateurs globaux disposent de `/contributions` et d’un onglet Contributions dans `/accounts`.

Le paiement est désactivé par défaut : aucun compte prestataire n’a été fourni ni validé. Les cartes de montants et les messages restent consultables sans paiement. La configuration des adaptateurs PayPal/Stripe, les conditions pour un particulier au Maroc, la migration et les tests sont décrits dans [SUPPORT.md](SUPPORT.md). Les abonnements Teams sont indépendants de ce module.


### Tailles des listes et pagination

Les tailles sont configurées uniquement côté serveur dans le fichier `.env` central :
`AXLY_PAGE_SIZE_EXPLORE`, `AXLY_PAGE_SIZE_MY_PROMPTS`, `AXLY_PAGE_SIZE_FAVORITES`,
`AXLY_PAGE_SIZE_COLLECTIONS`, `AXLY_PAGE_SIZE_COLLECTION_PROMPTS`, `AXLY_PAGE_SIZE_ACTIVITY`,
`AXLY_PAGE_SIZE_MEMBERS`, `AXLY_PAGE_SIZE_NOTIFICATIONS`, `AXLY_PAGE_SIZE_COMMENTS`,
`AXLY_PAGE_SIZE_REVIEWS`, `AXLY_PAGE_SIZE_ACCOUNTS`, `AXLY_PAGE_SIZE_BADGE_ASSIGNMENTS`,
`AXLY_PAGE_SIZE_AUDIT_HISTORY`, `AXLY_PAGE_SIZE_TRASH`, `AXLY_PAGE_SIZE_MAIL`,
`AXLY_PAGE_SIZE_CONTRIBUTIONS` et `AXLY_PAGE_SIZE_REPORTS`.

Chaque valeur est un entier de 1 à 100. Une valeur absente ou invalide utilise la valeur
par défaut définie dans `lib/pagination-config.ts`; une valeur supérieure à 100 est plafonnée.
Les variables sont éditables dans l’administration des variables d’environnement (validation 1–100).
Redémarrer le serveur après modification. Aucun secret ni fichier `.env` n’est envoyé au navigateur :
les API communiquent la taille appliquée et les compteurs. Les commentaires sont paginés par
conversation racine, avec leurs réponses, et les totaux d’avis restent calculés sur tous les avis.

## JSON prompt import

Enable **Prompt import** in personal preferences (disabled by default), then open **The Lab > Import prompts (JSON)**. Download the example from the dialog. Supported formats: an array, or `{ "prompts": [...] }`, containing 1 to 20 objects with `title` and `body`, optionally `description` and `tags`. Maximum file size: 256 KB. Limits: title 120 characters, body 20,000, description 2,000, eight tags of 50 characters each.

The preview lists titles and the destination before confirmation. Import creates private drafts in the active Community/workspace context, with one initial version per prompt. Imported ownership, IDs, publication state, permissions, category and model metadata are ignored. Variables are extracted from the body using the usual syntax. No public publication occurs automatically. Review imported content and attribution before publishing; repeated imports create separate drafts.

Preferences are stored per account in `internal_prompt_import_preferences`, apply across workspaces and are also enforced by the import API. Workspace membership, subscription, role and database isolation checks apply normally. A batch is transactional: failure rolls back every prompt and version in the batch. Migration `0025_prompt_import_preferences` is additive; recovery uses the verified deployment backup.

Checks: `npm run test:prompt-import`; PostgreSQL coverage (isolated temporary database only) is included in `npm run test:prompt-writes:postgres`.
