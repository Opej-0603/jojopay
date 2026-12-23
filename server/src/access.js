import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../db/migrations/038_access.sql',import.meta.url),'utf8');
const ownerEmail = process.env.JOJOPAY_OWNER_EMAIL?.trim().toLowerCase();
export function accountRole(row) {
  if (row.role==='admin' && ownerEmail && row.email.toLowerCase()===ownerEmail) return 'admin';
  return row.role==='seller' ? 'seller' : 'buyer';
}

export async function prepareAccess(query) {
  const {rows}=await query("SELECT 1 FROM pg_attribute WHERE attrelid='users'::regclass AND attname='jp_access' AND NOT attisdropped");
  if (!rows.length) await query(migration);
  const owners=await query("SELECT id FROM users WHERE lower(email)=$1 AND role='admin'",[ownerEmail || '']);
  if (!ownerEmail || owners.rows.length!==1) {
    throw new Error('Set JOJOPAY_OWNER_EMAIL to the email of exactly one existing admin account.');
  }
}

export function accessRoutes(endpoint,query) {
  endpoint('get','account/spending',async(req,res)=>{
    const {rows}=await query(`SELECT to_char(created_at AT TIME ZONE 'Africa/Lagos','YYYY-MM-DD') AS day,
        count(*)::int AS orders, sum(total*100)::bigint::text AS kobo
      FROM orders WHERE user_id=$1 AND status IN ('paid','processing','shipped','delivered')
      GROUP BY 1 ORDER BY 1 DESC`,[req.user.id]);
    res.json(rows);
  });

  endpoint('get','admin/people',async(req,res)=>{
    const {rows}=await query(`SELECT u.id,u.full_name,u.email,u.phone,u.created_at,u.jp_access AS access,
        EXISTS(SELECT 1 FROM jojopay_private.store_team WHERE monitor_id=u.id) AS monitor,
        u.role IN ('buyer','seller') AS eligible,
        CASE WHEN u.role='seller' THEN 'seller' ELSE 'buyer' END AS role,a.store,a.status,
        (SELECT count(*) FROM orders WHERE user_id=u.id) AS purchases,
        (SELECT count(DISTINCT i.order_id) FROM order_items i JOIN products p ON p.id=i.product_id
          WHERE p.seller_id=u.id) AS sales
      FROM users u LEFT JOIN jojopay_private.applications a ON a.user_id=u.id
      WHERE u.id<>$1 ORDER BY u.jp_access='pending' DESC,a.status='Review' DESC NULLS LAST,u.id DESC`,[req.user.id]);
    res.json(rows);
  });

  endpoint('patch','admin/people/:id',async(req,res)=>{
    const id=Number(req.params.id), action=req.body?.action;
    if(!Number.isSafeInteger(id)||id<=0||id===Number(req.user.id)) {
      return res.status(403).json({message:'Choose a different account.'});
    }
    const transition=new Map([
      ['approve',['pending','active']],['suspend',['active','suspended']],
      ['reactivate',['suspended','active']],['decline',['pending','suspended']]
    ]).get(action);
    let result;
    if(transition) {
      result=await query(`UPDATE users SET jp_access=$3,session_version=session_version+1
        WHERE id=$1 AND jp_access=$2 AND lower(email)<>$4 RETURNING id`,[id,...transition,ownerEmail]);
    } else if(action==='grant' || action==='revoke') {
      const grant=action==='grant';
      result=await query(`WITH changed AS (
        UPDATE users SET role=$2,session_version=session_version+1
          WHERE id=$1 AND lower(email)<>$3 AND jp_access='active'
            AND (role='seller')<>($2::text='seller') RETURNING id
      ), reviewed AS (
        UPDATE jojopay_private.applications SET status=$4 WHERE user_id IN (SELECT id FROM changed)
      ) SELECT id FROM changed`,[id,grant?'seller':'buyer',ownerEmail,grant?'Approved':'Declined']);
    } else return res.status(400).json({message:'Unknown action.'});
    if(!result.rows.length) return res.status(409).json({message:'Account changed. Refresh and try again.'});
    res.json({ok:true});
  });
}
