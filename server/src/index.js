import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import 'dotenv/config';
import express from 'express';
import { query, getClient } from './db.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import cors from 'cors';
import { startCleanup } from './jobs/cancelUnpaid.js';

import { installRecovery } from './recovery.js';

const app = express();
const PORT = process.env.PORT || 5000;
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json());

installRecovery(app, { query, getClient });

app.get('/', (req, res) => {
  res.send('JojoPay API is running');
});

app.get('/api/health', async (req, res) => {
    try {
      const { rows } = await query('SELECT now() AS time');
      res.json({ status: 'ok', databaseTime: rows[0].time });
    } catch (err) {
      res.status(500).json({ status: 'error', message: err.message });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;
  
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }
  
    try {
      const { rows } = await query(
        `SELECT id, full_name, email, phone, address, role, password_hash,
                  COALESCE((to_jsonb(users)->>'session_version')::int, 0) AS session_version
           FROM users WHERE email = $1`,
        [email.toLowerCase()]
      );
      const user = rows[0];
      const passwordOk = user && (await bcrypt.compare(password, user.password_hash));
  
      if (!passwordOk) {
        return res.status(401).json({ message: 'Invalid email or password.' });
      }
  
      const { password_hash, session_version, ...safeUser } = user;
      const token = jwt.sign({ id: user.id, role: user.role, session_version }, process.env.JWT_SECRET, { expiresIn: '1d' });
res.json({ user: safeUser, token });
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req, res) => {
    try {
      const { rows } = await query(
        'SELECT id, full_name, email, phone, address, role FROM users WHERE id = $1',
        [req.user.id]
      );
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });

  app.put('/api/auth/profile', requireAuth, async (req, res) => {
    const { fullName, phone, address } = req.body;
  
    if (!fullName || !fullName.trim() || !phone || !phone.trim()) {
      return res.status(400).json({ message: 'Name and phone number are required.' });
    }
  
    try {
      const { rows } = await query(
        `UPDATE users SET full_name = $1, phone = $2, address = $3
          WHERE id = $4
      RETURNING id, full_name, email, phone, address, role`,
        [fullName.trim(), phone.trim(), address ? address.trim() : null, req.user.id]
      );
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post('/api/orders', requireAuth, async (req, res) => {
    const { items, shippingAddress, contactPhone } = req.body;
  
    if (!Array.isArray(items) || items.length === 0 || !shippingAddress || !contactPhone) {
      return res.status(400).json({ message: 'Items, address and phone are required.' });
    }
  
    const client = await getClient();
    try {
      await client.query('BEGIN');
  
      let total = 0;
      const lines = [];
  
      for (const item of items) {
        const quantity = Number(item.quantity);
        if (!Number.isInteger(quantity) || quantity < 1) {
          const err = new Error('Invalid quantity.');
          err.status = 400;
          throw err;
        }
  
        const { rows } = await client.query(
          `UPDATE products SET stock = stock - $1
            WHERE id = $2 AND stock >= $1
        RETURNING id, price`,
          [quantity, item.id]
        );
        if (rows.length === 0) {
          const err = new Error('A product is unavailable or out of stock.');
          err.status = 409;
          throw err;
        }
  
        total += Number(rows[0].price) * quantity;
        lines.push({ productId: rows[0].id, quantity, unitPrice: rows[0].price });
      }
  
      const orderResult = await client.query(
        `INSERT INTO orders (user_id, total, shipping_address, contact_phone)
         VALUES ($1, $2, $3, $4)
         RETURNING id, total, status, created_at`,
        [req.user.id, total, shippingAddress, contactPhone]
      );
      const order = orderResult.rows[0];
  
      for (const line of lines) {
        await client.query(
          `INSERT INTO order_items (order_id, product_id, quantity, unit_price)
           VALUES ($1, $2, $3, $4)`,
          [order.id, line.productId, line.quantity, line.unitPrice]
        );
      }
  
      await client.query('COMMIT');
      res.status(201).json(order);
    } catch (err) {
      await client.query('ROLLBACK');
      res.status(err.status || 500).json({ message: err.message });
    } finally {
      client.release();
    }
  });

  app.post('/api/orders/:id/pay', requireAuth, async (req, res) => {
    try {
      const { rows } = await query(
        `SELECT o.id, o.total, o.status, u.email
           FROM orders o JOIN users u ON u.id = o.user_id
          WHERE o.id = $1 AND o.user_id = $2`,
        [req.params.id, req.user.id]
      );
      const order = rows[0];
  
      if (!order) return res.status(404).json({ message: 'Order not found.' });
      if (order.status !== 'pending') {
        return res.status(400).json({ message: 'This order is not waiting for payment.' });
      }
  
      const reference = `jojopay-${order.id}-${Date.now()}`;
      const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  
      const response = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: order.email,
          amount: Math.round(Number(order.total) * 100),
          reference,
          callback_url: `${clientUrl}/payment/callback`,
        }),
      });
      const result = await response.json();
  
      if (!result.status) {
        return res.status(502).json({ message: result.message || 'Could not start payment.' });
      }
  
      await query('UPDATE orders SET paystack_reference = $1 WHERE id = $2', [reference, order.id]);
      res.json({ authorizationUrl: result.data.authorization_url, reference });
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });
  
  app.get('/api/payments/verify/:reference', requireAuth, async (req, res) => {
    try {
      const { rows } = await query(
        `SELECT id, total, status FROM orders
          WHERE paystack_reference = $1 AND user_id = $2`,
        [req.params.reference, req.user.id]
      );
      const order = rows[0];
      if (!order) return res.status(404).json({ message: 'Order not found.' });
  
      if (order.status === 'paid') {
        return res.json({ orderId: order.id, status: 'paid' });
      }
  
      const response = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(req.params.reference)}`,
        { headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` } }
      );
      const result = await response.json();
  
      const expectedAmount = Math.round(Number(order.total) * 100);
      const paid =
        result.status &&
        result.data.status === 'success' &&
        result.data.amount === expectedAmount;
  
      if (!paid) {
        return res.json({ orderId: order.id, status: 'pending', message: 'Payment not confirmed.' });
      }
  
      const update = await query(
        `UPDATE orders SET status = 'paid' WHERE id = $1 AND status = 'pending'`,
        [order.id]
      );
      if (update.rowCount === 0) {
        return res.status(409).json({
          message: 'This order was cancelled before payment was confirmed. Please contact support for a refund.',
        });
      }
      res.json({ orderId: order.id, status: 'paid' });
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get('/api/orders', requireAuth, async (req, res) => {
    try {
      const { rows } = await query(
        `SELECT o.id, o.total, o.status, o.created_at, o.shipping_address,
                COALESCE(
                  json_agg(
                    json_build_object(
                      'productId', p.id,
                      'name', p.name,
                      'quantity', oi.quantity,
                      'unitPrice', oi.unit_price
                    )
                  ) FILTER (WHERE oi.id IS NOT NULL),
                  '[]'
                ) AS items
           FROM orders o
           LEFT JOIN order_items oi ON oi.order_id = o.id
           LEFT JOIN products p ON p.id = oi.product_id
          WHERE o.user_id = $1
          GROUP BY o.id
          ORDER BY o.created_at DESC`,
        [req.user.id]
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post('/api/admin/products', requireAuth, requireRole('admin', 'seller'), async (req, res) => {
    const { name, brand, description, categoryId, price, oldPrice, stock } = req.body;
  
    if (!name || !categoryId || price === undefined || stock === undefined) {
      return res.status(400).json({ message: 'Name, category, price and stock are required.' });
    }
    if (Number(price) < 0 || Number(stock) < 0 || !Number.isInteger(Number(stock))) {
      return res.status(400).json({ message: 'Price and stock must not be negative.' });
    }
  
    try {
      const { rows } = await query(
        `INSERT INTO products (seller_id, category_id, name, brand, description, price, old_price, stock)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [req.user.id, categoryId, name, brand || null, description || null,
         price, oldPrice || null, stock]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      if (err.code === '23503') {
        return res.status(400).json({ message: 'That category does not exist.' });
      }
      res.status(500).json({ message: err.message });
    }
  });

  app.get('/api/admin/products', requireAuth, requireRole('admin', 'seller'), async (req, res) => {
    try {
      const { rows } = await query(
        `SELECT p.id, p.name, p.brand, p.description, p.category_id AS "categoryId",
                p.price, p.old_price AS "oldPrice", p.stock, c.name AS category
           FROM products p
           JOIN categories c ON c.id = p.category_id
          WHERE $1::text = 'admin' OR p.seller_id = $2
          ORDER BY p.id DESC`,
        [req.user.role, req.user.id]
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });
  
  app.put('/api/admin/products/:id', requireAuth, requireRole('admin', 'seller'), async (req, res) => {
    const { name, brand, description, categoryId, price, oldPrice, stock } = req.body;
  
    try {
      const { rows } = await query(
        `UPDATE products
            SET name = $1, brand = $2, description = $3, category_id = $4,
                price = $5, old_price = $6, stock = $7
          WHERE id = $8 AND ($9 = 'admin' OR seller_id = $10)
      RETURNING *`,
        [name, brand || null, description || null, categoryId, price,
         oldPrice || null, stock, req.params.id, req.user.role, req.user.id]
      );
      if (rows.length === 0) {
        return res.status(404).json({ message: 'Product not found, or it is not yours.' });
      }
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });
  
  app.delete('/api/admin/products/:id', requireAuth, requireRole('admin', 'seller'), async (req, res) => {
    try {
      const { rowCount } = await query(
        `DELETE FROM products WHERE id = $1 AND ($2 = 'admin' OR seller_id = $3)`,
        [req.params.id, req.user.role, req.user.id]
      );
      if (rowCount === 0) {
        return res.status(404).json({ message: 'Product not found, or it is not yours.' });
      }
      res.json({ message: 'Product deleted.' });
    } catch (err) {
      if (err.code === '23503') {
        return res.status(409).json({ message: 'This product is in past orders, so it cannot be deleted. Set its stock to 0 instead.' });
      }
      res.status(500).json({ message: err.message });
    }
  });

  app.post('/api/admin/upload-signature', requireAuth, requireRole('admin', 'seller'), (req, res) => {
    const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  
    if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
      return res.status(500).json({ message: 'Image uploads are not set up on the server.' });
    }
  
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'jojopay/products';
    const toSign = `folder=${folder}&timestamp=${timestamp}`;
    const signature = crypto
      .createHash('sha1')
      .update(toSign + CLOUDINARY_API_SECRET)
      .digest('hex');
  
    res.json({
      signature,
      timestamp,
      folder,
      apiKey: CLOUDINARY_API_KEY,
      cloudName: CLOUDINARY_CLOUD_NAME,
    });
  });

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  startCleanup();
});

app.get('/api/products', async (req, res) => {
  const { q, category, sort } = req.query;
  const conditions = [];
  const params = [];

  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(p.name ILIKE $${params.length} OR p.brand ILIKE $${params.length})`);
  }
  if (category) {
    params.push(category);
    conditions.push(`c.slug = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const sortOptions = {
    price_asc: 'p.price ASC',
    price_desc: 'p.price DESC',
    newest: 'p.created_at DESC',
  };
  const orderBy = sortOptions[sort] || 'p.id';

  try {
    const { rows } = await query(
      `SELECT p.id, p.name, p.brand, p.price, p.old_price, p.stock,
              c.name AS category
         FROM products p
         JOIN categories c ON c.id = p.category_id
         ${where}
        ORDER BY ${orderBy}`,
      params
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

  app.get('/api/products/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ message: 'Invalid product id.' });
    }
  
    try {
      const { rows } = await query(
        `SELECT p.id, p.name, p.brand, p.description, p.price, p.old_price,
                p.stock, c.name AS category
           FROM products p
           JOIN categories c ON c.id = p.category_id
          WHERE p.id = $1`,
        [id]
      );
      if (rows.length === 0) {
        return res.status(404).json({ message: 'Product not found.' });
      }
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get('/api/categories', async (req, res) => {
    try {
      const { rows } = await query('SELECT id, name, slug FROM categories ORDER BY name');
      res.json(rows);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    const { fullName, email, phone, password } = req.body;
  
    if (!fullName || !email || !phone || !password) {
      return res.status(400).json({ message: 'All fields are required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters.' });
    }
  
    try {
      const passwordHash = await bcrypt.hash(password, 10);
      const { rows } = await query(
        `INSERT INTO users (full_name, email, phone, password_hash)
         VALUES ($1, $2, $3, $4)
         RETURNING id, full_name, email, phone, role`,
        [fullName, email.toLowerCase(), phone, passwordHash]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ message: 'An account with this email already exists.' });
      }
      res.status(500).json({ message: err.message });
    }
  });