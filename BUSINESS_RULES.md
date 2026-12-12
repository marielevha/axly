# Règles métier — Axly (The Prompt Playground)

## Navigation et adresse (URL)

- Les pages de connexion et de création de compte conservent le branding Axly : orange `#EB6739`, pêche `#FED7AA` et bleu profond `#012D48`, sans violet.

- Chaque page a sa propre adresse : actualiser (F5), partager le lien ou utiliser Précédent / Suivant ramène à la même page, et non à l'Accueil.
  - Accueil `/` · Explorer `/explore` (catégorie : `/explore/<catégorie>`) · Le Podium `/leaderboard` · Le Labo `/lab` · Mes pépites `/gems` · Le Club `/community` · Mes badges `/badges` · Paramètres `/settings` · Analytique `/analytics` (administrateurs) et Badge Studio `/studio` (modérateurs et administrateurs).
  - Fiche d'un prompt `/prompts/<id>` · Modifier un prompt `/prompts/<id>/edit` · Nouveau prompt `/new`.
  - Les adresses sont en anglais quelle que soit la langue de l'interface. Une adresse inconnue affiche l'Accueil.
  - Connexion `/login` · Création de compte `/register` · Gestion des comptes `/accounts`. Les anciennes adresses françaises redirigent vers leurs équivalents anglais en conservant les paramètres de requête.
  - Les anciens liens (`/?view=…&prompt=…`) restent valides et sont convertis automatiquement.
  - Non conservés après actualisation : les filtres et la recherche de l'explorateur, et le brouillon non enregistré de l'éditeur.

## Rôles et accès

- Axly Community reste gratuit, actif et utilisable sans organisation ni abonnement Teams. Aucun compte ni contenu existant n'est transféré automatiquement dans une entreprise.
- Un compte personnel peut appartenir à plusieurs organisations avec des rôles distincts : Organization Owner, Organization Admin, Team Manager, Contributor, Viewer. Ces rôles sont indépendants des trois rôles globaux Community.
- Le contexte actif reste visible lors de la consultation et de la publication. Les contenus, avis, badges, notifications et classements privés d'un workspace ne doivent jamais alimenter Community ni un autre workspace.
- Les classements conservent le score bayésien existant, calculé exclusivement sur les publications et avis éligibles du périmètre concerné.
- Les contenus professionnels ne sont jamais rendus publics automatiquement. Le partage professionnel vers Community est désactivé par défaut ; une publication publique distincte exige autorisation de l'organisation, droits de publication, confirmation et contrôle de confidentialité.
- Les tarifs et quotas Starter, Team et Business sont configurables et ne sont pas fixés arbitrairement. Une résiliation Teams ne ferme pas le compte personnel et ne supprime pas ses contributions Community.
- Les administrateurs globaux peuvent gérer les métadonnées commerciales des entreprises ; cela ne leur donne aucun accès automatique aux contenus confidentiels des workspaces.

