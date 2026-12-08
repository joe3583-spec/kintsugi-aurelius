-- Only the Worker reads the evaluation signing key. Public responses only export n and e.
CREATE TABLE IF NOT EXISTS invite_policy_signing_key (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  private_jwk TEXT NOT NULL
);
