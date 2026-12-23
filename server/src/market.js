const clean = v => typeof v === 'string' ? v.trim() : '';
const invalid = (res,message) => res.status(400).json({message});

export async function offer(query, input) {
  const code = clean(input).toUpperCase();
  const {rows} = await query(`SELECT code,percent,flash FROM jojopay_private.promotions
    WHERE NOT stopped AND now() >= starts AND now() < ends AND (flash OR code=$1)
    ORDER BY percent DESC,code LIMIT 1`,[code]);
  if (code && !rows.some(p=>p.code===code)) {
    const valid = await query('SELECT 1 FROM jojopay_private.promotions WHERE NOT stopped AND code=$1 AND now()>=starts AND now()<ends',[code]);
    if (!valid.rows.length) throw Object.assign(new Error('This promotion is invalid or inactive.'),{status:400});
  }
  return rows[0] || null;
}

export function marketRoutes(endpoint, query) {
  endpoint('get','offer',async (req,res)=>{
    try { res.json(await offer(query,req.query.code)); }
    catch (e) { if(e.status===400) return invalid(res,e.message); throw e; }
  });
  endpoint('get','admin/orders/:id',async (req,res)=>{
    const {rows}=await query(`SELECT o.id,o.status,o.total,o.shipping_address,o.tracking_reference,o.delivery_note,
      u.full_name,p.name,i.quantity,i.unit_price FROM orders o JOIN users u ON o.user_id=u.id
      JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id WHERE o.id=$1 ORDER BY i.id`,[req.params.id]);
    if (!rows.length) return invalid(res,'Order unavailable.');
    res.json(rows);
  });
  endpoint('get','admin/people',async (req,res)=>{
    res.json((await query(`SELECT u.id,u.full_name,u.email,u.role,a.store,a.status,
      CASE WHEN u.role='seller' THEN (SELECT count(DISTINCT i.order_id) FROM order_items i
        JOIN products p ON p.id=i.product_id WHERE p.seller_id=u.id)
      ELSE (SELECT count(*) FROM orders WHERE user_id=u.id) END AS orders
      FROM users u LEFT JOIN jojopay_private.applications a ON a.user_id=u.id
      WHERE u.role IN ('buyer','seller') ORDER BY a.status='Review' DESC NULLS LAST,u.id DESC`)).rows);
  });
  endpoint('post','applications',async (req,res)=>{
    const store=clean(req.body.store);
    if (!store || store.length>100) return invalid(res,'Enter a store name.');
    const {rows}=await query(`INSERT INTO jojopay_private.applications(user_id,store)
      SELECT id,$2 FROM users WHERE id=$1 AND role='buyer' ON CONFLICT DO NOTHING RETURNING user_id`,[req.user.id,store]);
    if(!rows.length) return invalid(res,'You already applied or have a management account.');
    res.json({ok:true});
  });
  endpoint('post','admin/applications/:id',async (req,res)=>{
    const status=req.body.status;
    if(!['Approved','Declined'].includes(status)) return invalid(res,'Choose a decision.');
    const {rows}=await query(`WITH decision AS (
      UPDATE jojopay_private.applications a SET status=$2 FROM users u
      WHERE a.user_id=$1 AND a.status='Review' AND u.id=a.user_id AND u.role='buyer' RETURNING a.user_id
    ), changed AS (
      UPDATE users SET role='seller' WHERE id IN (SELECT user_id FROM decision) AND $2='Approved'
    ) INSERT INTO jojopay_private.notifications(user_id,title,message)
      SELECT user_id,'Seller application',$2::text || CASE WHEN $2='Approved' THEN '. Sign in again to manage your shop.' ELSE '.' END
      FROM decision RETURNING id`,[req.params.id,status]);
    if(!rows.length) return invalid(res,'No pending application.');
    res.json({ok:true});
  });
  endpoint('post','admin/categories',async(req,res)=>{
    const name=clean(req.body.name),slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    if(!slug || name.length>80) return invalid(res,'Enter a category name.');
    const {rows}=await query('INSERT INTO categories(name,slug) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id',[name,slug]);
    if(!rows.length) return invalid(res,'Category already exists.');
    res.json(rows[0]);
  });
  endpoint('get','admin/promotions',async(req,res)=>{
    res.json((await query(`SELECT *,CASE WHEN stopped THEN 'Stopped' WHEN ends<=now() THEN 'Ended' WHEN starts>now() THEN 'Scheduled'
      ELSE 'Active' END AS status FROM jojopay_private.promotions ORDER BY starts DESC`)).rows);
  });
  endpoint('post','admin/promotions/:code/stop',async(req,res)=>{
    await query('UPDATE jojopay_private.promotions SET stopped=true WHERE code=$1',[req.params.code]);
    res.json({ok:true});
  });
  endpoint('post','admin/promotions',async(req,res)=>{
    const code=clean(req.body.code).toUpperCase(), {percent,starts,ends,flash}=req.body;
    if(!/^[A-Z0-9_-]{2,24}$/.test(code)||!Number.isInteger(percent)||percent<1||percent>99||
       !(Date.parse(ends)>Math.max(Date.now(),Date.parse(starts)))) return invalid(res,'Check the code, percentage and sale dates.');
    const {rows}=await query(`INSERT INTO jojopay_private.promotions(code,percent,starts,ends,flash)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING code`,[code,percent,starts,ends,flash===true]);
    if(!rows.length) return invalid(res,'Choose a different code.');
    res.json(rows[0]);
  });
  for(const role of ['admin','seller']) {
    endpoint('get',role+'/sales',async(req,res)=>{
      const seller=role==='seller'?req.user.id:null;
      const lines=(await query(`SELECT o.id,o.created_at,o.status,p.name,p.id AS product,i.quantity,i.unit_price
        FROM orders o JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
        WHERE ($1::int IS NULL OR p.seller_id=$1) ORDER BY o.created_at DESC,i.id`,[seller])).rows;
      const payouts=seller?(await query(`SELECT reference,amount,commission,paid_at,created_at FROM jojopay_private.payouts
        WHERE seller_id=$1 ORDER BY paid_at DESC`,[seller])).rows:[];
      res.json({lines,payouts});
    });
  }
}
