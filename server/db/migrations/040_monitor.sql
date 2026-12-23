CREATE TABLE IF NOT EXISTS jojopay_private.store_team (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  owner_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  monitor_id integer UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  CHECK (owner_id <> monitor_id)
);
REVOKE ALL ON jojopay_private.store_team FROM PUBLIC;
CREATE INDEX IF NOT EXISTS jp_unread ON jojopay_private.notifications(user_id,id) WHERE read_at IS NULL;

CREATE OR REPLACE FUNCTION jojopay_private.sale_alert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO jojopay_private.notifications(user_id,title,message)
    SELECT u.id,'New paid order','Order #JP-' || NEW.id || ' has been paid.'
    FROM users u JOIN (
      SELECT owner_id AS id FROM jojopay_private.store_team
      UNION SELECT monitor_id FROM jojopay_private.store_team
      UNION SELECT p.seller_id FROM order_items i JOIN products p ON i.product_id=p.id WHERE i.order_id=NEW.id
    ) recipients ON recipients.id=u.id
    WHERE u.jp_access='active' AND u.id<>NEW.user_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS jp_sale_alert ON orders;
CREATE TRIGGER jp_sale_alert AFTER UPDATE OF status ON orders FOR EACH ROW
  WHEN (NEW.status='paid' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION jojopay_private.sale_alert();
