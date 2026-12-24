CREATE TABLE jojopay_private.authority(uid int PRIMARY KEY REFERENCES users, scopes text[] NOT NULL);
CREATE TABLE jojopay_private.events(id serial PRIMARY KEY,actor int NOT NULL,action text NOT NULL,created timestamptz DEFAULT now());
CREATE TABLE jojopay_private.disputes(
 id serial PRIMARY KEY, line int UNIQUE REFERENCES order_items, buyer int REFERENCES users,
 vendor int REFERENCES users, issue varchar(1200),reply varchar(1200),decision varchar(1200),created timestamptz DEFAULT now());
CREATE TABLE jojopay_private.policy(singleton boolean PRIMARY KEY CHECK(singleton),rate numeric(5,2) NOT NULL CHECK(rate BETWEEN 0 AND 100));
INSERT INTO jojopay_private.policy VALUES(true,0);
REVOKE ALL ON jojopay_private.authority,jojopay_private.events,jojopay_private.disputes,jojopay_private.policy FROM PUBLIC;
CREATE FUNCTION jojopay_private.fee() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT CASE WHEN EXISTS(SELECT FROM products p JOIN jojopay_private.store_team t ON true
 WHERE p.id=NEW.product_id AND p.seller_id<>t.owner_id) THEN round(NEW.quantity*NEW.unit_price*rate/100,2) ELSE 0 END
 INTO NEW.commission FROM jojopay_private.policy;
 RETURN NEW;
END $$;
CREATE TRIGGER jp_fee BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION jojopay_private.fee();
ALTER TABLE products ADD COLUMN moderation text NOT NULL DEFAULT 'approved', ADD COLUMN moderation_note text;
ALTER TABLE products ALTER COLUMN moderation SET DEFAULT 'pending';
CREATE FUNCTION jojopay_private.recheck() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.name,NEW.description,NEW.brand,NEW.category_id,NEW.gallery,NEW.image_url,NEW.variation,
     jsonb_path_query_array(NEW.options,'$[*].label')) IS DISTINCT FROM
    (OLD.name,OLD.description,OLD.brand,OLD.category_id,OLD.gallery,OLD.image_url,OLD.variation,
     jsonb_path_query_array(OLD.options,'$[*].label')) THEN
 NEW.moderation:='pending'; NEW.moderation_note:=NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER jp_recheck BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION jojopay_private.recheck();
DROP TRIGGER jp_restock ON products;
CREATE TRIGGER jp_restock AFTER UPDATE ON products FOR EACH ROW
 WHEN (NEW.stock>0 AND NEW.moderation='approved') EXECUTE FUNCTION jojopay_private.restock();
