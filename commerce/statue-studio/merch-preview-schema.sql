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
