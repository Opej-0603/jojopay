-- Preserve existing accounts. The registration route explicitly creates pending buyers.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS jp_access text NOT NULL DEFAULT 'active'
    CHECK (jp_access IN ('active','pending','suspended'));
