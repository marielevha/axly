# Paddle Teams

Axly Community remains free. Paddle only grants access to the organization bound to a server-created checkout. Existing Stripe records and retired Business subscriptions are preserved.

## Configuration

Use the root `.env`, never client-side API keys:

```dotenv
BILLING_PROVIDER=paddle
PADDLE_ENVIRONMENT=sandbox
PADDLE_API_KEY=...
PADDLE_CLIENT_TOKEN=test_...
PADDLE_WEBHOOK_SECRET=...
PADDLE_STARTER_MONTHLY_PRICE_ID=pri_...
PADDLE_TEAM_MONTHLY_PRICE_ID=pri_...
NEXT_PUBLIC_APP_URL=https://axly-prompt.com
AXLY_COMMUNITY_ONLY=false
```

Keep `NEXT_PUBLIC_APP_URL=http://localhost:3100` for local checkout tests. On the VPS use the public HTTPS origin. Sandbox and production require separate keys, prices, notification secrets and databases; the environment is never inferred. API-key permissions: `price.read`, `customer.read`, `customer.write`, `transaction.read`, `transaction.write`, `subscription.read`, `customer_portal_session.write`, `notification_setting.read`, `notification_setting.write`, `checkout_settings.read`, `checkout_settings.write`.

Only monthly Starter and Team purchases are configured. Prices are validated against the database catalog on the server. Browser prices use Paddle `formattedTotals` with automatic country detection. Trial periods already configured in Paddle are preserved; they are not recreated locally.

## Deployment and sandbox verification

1. Deploy this branch using the normal backup/migration deployment procedure; migration `0020_paddle_billing` adds the durable checkout and webhook records. Restart the app and the existing mail worker after changing `.env`.
2. Check configuration: `npm run billing:paddle:check -- --url https://axly-prompt.com`.
3. Once both public routes are available, run `npm run billing:paddle:check -- --url https://axly-prompt.com --apply`. This updates the existing destination matching the configured signing secret, preserving its subscribed events, and sets the default checkout URL. It refuses to change settings before the routes are deployed. It does not change payment methods, tax settings or balance currency. If permissions are missing, update the destination under Paddle Events > Notifications and the default link under Checkout settings manually.
4. Sign in and choose Starter or Team while creating a workspace. Creation opens checkout for the selected plan directly; interrupted payments can be resumed from Billing without choosing the plan again. Complete checkout with an official Paddle sandbox test card; never enter a real card.
5. Confirm the redirect to workspace Billing, the signed delivery in Paddle, and the local subscription status `active` or `trialing`. The return URL itself never activates access. The current sandbox prices include a 14-day trial, so a successful test normally produces `trialing` rather than an immediate paid charge.
6. Open the portal from Billing, schedule cancellation and verify that access remains until the subscription actually becomes canceled. Test failed payment and duplicate delivery separately. Community access remains unchanged.

The POST `/api/billing/paddle/webhook` verifies the raw request with the official SDK. Invalid signatures return 400. Acknowledgment happens only after durable persistence of minimal event identifiers. `after()` processes deliveries promptly; the existing `mail:worker` retries Paddle deliveries even when mail sending is disabled, and respects deployment maintenance. A dedicated `npm run billing:paddle:worker` is also available. Keep at least one worker running for recovery after an outage; do not run it against a deployment snapshot being restored.

Processed event IDs are unique, writes are transactional, stale events cannot overwrite newer subscription state, and server-side canonical transaction/subscription checks bind the payment to its workspace and customer. `active`/`trialing` grant existing Teams rights; `past_due`, `paused` and `canceled` follow the existing read-only policy. Plan changes come from the customer portal and verified webhooks. Pending checkouts can be reopened or explicitly canceled without deleting transaction records.

