import { check } from './buyers.js';
const valid = (n) => /^\d{1,9}(\.\d{1,2})?$/.test(String(n)) && Number(n) > 0;
const quantity = (n) => /^\d{1,7}$/.test(String(n));
const text = (s, n) => typeof s === 'string' && s.trim() && s.length <= n;
export async function balance(sql, id) {
  const [r] = await sql(
    `SELECT
 (SELECT coalesce(sum(i.unit_price*i.quantity-coalesce(i.commission,0)),0)
 FROM order_items i JOIN products p ON p.id=i.product_id JOIN orders o ON o.id=i.order_id
 WHERE p.seller_id=$1 AND o.status='delivered')
 -(SELECT coalesce(sum(amount+commission),0) FROM jojopay_private.payouts WHERE seller_id=$1)
 -(SELECT coalesce(sum(amount),0) FROM jojopay_private.withdrawals WHERE uid=$1 AND state IN ('pending','approved')) available`,
    [id],
  );
  return r.available;
}
export function sellers(route, app, query, active) {
  const seller = (method, path, handler) =>
    route(method, 'studio/' + path, handler, ['admin', 'seller']);
  app.get('/api/stores/:slug', async (req, res) => {
    const [shop] = (
      await query(
        `SELECT s.*,EXISTS(SELECT FROM jojopay_private.verifications WHERE uid=s.uid AND state='verified') verified
 FROM jojopay_private.shops s JOIN users u ON u.id=s.uid WHERE slug=$1 AND u.role IN ('seller','admin') AND u.jp_access='active'`,
        [req.params.slug],
      )
    ).rows;
    if (!shop) return res.status(404).json({ message: 'Store unavailable.' });
    const products = (
      await query(
        'SELECT p.id,p.image_url,p.price,p.stock,p.options,p.name,c.name AS category FROM products p JOIN categories c ON c.id=p.category_id WHERE seller_id=$1 AND ' +
          active +
          ' ORDER BY p.id DESC',
        [shop.uid],
      )
    ).rows;
    res.json({ ...shop, products });
  });
  seller('get', 'dashboard', async (sql, id) => ({
    shop: (
      await sql('SELECT * FROM jojopay_private.shops WHERE uid=$1', [id])
    )[0],
    verification: (
      await sql(
        'SELECT state,reason,business FROM jojopay_private.verifications WHERE uid=$1',
        [id],
      )
    )[0],
    products: await sql(
      'SELECT id,name,options,stock,price,moderation,moderation_note FROM products WHERE seller_id=$1 ORDER BY id DESC',
      [id],
    ),
    categories: await sql('SELECT id,name FROM categories ORDER BY name'),
    available: await balance(sql, id),
    requests: await sql(
      'SELECT * FROM jojopay_private.withdrawals WHERE uid=$1 ORDER BY id DESC',
      [id],
    ),
  }));
  seller('post', 'shop', async (sql, id, { title, slug, bio }) => {
    check(
      text(title, 80) &&
        /^[a-z0-9][a-z0-9-]{2,47}$/.test(slug || '') &&
        typeof bio === 'string' &&
        bio.length <= 500,
      'Enter a title and a unique lowercase URL.',
    );
    await sql(
      'INSERT INTO jojopay_private.shops VALUES($1,$2,$3,$4) ON CONFLICT(uid) DO UPDATE SET title=excluded.title,slug=excluded.slug,bio=excluded.bio',
      [id, slug, title.trim(), bio],
    );
  });
  seller('post', 'options', async (sql, id, { pid, options, previous, previousStock }) => {
    const [p] = await sql(
      'SELECT options FROM products WHERE id=$1 AND seller_id=$2 AND options=$3::jsonb AND stock=$4 FOR UPDATE',
      [pid, id, JSON.stringify(previous),previousStock],
    );
    check(p, 'Product changed or unavailable. Refresh first.', 409);
    check(
      Array.isArray(options) && options.length && options.length <= 40,
      'Add one to forty options.',
    );
    const labels = new Set();
    const rows = options.map((o) => {
      check(
        text(o.label, 70) && valid(o.price) && quantity(o.stock),
        'Each option needs a label, positive price and whole stock count.',
      );
      const label = o.label.trim();
      check(!labels.has(label.toLowerCase()), 'Use distinct labels.');
      labels.add(label.toLowerCase());
      return { label, price: Number(o.price), stock: Number(o.stock) };
    });
    check(
      !(
        await sql(
          "SELECT 1 FROM order_items i JOIN orders o ON i.order_id=o.id WHERE i.product_id=$1 AND status='pending' LIMIT 1",
          [pid],
        )
      ).length,
      'Wait for outstanding payments to settle or expire.',
      409,
    );
    await sql('UPDATE products SET options=$1,price=$2,stock=$3 WHERE id=$4', [
      JSON.stringify(rows),
      Math.min(...rows.map((o) => o.price)),
      rows.reduce((s, o) => s + o.stock, 0),
      pid,
    ]);
  });
  seller('post', 'import', async (sql, id, { rows }) => {
    check(
      Array.isArray(rows) && rows.length && rows.length <= 100,
      'Import 1–100 rows.',
    );
    const categories = await sql('SELECT id FROM categories');
    for (const [i, r] of rows.entries()) {
      check(
        text(r.name, 160) &&
          valid(r.price) &&
          quantity(r.stock) &&
          categories.some((c) => c.id === Number(r.category)) &&
          (!r.brand || text(r.brand, 80)),
        'Invalid spreadsheet row ' + (i + 2) + '. Nothing imported.',
      );
      await sql(
        'INSERT INTO products(seller_id,name,category_id,price,stock,brand) VALUES($1,$2,$3,$4,$5,$6)',
        [id, r.name.trim(), r.category, r.price, r.stock, r.brand || null],
      );
    }
    return { count: rows.length };
  });
  seller(
    'post',
    'verification',
    async (sql, id, { business, identity, registration }) => {
      check(text(business, 100));
      function document(s) {
        check(
          typeof s === 'string' &&
            s.startsWith('data:image/jpeg;base64,') &&
            s.length < 1400000,
          'Use JPEG images under 1 MB each.',
        );
        const b = Buffer.from(s.split(',')[1], 'base64');
        check(
          b.length <= 1000000 && b.subarray(0, 3).toString('hex') === 'ffd8ff',
          'Invalid JPEG.',
        );
        return b;
      }
      const saved = await sql(
        `INSERT INTO jojopay_private.verifications AS v(uid,business,identity,registration) VALUES($1,$2,$3,$4)
 ON CONFLICT(uid) DO UPDATE SET business=excluded.business,identity=excluded.identity,registration=excluded.registration,state='pending',reason=NULL WHERE v.state='declined' RETURNING uid`,
        [id, business, document(identity), document(registration)],
      );
      check(saved.length, 'Verification already submitted.', 409);
    },
  );
  seller('post', 'withdraw', async (sql, id, { amount }) => {
    check(valid(amount), 'Enter a positive amount in naira.');
    await sql('SELECT id FROM users WHERE id=$1 FOR UPDATE', [id]);
    check(
      (
        await sql(
          "SELECT uid FROM jojopay_private.verifications WHERE uid=$1 AND state='verified'",
          [id],
        )
      ).length,
      'Verification required.',
      403,
    );
    check(
      Number(amount) <= Number(await balance(sql, id)),
      'Insufficient delivered earnings.',
      409,
    );
    await sql(
      'INSERT INTO jojopay_private.withdrawals(uid,amount) VALUES($1,$2)',
      [id, amount],
    );
  });
}
