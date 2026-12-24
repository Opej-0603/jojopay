import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import ProductImage from './ProductImage.jsx';
import './Cart.css';

const currency = new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const money = value => currency.format(value);

function CartRow({ item }) {
  const { updateQuantity, removeItem } = useCart();
  const { id, name, price, quantity, stock } = item;
  return <article className="cart-row">
    <Link className="cart-photo" to={`/products/${item.productId??id}`} aria-label={'View ' + name}>
      <ProductImage product={item} />
    </Link>
    <div className="cart-info">
      <Link to={`/products/${item.productId??id}`}>{name}</Link>
      <strong>{money(price)}{quantity > 1 && ' each'}</strong>
      <button aria-label={'Remove ' + name} onClick={() => removeItem(id)}>Remove</button>
    </div>
    <div className="cart-step" role="group" aria-label={'Quantity for ' + name}>
      <button aria-label={'Decrease quantity of ' + name} disabled={quantity <= 1}
        onClick={() => updateQuantity(id, quantity - 1)}>−</button>
      <output>{quantity}</output>
      <button aria-label={'Increase quantity of ' + name} disabled={quantity >= stock}
        onClick={() => updateQuantity(id, quantity + 1)}>+</button>
    </div>
  </article>;
}

function OrderSummary() {
  const { items, total } = useCart();
  const { user } = useAuth();
  return <aside className="cart-panel cart-summary">
    <h2>Order summary</h2>
    {items.map(item => <div key={item.id} className="cart-line">
      <ProductImage product={item} />
      <span>{item.name} × {item.quantity}</span>
      <strong>{money(item.price * item.quantity)}</strong>
    </div>)}
    <div className="cart-cost"><span>Subtotal</span><strong>{money(total)}</strong></div>
    <div className="cart-cost"><span>Delivery</span><span>At checkout</span></div>
    <div className="cart-cost cart-total" aria-live="polite"><span>Total</span><strong>{money(total)}</strong></div>
    <Link className="btn jp-btn" to={user ? '/checkout' : '/login'} state={user ? null : { fromCart: true }}>
      Proceed to checkout
    </Link>
    {!user && <small>Sign in to combine these items with your account cart and review your order.</small>}
  </aside>;
}

export default function Cart() {
  const { items, count } = useCart();
  return <main className="jp-cart">
    <h1>Shopping cart</h1>
    {items.length ? <>
      <p aria-live="polite">{count} {count === 1 ? 'item' : 'items'} ready to order</p>
      <div className="cart-layout">
        <section className="cart-panel">
          <h2>Your items</h2>
          {items.map(item => <CartRow key={item.id} item={item} />)}
        </section>
        <OrderSummary />
      </div>
    </> : <div className="cart-panel cart-empty">
      <h2>Your cart is empty</h2>
      <p>Browse products or pick something from your wishlist.</p>
      <Link to="/?browse=1&view=saved">View wishlist →</Link>
    </div>}
    <Link className="cart-back" to="/?browse=1">Continue shopping</Link>
  </main>;
}