If a transaction creation request times out, its reservation deliberately stays locked rather than retrying a potentially accepted financial operation. A verified transaction event can reconcile its ID automatically. If no event arrives, reconcile the reservation with Paddle before any new checkout. Definite API rejections release the reservation for retry without deleting its history. Never remove destinations, prices, customers, subscriptions, transactions or financial records as test cleanup.

Customers are linked using an Axly user ID in Paddle metadata, never taken over by email alone. Portal sessions expose the entire Paddle customer account: if that account includes a workspace the current user no longer owns, portal access is refused until billing accounts are separated by support.

## Local checks

```sh
npm run db:migrate
npm run test:paddle
npm run test:workspace-plans
npm run test:i18n
npm run build
```

`test:paddle` uses a disposable in-memory database and mocked Paddle API calls, plus real SDK signature verification. It does not charge cards or delete Paddle data. These checks do not replace a real signed webhook delivery after public deployment.

## Public website review pages

`/pricing`, `/terms`, `/privacy` and `/refunds` are public, linked from the footer and available without an account. Pricing reads the existing catalog, with authoritative Paddle prices as a database-outage fallback. Monthly selections are passed to workspace onboarding.

Publisher information is configured with `LEGAL_OPERATOR_NAME`, `LEGAL_OPERATOR_ADDRESS`, `LEGAL_REGISTRATION_ID`, `LEGAL_CONTACT_EMAIL` and `LEGAL_HOSTING_PROVIDER`. Supply the actual legal identity, address and a monitored public contact before submitting the website for approval. Publisher data belongs in each environment’s ignored `.env`, not in source code. Incomplete legal pages show a notice and are marked noindex. `LEGAL_REFUND_GUARANTEE_DAYS=14` implements the chosen commercial first-payment guarantee without limiting statutory rights or Paddle's policies.

References used for the draft: [Paddle domain review](https://www.paddle.com/help/start/account-verification/what-is-domain-verification), [Paddle refund policy](https://www.paddle.com/legal/refund-policy), [Paddle buyer terms](https://www.paddle.com/legal/buyer-terms), and [CNDP data rights](https://www.cndp.ma/vos-droits-en-matiere-de-protection-des-donnees-a-caractere-personnel/). These pages do not assert that account verification or regulatory filings have been completed.

Legal policy revisions (2026-12-15) explain the prompt-management product, MCP/OAuth access and revocation, subscription expiry and Team CSV export, and the first-payment guarantee. `LEGAL_HOSTING_COUNTRY` identifies the confirmed primary server country; it is not a claim that every provider processes data there. `LEGAL_RETENTION_DETAILS` accepts verified additional retention details without configuring any actual cleanup. `LEGAL_CNDP_REFERENCE` stays empty unless a real reference is supplied. Registration and regulatory references must not be invented. The current built-in retention description distinguishes 90-day email metadata cleanup from backup rotation by release count; no trash or account erasure deadline is promised. Defining remaining retention periods and completing CNDP formalities are operational/legal tasks, not accomplished by publishing these texts. Provider references remain conditional on an actual provider-processed purchase and do not assert live account approval.

## Public product presentation

`/product` explains the paid prompt-management and collaboration software in FR/EN without requiring an account or database access. It links to the existing authoritative pricing page and legal policies. The Community home page includes a product introduction in its initial HTML, after the podium, including its loading skeleton, and the footer and pricing page link to `/product`. No product page content claims Paddle approval or sells model access or generation credits. `public/product/` contains captures of the actual local interface populated with fictional demonstration data; both language variants are explicitly labeled as demonstrations. Do not replace these assets with private customer data. The page uses the existing Axly navigation, theme and free Community entry points. Publishing the presentation does not activate payments or guarantee provider approval.

Product screenshots have light (`name-lang.jpg`) and dark (`name-lang-dark.jpg`) variants for each language. CSS follows the existing `html.dark` theme, including initial page load and live theme changes; it does not infer theme from the operating system. Both sets are captures of the same interface and demonstration data.
