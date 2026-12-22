import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { API } from '../api.js';
import ShopFrame from './ShopFrame.jsx';
import { consumeCart } from './paymentSession.js';
import './PaymentCallback.css';

const messages = {
  checking: ['…', 'Confirming your payment', 'Checking with Paystack. Please wait before trying again.'],
  pending: ['…', 'Confirming your payment', 'Payment is still processing. Please do not pay again.'],
  paid: ['✓', 'Payment successful', 'Thank you. Your order has been confirmed.'],
  failed: ['!', 'Payment not confirmed', 'The last payment attempt did not complete. You can retry this order.'],
  closed: ['!', 'Order closed', 'Do not pay again. If you were charged, contact support with your order reference.'],
  review: ['!', 'Payment needs review', 'We could not match this payment to your order. Please contact support before paying again.'],
  unavailable: ['…', 'Payment status unavailable', 'We could not reach the payment service. Check again before paying.'],
  missing: ['!', 'Payment reference unavailable', 'Open My orders to check the latest payment for this order.'],
  login: ['…', 'Log in to check payment', 'Use the account that placed this order.'],
};

export default function PaymentCallback() {
  const [params] = useSearchParams();
  const reference = params.get('reference') || params.get('trxref');
  const { user } = useAuth();
  return <ShopFrame><PaymentResult key={JSON.stringify([user?.id, reference])}
    reference={reference} user={user} /></ShopFrame>;
}

function PaymentResult({ reference, user }) {
  const { items, ready, clearCart } = useCart();
  const [result, setResult] = useState({ status: !reference ? 'missing' : !user ? 'login' : 'checking' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const { status, orderId, total } = result;
  const [symbol, title, description] = messages[status];

  useEffect(() => {
    if (!user || !reference) return;
    let timer;
    const controller = new AbortController();
    async function check(round) {
      try {
        const response = await fetch(API + '/api/payments/verify/' + encodeURIComponent(reference), {
          signal: controller.signal, cache: 'no-store',
          headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
        });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || !Object.hasOwn(messages, data.status)) {
          const next = response.status === 401 ? 'login' : response.status === 404 ? 'missing' : 'unavailable';
          setResult({ status: next });
          return;
        }
        setResult(data);
        if (data.status === 'pending' && round < 3) {
          timer = setTimeout(() => check(round + 1), 5000);
        }
      } catch {
        if (!controller.signal.aborted) setResult({ status: 'unavailable' });
      }
    }
    check(0);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [reference, user, attempt]);

  useEffect(() => {
    if (ready && user && status === 'paid' && orderId && consumeCart(user.id, orderId, items)) clearCart();
  }, [ready, user, status, orderId, items, clearCart]);

  function refresh() {
    setResult({ ...result, status: 'checking' });
    setAttempt(n => n + 1);
  }

  async function retry() {
    if (busy || status !== 'failed' || !orderId) return;
    setBusy(true);
    try {
      const response = await fetch(API + '/api/orders/' + orderId + '/pay', {
        method: 'POST', body: JSON.stringify({ previousReference: reference }),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') },
      });
      const payment = await response.json();
      if (response.ok && payment.authorizationUrl) {
        window.location.assign(payment.authorizationUrl);
        return;
      }
      if (response.status === 409 && payment.reference && payment.reference !== reference) {
        window.location.replace('/payment/callback?reference=' + encodeURIComponent(payment.reference));
        return;
      }
      if (response.status === 401) setResult({ status: 'login' });
      else if (response.status === 409 && payment.status) refresh();
      else setResult({ ...result, status: 'unavailable' });
    } catch {
      setResult({ ...result, status: 'unavailable' });
    }
    setBusy(false);
  }

  return <main className="jp-payment">
    <div className="payment-box" data-state={status}>
      <div role="status">
        <span className="payment-symbol" aria-hidden="true">{symbol}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {orderId && <div className="payment-amount">
        Order reference: #JP-{orderId}
        {total != null && <strong>₦{Number(total).toLocaleString('en-NG')}</strong>}
      </div>}
      <div className="payment-actions">
        {status === 'login' ? <Link className="btn jp-btn" to="/login" state={{ payment: reference }}>Log in</Link>
          : status === 'failed' ? <button className="btn jp-btn" disabled={busy} onClick={retry}>
            {busy ? 'Starting payment…' : 'Retry payment'}</button>
          : ['pending', 'unavailable', 'checking'].includes(status) ?
            <button className="btn jp-btn" disabled={status === 'checking'} onClick={refresh}>Check payment status</button>
          : <Link className="btn jp-btn" to={orderId ? '/orders?order=' + orderId : '/orders'}>
            {orderId ? 'View my order' : 'My orders'}</Link>}
        <Link className="btn btn-outline-success" to="/?browse=1">Continue shopping</Link>
      </div>
      {status === 'failed' && <button className="payment-check" disabled={busy} onClick={refresh}>Check payment status</button>}
    </div>
  </main>;
}
