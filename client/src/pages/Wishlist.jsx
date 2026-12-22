import { useState } from 'react';
import { Link } from 'react-router-dom';
import Card from './ProductCard.jsx';
import './Wishlist.css';

export default function Wishlist({ products, saved, toggle, status, retryButton }) {
  const [removed, setRemoved] = useState(null);
  const [order, setOrder] = useState('recent');
  const catalog = new Map(products.map(product => [product.id, product]));
  const matches = saved.map(id => catalog.get(id)).filter(Boolean).reverse();
  if (order === 'low') matches.sort((a, b) => a.price - b.price);
  if (order === 'high') matches.sort((a, b) => b.price - a.price);
  const missing = saved.length - matches.length;

  function remove(product) {
    toggle(product.id);
    setRemoved(product);
  }

  return <main className="jp-wishlist">
    <h1>Your wishlist</h1>
    <div className="wish-heading">
      <p>Keep everything you love in one place.</p>
      {status === 'ready' && matches.length > 0 && <div>
        <span aria-live="polite">{matches.length} {matches.length === 1 ? 'product' : 'products'}</span>
        {matches.length > 1 && <select aria-label="Sort wishlist" value={order}
          onChange={event => setOrder(event.target.value)}>
          <option value="recent">Recently saved</option>
          <option value="low">Price: Low to high</option>
          <option value="high">Price: High to low</option>
        </select>}
      </div>}
    </div>
    {removed && !saved.includes(removed.id) && <div className="wish-notice" role="status">
      {removed.name} removed.
      <button onClick={() => { toggle(removed.id); setRemoved(null); }}>Undo</button>
    </div>}
    {status === 'loading' && <p role="status">Loading your wishlist…</p>}
    {status === 'error' && <div role="alert">Could not load products. {retryButton}</div>}
    {status === 'ready' && <>
      {missing > 0 && <p role="status">Some saved items are unavailable in the catalogue.</p>}
      {!saved.length && <div className="wish-empty">
        <span aria-hidden="true">♡</span>
        <h2>Your wishlist is empty</h2>
        <p>Tap the heart on a product to save it here.</p>
      </div>}
      {matches.length > 0 && <div className="jp-grid">
        {matches.map(product => <Card key={product.id} product={product} saved
          toggle={() => remove(product)} />)}
      </div>}
    </>}
    <Link className="wish-continue" to="/?browse=1">Continue shopping</Link>
  </main>;
}
