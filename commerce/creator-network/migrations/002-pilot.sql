CREATE TABLE IF NOT EXISTS application_details(
  application_id TEXT PRIMARY KEY REFERENCES applications(id),
  experience TEXT NOT NULL CHECK(experience IN ('Aspiring','Emerging','Established','Professional')),
  goals TEXT NOT NULL CHECK(length(trim(goals)) BETWEEN 1 AND 2000),
  no_portfolio INTEGER NOT NULL CHECK(no_portfolio IN (0,1))
);
CREATE TABLE IF NOT EXISTS creator_profiles(
  creator_id TEXT PRIMARY KEY REFERENCES creators(id),
  slug TEXT UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS creator_reviews(
  id TEXT PRIMARY KEY, creator_id TEXT NOT NULL REFERENCES creators(id),
  kind TEXT NOT NULL CHECK(kind IN ('profile','work')),
  title TEXT NOT NULL, body TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('draft','submitted','approved','declined')),
  created_at INTEGER NOT NULL, reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS creator_review_queue ON creator_reviews(status,created_at);
CREATE TABLE IF NOT EXISTS application_feedback(application_id TEXT PRIMARY KEY REFERENCES applications(id),note TEXT NOT NULL);
