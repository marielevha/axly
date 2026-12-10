# Abonnements Axly Teams avec Stripe

Les trois offres sont mensuelles, par workspace : Starter 4,99, Team 9,99,
Business 14,99. La devise reste configurable dans l’administration (USD par
défaut). Community reste gratuit et indépendant de la facturation.

## Configuration en mode test

1. Renseigner les variables Stripe dans le fichier central `.env`
   (ignoré par Git), à partir du modèle `.env.example`, puis ajouter la clé secrète de test.
   Ne jamais transmettre cette clé dans un chat ou l’ajouter au dépôt.
2. Créer trois prix récurrents mensuels distincts dans Stripe, avec une quantité
   fixe de 1 par workspace. Renseigner leurs identifiants `price_…` dans
   l’administration globale, onglet entreprises/offres commerciales.
3. Le tarif communiqué pour Starter est
   `price_1UiuvMPlEsiI40SqBHx5x1qC` (mode test). Il doit être vérifié auprès
   de Stripe avant utilisation : son identifiant seul ne prouve pas son montant
   ou sa devise. Les identifiants Team et Business restent à fournir.
4. Configurer le webhook Stripe vers `/api/billing/webhook`, puis renseigner
   son secret de signature côté serveur. Pour un développement local, utiliser
   Stripe CLI : `stripe listen --forward-to localhost:3100/api/billing/webhook`.
   Le secret de Stripe CLI est différent de celui d’un endpoint hébergé.
5. Activer les événements `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`,
   `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `customer.subscription.paused`,
   `customer.subscription.resumed`, `invoice.paid`,
   `invoice.payment_succeeded`, `invoice.payment_failed`,
   `invoice.payment_action_required`, `invoice.marked_uncollectible` et
   `invoice.voided`.
6. Configurer le Customer Portal Stripe : moyens de paiement, factures,
   résiliation et changements d’offre parmi les trois tarifs autorisés.
   Pour éviter un dépassement de sièges lors d’un downgrade, désactiver les
   changements d’offre dans le portail si les quotas des offres diffèrent.
7. Redémarrer le serveur, vérifier les tarifs avec les boutons de
   l’administration et effectuer un paiement de test depuis un workspace.
   Stripe propose notamment la carte de test `4242 4242 4242 4242`, une date
   future et un CVC quelconque. Ne jamais utiliser une vraie carte en test.

## Confirmation et sécurité

Seul un propriétaire actif peut ouvrir Checkout ou le portail. Le serveur
vérifie le montant, la devise, le mode test/réel, la périodicité et le caractère
forfaitaire du prix. Les tentatives réutilisent leur charge utile et leur clé
d’idempotence ; une session encore ouverte peut être fermée depuis Axly.

Le retour navigateur affiche un statut en attente et interroge le serveur.
Un webhook signé déclenche une lecture de l’abonnement chez Stripe, avec sa
dernière facture. Un statut actif exige une facture payée ; un véritable essai
Stripe peut activer l’état `trialing`. Un abonnement est initialement lié au
workspace uniquement après vérification de sa session Checkout enregistrée.
Les événements sont traités en transaction, dédupliqués et protégés contre les
événements anciens et les abonnements remplacés.

Les erreurs Stripe sont résumées sans exposer les clés ou les réponses privées.
Les données de carte restent chez Stripe. La fonctionnalité de soutien
volontaire utilise sa propre configuration et n’est pas activée par ces réglages.

## Production et migrations

La migration additive `0007_stripe_billing.sql` conserve les données et ajoute
le mode Stripe, la résiliation différée, le suivi des événements et des tentatives.
Le développement SQLite applique aussi ces ajouts de manière idempotente.
Sauvegarder la base avant déploiement. Pour PostgreSQL, exécuter les migrations
avec la procédure habituelle du projet.

Utiliser une base distincte pour la production, des prix et une clé réels,
`STRIPE_BILLING_MODE=live`, une adresse HTTPS et le secret du webhook réel.
Un workspace déjà lié dans un autre mode ne peut pas être facturé en changeant
simplement la variable d’environnement. Ne pas réaffecter le prix d’une offre
possédant des abonnements ou des paiements en cours sans migration explicite.

Validation locale : `node scripts/check-billing.cjs` utilise une base SQLite
en mémoire et une API Stripe simulée, sans paiement ni accès au compte réel.
La validation d’un paiement Stripe réel de test nécessite les identifiants
serveur et un webhook joignable.

Documentation : [Checkout](https://docs.stripe.com/payments/checkout/build-subscriptions),
[webhooks](https://docs.stripe.com/billing/subscriptions/webhooks),
[Customer Portal](https://docs.stripe.com/customer-management).
