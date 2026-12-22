CREATE SCHEMA IF NOT EXISTS jojopay_private;
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS jojopay_private.password_resets (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  digest text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz NOT NULL DEFAULT now(),
  window_start timestamptz NOT NULL DEFAULT now(),
  sends integer NOT NULL DEFAULT 1
);
REVOKE ALL ON jojopay_private.password_resets FROM PUBLIC;
