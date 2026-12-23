CREATE SCHEMA IF NOT EXISTS jojopay_private;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_subject text;
CREATE UNIQUE INDEX IF NOT EXISTS jp_google_subject ON users(google_subject) WHERE google_subject IS NOT NULL;
CREATE TABLE IF NOT EXISTS jojopay_private.google_used (
  nonce text PRIMARY KEY, expires_at timestamptz NOT NULL
);
REVOKE ALL ON jojopay_private.google_used FROM PUBLIC;
