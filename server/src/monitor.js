import { readFileSync } from 'node:fs';

const sql=readFileSync(new URL('../db/migrations/040_monitor.sql',import.meta.url),'utf8');
export async function prepareMonitor(query) {
  const result=await query("SELECT to_regclass('jojopay_private.store_team') AS installed");
  if(!result.rows[0].installed) await query(sql);
  await query(`INSERT INTO jojopay_private.store_team(owner_id)
    SELECT id FROM users WHERE role='admin' AND lower(email)=$1
    ON CONFLICT(singleton) DO UPDATE SET owner_id=excluded.owner_id,monitor_id=NULL
    WHERE store_team.owner_id<>excluded.owner_id`,[process.env.JOJOPAY_OWNER_EMAIL.trim().toLowerCase()]);
}

export function monitorRoutes(endpoint,query) {
  endpoint('get','notifications/summary',async(req,res)=>{
    const {rows}=await query(`SELECT count(*)::int AS unread,max(id) AS latest,
      EXISTS(SELECT 1 FROM jojopay_private.store_team WHERE monitor_id=$1) AS monitor, EXISTS(SELECT FROM jojopay_private.authority WHERE uid=$1 AND cardinality(scopes)>0) AS operator
      FROM jojopay_private.notifications WHERE user_id=$1 AND read_at IS NULL`,[req.user.id]);
    res.json(rows[0]);
  });
  endpoint('patch','admin/monitor',async(req,res)=>{
    const {id,grant}=req.body || {};
    if(!Number.isSafeInteger(id) || id<=0 || id===req.user.id || typeof grant!=='boolean')
      return res.status(400).json({message:'Select another active account.'});
    const {rows}=await query(`WITH changed AS (
      UPDATE jojopay_private.store_team SET monitor_id=CASE WHEN $3 THEN $2::int ELSE NULL END
      WHERE owner_id=$1 AND (($3 AND monitor_id IS NULL AND EXISTS(
        SELECT 1 FROM users WHERE id=$2 AND jp_access='active' AND role IN ('buyer','seller')))
        OR (NOT $3 AND monitor_id=$2)) RETURNING owner_id
    ), expired AS (
      UPDATE users SET session_version=session_version+1 WHERE id=$2 AND EXISTS(SELECT 1 FROM changed)
    ) INSERT INTO jojopay_private.notifications(user_id,title,message)
      SELECT $2,'Store monitoring',$4 FROM changed RETURNING id`,
      [req.user.id,id,grant,grant?'You now have read-only access to Store monitor.':'Your store monitoring access has been removed.']);
    if(!rows.length) return res.status(409).json({message:'Check the account status and current second admin, then refresh.'});
    res.json({ok:true});
  });
  endpoint('get','monitor',async(req,res)=>{
    const {rows}=await query(`SELECT
      (SELECT count(*) FROM users WHERE role='buyer') AS buyers,
      (SELECT count(*) FROM users WHERE role='seller') AS sellers,
      (SELECT count(*) FROM products WHERE stock<=5) AS low,
      (SELECT count(*) FROM jojopay_private.support WHERE replied_at IS NULL) AS tickets,
      (SELECT coalesce(sum(total),0) FROM orders WHERE status IN ('paid','processing','shipped','delivered')
        AND created_at>=date_trunc('month',now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos') AS revenue,
      (SELECT count(*) FROM orders WHERE status IN ('paid','processing')) AS awaiting,
      (SELECT json_agg(recent) FROM (SELECT id,status,total,created_at FROM orders ORDER BY id DESC LIMIT 12) recent) AS recent
      FROM jojopay_private.store_team WHERE owner_id=$1 OR monitor_id=$1`,[req.user.id]);
    if(!rows.length) return res.status(403).json({message:'Store monitoring access is required.'});
    res.json(rows[0]);
  });
}
