-- Backward-compatible Duka Chapchap 2.0 additions. Existing trial_ends_at is retained.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS trial_ends_at text;
-- Duka Chapchap 2.0: additive tenant configuration and trial metadata.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS industry_code text;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS business_type text;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS business_size text;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS configuration jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS trial_started_at timestamptz;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS trial_expires_at timestamptz;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS subscription_status text NOT NULL DEFAULT 'LEGACY';
CREATE INDEX IF NOT EXISTS businesses_industry_code_idx ON businesses(industry_code);
CREATE INDEX IF NOT EXISTS businesses_trial_expires_at_idx ON businesses(trial_expires_at);
