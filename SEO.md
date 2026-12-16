# SEO public d’Axly

Les pages Community utilisent des URLs distinctes `/en` et `/fr`. Les chemins existants (`/`, `/explore`, `/prompts/<id>`, `/product`, `/pricing`, `/terms`, `/privacy`, `/refunds`, `/leaderboard`, `/community`) redirigent en 308 vers la version anglaise par défaut. La navigation et le sélecteur de langue conservent ensuite la langue de l’URL. Les écrans privés et Teams gardent leurs adresses existantes.

Les répertoires de routes `app/en` et `app/fr` sont distincts : un changement de langue entraîne aussi la mise à jour des métadonnées Next.js. Le proxy dérive l’en-tête de langue de l’URL et ignore toute valeur fournie par le client. Les préférences locales ne remplacent pas la langue d’une URL explicite.

## Contenus et confidentialité

L’accueil, Explorer, les catégories approuvées et les fiches de prompts publics reçoivent leurs données initiales côté serveur. Les composants interactifs existants actualisent ensuite ces données. Les titres des cartes, leurs liens de consultation et les catégories utilisent de vrais liens HTML, avec navigation normale et ouverture dans un nouvel onglet possibles.

Ces lectures sont anonymes, exécutées dans le contexte Community, sans utiliser les droits du visiteur. Un prompt doit être publié, visible publiquement et appartenir au périmètre Community. Les requêtes excluent les contenus supprimés ; les schémas Teams ne sont jamais parcourus. Les noms masqués suivent la règle de présentation existante et les adresses e-mail d’auteurs ne sont pas sérialisées dans les props serveur. Aucun compteur de consultation, seed ou événement de badge n’est exécuté par ces lectures SEO.

Les fiches personnelles non publiques restent accessibles à leur propriétaire connecté via les contrôles existants. Elles utilisent des métadonnées génériques `noindex` et ne transmettent pas leur contenu au rendu public. Un visiteur non autorisé reçoit une 404 identique à celle d’un prompt inexistant. Les pages privées héritent de `noindex`; les contrôles serveur d’accès restent indépendants des règles pour robots. Les fichiers uploadés gardent leur contrôle de connexion.

Un échec temporaire des API n’efface pas un contenu public déjà rendu par le serveur. Une réponse signalant la perte d’accès (notamment 403/404 sur un prompt) retire en revanche son contenu. Les anciennes fonctionnalités de compte, commentaires, copies et notifications continuent d’utiliser leurs API et permissions habituelles.

## Métadonnées et découverte

Chaque page ciblée possède un titre, une description, une URL canonique et des variantes `hreflang` EN/FR avec `x-default` anglais. Les fiches publiques utilisent leur titre et leur description réels. Les contenus rédigés par les contributeurs ne sont pas traduits automatiquement. Les variantes concernent l’interface et ses métadonnées.

`NEXT_PUBLIC_APP_URL` fournit l’origine canonique ; en production sa valeur doit être `https://axly-prompt.com`. Les paramètres de requête ne créent pas de nouvelles pages à indexer. Les chemins de catégories constituent les adresses de découverte dédiées.

`/robots.txt` est public et annonce `/sitemap.xml`. Le sitemap est un index XML public, pointant vers `/sitemaps/pages.xml`, `/sitemaps/prompts-N.xml` et `/sitemaps/categories-N.xml`. Chaque fichier de contenus contient au plus 20 000 éléments dans deux langues. Les dates `lastmod` correspondent aux dates réelles disponibles, sans inventer une date de modification.

Les sitemaps lisent uniquement les tables Community publiques via la connexion d’identité. Ils sont servis sans cache persistant pour refléter les changements de visibilité. Une indisponibilité de la base retourne HTTP 503 avec `Retry-After`, jamais un sitemap vide de remplacement. Les politiques juridiques incomplètes ne sont pas incluses dans le sitemap des pages.

Les adresses inconnues renvoient HTTP 404 avec `noindex`, sans redirection vers la connexion. Les sous-chemins inconnus d’un workspace sont également rejetés. Une authentification demeure nécessaire pour les adresses privées reconnues.

## Vérification

```sh
npm run test:seo
npm run test:public-pages
npm run test:i18n
npx tsc --noEmit
npm run build
```

`test:seo` couvre les routes canoniques, les en-têtes de langue, les 404, les fichiers protégés, l’isolation Community/Teams, la rédaction des sitemaps et leurs erreurs temporaires. Les tests des pages publiques couvrent aussi l’accès anonyme dans les deux modes produit.

Après déploiement, vérifier les réponses HTML de `/en`, `/fr/explore` et d’un prompt public, puis soumettre `https://axly-prompt.com/sitemap.xml` à Google Search Console. La vérification du domaine et les mesures Search Console nécessitent le compte de l’éditeur. Ces changements facilitent l’exploration ; ils ne garantissent ni une indexation ni une position particulière.
