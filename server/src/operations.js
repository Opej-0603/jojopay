import { check } from './buyers.js';
import { balance } from './sellers.js';
const scopes = ['moderation', 'disputes', 'reports', 'logs'];
const valid = (s) => typeof s === 'string' && s.trim() && s.length <= 1200;
const cases = `SELECT d.*,i.order_id,p.name FROM jojopay_private.disputes d JOIN order_items i ON d.line=i.id JOIN products p ON p.id=i.product_id`;
async function notice(sql, id, title, body) {
  await sql(
    'INSERT INTO jojopay_private.notifications(user_id,title,message) VALUES($1,$2,$3)',
    [id, title, body],
  );
}
async function permissions(sql, id, req) {
  if (req.user.role === 'admin') return ['owner', ...scopes];
  return (
    (
      await sql(
        'SELECT scopes FROM jojopay_private.authority WHERE uid=$1 FOR SHARE',
        [id],
      )
    )[0]?.scopes || []
  );
}
export function auditExisting(query) {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.path.startsWith('/api/admin/'))
      res.once('finish', () => {
        if (req.user?.role === 'admin' && res.statusCode < 300)
          query(
            'INSERT INTO jojopay_private.events(actor,action) VALUES($1,$2)',
            [
              req.user.id,
              req.method +
                ' ' +
                req.path +
                ' ' +
                String(
                  req.body?.action ?? req.body?.status ?? req.body?.id ?? '',
                ).slice(0, 60),
            ],
          ).catch((e) => console.error('Event log', e.code));
      });
    next();
  };
}
export function operations(route) {
  const action = (name, scope, work) =>
    route('post', 'ops/' + name, async (sql, id, b, req) => {
      check(
        (await permissions(sql, id, req)).includes(scope),
        'Permission required.',
        403,
      );
      const result = await work(sql, id, b);
      await sql(
        'INSERT INTO jojopay_private.events(actor,action) VALUES($1,$2)',
        [
          id,
          [name, b.id, b.state, b.rate, b.scopes?.join(',')]
            .filter((v) => v != null)
            .join(' '),
        ],
      );
      return result;
    });
  route('get', 'cases', async (sql, id) =>
    sql(cases + ' WHERE buyer=$1 OR vendor=$1 ORDER BY d.id DESC', [id]),
  );
  route('post', 'cases', async (sql, id, { line, issue }) => {
    check(valid(issue));
    const [r] = await sql(
      `INSERT INTO jojopay_private.disputes(line,buyer,vendor,issue)
 SELECT i.id,o.user_id,coalesce(p.seller_id,t.owner_id),$3 FROM orders o JOIN order_items i ON i.order_id=o.id
 JOIN products p ON p.id=i.product_id CROSS JOIN jojopay_private.store_team t
 WHERE i.id=$1 AND o.user_id=$2 AND o.status IN ('paid','processing','shipped','delivered','returned')
 RETURNING vendor`,
      [line, id, issue],
    );
    check(r, 'Select your paid order item.', 403);
    await notice(sql, r.vendor, 'New dispute', 'Open Disputes to respond.');
  });
  route('post', 'cases/reply', async (sql, id, b) => {
    check(valid(b.reply));
    const [r] = await sql(
      'UPDATE jojopay_private.disputes SET reply=$1 WHERE id=$2 AND vendor=$3 AND decision IS NULL AND reply IS NULL RETURNING buyer',
      [b.reply, b.id, id],
    );
    check(r, 'Case closed or unavailable.', 409);
    await notice(
      sql,
      r.buyer,
      'Dispute response',
      'Open Disputes to read the seller response.',
    );
  });
  route('get', 'ops', async (sql, id, b, req) => {
    const rights = await permissions(sql, id, req);
    const d = { rights };
    if (rights.includes('owner')) {
      d.people = await sql(
        "SELECT u.id,full_name,role,scopes FROM users u LEFT JOIN jojopay_private.authority a ON a.uid=u.id WHERE u.id<>$1 AND jp_access='active' ORDER BY full_name",
        [id],
      );
      d.rate = (await sql('SELECT rate FROM jojopay_private.policy'))[0].rate;
      d.checks = await sql(
        "SELECT uid,business FROM jojopay_private.verifications WHERE state='pending'",
      );
      d.payments = await sql(
        'SELECT w.*,u.full_name FROM jojopay_private.withdrawals w JOIN users u ON u.id=w.uid ORDER BY w.id DESC',
      );
    }
    if (rights.includes('logs'))
      d.events = await sql(
        'SELECT * FROM jojopay_private.events ORDER BY id DESC LIMIT 250',
      );
    if (rights.includes('moderation'))
      d.products = await sql(
        "SELECT id,seller_id,name,description,brand,variation,gallery,image_url,options,moderation,moderation_note,xmin::text AS revision FROM products ORDER BY moderation='pending' DESC,id DESC",
      );
    if (rights.includes('disputes'))
      d.cases = await sql(cases + ' ORDER BY d.id DESC');
    if (rights.includes('reports')) {
      d.sales =
        await sql(`SELECT o.id AS order_id,o.created_at,o.paystack_reference,o.status,p.seller_id,i.product_id,i.quantity,i.unit_price,
 CASE WHEN o.status IN ('paid','processing','shipped','delivered') THEN i.quantity*i.unit_price ELSE 0 END revenue,
 CASE WHEN o.status IN ('paid','processing','shipped','delivered') THEN coalesce(i.commission,0) ELSE 0 END commission
 FROM orders o JOIN order_items i ON o.id=i.order_id JOIN products p ON p.id=i.product_id ORDER BY o.id DESC`);
      d.payouts = await sql(
        'SELECT * FROM jojopay_private.payouts ORDER BY created_at DESC',
      );
    }
    return d;
  });
  action('permissions', 'owner', async (sql, id, b) => {
    check(
      b.id !== id &&
        Array.isArray(b.scopes) &&
        b.scopes.every((s) => scopes.includes(s)),
    );
    await sql(
      'INSERT INTO jojopay_private.authority VALUES($1,$2) ON CONFLICT(uid) DO UPDATE SET scopes=excluded.scopes',
      [b.id, b.scopes],
    );
    await notice(
      sql,
      b.id,
      'Team access',
      'Operations permissions: ' + (b.scopes.join(', ') || 'none'),
    );
  });
  action('commission', 'owner', async (sql, id, b) => {
    check(
      /^\d{1,3}(\.\d{1,2})?$/.test(String(b.rate)) && Number(b.rate) <= 100,
    );
    await sql('UPDATE jojopay_private.policy SET rate=$1', [b.rate]);
  });
  action('moderate', 'moderation', async (sql, id, b) => {
    check(
      ['approved', 'rejected', 'removed'].includes(b.state) && valid(b.note),
    );
    const [p] = await sql(
      'UPDATE products SET moderation=$1,moderation_note=$2 WHERE id=$3 AND xmin::text=$4 AND (seller_id IS DISTINCT FROM $5 OR EXISTS(SELECT FROM jojopay_private.store_team WHERE owner_id=$5)) RETURNING seller_id,name',
      [b.state, b.note, b.id, b.revision, id],
    );
    check(p, 'Listing changed or self-review blocked. Refresh.', 409);
    if (p.seller_id)
      await notice(
        sql,
        p.seller_id,
        'Product ' + b.state,
        p.name + ' · ' + b.note,
      );
  });
  action('resolve', 'disputes', async (sql, id, b) => {
    check(valid(b.decision));
    const [r] = await sql(
      `UPDATE jojopay_private.disputes SET decision=$1 WHERE id=$2 AND decision IS NULL
 AND ($3 NOT IN (buyer,vendor) OR EXISTS(SELECT FROM jojopay_private.store_team WHERE owner_id=$3)) RETURNING buyer,vendor`,
      [b.decision, b.id, id],
    );
    check(r, 'Case closed or conflict of interest.', 409);
    for (const uid of [r.buyer, r.vendor])
      await notice(sql, uid, 'Dispute resolved', b.decision);
  });
  action('documents', 'owner', async (sql, id, b) => {
    const [d] = await sql(
      "SELECT encode(identity,'base64') identity,encode(registration,'base64') registration FROM jojopay_private.verifications WHERE uid=$1 AND state='pending'",
      [b.id],
    );
    check(d, 'Review no longer pending.', 409);
    return d;
  });
  action('verify', 'owner', async (sql, id, b) => {
    check(['verified', 'declined'].includes(b.state) && valid(b.note));
    const [r] = await sql(
      "UPDATE jojopay_private.verifications SET identity=NULL,registration=NULL,state=$1,reason=$2 WHERE uid=$3 AND state='pending' RETURNING uid",
      [b.state, b.note, b.id],
    );
    check(r, 'Review no longer pending.', 409);
    await notice(sql, b.id, 'Verification ' + b.state, b.note);
  });
  action('settle', 'owner', async (sql, id, b) => {
    const [r] = await sql(
      'SELECT * FROM jojopay_private.withdrawals WHERE id=$1 FOR UPDATE',
      [b.id],
    );
    check(
      r &&
        { pending: ['approved', 'declined'], approved: ['paid', 'declined'] }[
          r.state
        ]?.includes(b.state) &&
        valid(b.note),
      'Invalid transition or missing note.',
      409,
    );
    await sql('SELECT id FROM users WHERE id=$1 FOR UPDATE', [r.uid]);
    if (b.state !== 'declined') {
      check(
        (
          await sql(
            "SELECT FROM users WHERE id=$1 AND jp_access='active' AND role IN ('seller','admin')",
            [r.uid],
          )
        ).length && Number(await balance(sql, r.uid)) >= 0,
        'Recheck seller eligibility and balance.',
        409,
      );
    }
    if (b.state === 'paid') {
      check(
        /^[a-zA-Z0-9_-]{4,80}$/.test(b.reference || ''),
        'Supply a unique bank transfer reference.',
      );
      await sql(
        'INSERT INTO jojopay_private.payouts(reference,seller_id,amount,commission,paid_at) VALUES($1,$2,$3,0,now())',
        [b.reference, r.uid, r.amount],
      );
    }
    await sql(
      'UPDATE jojopay_private.withdrawals SET state=$1,note=$2,reference=$3 WHERE id=$4',
      [b.state, b.note, b.state === 'paid' ? b.reference : null, b.id],
    );
    await notice(sql, r.uid, 'Withdrawal ' + b.state, b.note);
  });
}
