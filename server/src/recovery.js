import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import bcrypt from 'bcrypt';

const table = 'jojopay_private.password_resets';
const migration = readFileSync(new URL('../db/migrations/009_password_reset.sql', import.meta.url), 'utf8');
const digest = (email, code) => createHmac('sha256', process.env.OTP_SECRET)
  .update('password-reset:' + email + ':' + code).digest('hex');

async function sendReset(email, code) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.OTP_FROM_EMAIL, to: [email], subject: 'Reset your JojoPay password',
      text: 'Your JojoPay password reset code is ' + code +
        '. It expires in 10 minutes. Never share this code. If you did not request it, ignore this message.',
    }),
  });
  if (!response.ok) throw new Error('Email delivery failed');
}

export function installRecovery(app, { query, getClient, deliver = sendReset }) {
  let ready;
  let remaining = 60;
  setInterval(() => { remaining = 60; }, 60000).unref();

  async function prepare() {
    const result = await query("SELECT to_regclass('jojopay_private.password_resets') AS name");
    if (!result.rows[0].name) await query(migration);
  }

  function post(path, handler) {
    app.post('/api/auth/' + path, async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const body = req.body || {};
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
        return res.status(400).json({ message: 'Enter a valid email address.' });
      }
      if (!process.env.RESEND_API_KEY || !process.env.OTP_FROM_EMAIL || (process.env.OTP_SECRET || '').length < 32) {
        return res.status(503).json({ message: 'Password recovery is not configured yet.' });
      }
      try {
        ready ??= prepare().catch(error => { ready = null; throw error; });
        await ready;
        await handler(email, body, res);
      } catch (error) {
        console.error('Recovery unavailable', error.code || error.name);
        res.status(503).json({ message: 'Password recovery is temporarily unavailable.' });
      }
    });
  }

  post('forgot-password', async (email, body, res) => {
    if (remaining-- <= 0) return res.status(429).json({ message: 'Please try again in one minute.' });
    const code = String(randomInt(1000000)).padStart(6, '0');
    const result = await query(`INSERT INTO ${table} AS r (user_id,digest,expires_at)
      SELECT id, $2, now() + interval '10 minutes' FROM users WHERE email = $1
      ON CONFLICT (user_id) DO UPDATE SET digest = excluded.digest, attempts = 0,
        expires_at = excluded.expires_at, sent_at = now(),
        sends = CASE WHEN r.window_start <= now() - interval '1 hour' THEN 1 ELSE r.sends + 1 END,
        window_start = CASE WHEN r.window_start <= now() - interval '1 hour' THEN now() ELSE r.window_start END
      WHERE r.sent_at <= now() - interval '60 seconds'
        AND (r.sends < 5 OR r.window_start <= now() - interval '1 hour')
      RETURNING user_id`, [email, digest(email, code)]);
    // Keep delivery latency and account existence out of the public response.
    res.status(202).json({ message: 'If this email is registered, check your inbox for a reset code.' });
    if (result.rows.length) {
      try { await deliver(email, code); }
      catch { console.error('JojoPay reset delivery failed. Check Resend logs.'); }
    }
  });

  post('verify-reset-code', async (email, { code }, res) => {
    const invalid = () => res.status(400).json({ message: 'Invalid or expired code. Check your latest email or request another code.' });
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return invalid();
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(`UPDATE ${table} SET attempts = attempts + 1
        WHERE user_id = (SELECT id FROM users WHERE email = $1)
          AND digest NOT LIKE 'verified:%' AND attempts < 5 AND expires_at > now() RETURNING user_id,digest`, [email]);
      const row = rows[0];
      if (!row || !timingSafeEqual(Buffer.from(row.digest), Buffer.from(digest(email, code)))) {
        await client.query('COMMIT');
        return invalid();
      }
      // Replace the code with a short-lived grant in the same locked transaction.
      const resetToken = randomBytes(32).toString('hex');
      await client.query(`UPDATE ${table} SET digest = $1, expires_at = now() + interval '10 minutes'
        WHERE user_id = $2`, ['verified:' + digest(email, resetToken), row.user_id]);
      await client.query('COMMIT');
      res.json({ resetToken });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  post('reset-password', async (email, { resetToken, password }, res) => {
    const expired = () => res.status(400).json({
      message: 'Verification expired. Request another code.', restart: true,
    });
    if (typeof resetToken !== 'string' || !/^[a-f0-9]{64}$/.test(resetToken)) return expired();
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ message: 'Use at least 8 characters and no more than 72 bytes.' });
    }
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(`DELETE FROM ${table}
        WHERE user_id = (SELECT id FROM users WHERE email = $1)
          AND digest = $2 AND expires_at > now() RETURNING user_id`,
      [email, 'verified:' + digest(email, resetToken)]);
      const row = rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return expired();
      }
      const hash = await bcrypt.hash(password, 10);
      await client.query('UPDATE users SET password_hash = $1, session_version = session_version + 1 WHERE id = $2',
        [hash, row.user_id]);
      await client.query('COMMIT');
      res.json({ message: 'Password updated. Please log in again.' });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  setInterval(async () => {
    if (!ready) return;
    try { await query("DELETE FROM " + table + " WHERE sent_at < now() - interval '1 hour'"); }
    catch { console.error('Reset code cleanup failed'); }
  }, 3600000).unref();
}
