-- New tables only. Applies only to the Creator Network database.
CREATE TABLE IF NOT EXISTS ka_ms (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, submitted TEXT NOT NULL, summary TEXT NOT NULL,
 fingerprint TEXT NOT NULL, version_no INTEGER NOT NULL, work TEXT NOT NULL,stored INTEGER NOT NULL,
 UNIQUE(owner,work,version_no)
);
CREATE INDEX IF NOT EXISTS ka_ms_creator ON ka_ms(owner,submitted);
CREATE TABLE IF NOT EXISTS ka_ms_events(
 owner TEXT NOT NULL, revision INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
 entry TEXT NOT NULL, event_time TEXT NOT NULL, PRIMARY KEY(owner, revision)
);
CREATE TABLE IF NOT EXISTS ka_ms_parts(
 entry TEXT NOT NULL REFERENCES ka_ms(id), kind TEXT NOT NULL CHECK(kind IN ('pdf','record')),
 part INTEGER NOT NULL, bytes TEXT NOT NULL, PRIMARY KEY(entry,kind,part)
);
