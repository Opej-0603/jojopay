import { readFileSync } from 'node:fs';
import bcrypt from 'bcrypt';

const sql = readFileSync(new URL('../db/migrations/019_account.sql', import.meta.url), 'utf8');
const books = 'jojopay_private.address_books';
const requests = 'jojopay_private.order_requests';
const clean = value => typeof value === 'string' ? value.trim() : '';

export function installAccount(app, { query, getClient, requireAuth, requireRole }) {
  let ready;
  async function prepare() {
    const { rows } = await query("SELECT to_regclass('jojopay_private.order_requests') AS name");
    if (!rows[0].name) await query(sql);
  }

  async function route(req, res, next) {
    res.set('Cache-Control', 'no-store');
    try {
      ready ??= prepare().catch(error => { ready = null; throw error; });
      await ready;
      next();
    } catch (error) {
      console.error('Account setup failed', error.code);
      res.status(503).json({ message: 'Account service unavailable. Please try again later.' });
    }
  }
  const handle = fn => async (req, res) => {
    try { await fn(req, res); }
    catch (error) {
      console.error('Account operation failed', error.code);
      res.status(500).json({ message: 'Could not complete this action. Please try again.' });
    }
  };

  app.get('/api/account/addresses', requireAuth, route, handle(async (req, res) => {
    const { rows: [row] } = await query(`SELECT u.address,b.default_label,b.extras,b.revision
      FROM users u LEFT JOIN ${books} b ON b.user_id=u.id WHERE u.id=$1`, [req.user.id]);
    const entries = row.extras || [];
    if (row.address) entries.unshift({ label: row.default_label || 'Home', address: row.address });
    res.json({ entries, revision: row.revision || 0, original: row.address });
  }));

  // The first address remains the default read by the existing profile and checkout APIs.
  app.put('/api/account/addresses', requireAuth, route, handle(async (req, res) => {
    const { entries, revision, original } = req.body || {};
    if (!Array.isArray(entries) || entries.length > 30 || !Number.isInteger(revision) ||
        entries.some(e => !clean(e?.address) || clean(e.address).length > 500 ||
          !clean(e.label) || clean(e.label).length > 40)) {
      return res.status(400).json({ message: 'Provide a label and address for each entry (maximum 30).' });
    }
    const list = entries.map(e => ({ label: clean(e.label), address: clean(e.address) }));
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const { rows: [user] } = await client.query('SELECT address FROM users WHERE id=$1 FOR UPDATE', [req.user.id]);
      const { rows: [book] } = await client.query(`SELECT revision FROM ${books} WHERE user_id=$1`, [req.user.id]);
      if (user.address !== original || (book?.revision || 0) !== revision) {
        await client.query('ROLLBACK');
        return res.status(409).json({ message: 'Your addresses changed. Refresh before editing again.' });
      }
      await client.query(`INSERT INTO ${books} (user_id,default_label,extras,revision) VALUES ($1,$2,$3,$4)
        ON CONFLICT (user_id) DO UPDATE SET default_label=excluded.default_label,extras=excluded.extras,revision=excluded.revision`,
      [req.user.id, list[0]?.label || 'Home', JSON.stringify(list.slice(1)), revision + 1]);
      const address = list[0]?.address || null;
      await client.query('UPDATE users SET address=$1 WHERE id=$2', [address, req.user.id]);
      await client.query('COMMIT');
      res.json({ entries: list, revision: revision + 1, original: address });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }));

  app.get('/api/account/requests', requireAuth, route, handle(async (req, res) => {
    const { rows } = await query(`SELECT r.* FROM ${requests} r JOIN orders o ON o.id=r.order_id
      WHERE o.user_id=$1 ORDER BY r.created_at DESC`, [req.user.id]);
    res.json(rows);
  }));

  app.get('/api/admin/order-requests', requireAuth, requireRole('admin'), route, handle(async (req, res) => {
    const { rows } = await query(`SELECT r.*, o.status AS order_status FROM ${requests} r
      JOIN orders o ON o.id=r.order_id ORDER BY r.created_at DESC`);
    res.json(rows);
  }));

  app.post('/api/orders/:id/requests', requireAuth, route, handle(async (req, res) => {
    const { kind, reason, comments } = req.body || {};
    if (!/^\d{1,9}$/.test(req.params.id) || !['return','cancellation'].includes(kind) ||
        !clean(reason) || clean(reason).length > 100 || clean(comments).length > 1000) {
      return res.status(400).json({ message: 'Check your request type, reason and comments.' });
    }
    const { rows } = await query(`INSERT INTO ${requests} (order_id,kind,reason,comments)
      SELECT id,$3,$4,$5 FROM orders WHERE id=$1 AND user_id=$2 AND
        (($3='return' AND status='delivered') OR
         ($3='cancellation' AND status IN ('pending','paid','processing')))
      ON CONFLICT (order_id,kind) DO NOTHING RETURNING *`,
    [req.params.id, req.user.id, kind, clean(reason), clean(comments)]);
    if (!rows.length) return res.status(409).json({ message: 'Request already submitted or order no longer eligible. Refresh your orders.' });
    res.status(201).json(rows[0]);
  }));

  const attempts = new Map();
  setInterval(() => attempts.clear(), 600000).unref();
  app.post('/api/auth/change-password', requireAuth, route, handle(async (req, res) => {
    const { currentPassword, password } = req.body || {};
    if (typeof currentPassword !== 'string' || !currentPassword ||
        typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ message: 'Enter your current password and a new password of 8 characters or more (maximum 72 bytes).' });
    }
    const id = req.user.id;
    const count = attempts.get(id) || 0;
    if (count >= 5) return res.status(429).json({ message: 'Too many attempts. Please wait ten minutes.' });
    attempts.set(id, count + 1);
    const { rows: [user] } = await query('SELECT password_hash FROM users WHERE id=$1', [id]);
    if (!user || !await bcrypt.compare(currentPassword, user.password_hash)) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }
    if (await bcrypt.compare(password, user.password_hash)) {
      return res.status(400).json({ message: 'Choose a different new password.' });
    }
    const hash = await bcrypt.hash(password, 10);
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const { rows: [reset] } = await client.query("SELECT to_regclass('jojopay_private.password_resets') AS name");
      if (reset.name) await client.query('DELETE FROM jojopay_private.password_resets WHERE user_id=$1', [id]);
      const changed = await client.query(`UPDATE users SET password_hash=$1, session_version=session_version+1
        WHERE id=$2 AND password_hash=$3 RETURNING id`, [hash, id, user.password_hash]);
      if (!changed.rows.length) {
        await client.query('ROLLBACK');
        return res.status(409).json({ message: 'Account changed. Please sign in again.' });
      }
      await client.query('COMMIT');
      attempts.delete(id);
      res.json({ message: 'Your password has been updated.' });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }));
}
