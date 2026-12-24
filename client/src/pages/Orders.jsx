import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { API } from '../api.js';
import AccountLayout from './AccountLayout.jsx';
import OrderPages from './OrderPages.jsx';
import './Orders.css';
import { paymentPath } from './paymentSession.js';

const currency = new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos',
});
function dateOf(order) {
  const date = new Date(order.created_at);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : dateFormat.format(date);
}

function Status({ value }) {
  return <span className="order-status" data-status={value}>{value || 'Unknown'}</span>;
}

function Summary({ order }) {
  const panel = useRef(null);
  useEffect(() => { panel.current?.focus(); }, [order.id]);
  return <div className="order-detail" tabIndex={-1} ref={panel}>
    <h3>Order summary · #JP-{order.id}</h3>
    <p>{dateOf(order)} · <Status value={order.status} /></p>
    {order.items?.length ? <ul>
      {order.items.map((item, index) => <li key={item.lineId ?? index}>
        <span>{item.name || 'Product'} × {item.quantity}</span>
        {order.status==='delivered'&&<Link to={'/products/'+item.productId}>Review</Link>}
        {!['cancelled','pending'].includes(order.status)&&<Link to={'/disputes?line='+item.lineId}>Dispute</Link>}
        <strong>{currency.format(item.unitPrice * item.quantity)}</strong>
      </li>)}
    </ul> : <p>Item details unavailable.</p>}
    <div className="order-total">Total <strong>{currency.format(order.total)}</strong></div>
    {order.shipping_address && <p className="order-address"><b>Delivery address</b><br />{order.shipping_address}</p>}
    {order.status === 'pending' && order.paystack_reference &&
      <p><Link to={paymentPath(order.paystack_reference)}>Check payment status</Link></p>}
    <div className="account-actions">
      <Link className="btn jp-btn" to={'/orders?order=' + order.id + '&view=track'}>Track order</Link>
      <Link className="btn btn-outline-success" to={'/orders?order=' + order.id + '&view=invoice'}>
        {['paid','processing','shipped','delivered'].includes(order.status) ? 'View receipt' : 'View invoice'}
      </Link>
      <Link className="btn btn-outline-success" to={'/orders?order=' + order.id + '&view=request'}>Returns &amp; cancellations</Link>
    </div>
    <button type="button" className="btn jp-btn" onClick={() => window.print()}>Print summary</button>
  </div>;
}

function History() {
  const [orders, setOrders] = useState([]);
  const [state, setState] = useState('loading');
  const [version, setVersion] = useState(0);
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(() => Number(params.get('order')) || null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(API + '/api/orders', {
          signal: controller.signal, cache: 'no-store',
          headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) return setState('expired');
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error();
        if (!controller.signal.aborted) {
          setOrders(data);
          setState('ready');
        }
      } catch {
        if (!controller.signal.aborted) setState('error');
      }
    }
    load();
    return () => controller.abort();
  }, [version]);

  function refresh() {
    setState('loading');
    setVersion(n => n + 1);
  }

  const term = query.trim().toLowerCase();
  const filtered = orders.filter(order => (!status || order.status === status) &&
    (('#jp-' + order.id).includes(term) ||
      order.items?.some(item => item.name?.toLowerCase().includes(term))));
  const current = filtered.find(order => order.id === selected);

  const view = params.get('view');
  if (state === 'ready' && ['track', 'invoice', 'request'].includes(view)) {
    return <OrderPages key={view + params.get('order')} view={view}
      order={orders.find(o => String(o.id) === params.get('order'))} refresh={refresh} />;
  }

  return <AccountLayout title="My orders" subtitle="View purchases, payments and delivery updates.">
        <div className="order-panel order-list">
          <div className="order-top">
            <h2>Your orders</h2>
            {state === 'ready' && <button onClick={refresh}>↻ Refresh</button>}
          </div>
          {state === 'loading' && <p role="status">Loading orders…</p>}
          {state === 'expired' && <p role="alert">Your session expired. <Link to="/login" state={{ fromOrders: true }}>Log in again</Link></p>}
          {state === 'error' && <p role="alert">Could not load your orders. <button onClick={refresh}>Try again</button></p>}
          {state === 'ready' && (orders.length === 0 ?
            <p>You have no orders yet. <Link to="/?browse=1">Start shopping</Link></p> : <>
            <div className="order-filters">
              <input type="search" aria-label="Search orders" placeholder="Order number or product name"
                value={query} onChange={e => setQuery(e.target.value)} />
              <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="">All statuses</option>
                {[...new Set(orders.map(o => o.status))].map(s =>
                  <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
              </select>
            </div>
            {!filtered.length ? <p role="status">No matching orders. <button onClick={() => {
              setQuery(''); setStatus('');
            }}>Clear filters</button></p> :
              <table aria-label="Order history">
                <thead><tr><th>Order number</th><th>Date</th><th>Total</th><th>Status</th><th>Details</th></tr></thead>
                <tbody>{filtered.map(order => <tr key={order.id} className={current === order ? 'chosen' : ''}>
                  <th scope="row">#JP-{order.id}</th>
                  <td>{dateOf(order)}</td>
                  <td>{currency.format(order.total)}</td>
                  <td><Status value={order.status} /></td>
                  <td><button aria-expanded={current === order} aria-label={'Order details JP-' + order.id}
                    onClick={() => setSelected(current === order ? null : order.id)}>
                    {current === order ? 'Close' : 'View details'}
                  </button></td>
                </tr>)}</tbody>
              </table>}
            {current && <Summary order={current} />}
          </>)}
        </div>
  </AccountLayout>;
}

export default function Orders() {
  const { user } = useAuth();
  return user ? <History key={user.id} /> : <Navigate replace to="/login" state={{ fromOrders: true }} />;
}
