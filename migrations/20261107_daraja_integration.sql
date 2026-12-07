-- Daraja (M-Pesa) STK + C2B integration, platform billing and admin. Back up first, apply once.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false;

ALTER TABLE mpesa_transactions ADD COLUMN IF NOT EXISTS bill_ref_number text;
ALTER TABLE mpesa_transactions ADD COLUMN IF NOT EXISTS claimed_by text;
ALTER TABLE mpesa_transactions ADD COLUMN IF NOT EXISTS claimed_at timestamp;
CREATE INDEX IF NOT EXISTS mpesa_checkout_idx ON mpesa_transactions (checkout_request_id);

CREATE TABLE IF NOT EXISTS mpesa_configs (
  id text PRIMARY KEY,
  business_id text NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  shop_number text NOT NULL,
  environment text NOT NULL DEFAULT 'sandbox',
  shortcode_type text NOT NULL DEFAULT 'till',
  shortcode text NOT NULL,
  till_number text,
  consumer_key_enc text,
  consumer_secret_enc text,
  passkey_enc text,
  is_active boolean NOT NULL DEFAULT true,
  c2b_registered_at timestamp,
  c2b_register_response jsonb,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mpesa_configs_business_idx ON mpesa_configs (business_id);
CREATE UNIQUE INDEX IF NOT EXISTS mpesa_configs_shop_number_idx ON mpesa_configs (shop_number);

CREATE TABLE IF NOT EXISTS subscription_payments (
  id text PRIMARY KEY,
  business_id text REFERENCES businesses(id) ON DELETE SET NULL,
  plan text,
  months integer,
  amount numeric(12,2) NOT NULL,
  method text NOT NULL,
  phone text,
  payer_name text,
  checkout_request_id text,
  merchant_request_id text,
  receipt_no text,
  bill_ref_number text,
  status text NOT NULL DEFAULT 'PENDING',
  result_desc text,
  applied_at timestamp,
  applied_by text,
  raw_callback jsonb,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sub_pay_business_idx ON subscription_payments (business_id);
CREATE INDEX IF NOT EXISTS sub_pay_checkout_idx ON subscription_payments (checkout_request_id);
CREATE UNIQUE INDEX IF NOT EXISTS sub_pay_receipt_idx ON subscription_payments (receipt_no);
