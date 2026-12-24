import 'dotenv/config';
import {operations,auditExisting} from './operations.js';
import {sellers} from './sellers.js';
import {buyers,routes,reserve,migrate} from './buyers.js';
import { prepareAccess } from './access.js';
import { offer } from './market.js';
import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import { installGoogle, startSession } from './google.js';
import express from 'express';
import { query, getClient } from './db.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import cors from 'cors';
import { startCleanup } from './jobs/cancelUnpaid.js';

import { installManagement, validateProduct, validPhotos } from './management.js';
import { installPayments } from './payments.js';
import { installAccount } from './account.js';
import { installRecovery } from './recovery.js';

const app = express();
const PORT = process.env.PORT || 5000;
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use('/api/studio/verification',express.json({limit:'3mb'}));
app.use(express.json());

app.use(auditExisting(query));
await prepareAccess(query);
installGoogle(app,{query,requireAuth});
installRecovery(app, { query, getClient });
const managementReady = installManagement(app, { query, requireAuth, requireRole });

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
        `SELECT id, full_name, email, phone, address, role, jp_access, password_hash,
                  COALESCE((to_jsonb(users)->>'session_version')::int, 0) AS session_version
           FROM users WHERE email = $1`,
        [email.toLowerCase()]
      );
      const user = rows[0];
      const passwordOk = user && (await bcrypt.compare(password, user.password_hash));
  
      if (!passwordOk) {
        return res.status(401).json({ message: 'Invalid email or password.' });
      }
  
      return startSession(res,user);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req, res) => {
    try {
      const { rows } = await query(
        `SELECT id, full_name, email, phone, address, role,
          (to_jsonb(users)->>'google_subject') IS NOT NULL AS google_linked
         FROM users WHERE id = $1`,
        [req.user.id]
      );
      res.json({...rows[0],role:req.user.role});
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
      res.json({...rows[0],role:req.user.role});
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post('/api/orders', requireAuth, managementReady, async (req, res) => {
    const { items, shippingAddress, contactPhone } = req.body;
  
    if (!Array.isArray(items) || items.length === 0 || !shippingAddress || !contactPhone) {
      return res.status(400).json({ message: 'Items, address and phone are required.' });
    }
  
    const client = await getClient();
    try {
      await client.query('BEGIN');
  
      const deal=await offer(client.query.bind(client),req.body.coupon);
      if ((deal?.percent || 0) !== (req.body.percent ?? 0)) {
        throw Object.assign(new Error('Promotion changed. Refresh checkout to see the latest price.'),{status:409});
      }
      let total = 0;
      const lines = [];
  
      for (const item of items) {
        const quantity = Number(item.quantity);
        if (!Number.isInteger(quantity) || quantity < 1) {
          const err = new Error('Invalid quantity.');
          err.status = 400;
          throw err;
        }
  
        const selection=await reserve(client,item,quantity,listingActive);
        const base = Math.round(Number(selection.price)*100);
        const unit = Math.round(base*(100-(deal?.percent || 0))/100);
        total += unit * quantity;
        lines.push({ productId: selection.id, option: selection.label, quantity, unitPrice: unit/100 });
      }
  
      const orderResult = await client.query(
        `INSERT INTO orders (user_id, total, shipping_address, contact_phone, promotion_code)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, total, status, created_at`,
        [req.user.id, total/100, shippingAddress, contactPhone, deal?.code || null]
      );
      const order = orderResult.rows[0];
  
      for (const line of lines) {
        await client.query(
          `INSERT INTO order_items (order_id, product_id, quantity, unit_price, option_name)
           VALUES ($1, $2, $3, $4, $5)`,
          [order.id, line.productId, line.quantity, line.unitPrice,line.option]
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

  installPayments(app, { query, requireAuth });
  installAccount(app, { query, getClient, requireAuth, requireRole });

  app.get('/api/orders', requireAuth, async (req, res) => {
    try {
      const { rows } = await query(
        `SELECT o.id, o.total, o.status, o.created_at, o.shipping_address, o.paystack_reference,
                COALESCE(
                  json_agg(
                    json_build_object(
                      'productId', p.id, 'lineId', oi.id,
                      'name', concat_ws(' · ',p.name,oi.option_name),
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

  // Only an authenticated owner on the owner route may manage all listings.
  function catalogue(method, path, ...handlers) {
    const personal = (req, res, next) => {
      req.catalogRole = 'seller';
      next();
    };
    app[method]('/api/seller/' + path, requireAuth, requireRole('seller', 'admin'), personal, ...handlers);
    app[method]('/api/admin/' + path, requireAuth, (req, res, next) => {
      // Older React builds used the owner URL for a seller's product requests.
      // 307 preserves the method and body. The seller route authenticates again.
      if (req.user.role === 'seller') {
        const target = path.replace(':id', encodeURIComponent(req.params.id || ''));
        return res.redirect(307, '/api/seller/' + target);
      }
      if (req.user.role !== 'admin') {
        return res.status(403).json({ message: 'Selling access is required. Check your account status.' });
      }
      req.catalogRole = 'admin';
      next();
    }, ...handlers);
  }

  catalogue('post', 'products', managementReady, validateProduct, async (req, res) => {
    const { name, brand, description, categoryId, price, oldPrice, stock } = req.body;
  
    if (!name || !categoryId || price === undefined || stock === undefined) {
      return res.status(400).json({ message: 'Name, category, price and stock are required.' });
    }
    if (Number(price) < 0 || Number(stock) < 0 || !Number.isInteger(Number(stock))) {
      return res.status(400).json({ message: 'Price and stock must not be negative.' });
    }
  
    try {
      const { rows } = await query(
        `INSERT INTO products (seller_id, category_id, name, brand, description, price, old_price, stock, image_url, gallery, variation)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [req.user.id, categoryId, name, brand || null, description || null,
         price, oldPrice ?? null, stock, req.body.gallery?.[0] || null,
         JSON.stringify(req.body.gallery || []), req.body.variation || null]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      if (err.code === '23503') {
        return res.status(400).json({ message: 'That category does not exist.' });
      }
      res.status(500).json({ message: err.message });
    }
  });

  catalogue('get', 'products', managementReady, async (req, res) => {
    try {
      const { rows } = await query(
        `SELECT p.id, p.name, p.brand, p.description, p.category_id AS "categoryId",
                p.image_url, p.gallery, p.variation,p.options, p.price, p.old_price AS "oldPrice", p.stock, c.name AS category
           FROM products p
           JOIN categories c ON c.id = p.category_id
          WHERE $1::text = 'admin' OR p.seller_id = $2
          ORDER BY p.id DESC`,
        [req.catalogRole, req.user.id]
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });
  
  catalogue('put', 'products/:id', managementReady, validateProduct, async (req, res) => {
    const { name, brand, description, categoryId, price, oldPrice, stock } = req.body;
  
    try {
      const { rows } = await query(
        `UPDATE products
            SET name = $1, brand = $2, description = $3, category_id = $4,
                price = CASE WHEN options='[]' THEN $5 ELSE price END, old_price = $6, stock = CASE WHEN options='[]' THEN $7 ELSE stock END,
                image_url = CASE WHEN $11::jsonb IS NULL THEN image_url ELSE $11::jsonb->>0 END,
                gallery = COALESCE($11::jsonb,gallery), variation = $12
          WHERE id = $8 AND ($9 = 'admin' OR seller_id = $10)
      RETURNING *`,
        [name, brand || null, description || null, categoryId, price,
         oldPrice ?? null, stock, req.params.id, req.catalogRole, req.user.id,
         req.body.gallery ? JSON.stringify(req.body.gallery) : null, req.body.variation || null]
      );
      if (rows.length === 0) {
        return res.status(404).json({ message: 'Product not found, or it is not yours.' });
      }
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  });
  
  catalogue('patch', 'products/:id/photos', managementReady, async (req,res) => {
    const gallery=req.body?.gallery;
    if(!validPhotos(gallery)) return res.status(400).json({message:'Choose up to six Cloudinary photos.'});
    try {
      const {rows}=await query(`UPDATE products SET gallery=$1::jsonb,image_url=$1::jsonb->>0
        WHERE id=$2 AND ($3='admin' OR seller_id=$4) RETURNING id,image_url,gallery`,
        [JSON.stringify(gallery),req.params.id,req.catalogRole,req.user.id]);
      if(!rows.length) return res.status(404).json({message:'Product unavailable.'});
      res.json(rows[0]);
    } catch { res.status(500).json({message:'Could not save photos.'}); }
  });

  catalogue('delete', 'products/:id', async (req, res) => {
    try {
      const { rowCount } = await query(
        `DELETE FROM products WHERE id = $1 AND ($2 = 'admin' OR seller_id = $3)`,
        [req.params.id, req.catalogRole, req.user.id]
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

  catalogue('post', 'upload-signature', (req, res) => {
    const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  
    if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
      return res.status(500).json({ message: 'Image uploads are not set up on the server.' });
    }
  
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'jojopay/products/'+req.user.id;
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

await managementReady.prepare();
await migrate(getClient,['041_buyers','042_sellers','043_admin']);
const route=routes(app,requireAuth,getClient);
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  startCleanup();
});

const listingActive = `p.moderation='approved' AND (p.seller_id IS NULL OR EXISTS (SELECT 1 FROM users vendor
  WHERE vendor.id=p.seller_id AND vendor.jp_access='active' AND vendor.role IN ('admin','seller')))`;

operations(route);
buyers(route,listingActive);
sellers(route,app,query,listingActive);
app.get('/api/products', async (req, res) => {
  const { q, category, sort } = req.query;
  const conditions = [listingActive];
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
      `SELECT p.id, p.name, p.brand, p.image_url, p.price, p.old_price, p.stock,p.options,p.description,
              (SELECT round(avg(rating),2) FROM jojopay_private.ratings WHERE pid=p.id) rating,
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
        `SELECT p.id, p.name, p.brand, p.description, p.image_url,
                to_jsonb(p)->'gallery' AS gallery, to_jsonb(p)->>'variation' AS variation, p.price, p.old_price,
                p.stock,p.options,p.seller_id,(SELECT slug FROM jojopay_private.shops WHERE uid=p.seller_id) shop,
                (SELECT json_agg(json_build_object('rating',rating,'comment',comment,'author','Verified buyer')) FROM jojopay_private.ratings WHERE pid=p.id) reviews, c.name AS category
           FROM products p
           JOIN categories c ON c.id = p.category_id
          WHERE p.id = $1 AND ${listingActive}`,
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
        `INSERT INTO users (full_name, email, phone, password_hash, role, jp_access)
         VALUES ($1, $2, $3, $4, 'buyer','pending')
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