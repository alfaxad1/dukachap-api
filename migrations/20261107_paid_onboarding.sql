BEGIN;
CREATE TABLE IF NOT EXISTS signup_intents (
  id text PRIMARY KEY,
  token_hash text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  plan text NOT NULL CHECK (plan IN ('STARTER', 'PRO', 'MULTI_BRANCH')),
  payment_id text REFERENCES subscription_payments(id),
  business_id text REFERENCES businesses(id),
  expires_at timestamp NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
-- This is the application's own PostgreSQL database, not a public Data API.
-- The migration owner (the same SQL_USER used by Express) owns and accesses it.
GRANT SELECT, INSERT, UPDATE, DELETE ON signup_intents TO CURRENT_USER;
CREATE UNIQUE INDEX IF NOT EXISTS signup_intents_payment_idx ON signup_intents(payment_id);
COMMIT;