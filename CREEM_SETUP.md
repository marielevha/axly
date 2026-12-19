# Creem billing for Axly Teams

Community remains free. Voluntary coffee contributions are separate and are not enabled by this integration.

## Configuration

Use the single root `.env`. Never commit or expose API keys or signing secrets.

```dotenv
BILLING_PROVIDER=creem
CREEM_ENVIRONMENT=test
CREEM_API_KEY=
CREEM_WEBHOOK_SECRET=
CREEM_STARTER_MONTHLY_PRODUCT_ID=prod_5JdqSF4RyYUgul2GkGcFXw
CREEM_TEAM_MONTHLY_PRODUCT_ID=prod_7JifZkohgoy2uWNf7Rw6Lo
```

These products already exist in the connected **test** store: Starter 499 USD cents and Team 999 USD cents, monthly, per workspace, tax-inclusive, without a free trial. They are infrastructure, not disposable test artifacts. Do not recreate or delete them. Live products and approval are a separate step.

`CREEM_ENVIRONMENT` is mandatory and independent of `NODE_ENV`. Production builds can run against the sandbox. `NEXT_PUBLIC_APP_URL` is the application origin, HTTPS outside local tests. Teams must be enabled with `AXLY_COMMUNITY_ONLY=false`.

Get a **test API key** from Creem Developers and put it directly into `.env`. The OAuth MCP connection does not supply application API credentials. Required API capabilities: product reads, checkout create/read, subscription read/upgrade, transaction reads, customer billing links, and webhook read/create/secret reads for automatic setup. Do not use a live key for testing.

## Webhook setup

Endpoint: `https://<your-public-app>/api/billing/creem/webhook`.

The public destination must run this branch and use the same Creem environment and database as checkout. A production webhook must never point at the development database. Do not point sandbox events at an older deployment without this route. The setup script does not deploy or open tunnels.

Once a suitable URL is available, register or reuse the endpoint and save its secret locally:

```sh
npm run billing:creem:setup -- --webhook-url https://YOUR-TEST-HOST/api/billing/creem/webhook
npm run billing:creem:check -- --webhook-url https://YOUR-TEST-HOST/api/billing/creem/webhook
```

Automatic setup is sandbox-only. Existing endpoints are preserved; an endpoint with missing events is reported rather than overwritten. You can configure it manually under Developers → Webhooks instead, then place its signing secret in `CREEM_WEBHOOK_SECRET`.

Subscribe to:

```text
checkout.completed
subscription.active
subscription.paid
subscription.canceled
subscription.scheduled_cancel
subscription.past_due
subscription.unpaid
subscription.expired
subscription.trialing
subscription.paused
subscription.update
refund.created
dispute.created
```

Apply migrations using `npm run db:migrate`, then restart the app and the existing `mail:worker`. The deployment-managed mail worker also retries billing events, even when sending mail is disabled. For local development, `npm run billing:creem:worker` can run just billing retries. Avoid starting an additional worker in production unnecessarily.

## Behavior and safety

- Only active workspace owners may create payments, change plans or open billing links; customer IDs are resolved server-side.
- One open checkout per workspace/environment. A network timeout keeps a reservation, since a correlation `request_id` is not assumed to provide API idempotency. Do not delete an uncertain reservation to retry a payment. Reconcile the existing checkout using Creem delivery/history first.
- An open Creem payment link cannot be canceled locally. Resume it or wait for verified expiry before changing the selected plan. After expiry, the first retry acknowledges it; the next creates a new checkout.
- Returned success URLs only display a pending confirmation. Only signed webhooks activate or change local paid access.
- Webhooks use raw-body HMAC-SHA256, timing-safe comparison, environment binding, durable storage, duplicate-event protection and retry backoff. Processing stores minimal identifiers, not payment credentials or webhook customer profiles. Processed inbox payloads are cleared.
- API snapshots validate the product, subscription, quantity, customer and original checkout binding. A current local version is checked before saving; concurrent processing retries rather than overwriting newer state.
- Active and trialing subscriptions grant access until their verified period end. A scheduled cancellation keeps access until then. Past-due, paused, unpaid, canceled and expired subscriptions do not grant paid access. An expired period is denied even if a cancellation webhook is missed.
- Full refunds or chargebacks on the current payment revoke paid access; partial or historical refunds do not by themselves. Data and the Community account remain intact.
- Plan changes require an explicit confirmation and use Creem's immediate prorated adjustment. Local entitlements wait for the webhook. Repeated/uncertain change requests remain reserved until reconciled.
- Customer portals expose all purchases for a billing customer. Access is blocked when the same customer is linked to a workspace the caller does not own.
- Existing Stripe/Paddle subscriptions are preserved and cannot silently become Creem subscriptions. Keep their secrets and webhook routes for reconciliation. A provider mismatch is explained in workspace billing. Use a new sandbox workspace for Creem testing; migration of existing paying customers requires a separate plan.
- Additive migration `0021_creem_billing` creates billing tables and a unique Creem subscription binding. Runtime initialization uses the same idempotent schema. The existing deployment recovery process can restore its pre-deployment backup; no destructive down migration is registered for billing history.

## Verification

Checkout opens inside an Axly modal using `@creem_io/embed`, preserving the current language and theme. After workspace creation, the billing page resumes the server-reserved checkout automatically. Closing the modal leaves that checkout available to resume. A loading timeout offers a retry of the same URL and a hosted checkout link in a new tab. Customer portal navigation remains hosted.

The embed completion callback is only a UI signal: Axly cancels the SDK redirect and refreshes its webhook-backed subscription state. It never grants access based on a browser message. Only HTTPS checkout URLs on exact Creem origins matching the configured test/live environment are accepted.

```sh
npm run test:creem
npm run test:creem:embed
npm run test:creem:postgres
npm run test:paddle
npm run test:i18n
npx tsc --noEmit
```

The PostgreSQL test uses a random isolated database and requires permission to create temporary databases. It never runs the fixture against `axly` or `axly_dev`.

For a real sandbox end-to-end test: create a fresh workspace, pay using the current test card documented by Creem, verify receipt of a signed event and activation, replay the event, test a declined payment, use the customer portal, test a plan change, then scheduled cancellation and a refund. Verify Community access stays intact. Do not claim end-to-end success from mocked tests alone. No live payment or production deployment is performed by these scripts.

## Retry diagnosis

The existing structured worker logs use `billing.creem_event_retry` and `billing.creem_worker_failed`. Inspect pending event IDs, attempts and `next_attempt_at` in `creem_webhook_inbox`; no secrets need to be logged. After fixing the provider/API/configuration issue the worker retries automatically. In Creem, replay missing events to recover deliveries. Never delete subscriptions, customers, transactions, products or webhook infrastructure as cleanup.

References: [API](https://docs.creem.io/api-reference/introduction), [webhooks](https://docs.creem.io/code/webhooks), [customer portal](https://docs.creem.io/features/customer-portal).
