ALTER TABLE download_logs ADD COLUMN IF NOT EXISTS orderid TEXT;
ALTER TABLE download_logs ADD COLUMN IF NOT EXISTS entitlementid TEXT;
ALTER TABLE download_logs ADD COLUMN IF NOT EXISTS filename TEXT;

CREATE TABLE IF NOT EXISTS download_tickets (
  id TEXT PRIMARY KEY,
  productid TEXT NOT NULL,
  entitlementid TEXT NOT NULL,
  orderid TEXT,
  userid TEXT,
  phone TEXT,
  ip TEXT NOT NULL,
  filename TEXT NOT NULL,
  objectkey TEXT NOT NULL,
  expiresat TEXT NOT NULL,
  createdat TEXT NOT NULL,
  usedat TEXT
);

CREATE TABLE IF NOT EXISTS download_usage (
  entitlementid TEXT PRIMARY KEY,
  downloads INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_download_tickets_expiry ON download_tickets(expiresat);
CREATE INDEX IF NOT EXISTS idx_download_logs_entitlement ON download_logs(entitlementid, createdat);
