import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { API } from '../api.js';
import ShopFrame from './ShopFrame.jsx';
import ProductImage from './ProductImage.jsx';
import './Checkout.css';
import { accountApi } from './accountApi.js';
import { paymentPath, rememberCart } from './paymentSession.js';

const currency = new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', minimumFractionDigits: 0, maximumFractionDigits: 2,
});

function Summary({ items, subtotal, total, review, busy, pay }) {
  return <aside className="delivery-panel">
    <h2>Order summary</h2>
    {items.map(item => <div className="delivery-item" key={item.id}>
      <ProductImage product={item} />
      <span>{item.name} × {item.quantity}</span>
      <strong>{currency.format(item.price * item.quantity)}</strong>
    </div>)}
    <div className="delivery-cost"><span>Subtotal</span><strong>{currency.format(subtotal)}</strong></div>
    {subtotal>total && <div className="delivery-cost">Savings <strong>−{currency.format(subtotal-total)}</strong></div>}
    <div className="delivery-cost"><span>Delivery</span><span>{currency.format(0)}</span></div>
    <div className="delivery-cost delivery-total"><span>Total</span><strong>{currency.format(total)}</strong></div>
    {review && <button className="btn jp-btn" type="button" onClick={pay} disabled={busy}>
      {busy ? 'Starting payment…' : 'Pay ' + currency.format(total)}
    </button>}
    {!review && <button className="btn jp-btn" form="delivery-form" type="submit" disabled={busy}>Continue to payment</button>}
    <small>Secure checkout with Paystack</small>
  </aside>;
}

export default function Checkout() {
  const { user } = useAuth();
  const { items, total, ready } = useCart();
  if (!user) return <Navigate to="/login" state={{ fromCart: true }} replace />;
  if (!ready) return <p role="status">Loading cart…</p>;
  if (!items.length) return <Navigate to="/cart" replace />;
  return <Delivery key={user.id} user={user} items={items} total={total} />;
}

