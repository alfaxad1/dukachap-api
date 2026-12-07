-- Apply once to the existing PostgreSQL database before deploying this build.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS bank_name text NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS bank_account_name text NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS preferred_payment_method text NOT NULL DEFAULT 'MPESA_TILL';

-- Payment accounts above are merchant-owned payment instructions only. No merchant
-- proceeds are collected by Duka Chapchap in the direct-to-owner model.
