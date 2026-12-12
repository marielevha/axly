import { getIdentityPool } from '@/lib/db';
import { ensureInternalAuth } from '@/lib/auth/internal';
export const SUPPORT_DDL = `
CREATE TABLE IF NOT EXISTS support_settings (id integer PRIMARY KEY CHECK(id=1),provider text NOT NULL DEFAULT 'paypal',enabled integer NOT NULL DEFAULT 0,suggested_amounts text NOT NULL DEFAULT '[200,500,1000]',allowed_currencies text NOT NULL DEFAULT '["EUR"]',custom_amount_min integer NOT NULL DEFAULT 100 CHECK(custom_amount_min>0),custom_amount_max integer NOT NULL DEFAULT 100000 CHECK(custom_amount_max>=custom_amount_min),public_message_enabled integer NOT NULL DEFAULT 0,success_message text NOT NULL DEFAULT 'Un immense merci pour ton soutien ! Grâce à toi, Axly peut continuer à grandir, à s’améliorer et à partager de nouvelles idées avec la communauté.',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS support_contributions (id text PRIMARY KEY,user_id text REFERENCES internal_users(id) ON DELETE SET NULL,amount integer NOT NULL CHECK(amount>0),currency text NOT NULL,payment_provider text NOT NULL,provider_session_id text UNIQUE,provider_transaction_id text UNIQUE,payment_status text NOT NULL DEFAULT 'pending' CHECK(payment_status IN ('pending','confirmed','failed','canceled','partially_refunded','refunded','disputed')),refunded_amount integer NOT NULL DEFAULT 0 CHECK(refunded_amount>=0 AND refunded_amount<=amount),is_anonymous integer NOT NULL DEFAULT 1 CHECK(is_anonymous IN (0,1)),supporter_name text,supporter_message text NOT NULL DEFAULT '',message_publication_consent integer NOT NULL DEFAULT 0,message_published integer NOT NULL DEFAULT 0,receipt_token_hash text UNIQUE NOT NULL,receipt_url text,created_at text NOT NULL,confirmed_at text,last_event_created bigint NOT NULL DEFAULT 0,updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS support_payment_events (id text PRIMARY KEY,provider text NOT NULL,provider_event_id text NOT NULL,contribution_id text NOT NULL REFERENCES support_contributions(id),event_type text NOT NULL,processed_at text NOT NULL,UNIQUE(provider,provider_event_id));
CREATE TABLE IF NOT EXISTS support_refunds (provider text NOT NULL,provider_refund_id text NOT NULL,contribution_id text NOT NULL REFERENCES support_contributions(id),amount integer NOT NULL CHECK(amount>0),created_at timestamptz DEFAULT now(),PRIMARY KEY(provider,provider_refund_id));
CREATE TABLE IF NOT EXISTS support_rate_limits (key_hash text PRIMARY KEY,attempts integer NOT NULL,reset_at text NOT NULL);
CREATE TABLE IF NOT EXISTS support_admin_events (id text PRIMARY KEY,actor_id text NOT NULL,action text NOT NULL,contribution_id text,created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS support_contributions_date_idx ON support_contributions(created_at,currency,payment_status);
INSERT INTO support_settings (id) VALUES (1) ON CONFLICT(id) DO NOTHING;
`;
let ready: Promise<void> | undefined;
export async function ensureSupport(): Promise<void> {
  await ensureInternalAuth();
  ready ??= getIdentityPool().query(SUPPORT_DDL).then(() => undefined).catch(error => { ready = undefined; throw error; });
  return ready;
}
