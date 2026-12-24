CREATE TABLE IF NOT EXISTS jojopay_private.product_photos (
  id uuid PRIMARY KEY,
  uploader integer NOT NULL REFERENCES users(id),
  content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 614400),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jp_photo_owner ON jojopay_private.product_photos(uploader,created_at);
REVOKE ALL ON jojopay_private.product_photos FROM PUBLIC;
