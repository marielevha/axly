# Soutenir Axly

Community reste gratuit. Ce registre ne modifie aucun rôle, permission, classement, badge, recommandation ou abonnement Teams. Les contributions sont ponctuelles, sans contrepartie et sans reçu fiscal de don déductible.

## Situation du bénéficiaire et choix du prestataire

Situation communiquée : particulier au Maroc, aucun compte de paiement. Les contributions sont désactivées par défaut. Une configuration de clés ne constitue pas une approbation du prestataire.

Pour démarrer, étudier Ko-fi relié à PayPal : Ko-fi accepte le soutien aux créateurs et utilise directement PayPal/Stripe. Il faut faire confirmer par PayPal/Ko-fi l’éligibilité du compte marocain, l’usage précis de soutien au développement d’Axly et les modalités de réception/retrait. La disponibilité d’un compte personnel ne garantit pas celle de Checkout/API. PayPal indique que certains comptes professionnels peuvent être ouverts même sans société constituée, sous réserve de ses conditions locales et de sa vérification. Ne jamais déclarer une autre résidence pour contourner une restriction.

L’adaptateur natif PayPal permet un parcours intégré à Axly lorsqu’un compte marchand/API a été validé. Ko-fi n’est pas cet adaptateur : aucun lien Ko-fi ni webhook Ko-fi n’est activé automatiquement. Un choix Ko-fi nécessite sa propre intégration et une stratégie vérifiée pour les remboursements et justificatifs.

Stripe est un adaptateur de remplacement préparé pour un futur bénéficiaire éligible. L’ouverture directe d’un compte Stripe au Maroc n’est pas disponible ; l’adaptateur bloque explicitement `SUPPORT_MERCHANT_COUNTRY=MA`. Stripe distingue les pourboires liés à un service fourni et les dons à finalité caritative : ne pas présenter Axly comme une association caritative. Paddle exclut les dons sans vente réelle de logiciel/service. L’autorisation explicite des contributions volontaires n’a pas été établie pour Creem : ne pas l’activer sur une simple hypothèse.

Sources officielles consultées le 17 novembre 2026 :

