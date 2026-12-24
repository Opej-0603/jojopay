import { monitorRoutes, prepareMonitor } from './monitor.js';
import { marketRoutes } from './market.js';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../db/migrations/025_management.sql', import.meta.url),'utf8');
const market = readFileSync(new URL('../db/migrations/031_market.sql', import.meta.url),'utf8');
const notices = 'jojopay_private.notifications';
const support = 'jojopay_private.support';
const trim = value => typeof value === 'string' ? value.trim() : '';

export function validPhotos(gallery) {
  const photo = url => {
    try {
      const parsed = new URL(url);
      return parsed.origin === 'https://res.cloudinary.com' &&
        parsed.pathname.startsWith('/' + process.env.CLOUDINARY_CLOUD_NAME + '/image/upload/');
    } catch { return false; }
  };
  return Array.isArray(gallery) && gallery.length<=6 && gallery.every(photo) &&
    new Set(gallery).size===gallery.length;
}

export function validateProduct(req, res, next) {
  const body = req.body || {};
  const { price, oldPrice, stock, categoryId, gallery = [] } = body;
  const money = n => /^\d{1,10}(\.\d{1,2})?$/.test(String(n));
  if (!trim(body.name) || trim(body.name).length > 160 || trim(body.brand).length > 80 ||
      trim(body.variation).length > 120 || !money(price) || (oldPrice != null && !money(oldPrice)) ||
      !/^\d{1,9}$/.test(String(stock)) || !/^[1-9]\d{0,8}$/.test(String(categoryId)) ||
      !validPhotos(gallery)) {
    return res.status(400).json({ message: 'Check the product details, prices, stock and Cloudinary images.' });
  }
  body.name = trim(body.name);
  next();
}

export function installManagement(app, { query, requireAuth, requireRole }) {
  let pending;
  function prepare() {
    pending ??= query("SELECT to_regprocedure('jojopay_private.security_notice()') AS installed")
      .then(({ rows }) => rows[0].installed || query(migration))
      .then(() => query("SELECT to_regclass('jojopay_private.payouts') AS installed"))
      .then(({rows})=>rows[0].installed || query(market))
      .then(()=>prepareMonitor(query))
      .catch(error => { pending = null; throw error; });
    return pending;
  }
  prepare().catch(err => console.error('Run 025_management.sql, 031_market.sql and 040_monitor.sql', err.code));
  const ready = async (req, res, next) => {
    try { await prepare(); next(); }
    catch { res.status(503).json({ message: 'Management setup incomplete. Run 025_management.sql, 031_market.sql and 040_monitor.sql.' }); }
  };
  function endpoint(method, path, handler) {
    const roles = path.startsWith('admin/') ? [requireRole('admin')] : path.startsWith('seller/') ? [requireRole('seller','admin')] : [];
    app[method]('/api/' + path, requireAuth, ...roles, ready, async (req, res) => {
      res.set('Cache-Control','no-store');
      try { await handler(req, res); }
      catch (error) {
        console.error('Management request failed', error.code);
        res.status(500).json({ message: 'Could not complete this action.' });
      }
    });
  }

  endpoint('get','notifications',async (req,res) => {
    const { rows } = await query(`SELECT id,title,message,created_at,read_at,order_id
      FROM ${notices} WHERE user_id=$1 ORDER BY (read_at IS NULL) DESC,id DESC LIMIT 100`, [req.user.id]);
    res.json(rows);
  });
  endpoint('patch','notifications/read',async (req,res) => {
    const id = req.body?.id;
    if (id !== 'all' && !Number.isSafeInteger(id)) return res.sendStatus(400);
    await query(`UPDATE ${notices} SET read_at=now() WHERE user_id=$1 AND read_at IS NULL
      AND ($2::integer IS NULL OR id=$2)`,[req.user.id,id === 'all' ? null : id]);
    res.json({ ok:true });
  });
  endpoint('get','support',async (req,res) => {
    res.json((await query(`SELECT * FROM ${support} WHERE user_id=$1 ORDER BY id DESC`,[req.user.id])).rows);
  });
  endpoint('post','support',async (req,res) => {
    const subject = trim(req.body?.subject), message = trim(req.body?.message);
    if (!subject || subject.length > 120 || !message || message.length > 2000) {
      return res.status(400).json({ message:'Enter a subject and message.' });
    }
    const { rows } = await query(`INSERT INTO ${support} (user_id,subject,message) VALUES ($1,$2,$3) RETURNING *`,
      [req.user.id,subject,message]);
    res.status(201).json(rows[0]);
  });
  endpoint('get','admin/support',async (req,res) => {
    res.json((await query(`SELECT s.*,u.full_name FROM ${support} s JOIN users u ON u.id=s.user_id
      ORDER BY replied_at IS NULL DESC,s.id DESC`)).rows);
  });
  endpoint('post','admin/support/:id/reply',async (req,res) => {
    const reply = trim(req.body?.reply);
    if (!reply || reply.length > 2000) return res.status(400).json({ message:'Enter your reply.' });
    const { rows } = await query(`WITH answered AS (
      UPDATE ${support} SET reply=$1,replied_at=now() WHERE id=$2 AND replied_at IS NULL RETURNING user_id,id
    ) INSERT INTO ${notices} (user_id,title,message)
      SELECT user_id,'Support reply','Open Help centre to read the reply to request #' || id FROM answered RETURNING id`,
    [reply,req.params.id]);
    if (!rows.length) return res.status(409).json({ message:'Ticket missing or already answered.' });
    res.json({ ok:true });
  });
  endpoint('get','admin/orders',async (req,res) => {
    const { rows } = await query(`SELECT o.id, o.total, o.status, o.created_at, u.full_name, u.id AS customer_id
      FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC`);
    res.json(rows);
  });
  endpoint('patch','admin/orders/:id/status',async (req,res) => {
    const target = req.body?.status;
    const prior = new Map([['processing','paid'],['shipped','processing'],['delivered','shipped']]).get(target);
    if (!prior) return res.status(400).json({ message:'Invalid delivery step.' });
    const tracking=trim(req.body.tracking), note=trim(req.body.note);
    if(tracking.length>100 || note.length>300) return res.status(400).json({message:'Shorten the reference or note.'});
    const { rows } = await query(`WITH moved AS (
      UPDATE orders SET status=$1, tracking_reference=coalesce(nullif($4,''),tracking_reference),
        delivery_note=coalesce(nullif($5,''),delivery_note)
      WHERE id=$2 AND status=$3 RETURNING id,status,user_id
    ), notice AS (
      INSERT INTO jojopay_private.notifications(user_id,order_id,title,message)
      SELECT user_id,id,'Delivery update • JP-' || id,concat_ws(' · ',nullif($4,''),nullif($5,''))
      FROM moved WHERE $4<>'' OR $5<>''
    ) SELECT id,status FROM moved`,[target,req.params.id,prior,tracking,note]);
    if (!rows.length) return res.status(409).json({ message:'Order changed. Refresh and check its current status.' });
    res.json(rows[0]);
  });
  monitorRoutes(endpoint,query);
  marketRoutes(endpoint,query);
  ready.prepare=prepare;
  return ready;
}
