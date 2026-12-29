-- Duka Chapchap Increment 3: business-scoped payment destination registry.
-- Destination details are AES-256-GCM encrypted by the API before insertion.
CREATE TABLE IF NOT EXISTS payment_connections (
  id text PRIMARY KEY,
  business_id text NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('POCHI', 'BANK')),
  provider text NOT NULL,
  display_name text NOT NULL,
  destination_enc text NOT NULL,
  status text NOT NULL DEFAULT 'MANUAL_RECONCILIATION',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_connections_business_idx ON payment_connections(business_id);
