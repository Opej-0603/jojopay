CREATE TABLE jojopay_private.shops(
 uid int PRIMARY KEY REFERENCES users, slug varchar(48) UNIQUE NOT NULL,
 title varchar(80) NOT NULL,bio varchar(500) NOT NULL);
CREATE TABLE jojopay_private.verifications(
 uid int PRIMARY KEY REFERENCES users, business varchar(100) NOT NULL,
 identity bytea,registration bytea, state text DEFAULT 'pending',reason text);
CREATE TABLE jojopay_private.withdrawals(
 id serial PRIMARY KEY,uid int REFERENCES users, amount numeric(12,2) NOT NULL CHECK(amount>0),
 state text NOT NULL DEFAULT 'pending', note text, reference text UNIQUE, created timestamptz DEFAULT now());
ALTER TABLE order_items ADD COLUMN commission numeric(12,2);
REVOKE ALL ON jojopay_private.shops,jojopay_private.verifications,jojopay_private.withdrawals FROM PUBLIC;
