import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import ProductImage from './ProductImage.jsx';

export const discounted = p => Number(p.old_price) > Number(p.price);
const money = value => '₦' + Number(value).toLocaleString('en-NG');

export default function Card({ product: p, saved, toggle }) {
  const { items, addItem } = useCart();
  const full = items.some(item => item.id === p.id && item.quantity >= p.stock);
  return <article>
    <Link to={`/products/${p.id}`}>
      <ProductImage product={p} />
      {discounted(p) && <span className="jp-deal">Deal</span>}
      <small>{p.category}</small>
      <h3>{p.name}</h3>
    </Link>
    <button className="jp-heart" aria-label={saved ? 'Remove ' + p.name + ' from wishlist' : 'Save ' + p.name} aria-pressed={saved}
      onClick={toggle}>{saved ? '♥' : '♡'}</button>
    <strong>{p.options?.length?'From ':''}{money(p.price)}</strong>
    {p.rating&&<small>★ {Number(p.rating)} / 5</small>}
    {discounted(p) && <del>{money(p.old_price)}</del>}
    {p.options?.length ? <Link className="btn jp-btn" to={'/products/'+p.id}>Choose options</Link> : <button className="btn jp-btn" disabled={p.stock <= 0 || full} onClick={() => addItem(p)}>
      {p.stock <= 0 ? 'Sold out' : full ? 'All stock in cart' : 'Add to cart'}
    </button>}
  </article>;
}
