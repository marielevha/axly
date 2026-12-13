# Axly Community + Teams

## Invariants

Community remains free and is the default context. Existing accounts, prompt identifiers, visibility, reviews, collections and awards stay in their current database. Organization membership is optional and independent of Community roles. Global administrators have no implicit access to workspace content.

## Existing architecture

Next.js App Router / React 19, Drizzle PostgreSQL schema, SQLite compatibility driver, internal identities and opaque revocable sessions. More than fifty route handlers and the AND/OR badge engine use a shared database facade. Existing ranking uses a Bayesian prior of five reviews and requires three reviews. Global seeding and catalog promises must become scope-specific.

## Control plane and content plane

The identity database stores identities, organizations, memberships, invitations, teams, plans, subscription state and commercial audit. Organization content uses a separate storage namespace, reached only after checking a current membership. SQLite uses a dedicated database file with a server-generated UUID; PostgreSQL uses a dedicated schema with forced row policies and explicit organization IDs. There is no public schema fallback for workspace content.

Existing application functionality is reused through a server-side request scope and an explicit workspace API dispatcher. It must never accept a tenant identifier or role supplied by a browser without membership validation. Auth and billing always use the identity database, never the active content database. Workspace changes reset client caches and navigation state.

## Visibility and authorization

Community public eligibility means published AND explicitly public (the historical `visibility='team'` in Community); personal/private and drafts are never public merely because no organization exists. Workspace content is never queried by Community. Organization roles: Owner, Admin, Team Manager, Contributor, Viewer. Team roles never grant global Community administration. Public export is disabled by default and must create an attributed separate copy after explicit authorization and confirmation.

## Database safety

SQLite has no native RLS. Its local isolation uses separate files and server authorization; it must not be presented as equivalent to PostgreSQL RLS. PostgreSQL runtime credentials must be non-superuser, without BYPASSRLS. SQL policies and hostile direct-resource tests are required before production. PostgreSQL cannot be certified by SQLite tests alone.

## Billing

Starter and Team are the only purchasable plans. Team includes CSV exports, shared collections, multiple teams, private Badge Studio and workspace analytics. Business is retired: existing database references and billing webhook reconciliation are preserved, but new workspace creation, checkout and plan editing reject it. No external subscription is repriced or canceled automatically. Prices and quotas must not be invented. A workspace may be provisioned while commercial configuration is pending; this is not an active paid subscription. A browser success redirect never activates billing. Stripe subscription changes are confirmed server-side, with signed, replay-safe webhooks. Without provider credentials and configured price identifiers, checkout stays unavailable. Canceling Teams does not remove the personal identity or Community content.

Configured monthly amounts are 499 / 999 cents per workspace. USD is a configurable initial currency; annual prices, seat quotas and trial duration are unset. Persistent checkout intents reuse the provider idempotency key across retries. A completed checkout must match the stored session before linking a subscription. Existing subscriptions are managed through the provider portal, including cancellation; a separate replacement checkout is blocked. Over-quota downgrades preserve members/content and pause content writes until resolved.

## Delivery and deployment limits

The workspace switcher, creation wizard, invitations, revocation, five organization roles, team audiences, private library, shared collections, scoped podium, private Badge Studio, scoped analytics, organization administration and commercial metadata administration reuse the existing Axly UI. Public import requires author permission and preserves provenance. Export to Community requires an enabled organization policy, an owner/admin who owns the source, confirmation and a documented confidentiality review. Secret pattern detection supplements human review; it cannot certify absence of confidential information.

Migration `0005_axly_teams.sql` adds control tables and plan defaults without changing existing Community rows. Workspace content namespaces are provisioned on first access. Back up the identity database AND every workspace namespace together. SQLite workspace files are adjacent to the configured database in `<database-name>-workspaces/`. PostgreSQL schemas are named `workspace_<UUID-without-dashes>`. Schema provisioning requires CREATE privileges, but the runtime role must not bypass RLS. A hardened production setup should separate deployment privileges from normal requests.

SQLite API isolation and browser layout are tested locally. PostgreSQL provisioning/policies and live Stripe checkout are not validated in this environment. Run adversarial API and direct SQL tests against a dedicated PostgreSQL environment before deployment. Stripe test mode must verify checkout, portal changes, webhook retries, cancellation, renewal, taxes and annual pricing before enabling real charges. Provider keys and price IDs are not supplied by this repository.

Consultations and copies retain their existing distinct measurements. A confirmed business use is not inferred from either metric; there is currently no confirmed-use tracking workflow. Marketplace, SSO, Slack/Teams integrations and a public API remain future work. No claim of production readiness is made for these external integrations.

## Validation

Keep existing SQLite integration and persistence tests. Add tests for two organizations, a user in both, a viewer, a global administrator without membership, direct IDs, membership revocation, scope-specific scoring and badges, invitation expiry, quotas, cancellation and preserved Community data. Back up the live SQLite database before migration. Never populate workspaces with Community demonstration content.

### PostgreSQL Teams runtime connection

When the control/migration DATABASE_URL uses a privileged account, configure WORKSPACE_DATABASE_URL with a dedicated NOSUPERUSER NOBYPASSRLS role on the same PostgreSQL database. It needs CONNECT/CREATE on that database, USAGE on public, SELECT on organizations, organization_memberships, team_memberships and internal_user_state, REFERENCES on organizations, and EXECUTE on the timestamp helper functions. It creates and owns new workspace schemas. Existing control tables retain their owners and grants. Provisioning rejects another database or a role bypassing RLS; all tenant tables still use FORCE ROW LEVEL SECURITY. Deployment health checks validate both the runtime role and database identity. Test this arrangement with npm run test:workspace-runtime.

After creation, the workspace owner goes directly to checkout for the selected plan. Checkout failures return to the existing workspace billing page with a resume action. Interrupted payments retain the selected plan and transaction. Paid access is granted only by verified payment events.
