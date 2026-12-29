-- Platform contract tables (owner-accounts.md): the site's own session rows
-- written by lib/shipsite-auth.mjs when the bridge pair is bound, and the
-- site's own fallback sessions when it is not. 0002 dropped the pre-contract
-- sessions table; nothing recreates it, so this migration does.
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_sub TEXT,
  user_email TEXT,
  name TEXT,
  picture TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_sessions_expires ON shipsite_sessions(expires_at);
CREATE INDEX IF NOT EXISTS shipsite_sessions_sub ON shipsite_sessions(user_sub);

-- Maps a Google-verified subject to the previous local user_sub so existing
-- orders and entitlements survive the client migration (owner-accounts.md).
CREATE TABLE IF NOT EXISTS shipsite_auth_identities (
  user_sub TEXT PRIMARY KEY,
  name TEXT,
  picture TEXT,
  email TEXT,
  created_at TEXT NOT NULL
);

-- One row per saved checkout, bound to the buyer session before the redirect.
CREATE TABLE IF NOT EXISTS shipsite_orders (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'stripe',
  mode TEXT NOT NULL,
  tier TEXT,
  period TEXT,
  amount_usd REAL,
  currency TEXT,
  stripe_session_id TEXT UNIQUE,
  stripe_subscription_id TEXT,
  payment_intent_id TEXT,
  user_sub TEXT,
  user_email TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  metadata TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_orders_session ON shipsite_orders(stripe_session_id);

-- Entitlement lookup the session /me answer reads: one active row per
-- subscription or lifetime order (client_ref).
CREATE TABLE IF NOT EXISTS shipsite_plans (
  client_ref TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  order_id TEXT,
  tier TEXT,
  current_period_end TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  user_sub TEXT,
  user_email TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_plans_sub ON shipsite_plans(user_sub);

-- Dedupe ledger shared by /api/pay/webhook and /api/pay/relay fulfillment.
CREATE TABLE IF NOT EXISTS shipsite_fulfilled_events (
  stripe_event_id TEXT PRIMARY KEY,
  order_id TEXT,
  kind TEXT,
  processed_at TEXT NOT NULL
);
