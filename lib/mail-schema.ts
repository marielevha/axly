import { getIdentityPool } from '@/lib/db';
import { ensureInternalAuth } from '@/lib/auth/internal';
export const mailDDL = `
CREATE TABLE IF NOT EXISTS internal_mail_outbox (
 id text PRIMARY KEY,dedupe_key text NOT NULL UNIQUE,recipient text NOT NULL,subject text NOT NULL,kind text NOT NULL,
 organization_id text,user_id text,channel text,reference_type text,reference_id text,payload text,
 status text NOT NULL DEFAULT 'queued',attempts integer NOT NULL DEFAULT 0,next_attempt_at text NOT NULL,
 lease_id text,lease_until text,provider_id text UNIQUE,last_error text,created_at text NOT NULL,expires_at text NOT NULL,
 accepted_at text,delivered_at text,event_at text,event_priority integer NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS internal_mail_outbox_due_idx ON internal_mail_outbox(status,next_attempt_at);
CREATE TABLE IF NOT EXISTS internal_mail_events (id text PRIMARY KEY,provider_id text NOT NULL,event_type text NOT NULL,event_at text NOT NULL,created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS internal_mail_events_provider_idx ON internal_mail_events(provider_id);
CREATE TABLE IF NOT EXISTS internal_mail_preferences (user_id text PRIMARY KEY,community integer NOT NULL DEFAULT 0,teams integer NOT NULL DEFAULT 0,updated_at text NOT NULL,created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS internal_mail_unsubscribe (token_hash text PRIMARY KEY,user_id text NOT NULL,channel text NOT NULL CHECK(channel IN ('community','teams')),expires_at text NOT NULL);
CREATE TABLE IF NOT EXISTS internal_mail_suppressions (recipient_hash text PRIMARY KEY,reason text NOT NULL,created_at text NOT NULL);
CREATE TABLE IF NOT EXISTS internal_mail_worker_state (id text PRIMARY KEY,heartbeat_at text NOT NULL);
`;
let ready: Promise<void> | undefined;
export function ensureMailSchema() {
  ready ??= ensureInternalAuth().then(() => getIdentityPool().query(mailDDL)).then(() => undefined).catch(e => { ready = undefined; throw e; });
  return ready;
}
