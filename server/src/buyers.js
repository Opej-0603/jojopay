import { readFileSync } from 'node:fs';
export async function migrate(getClient, files) {
  const c = await getClient();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(416042)');
    await c.query(
      'CREATE TABLE IF NOT EXISTS jojopay_private.upgrades(name text primary key)',
    );
    for (const file of files) {
      const applied = await c.query(
        'INSERT INTO jojopay_private.upgrades VALUES($1) ON CONFLICT DO NOTHING RETURNING name',
        [file],
      );
      if (applied.rowCount)
        await c.query(
          readFileSync(
            new URL('../db/migrations/' + file + '.sql', import.meta.url),
            'utf8',
          ),
        );
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
export function check(condition, message = 'Check your input.', status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}
export function routes(app, requireAuth, getClient) {
  return (method, path, handler, roles) =>
    app[method]('/api/' + path, requireAuth, async (req, res) => {
      const c = await getClient();
      try {
        check(
          !roles || roles.includes(req.user.role),
          'Permission required.',
          403,
        );
        await c.query('BEGIN');
        const sql = async (q, args) => (await c.query(q, args)).rows;
        const result = await handler(sql, req.user.id, req.body || {}, req);
        await c.query('COMMIT');
        res.json(result ?? { ok: true });
      } catch (e) {
        await c.query('ROLLBACK');
        if (!e.status) console.error(path, e.code);
        res
          .status(e.status || 409)
          .json({
            message: e.status
              ? e.message
              : 'Could not save or load this data. Check for duplicates and refresh.',
          });
      } finally {
        c.release();
      }
    });
}
export async function reserve(client, item, quantity, active) {
  const [p] = (
    await client.query(
      'SELECT id,price,stock,options FROM products p WHERE p.id=$1 AND ' +
        active +
        ' FOR UPDATE',
      [item.id],
    )
  ).rows;
  check(p, 'Product unavailable.', 409);
  const variant = p.options.find((v) => v.label === item.option);
  check(
    variant || (!p.options.length && !item.option),
    'Choose a valid product option.',
    409,
  );
  const chosen = variant || p;
  check(
    chosen.stock >= quantity,
    'Insufficient stock for this selection.',
    409,
  );
  check(
    item.price == null || Number(item.price) === Number(chosen.price),
    'Price changed. Remove and re-add this item.',
    409,
  );
  if (variant) variant.stock -= quantity;
  await client.query(
    'UPDATE products SET stock=stock-$1,options=$2 WHERE id=$3',
    [quantity, JSON.stringify(p.options), p.id],
  );
  return { id: p.id, price: chosen.price, label: variant?.label || null };
}
export function buyers(route, active) {
  route('get', 'discover', async (sql, id) =>
    (
      await sql(
        "SELECT DISTINCT product_id FROM order_items JOIN orders ON order_id=orders.id WHERE user_id=$1 AND status IN ('paid','processing','shipped','delivered')",
        [id],
      )
    ).map((r) => r.product_id),
  );
  route('post', 'ratings', async (sql, id, { pid, rating, comment }) => {
    check(
      Number.isInteger(rating) &&
        rating >= 1 &&
        rating <= 5 &&
        typeof comment === 'string' &&
        comment.trim() &&
        comment.length <= 800,
    );
    const rows = await sql(
      `INSERT INTO jojopay_private.ratings SELECT $1,$2,$3,$4 WHERE EXISTS(
 SELECT FROM orders o JOIN order_items i ON o.id=i.order_id JOIN products p ON p.id=i.product_id
 WHERE user_id=$1 AND product_id=$2 AND status='delivered' AND p.seller_id IS DISTINCT FROM $1)
 ON CONFLICT(uid,pid) DO UPDATE SET rating=excluded.rating,comment=excluded.comment RETURNING pid`,
      [id, pid, rating, comment.trim()],
    );
    check(
      rows.length,
      'Only customers with a delivered purchase can review this product.',
      403,
    );
  });
  route('post', 'watches', async (sql, id, { pid, label = '' }) => {
    const [p] = await sql(
      'SELECT options,stock FROM products p WHERE id=$1 AND ' +
        active +
        ' FOR UPDATE',
      [pid],
    );
    check(
      p &&
        (label ? p.options.find((x) => x.label === label)?.stock : p.stock) ===
          0,
      'This selection is no longer sold out.',
      409,
    );
    await sql(
      'INSERT INTO jojopay_private.watches VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [id, pid, label],
    );
  });
  route('get', 'messages', async (sql, id) =>
    sql(
      `SELECT m.*,p.name FROM jojopay_private.messages m JOIN products p ON p.id=m.pid WHERE buyer=$1 OR vendor=$1 ORDER BY m.id`,
      [id],
    ),
  );
  route('post', 'messages', async (sql, id, { pid, buyer, body }) => {
    check(typeof body === 'string' && body.trim() && body.length <= 1200);
    const [p] = await sql(
      'SELECT coalesce(p.seller_id,(SELECT owner_id FROM jojopay_private.store_team)) vendor FROM products p WHERE id=$1 AND ' +
        active,
      [pid],
    );
    check(p?.vendor, 'Listing unavailable.', 404);
    const reply = id === p.vendor;
    if (reply)
      check(
        (
          await sql(
            'SELECT 1 FROM jojopay_private.messages WHERE pid=$1 AND vendor=$2 AND buyer=$3 LIMIT 1',
            [pid, id, buyer],
          )
        ).length,
        'Choose an existing conversation.',
        403,
      );
    await sql(
      'INSERT INTO jojopay_private.messages(pid,buyer,vendor,sender,body) VALUES($1,$2,$3,$4,$5)',
      [pid, reply ? buyer : id, p.vendor, id, body.trim()],
    );
    await sql(
      "INSERT INTO jojopay_private.notifications(user_id,title,message) VALUES($1,'New message','Open Messages for product #'||$2::text)",
      [reply ? buyer : p.vendor, pid],
    );
  });
}
