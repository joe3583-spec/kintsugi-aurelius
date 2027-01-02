-- Separate funding allocation; never reuse retired supplier balance.
CREATE TABLE IF NOT EXISTS ka_merch_dreamship_funding (id INTEGER PRIMARY KEY CHECK(id=1), budget_cents INTEGER NOT NULL CHECK(budget_cents>=0));
INSERT OR IGNORE INTO ka_merch_dreamship_funding(id,budget_cents) VALUES(1,0);
CREATE TABLE IF NOT EXISTS ka_merch_dreamship_tracking (order_id TEXT PRIMARY KEY REFERENCES ka_merch_v1_orders(order_id), supplier_status TEXT NOT NULL, tracking_json TEXT NOT NULL, updated_at INTEGER NOT NULL DEFAULT(unixepoch()));
CREATE TABLE IF NOT EXISTS ka_merch_dreamship_notification_outbox (order_id TEXT NOT NULL REFERENCES ka_merch_v1_orders(order_id), tracking_number TEXT NOT NULL, carrier TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', PRIMARY KEY(order_id,tracking_number));
