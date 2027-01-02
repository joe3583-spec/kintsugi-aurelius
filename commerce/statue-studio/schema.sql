CREATE TABLE IF NOT EXISTS studio_workspaces(id TEXT PRIMARY KEY,recovery_hash TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS studio_sessions(token_hash TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS studio_limits(key TEXT PRIMARY KEY,n INTEGER NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS studio_artworks(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,name TEXT NOT NULL,created_at INTEGER NOT NULL,consent_version TEXT NOT NULL,consent_at INTEGER NOT NULL,photo_key TEXT,photo_revision INTEGER NOT NULL DEFAULT 1,photo_expires_at INTEGER,photo_deleted_at INTEGER,photo_delete_pending TEXT,state TEXT NOT NULL DEFAULT 'saved',attempts INTEGER NOT NULL DEFAULT 0,result_key TEXT,inspection_pass INTEGER NOT NULL DEFAULT 0,approved_at INTEGER,active_job TEXT,revoked INTEGER NOT NULL DEFAULT 0,checkout_policy_at INTEGER);
CREATE INDEX IF NOT EXISTS studio_artworks_owner ON studio_artworks(workspace_id);
CREATE TABLE IF NOT EXISTS studio_payments(session_id TEXT PRIMARY KEY,artwork_id TEXT NOT NULL,payment_intent TEXT NOT NULL UNIQUE,amount INTEGER NOT NULL,mode TEXT NOT NULL,paid_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS studio_revocations(payment_intent TEXT PRIMARY KEY,reason TEXT NOT NULL,created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS studio_events(id TEXT PRIMARY KEY,created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS studio_jobs(id TEXT PRIMARY KEY,artwork_id TEXT NOT NULL,photo_revision INTEGER NOT NULL,source_key TEXT NOT NULL,correction TEXT,state TEXT NOT NULL,created_at INTEGER NOT NULL,finished_at INTEGER,error TEXT,usage_json TEXT,result_key TEXT);

-- Additive migration; execute before uploading the updated worker.
CREATE TABLE IF NOT EXISTS studio_merchandise_selections (
 artwork_id TEXT PRIMARY KEY REFERENCES studio_artworks(id) ON DELETE CASCADE,
 products_json TEXT NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS studio_merch_preview_claims(
 job_id TEXT PRIMARY KEY REFERENCES studio_jobs(id),
 artwork_id TEXT NOT NULL UNIQUE REFERENCES studio_artworks(id),
 day INTEGER NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
 products_json TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 approved_result_key TEXT,
 approved_sha256 TEXT,
 approved_at INTEGER
);
CREATE INDEX IF NOT EXISTS studio_merch_preview_claims_day ON studio_merch_preview_claims(day);