- [Ko-fi : comptes nécessaires et disponibilité](https://help.ko-fi.com/hc/en-us/articles/115003980153-I-don-t-have-a-PayPal-account)
- [PayPal : conditions applicables au Maroc](https://www.paypal.com/ma/legalhub/paypal/useragreement-full?locale.x=en_MA)
- [Stripe : disponibilité par pays](https://stripe.com/global)
- [Stripe : conditions pour les pourboires et dons](https://support.stripe.com/questions/requirements-for-accepting-tips-or-donations)
- [Paddle : activités exclues](https://www.paddle.com/help/start/account-verification/what-am-i-not-allowed-to-sell-on-paddle)
- [Creem : conditions marchands](https://www.creem.io/terms)

## Activation après validation du compte

Configurer les valeurs dans l’environnement serveur, jamais dans Git ni dans les champs de la page publique. Aucun fichier contenant des secrets n’est créé par cette fonctionnalité.

Commun : `NEXT_PUBLIC_APP_URL` (HTTPS en production), `SUPPORT_MERCHANT_COUNTRY` (code ISO à deux lettres, `MA` pour le bénéficiaire actuel).

PayPal : `SUPPORT_PAYPAL_CLIENT_ID`, `SUPPORT_PAYPAL_CLIENT_SECRET`, `SUPPORT_PAYPAL_WEBHOOK_ID`, `SUPPORT_PAYPAL_MODE=sandbox` ou `live`. `SUPPORT_PAYPAL_ELIGIBILITY_CONFIRMED=true` doit être renseigné uniquement après confirmation réelle de l’usage, du statut et du pays par le prestataire. Le mode sandbox doit précéder tout encaissement réel. Le paiement reste fermé tant que l’administrateur n’active pas aussi le soutien dans `/contributions` ou l’onglet Contributions de `/accounts`.

Webhook PayPal : `/api/support/webhooks/paypal`. Événements : `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.PENDING`, `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.CAPTURE.REVERSED`. La signature est vérifiée via l’API officielle PayPal avec l’identifiant du webhook, puis le paiement/remboursement est relu auprès du prestataire. L’approbation du payeur est suivie d’une capture serveur de la commande enregistrée ; cette réponse ne confirme pas le registre, qui attend le webhook.

Stripe, pour un bénéficiaire ultérieur éligible uniquement : `SUPPORT_STRIPE_SECRET_KEY`, `SUPPORT_STRIPE_WEBHOOK_SECRET`, `SUPPORT_STRIPE_ELIGIBILITY_CONFIRMED=true`, pays vérifié. Webhook `/api/support/webhooks/stripe`. Événements : `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `charge.refunded`, `refund.created`, `refund.updated`, `refund.failed`, `charge.dispute.created`, `charge.dispute.closed`. Vérification HMAC sur le corps brut, tolérance de cinq minutes et relecture du paiement actuel auprès de Stripe. Ces clés sont séparées de la facturation Teams.

Ne pas activer le paiement avant un test réel en sandbox de l’approbation, capture, webhook, échec, retour annulé, webhook répété, remboursement partiel/complet et justificatif. Les adaptateurs sont testés localement avec un prestataire simulé ; aucune transaction réelle ni validation de compte n’a été effectuée dans cet environnement.

## Données et confidentialité

La migration additive `0006_support_contributions.sql` crée les tables `support_*`. SQLite crée ces mêmes tables au premier accès. Les tables sont exclues de `db:push` et restent dans la base des identités, indépendamment du workspace actif. Les montants sont des entiers en centimes ; les devises sont affichées séparément, sans conversion implicite. PayPal accepte les devises configurées de l’adaptateur ; MAD est exclu de cette première intégration PayPal.

Les tentatives ont un jeton de consultation aléatoire de 256 bits. Seul son hachage est conservé en base. La page de remerciement utilise ce jeton et applique `no-referrer` ; les statuts ne sont pas consultables par un identifiant de contribution devinable. Traiter le lien de consultation comme privé. Configurer la journalisation d’accès pour masquer le paramètre `ref` des URL de remerciement avant production.

Les identifiants d’événements sont uniques par prestataire, les transactions et sessions sont uniques, et chaque remboursement PayPal est identifié séparément pour éviter de compter deux fois le même remboursement sous deux notifications. Les tentatives réutilisent la session enregistrée et des clés d’idempotence stables ; une tentative PayPal incertaine au-delà de la fenêtre de sécurité nécessite vérification, sans nouvelle création automatique.

Un nom est enregistré uniquement si l’utilisateur choisit de ne pas contribuer anonymement ; le nom de compte n’est pas publié par défaut. Le message est facultatif, limité à 500 caractères, privé jusqu’à consentement explicite, validation du paiement et modération. Un remboursement complet ou un litige masque le message public. L’administration expose uniquement les informations nécessaires au suivi, sans données de carte, e-mail de facturation ni corps bruts des webhooks. Définir les durées de conservation financières et la politique de suppression des messages avant mise en production.

Les reçus dépendent du prestataire : lien de reçu Stripe lorsque disponible, justificatif/notification côté PayPal pour PayPal. Axly affiche la référence, le statut et le montant, sans présenter la contribution comme fiscalement déductible. Les frais du prestataire ne sont pas déduits des indicateurs ; le net affiché est le brut moins les remboursements. Les litiges doivent être rapprochés avec le compte du prestataire.

## Vérifications locales

`node scripts/check-support.cjs` utilise une base SQLite en mémoire et un prestataire simulé : validation des montants, anonymat, idempotence, registre confirmé, événements retardés, remboursement partiel/complet, duplication de remboursement, consentement, modération, accès administrateur et totaux par devise.

`node scripts/check-support-providers.cjs` vérifie les requêtes de commande/capture PayPal, la vérification distante de signature et la relecture des remboursements avec une API simulée, sans appel réseau réel.

Pour les API, démarrer une instance isolée avec `SQLITE_PATH=.tools/integration.sqlite`, puis exécuter `scripts/check-local.cjs` et `scripts/check-support-http.cjs` avec cette même variable et `TEST_URL` correspondant. Ces scripts refusent la base habituelle. Ils vérifient notamment les pages publiques, les refus d’accès, les signatures invalides, CSRF, le paiement désactivé et le podium Community inchangé. Les données réelles ne sont pas effacées.

## État des dépendances avant production

Next.js et sa configuration ESLint ont été mis à jour de 16.4.3 à 16.4.6 pour corriger les alertes de cache signalées par l’audit npm. La compilation et les contrôles visuels ont été relancés avec cette version. L’audit de production ne signale plus Next.js.

L’audit signale encore des alertes de sévérité élevée sur les dépendances préexistantes Drizzle ORM, Tailwind et plusieurs dépendances transitives. Les correctifs proposés comprennent des migrations majeures : elles ne sont pas appliquées via `npm audit fix --force`, afin de préserver le fonctionnement existant. Leur traitement et leur validation restent nécessaires avant toute activation de paiements réels. Le module reste désactivé et n’est pas présenté comme une certification de sécurité globale de l’application.