- Trois rôles confirmés, du plus au moins d'accès : Administrateur, Modérateur, Contributeur.
- L'authentification est interne à Axly : inscription et connexion par e-mail et mot de passe ; Keycloak et les identités de prévisualisation ne donnent plus accès.
- Le premier compte créé est Administrateur. Les inscriptions suivantes créent des Contributeurs ; les administrateurs attribuent ensuite les rôles dans Paramètres → Comptes et rôles. Un administrateur ne peut pas modifier son propre rôle.
- La page `/accounts`, accessible depuis le menu et Ctrl+K uniquement aux administrateurs, regroupe les utilisateurs, les rôles et permissions et le journal d'administration. Les trois rôles métier restent fixes ; leur attribution est modifiable.
- Un administrateur peut créer un compte, modifier son nom et son rôle, suspendre ou réactiver son accès, réinitialiser son mot de passe et fermer ses sessions. L'adresse e-mail reste stable pour préserver les contributions liées au compte.
- Une suspension interdit la connexion et révoque les sessions, sans supprimer les prompts, avis ou commentaires. Un changement de rôle ou de mot de passe révoque aussi les sessions du membre.
- Un administrateur ne peut pas suspendre son propre compte ; il doit toujours rester au moins un administrateur actif. Les contrôles et les modifications sont exécutés dans une même transaction.
- Les actions d'administration sont journalisées avec l'auteur, le membre concerné et la date, sans mot de passe ni jeton de session ; les 100 dernières sont consultables dans la page de gestion.
- Les sessions expirent après sept jours et sont révoquées à la déconnexion. Les permissions sont relues côté serveur à chaque requête.
- Sur le formulaire de connexion, décocher « Rester connecté pendant 7 jours » crée un cookie limité à la session du navigateur ; sa validité côté serveur reste plafonnée à sept jours.
- SQLite est la base de remplacement par défaut. Les migrations PostgreSQL sont conservées pour le futur environnement ; changer de moteur ne transfère pas automatiquement les données.

## Confirmation de l'adresse e-mail (Community)

