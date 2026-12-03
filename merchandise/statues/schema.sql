-- Apply only to an isolated staging database until deployment review.
CREATE TABLE IF NOT EXISTS ka_statue_sessions (
 id TEXT PRIMARY KEY, owner_hash TEXT NOT NULL, name TEXT NOT NULL,
 policy_version TEXT NOT NULL, consent_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'created',
 attempts INTEGER NOT NULL DEFAULT 0, reserved_microusd INTEGER NOT NULL DEFAULT 0,
 current_artwork TEXT, approved_artwork TEXT, photo_key TEXT,
 CHECK(attempts BETWEEN 0 AND 3)
);
CREATE TABLE IF NOT EXISTS ka_statue_attempts (
 id TEXT PRIMARY KEY, session_id TEXT NOT NULL, request_key TEXT NOT NULL,
 state TEXT NOT NULL, reserved_microusd INTEGER NOT NULL,
 created_at INTEGER NOT NULL, completed_at INTEGER, usage_json TEXT, request_hash TEXT, parent_artwork TEXT, error_code TEXT,
 UNIQUE(session_id,request_key)
);
CREATE TABLE IF NOT EXISTS ka_statue_artwork (
 id TEXT PRIMARY KEY, session_id TEXT NOT NULL, object_key TEXT NOT NULL,
 sha256 TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
 inspection_json TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ka_statue_daily_budget (
 day TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0,
 reserved_microusd INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ka_statue_fee_receipts (
 owner_hash TEXT NOT NULL, artwork_id TEXT NOT NULL, stripe_session TEXT NOT NULL,
 PRIMARY KEY(owner_hash,artwork_id)
);
CREATE TABLE IF NOT EXISTS ka_statue_previews (
 id TEXT PRIMARY KEY, session_id TEXT NOT NULL, artwork_id TEXT NOT NULL,
 template_id TEXT NOT NULL, production_key TEXT NOT NULL, preview_key TEXT NOT NULL,
 production_sha256 TEXT NOT NULL, supplier_design TEXT,
 customer_approved INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS ka_statue_owner_expiry ON ka_statue_sessions(owner_hash, expires_at);
CREATE INDEX IF NOT EXISTS ka_statue_expiry ON ka_statue_sessions(expires_at);
CREATE TABLE IF NOT EXISTS ka_statue_session_limits (
 identity_hash TEXT PRIMARY KEY, day TEXT NOT NULL, sessions INTEGER NOT NULL DEFAULT 0
);
