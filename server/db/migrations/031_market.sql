CREATE TABLE IF NOT EXISTS jojopay_private.applications (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  store varchar(100) NOT NULL, status text NOT NULL DEFAULT 'Review' CHECK(status IN ('Review','Approved','Declined'))
);
CREATE TABLE IF NOT EXISTS jojopay_private.promotions (
  code varchar(24) PRIMARY KEY, percent integer NOT NULL CHECK(percent BETWEEN 1 AND 99),
  starts timestamptz NOT NULL, ends timestamptz NOT NULL CHECK(ends>starts), flash boolean NOT NULL, stopped boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS jojopay_private.payouts (
  reference text PRIMARY KEY, seller_id integer NOT NULL REFERENCES users(id),
  amount numeric(12,2) NOT NULL CHECK(amount>0), commission numeric(12,2) NOT NULL CHECK(commission>=0),
  paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON jojopay_private.applications, jojopay_private.promotions, jojopay_private.payouts FROM PUBLIC;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_reference varchar(100),
  ADD COLUMN IF NOT EXISTS delivery_note varchar(300), ADD COLUMN IF NOT EXISTS promotion_code varchar(24);