- Sans adresse confirmée, un membre connecté peut explorer, copier et réutiliser des prompts, gérer ses favoris, créer des collections privées et écrire des brouillons.
- Une adresse confirmée est exigée pour : publier un prompt (création publiée, passage d'un brouillon à « publié », publication via MCP), commenter ou modifier un commentaire, réagir à un commentaire, évaluer un prompt, créer une collection partagée ou rendre partagée une collection privée (les collections sont partagées par défaut : sans confirmation, il faut choisir « Privée »), et gagner des badges. Le classement ne compte que les prompts publiés, il n'inclut donc que des membres confirmés.
- Après la création du compte, un écran indique qu'un e-mail de vérification a été envoyé (ou qu'il n'a pas pu l'être) avant la connexion. Connecté sans confirmation, le membre voit un bandeau avec « Renvoyer l'e-mail ».
- Après confirmation du lien, le membre est redirigé vers l'Accueil avec un message de confirmation.
- Exemptions : Modérateurs et Administrateurs ; workspaces Teams (l'accès passe par une invitation envoyée par e-mail).
- Tant que l'envoi d'e-mails n'est pas configuré, la confirmation n'est pas exigée (personne ne pourrait confirmer) ; un avertissement est journalisé.
- Les comptes existant au déploiement de cette règle (migration `0014`) sont considérés comme confirmés.
- La réinitialisation du mot de passe reste accessible sans confirmation.

## Notifications e-mail (Axly Mail)

- **Entrée au podium (Top 3)** : quand un prompt entre pour la première fois dans le Top 3 (détection à chaque nouvel avis, une seule fois par prompt — minimum 3 avis, score bayésien), son auteur reçoit :
  - une notification dans l'app ;
  - un e-mail personnalisé (prénom, titre du prompt, place sur le podium 1/2/3) avec son badge « Vainqueur du Top 3 », en français ou anglais selon la langue du visiteur.
  - L'e-mail ne bloque jamais l'action qui le déclenche (échec d'envoi silencieux).
- **Badge obtenu** : à chaque nouveau badge (automatique ou manuel), son titulaire reçoit une notification dans l'app + un e-mail personnalisé (prénom, badge, message de félicitations défini dans le Badge Studio, prochain objectif). Un seul e-mail par attribution, jamais renvoyé ; un badge répétable envoie un e-mail par période gagnée.
  - Vainqueur du Top 3 : couvert par l'e-mail « Entrée au podium » ci-dessus (pas de second e-mail).
  - Les contributeurs de démonstration (@example.com) ne reçoivent pas d'e-mail et ne sont pas comptés dans les statistiques du Studio.
  - Les critères de chaque badge sont définis dans le Badge Studio (voir plus bas).

## Catégories

- **Proposition de catégorie** : un membre connecté peut proposer une catégorie depuis la page de création d'un prompt (nom obligatoire, 2 à 60 caractères ; description facultative). Elle est créée « en attente » et reste strictement privée : seul son auteur la voit, et il peut déjà y ranger son prompt.
  - Limite : 3 propositions en attente maximum par membre ; un nom déjà existant ou déjà proposé est refusé.
  - Tant qu'elle est en attente, son nom n'apparaît nulle part pour les autres membres : leurs vues du prompt (cartes, fiche, Top, filtres, explorer) affichent « Sans catégorie » ; elle n'est pas proposée au choix, ni utilisable par un autre membre (refus côté serveur). Seul l'auteur de la proposition la voit et la retrouve sur ses prompts.
  - Elle ne devient publique, avec son nom sur les prompts concernés, qu'une fois validée.
- **Validation** : un Modérateur ou un Administrateur valide ou refuse (Paramètres → Catégories, bloc « Propositions à valider », avec pastille de compteur sur l'avatar). Un Modérateur ou un Administrateur peut aussi créer une catégorie, validée d'office ; seul un Administrateur peut la renommer ou la supprimer. Validée → visible par tout le monde. Refusée → la proposition est supprimée et ses prompts passent dans « Sans catégorie ». L'auteur reçoit une notification dans l'app dans les deux cas (avec le motif éventuel du refus).
- Une catégorie créée directement par un Modérateur ou un Administrateur est validée d'office (visible tout de suite par tous).

## Modèles recommandés

Même fonctionnement que les catégories, pour la liste « Modèle recommandé » d'un prompt (éditeur, filtre de l'explorateur).
- **Valeur par défaut** : « Tous modèles » est intégré, toujours disponible, ni modifiable ni supprimable. Les modèles historiques (GPT-5, Claude 4.5, Gemini 3, Llama 4, Mistral Large) sont repris comme modèles validés.
- **Proposition** : tout membre connecté peut proposer un modèle depuis l'éditeur (nom 2 à 60 caractères ; 3 propositions en attente maximum par membre ; un nom déjà existant ou déjà proposé est refusé). Le modèle est « en attente » et strictement privé : seul son auteur le voit et peut déjà l'utiliser sur son prompt. Pour les autres membres, le prompt affiche « Tous modèles » (cartes, fiche, filtre) ; un autre membre ne peut pas l'utiliser (refus côté serveur).
- **Validation** : un Modérateur ou un Administrateur valide ou refuse (Paramètres → Modèles recommandés, bloc « Propositions à valider » ; la pastille de l'avatar cumule catégories et modèles à valider). Validé → visible par tout le monde. Refusé → la proposition est supprimée et ses prompts repassent sur « Tous modèles ». L'auteur est notifié dans l'app dans les deux cas (motif éventuel du refus).
- **Création directe** : un modèle créé par un Modérateur ou un Administrateur est validé d'office.
- **Renommer / supprimer** : Administrateur uniquement. Renommer met à jour les prompts concernés ; supprimer est refusé tant que des prompts utilisent le modèle.

## Commentaires et réponses

- **Répondre** : le champ de réponse s'ouvre directement sous le commentaire concerné (un seul à la fois, annulable avec « Annuler » ou Échap) ; le champ principal en haut ne sert qu'à écrire un nouveau commentaire.
- **Notification de réponse** : l'auteur du commentaire auquel on répond est notifié (« X a répondu à votre commentaire »), sauf s'il s'agit de soi-même. Une personne ne reçoit qu'une seule notification par commentaire, par ordre de priorité : réponse, puis commentaire sur son prompt (auteur du prompt), puis mention.

## Versions des prompts

- Types de variable : Texte (champ court), Texte long (zone multiligne), Nombre (clavier numérique), Date (calendrier, insérée en toutes lettres selon la langue, p. ex. « 16 novembre 2026 ») et Liste de choix (menu déroulant). Type par défaut : Texte, avec une suggestion automatique d'après le nom (`{date_…}` → Date, `{nombre_…}` → Nombre, `{texte_…}`/`{contenu}` → Texte long).
- Liste de choix : l'auteur définit jusqu'à 20 valeurs (80 caractères max., sans doublon). Sans aucune valeur, un champ texte libre est proposé à la place du menu.
- Le bouton « Variable » de l'éditeur insère le premier nom libre : `{ma_variable}`, puis `{ma_variable1}`, `{ma_variable2}`… Le calcul se refait à chaque ajout : si une variable est supprimée du texte, son numéro redevient disponible.
- Chaque modification du contenu crée une nouvelle version. Sur la fiche, tout visiteur peut choisir une version précédente au lieu de la version actuelle : le texte, les variables et la copie utilisent alors cette version (la version actuelle du prompt n'est pas modifiée).
- L'auteur et les modérateurs/admins peuvent restaurer une ancienne version comme version actuelle : cela crée une nouvelle version (« Restauration de la vN »), l'historique n'est jamais effacé.

## Notifications du navigateur

- La cloche se met à jour en temps réel (connexion continue avec le serveur, délai d'environ 1 à 2 secondes), sans actualiser la page. Filet de sécurité : vérification toutes les 60 secondes et dès qu'on revient sur l'onglet.
- Fiche d'un prompt : les nouveaux avis, commentaires, réponses et réactions apparaissent en direct pour toute personne qui a la fiche ouverte (auteur compris), sans actualiser la page (délai d'environ 1 à 2 secondes). La note moyenne et le nombre d'avis se mettent aussi à jour. Filet de sécurité : vérification toutes les 60 secondes et dès qu'on revient sur l'onglet.
- Clic sur une notification : ouvre le prompt concerné et fait défiler automatiquement jusqu'à la bonne zone, qui est brièvement mise en évidence — la zone « Avis » pour une notification d'avis, la zone « Commentaires » pour un commentaire, une réponse ou une mention. Les autres notifications (Top 3, etc.) ouvrent simplement le prompt.
- Notifications système : uniquement si l'utilisateur les active (interrupteur dans le panneau de la cloche) et autorise le navigateur ; affichées seulement quand l'onglet Axly est en arrière-plan ; au-delà de 3 nouveautés d'un coup, une seule notification résumé. Les notifications déjà présentes à l'ouverture de l'app ne sont jamais ré-affichées.

## Badge Studio (modérateurs et administrateurs)

- **Accès** : le Badge Studio est réservé aux Modérateurs et aux Administrateurs (menu « Badge Studio » et Ctrl+K) ; l'Analytique reste réservée aux Administrateurs. Tout membre voit sa collection dans « Mes badges ».
- **Badges d'origine** : les 5 badges historiques sont repris dans le Studio comme badges modifiables, et toutes les attributions déjà gagnées sont conservées (motif « Migration du badge d'origine ») :
  - Premier Prompt : prompts publiés ≥ 1.
  - Contributeur d'élite : prompts publiés ≥ 5.
  - Favori de la communauté : avis reçus ≥ 10.
  - Bâtisseur de savoir : avis donnés + commentaires ≥ 5.
  - Vainqueur du Top 3 : prompts entrés au podium ≥ 1.
- **Cycle de vie** : brouillon → actif → suspendu / archivé. Seuls les badges actifs (et dans leur période de début/fin, si définie) sont attribués. Un badge déjà attribué ne peut plus revenir en brouillon ni être supprimé (seulement suspendu ou archivé). Activer un badge l'attribue immédiatement à tous les membres déjà éligibles.
- **Règles** : combinaisons de conditions ET / OU, 3 niveaux de groupes et 20 conditions maximum. Une règle est interprétée, jamais exécutée comme du code.
- **Indicateurs** (seule l'activité des autres sur vos prompts compte : vos propres copies, favoris et avis sont exclus ; les brouillons ne comptent pas) :
  - prompts publiés ; prompts publiés avec une note moyenne ≥ X et au moins N avis (par défaut 4/5 et 3 avis) ; note moyenne reçue (0 tant que le minimum d'avis n'est pas atteint) ;
  - avis reçus ; avis donnés ; commentaires écrits (≥ 40 caractères, sur les prompts des autres) ; avis donnés + commentaires ;
  - copies reçues ; favoris reçus ; prompts entrés dans le Top 3 ;
  - jours actifs distincts (publication, avis, commentaire, copie…) ; prompts publiés dans une catégorie ; participations à des défis (défis différents) ; meilleur lancement = copies reçues par un même prompt dans les N jours après sa publication (7 par défaut).
  - Une fenêtre « N derniers jours » peut limiter un indicateur à l'activité récente.
- **Progression** : une condition = valeur actuelle ÷ objectif (plafonnée à 100 %). Groupe ET = moyenne de ses conditions ; groupe OU = la meilleure. « Presque débloqués » = progression ≥ 60 % sans avoir le badge.
- **Répétable** : un badge répétable se gagne au plus une fois par semaine ou par mois, sur l'activité de la période en cours ; sinon une seule fois par membre.
- **Temporaire** : un badge temporaire est retiré automatiquement quand ses conditions ne sont plus remplies, et rendu automatiquement si elles le redeviennent.
- **Attribution / retrait manuels** : un Modérateur ou un Administrateur peut attribuer ou retirer un badge avec une justification obligatoire (5 caractères minimum), tracée dans le journal. Un badge retiré manuellement n'est jamais réattribué automatiquement.
- **Modification d'une règle active** : chaque changement crée une nouvelle version (historique consultable et réutilisable). Le modérateur ou l'administrateur choisit « Seulement pour l'avenir » (badges gagnés conservés) ou « Recalculer pour tout le monde » (nouveaux éligibles récompensés ; attributions automatiques qui ne remplissent plus la règle retirées ; attributions manuelles jamais touchées).
- **Évaluation** : à chaque action concernée (publication, avis, commentaire, copie, favori…), à l'ouverture de l'app, et pour tout le monde au plus toutes les 6 heures ; recalcul complet possible depuis le tableau de bord du Studio.
- **Simulation** : « Tester les critères » indique combien de membres l'obtiendraient, des exemples, les membres presque éligibles et le détail pour un membre précis — sans jamais attribuer de badge.
- **Design** : icône de la bibliothèque, emoji ou image PNG/SVG de 500 Ko maximum (les SVG contenant du script sont refusés).

## Défis

- Un Modérateur ou un Administrateur crée un défi (thème, description, dates de début et de fin, catégorie facultative) depuis le Badge Studio ; il peut le modifier, l'archiver, ou le supprimer tant qu'aucun prompt n'y est rattaché.
- Un auteur rattache son prompt à un défi en cours depuis l'éditeur de prompt. Si le défi a une catégorie, le prompt doit appartenir à cette catégorie.
- Participation = prompt publié rattaché au défi ; un même défi ne compte qu'une fois par membre.
## Axly Teams — commercial configuration

Starter costs $4.99, Team $9.99, Business $14.99 per month per workspace, never per member. Currency is configurable (USD is the initial configuration, pending confirmation). Annual prices, seat quotas and trial durations remain unset until configured. Community remains free. A pending commercial configuration permits local development, but does not grant a paid entitlement in production.
## Soutien volontaire à Axly

Les cafés sont des contributions ponctuelles facultatives. Ils n’accordent ni abonnement, ni contenu réservé, ni priorité, ni points, ni avantage dans le podium, les recommandations ou les badges. Community reste gratuit et les rôles Teams restent indépendants. Seul un webhook vérifié et rapproché avec le prestataire peut confirmer une recette. Les devises ne sont pas additionnées entre elles. Un message n’est jamais public sans consentement et modération ; l’anonymat ne doit pas être levé lors de la publication.
