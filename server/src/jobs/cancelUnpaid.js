import { query } from '../db.js';

const EXPIRY_MINUTES = 30;

async function cancelUnpaidOrders() {
  try {
    await query(
      `WITH expired AS (
         UPDATE orders SET status = 'cancelled'
          WHERE status = 'pending'
            AND created_at < now() - ($1 || ' minutes')::interval
          RETURNING id
       )
       UPDATE products p
          SET stock = p.stock + s.qty,
              options = coalesce((SELECT jsonb_agg(jsonb_set(v,'{stock}',to_jsonb(
              (v->>'stock')::int + coalesce((SELECT sum(i.quantity) FROM order_items i
                JOIN expired e ON e.id=i.order_id WHERE i.product_id=p.id AND i.option_name=v->>'label'),0))))
                FROM jsonb_array_elements(p.options) v),'[]'::jsonb)
         FROM (
           SELECT oi.product_id, SUM(oi.quantity) AS qty
             FROM order_items oi
             JOIN expired e ON e.id = oi.order_id
            GROUP BY oi.product_id
         ) s
        WHERE p.id = s.product_id`,
      [EXPIRY_MINUTES]
    );
  } catch (err) {
    console.error('Cleanup failed:', err.message);
  }
}

export function startCleanup() {
  cancelUnpaidOrders();
  setInterval(cancelUnpaidOrders, 5 * 60 * 1000);
}