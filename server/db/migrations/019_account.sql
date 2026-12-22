CREATE SCHEMA IF NOT EXISTS jojopay_private;
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS jojopay_private.address_books (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  default_label varchar(40) NOT NULL DEFAULT 'Home',
  extras jsonb NOT NULL DEFAULT '[]'::jsonb,
  revision integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS jojopay_private.order_requests (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES orders(id),
  kind text NOT NULL CHECK (kind IN ('return','cancellation')),
  reason varchar(100) NOT NULL,
  comments varchar(1000) NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'submitted',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id,kind)
);
REVOKE ALL ON jojopay_private.address_books, jojopay_private.order_requests FROM PUBLIC;
