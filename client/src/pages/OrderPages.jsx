import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { accountApi } from './accountApi.js';
import AccountLayout from './AccountLayout.jsx';
import { paymentPath } from './paymentSession.js';

const stages = ['paid', 'processing', 'shipped', 'delivered'];
const labels = ['Order confirmed', 'Processing', 'Shipped', 'Delivered'];
const price = n => '₦' + Number(n).toLocaleString('en-NG', { maximumFractionDigits: 2 });

function Tracking({ order, refresh }) {
  const position = stages.indexOf(order.status);
  return <>
    <div className="order-top"><h2>Delivery progress</h2><button className="btn btn-outline-success" onClick={refresh}>Refresh</button></div>
    {position < 0 && <p role="status">{order.status === 'pending' ? 'Awaiting payment confirmation.' : 'Order ' + order.status + '.'}</p>}
    {order.status === 'pending' && order.paystack_reference &&
      <Link className="btn jp-btn" to={paymentPath(order.paystack_reference)}>Check payment status</Link>}
    {!['cancelled', 'returned'].includes(order.status) && <ol className="account-steps">
      {labels.map((label, index) => <li key={label} className={index <= position ? 'reached' : ''}
        aria-current={index === position ? 'step' : undefined}>
        <b>{index <= position ? '✓' : index + 1}</b>
        <div>{label}<small>{index < position ? 'Completed' : index === position ?
          ['Payment confirmed', 'Preparing your order', 'On the way', 'Delivery confirmed'][index] : 'Pending'}</small></div>
      </li>)}
    </ol>}
    {order.shipping_address && <p><strong>Delivery address</strong><br />{order.shipping_address}</p>}
  </>;
}

function Invoice({ order }) {
  const paid = stages.includes(order.status);
  const label = paid ? 'Receipt' : 'Invoice';
  return <>
    <div className="jp-invoice">
      <h2>JojoPay {label.toLowerCase()} · #JP-{order.id}</h2>
      <p>Ordered {new Date(order.created_at).toLocaleDateString('en-GB', { dateStyle:'medium', timeZone:'Africa/Lagos' })}
        {' · '}{order.status}</p>
      <table><thead><tr><th>Item</th><th>Qty</th><th>Amount</th></tr></thead>
        <tbody>{order.items.map((item, i) => <tr key={i}>
          <td>{item.name}</td><td>{item.quantity}</td><td>{price(item.unitPrice * item.quantity)}</td>
        </tr>)}
          <tr><td>Standard delivery</td><td>—</td><td>{price(0)}</td></tr>
        </tbody>
        <tfoot><tr><th colSpan="2">{paid ? 'Total paid' : 'Order total'}</th><th>{price(order.total)}</th></tr></tfoot>
      </table>
      {order.paystack_reference && <p>Payment reference · {order.paystack_reference}</p>}
    </div>
    <button className="btn jp-btn" onClick={() => window.print()}>Print or save as PDF</button>
  </>;
}

function RequestForm({ order }) {
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const kind = order.status === 'delivered' ? 'return' :
    ['pending','paid','processing'].includes(order.status) ? 'cancellation' : null;
  useEffect(() => {
    const controller = new AbortController();
    accountApi('account/requests', { signal: controller.signal })
      .then(rows => setRequests(rows.filter(r => r.order_id === order.id)))
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [order.id, retry]);

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setError('');
    try {
      const created = await accountApi('orders/' + order.id + '/requests', {
        method: 'POST', body: JSON.stringify({ ...fields, kind }),
      });
      setRequests([created, ...requests]);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }
  const reasons = kind === 'return' ? ['Damaged item','Wrong product','Item not as described','Other']
    : ['Ordered by mistake','Incorrect address','Changed my mind','Other'];
  return <>
    <h2>Order #JP-{order.id}</h2>
    {error && <p role="alert">{error} {!requests && <button className="btn btn-outline-success"
      onClick={() => { setError(''); setRetry(retry + 1); }}>Try again</button>}</p>}
    {!requests && !error && <p role="status">Loading requests…</p>}
    {requests?.map(r => <div className="alert alert-success" role="status" key={r.id}>
      Request #{r.id} · {r.kind} · {r.status}<br />{r.reason}
    </div>)}
    {!kind && <p>This order is currently {order.status}. {order.status === 'shipped' && 'Returns can be requested after delivery.'}</p>}
    {requests && kind && !requests.some(r => r.kind === kind) && <form onSubmit={submit}>
      <label>Request type<input readOnly value={kind === 'return' ? 'Return' : 'Cancellation'} /></label>
      <label>Reason<select name="reason" required defaultValue="">
        <option disabled value="">Select a reason</option>
        {reasons.map(r => <option key={r}>{r}</option>)}
      </select></label>
      <label>Additional comments<textarea name="comments" rows="4" maxLength={1000} placeholder="Describe the issue" /></label>
      <p>Submitting sends your request for review. Your order and payment stay unchanged.</p>
      <button disabled={saving} className="btn jp-btn">{saving ? 'Submitting…' : 'Submit request'}</button>
    </form>}
  </>;
}

export default function OrderPages({ view, order, refresh }) {
  const title = !order ? 'Order unavailable' : view === 'track' ? 'Track order #JP-' + order.id :
    view === 'invoice' ? (stages.includes(order.status) ? 'Order receipt' : 'Order invoice') :
      order.status === 'delivered' ? 'Request a return' : 'Returns & cancellations';
  return <AccountLayout title={title} subtitle={view === 'track' ? 'Check your latest order status.' :
    view === 'invoice' ? 'Review or save your purchase details.' : 'Review and manage your requests.'}>
    <div className="order-panel account-form">
      {order && (view === 'track' ? <Tracking order={order} refresh={refresh} /> :
        view === 'invoice' ? <Invoice order={order} /> : <RequestForm order={order} />)}
      <div className="account-actions">
        <Link to={order ? '/orders?order=' + order.id : '/orders'}>← Back to orders</Link>
        {order && view === 'track' && <Link to={'/orders?view=request&order=' + order.id}>Returns &amp; cancellations</Link>}
      </div>
    </div>
  </AccountLayout>;
}
