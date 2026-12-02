CREATE TABLE IF NOT EXISTS ka_merch_payment_holds (
  event_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  livemode INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