function Delivery({ user, items, total }) {
  const navigate = useNavigate();
  const [book, setBook] = useState([]);
  const [selected, setSelected] = useState(0);
  const saved = book[selected]?.address || user.address?.trim();
  useEffect(() => {
    const controller = new AbortController();
    accountApi('account/addresses', { signal: controller.signal }).then(data => {
      if (Array.isArray(data.entries)) setBook(data.entries);
    }).catch(() => { /* Keep the profile address available offline. */ });
    return () => controller.abort();
  }, []);
  const [useSaved, setUseSaved] = useState(Boolean(saved));
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState(user.phone || '');
  const [review, setReview] = useState(false);
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const heading = useRef(null);
  const shippingAddress = useSaved ? saved : address.trim();
  const contactPhone = phone.replace(/[\s()-]/g, '');
  const [code,setCode]=useState('');
  const [deal,setDeal]=useState(null);
  const [checking,setChecking]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    accountApi('offer',{signal:controller.signal}).then(setDeal)
      .catch(err=>{if(!controller.signal.aborted)setError(err.message);})
      .finally(()=>{if(!controller.signal.aborted)setChecking(false);});
    return ()=>controller.abort();
  },[]);
  async function apply(value) {
    setChecking(true);
    setError('');
    try {
      const result=await accountApi('offer?code='+encodeURIComponent(value.trim()));
      setDeal(result);
      setCode('');
    } catch(err) { setError(err.message); }
    finally { setChecking(false); }
  }
  const amount = Number(order?.total ?? (deal ? items.reduce((sum,item)=>
    sum+Math.round(Math.round(Number(item.price)*100)*(100-deal.percent)/100)*item.quantity,0)/100 : total));
  useEffect(() => { heading.current?.focus(); }, [review]);

  function continueToPayment(event) {
    event.preventDefault();
    if (!shippingAddress) return setError('Enter your delivery address.');
    if (!/^\+?\d{7,15}$/.test(contactPhone)) return setError('Enter a phone number with 7 to 15 digits.');
    setError('');
    setReview(true);
  }

  async function pay() {
    if (busy) return;
    setBusy(true);
    setError('');
    const headers = { Authorization: 'Bearer ' + localStorage.getItem('token') };
    try {
      let pending = order;
      if (!pending) {
        const response = await fetch(API + '/api/orders', {
          method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: items.map(({ id, productId, option, price, quantity }) => ({ id:productId??id, option, price, quantity })),
            shippingAddress, contactPhone, coupon:deal?.code, percent:deal?.percent || 0,
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Could not create the order.');
        pending = data;
        setOrder(data);
        if (Math.round(Number(data.total) * 100) !== Math.round(amount * 100)) {
          setError('The order total changed. Review the updated amount before paying.');
          setBusy(false);
          return;
        }
      }
      const response = await fetch(API + '/api/orders/' + pending.id + '/pay', { method: 'POST', headers });
      const payment = await response.json();
      if (payment.reference && response.status === 409) {
        navigate(paymentPath(payment.reference));
        return;
      }
      if (!response.ok || !payment.authorizationUrl) throw new Error(payment.message || 'Payment could not start.');
      rememberCart(user.id, pending.id, items);
      window.location.assign(payment.authorizationUrl);
    } catch (err) {
      setError(err.message || 'Please check your orders before retrying.');
      setBusy(false);
    }
  }

  return <ShopFrame>
    <main className="jp-delivery">
      <h1>Checkout</h1>
      <ol aria-label="Checkout steps">
        <li><Link to="/cart"><b>✓</b> Cart</Link></li>
        <li aria-current={!review ? 'step' : undefined}><b>{review ? '✓' : '2'}</b> Delivery</li>
        <li aria-current={review ? 'step' : undefined}><b>3</b> Payment</li>
      </ol>
      <div className="delivery-grid">
        <div className="delivery-panel">
          <h2 ref={heading} tabIndex={-1}>{review ? 'Payment method' : 'Delivery details'}</h2>
          {!review ? <form id="delivery-form" onSubmit={continueToPayment}>
            <fieldset>
              <legend>Delivery address</legend>
              {saved && <div className="delivery-options">
                <label><input type="radio" name="address" checked={useSaved} onChange={() => setUseSaved(true)} />
                  <span>Saved address<small>{saved}</small></span></label>
                <label><input type="radio" name="address" checked={!useSaved} onChange={() => setUseSaved(false)} />
                  Use another address</label>
              </div>}
              {book.length > 1 && useSaved && <select className="form-select mt-3" aria-label="Saved delivery address"
                value={selected} onChange={e => setSelected(Number(e.target.value))}>
                {book.map((entry, i) => <option key={i} value={i}>{entry.label} · {entry.address}</option>)}
              </select>}
              {!useSaved && <textarea aria-label="Delivery address" placeholder="Street, city and state"
                rows="3" autoComplete="street-address" required value={address} onChange={e => setAddress(e.target.value)} />}
            </fieldset>
            <label htmlFor="delivery-phone">Contact phone</label>
            <input type="tel" id="delivery-phone" autoComplete="tel" required placeholder="0800 000 0000"
              value={phone} onChange={e => setPhone(e.target.value)} />
            <fieldset>
              <legend>Delivery method</legend>
              <div className="delivery-options">
                <label><input type="radio" checked readOnly /><span>Standard delivery</span>
                  <strong>{currency.format(0)}</strong></label>
              </div>
            </fieldset>
            {error && <p className="alert alert-danger" role="alert">{error}</p>}
            <button className="btn jp-btn">Continue to payment</button>
          </form> : <>
            <div className="delivery-options">
              <label><input type="radio" readOnly checked />
                <span>Paystack secure payment<small>Choose your preferred payment method on Paystack.</small></span>
              </label>
            </div>
            {!order && <div className="my-3">
              <label htmlFor="coupon">Coupon code</label>
              <div className="input-group">
                <input className="form-control" id="coupon" maxLength={24} value={code} disabled={checking || busy}
                  onChange={e=>setCode(e.target.value)} />
                <button type="button" className="btn btn-outline-success" disabled={checking || busy}
                  onClick={()=>apply(code)}>Apply</button>
              </div>
              {deal && <p role="status">{deal.code} · {deal.percent}% off {deal.flash ? '· Flash sale' :
                <button type="button" className="btn btn-link" disabled={checking || busy} onClick={()=>apply('')}>Remove</button>}</p>}
            </div>}
            <h3>Delivery address</h3>
            <p>{shippingAddress} · {contactPhone}</p>
            <p>Standard delivery</p>
            {!order && <button className="btn btn-outline-success" disabled={busy}
              onClick={() => { setReview(false); setError(''); }}>Edit delivery details</button>}
            {order && <p>Order #{order.id} · <Link to="/orders">View orders</Link></p>}
            {error && <p role="alert" className="alert alert-danger">{error}</p>}
          </>}
        </div>
        <Summary items={items} subtotal={total} total={amount} review={review} busy={busy || checking} pay={pay} />
      </div>
    </main>
  </ShopFrame>;
}
