ALTER TABLE products ADD COLUMN IF NOT EXISTS options jsonb NOT NULL DEFAULT '[]';
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS option_name text;
CREATE TABLE IF NOT EXISTS jojopay_private.ratings (
 uid int REFERENCES users, pid int REFERENCES products ON DELETE CASCADE,
 rating int NOT NULL CHECK(rating BETWEEN 1 AND 5), comment varchar(800) NOT NULL,
 PRIMARY KEY(uid,pid));
CREATE INDEX IF NOT EXISTS ratings_product ON jojopay_private.ratings(pid);
CREATE TABLE IF NOT EXISTS jojopay_private.watches (
 uid int REFERENCES users ON DELETE CASCADE,pid int REFERENCES products ON DELETE CASCADE,
 label text NOT NULL,PRIMARY KEY(pid,label,uid));
CREATE TABLE IF NOT EXISTS jojopay_private.messages (
 id serial PRIMARY KEY,pid int REFERENCES products,buyer int REFERENCES users,vendor int REFERENCES users,
 sender int REFERENCES users,body varchar(1200) NOT NULL,sent timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS msg_buyer ON jojopay_private.messages(buyer,id);
CREATE INDEX IF NOT EXISTS msg_vendor ON jojopay_private.messages(vendor,id);
CREATE OR REPLACE FUNCTION jojopay_private.restock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 WITH ready AS (DELETE FROM jojopay_private.watches w WHERE pid=NEW.id AND
  ((label='' AND NEW.stock>0) OR EXISTS(SELECT FROM jsonb_array_elements(NEW.options) v
    WHERE v->>'label'=w.label AND (v->>'stock')::int>0)) RETURNING uid,label)
 INSERT INTO jojopay_private.notifications(user_id,title,message)
 SELECT uid,'Back in stock',NEW.name||' '||label||' · Product #'||NEW.id FROM ready;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS jp_restock ON products;
CREATE TRIGGER jp_restock AFTER UPDATE OF stock,options ON products FOR EACH ROW
 WHEN (NEW.stock>0) EXECUTE FUNCTION jojopay_private.restock();
REVOKE ALL ON jojopay_private.ratings,jojopay_private.watches,jojopay_private.messages FROM PUBLIC;
