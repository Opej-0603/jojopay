import { randomUUID } from 'node:crypto';

const settled = new Set(['paid', 'processing', 'shipped', 'delivered']);
const kobo = order => Math.round(Number(order.total) * 100);
const result = (order, status) => ({
  orderId: order.id, total: order.total, reference: order.paystack_reference, status,
});

export function installPayments(app, { query, requireAuth, request = fetch }) {
  async function paystack(path, body) {
    const response = await request('https://api.paystack.co/transaction/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(12000),
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await response.json();
    if (!response.ok || json.status !== true || !json.data) throw new Error('Provider unavailable');
    return json.data;
  }

  async function verify(order) {
    if (settled.has(order.status)) return result(order, 'paid');
    if (order.status !== 'pending') return result(order, 'closed');
    const ref = order.paystack_reference;
    const tx = await paystack('verify/' + encodeURIComponent(ref));
    if (tx.reference !== ref || tx.currency !== 'NGN' || tx.amount !== kobo(order)) {
      return result(order, 'review');
    }
    if (['failed', 'abandoned'].includes(tx.status)) return result(order, 'failed');
    if (tx.status === 'reversed') return result(order, 'review');
    if (tx.status !== 'success') return result(order, 'pending');

    const update = await query(`UPDATE orders SET status = 'paid'
      WHERE id = $1 AND status = 'pending' AND paystack_reference = $2 RETURNING id`, [order.id, ref]);
    if (update.rows.length) return result(order, 'paid');
    // Concurrent verification may have already confirmed the same transaction.
    const current = await query('SELECT status FROM orders WHERE id = $1 AND paystack_reference = $2', [order.id, ref]);
    return result(order, settled.has(current.rows[0]?.status) ? 'paid' : 'review');
  }

  app.get('/api/payments/verify/:reference', requireAuth, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const { rows } = await query(`SELECT id, total, status, paystack_reference FROM orders
        WHERE paystack_reference = $1 AND user_id = $2`, [req.params.reference, req.user.id]);
      if (!rows.length) return res.status(404).json({ message: 'Payment reference not found for this account.' });
      res.json(await verify(rows[0]));
    } catch {
      res.status(503).json({ message: 'Payment status unavailable. Check again before paying.' });
    }
  });

  app.post('/api/orders/:id/pay', requireAuth, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const { rows } = await query(`SELECT o.id, o.total, o.status, o.paystack_reference, u.email
        FROM orders o JOIN users u ON u.id = o.user_id
        WHERE o.id = $1 AND o.user_id = $2`, [req.params.id, req.user.id]);
      const order = rows[0];
      if (!order) return res.status(404).json({ message: 'Order not found.' });
      if (order.status !== 'pending') return res.status(409).json({
        ...result(order, settled.has(order.status) ? 'paid' : 'closed'), message: 'Check your order status.',
      });
      if (order.paystack_reference) {
        if (req.body?.previousReference !== order.paystack_reference) {
          return res.status(409).json({ ...result(order, 'pending'), message: 'Check the latest payment reference.' });
        }
        const previous = await verify(order);
        if (previous.status !== 'failed') {
          return res.status(409).json({ ...previous, message: 'Check the existing payment before retrying.' });
        }
      }
      const reference = 'jojopay-' + order.id + '-' + randomUUID();
      const origin = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
      const data = await paystack('initialize', {
        email: order.email, amount: kobo(order), currency: 'NGN', reference,
        callback_url: origin + '/payment/callback',
      });
      if (data.reference !== reference || !data.authorization_url ||
          new URL(data.authorization_url).protocol !== 'https:') throw new Error('Invalid checkout');
      // Only one concurrent request may replace the previously checked reference.
      const saved = await query(`UPDATE orders SET paystack_reference = $1
        WHERE id = $2 AND status = 'pending' AND paystack_reference IS NOT DISTINCT FROM $3
        AND created_at > now() - interval '30 minutes' RETURNING id`,
      [reference, order.id, order.paystack_reference]);
      if (!saved.rows.length) return res.status(409).json({ message: 'Order changed or expired. Check My orders.' });
      res.json({ authorizationUrl: data.authorization_url, reference });
    } catch {
      res.status(503).json({ message: 'Payment could not start. Check your order status before trying again.' });
    }
  });
}
