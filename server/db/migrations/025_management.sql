CREATE SCHEMA IF NOT EXISTS jojopay_private;
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS gallery jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS variation varchar(120);
CREATE TABLE IF NOT EXISTS jojopay_private.notifications (
  id serial PRIMARY KEY, user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL, message text NOT NULL, order_id integer,
  created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz
);
CREATE INDEX IF NOT EXISTS notifications_user ON jojopay_private.notifications(user_id,id DESC);
CREATE TABLE IF NOT EXISTS jojopay_private.support (
  id serial PRIMARY KEY, user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject varchar(120) NOT NULL, message varchar(2000) NOT NULL, reply varchar(2000),
  created_at timestamptz NOT NULL DEFAULT now(), replied_at timestamptz
);
REVOKE ALL ON jojopay_private.notifications, jojopay_private.support FROM PUBLIC;
CREATE OR REPLACE FUNCTION jojopay_private.order_notice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO jojopay_private.notifications(user_id,title,message,order_id)
    VALUES (NEW.user_id, CASE WHEN NEW.status='paid' THEN 'Payment confirmed' ELSE 'Order ' || NEW.status END,
      'Order #JP-' || NEW.id || ' · ' || NEW.status, NEW.id);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS jp_order_notice ON orders;
CREATE TRIGGER jp_order_notice AFTER INSERT OR UPDATE OF status ON orders
  FOR EACH ROW EXECUTE FUNCTION jojopay_private.order_notice();
CREATE OR REPLACE FUNCTION jojopay_private.security_notice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN
    INSERT INTO jojopay_private.notifications(user_id,title,message)
      VALUES (NEW.id,'Account security','Your password was changed.');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS jp_security_notice ON users;
CREATE TRIGGER jp_security_notice AFTER UPDATE OF password_hash ON users
  FOR EACH ROW EXECUTE FUNCTION jojopay_private.security_notice();
