import {photoSrc} from './productPhotos.js';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { API } from '../api.js';
import {BuyerTools} from './Hub'
import ProductImage from './ProductImage.jsx';
import './ProductDetail.css';

const naira = value => '₦' + Number(value).toLocaleString('en-NG');

function Reviews({ reviews }) {
  return <section className="pd-reviews">
    <h2>Customer reviews</h2>
    {reviews.length ? <>
      <strong>★ {(reviews.reduce((sum, r) => sum + Number(r.rating), 0) / reviews.length).toFixed(1)} / 5</strong>
      {reviews.map((r, index) => <blockquote key={r.id ?? index}>
        <b>{r.rating} / 5</b> {r.comment}
        <cite>{r.author || 'Customer'}</cite>
      </blockquote>)}
    </> : <p>No reviews available for this product.</p>}
  </section>;
}

export default function ProductDetail({ id, products, categories, saved, toggle, renderCard }) {
  const { items, addItem } = useCart();
  const [product, setProduct] = useState(null);
  const [choice,choose]=useState('');
  const [photo, setPhoto] = useState(0);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch(API + '/api/products/' + encodeURIComponent(id), { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(response.status === 404
          ? 'Product not found.' : 'Could not load this product.');
        return response.json();
      })
      .then(data => {
        if (!controller.signal.aborted) setProduct(data);
      })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [id, retry]);

  if (!product) return <main className="py-5">
    {error ? <><p role="alert">{error}</p>
      <button className="btn jp-btn me-3" onClick={() => { setError(''); setRetry(retry + 1); }}>Try again</button>
      <Link to="/?browse=1">Back to products</Link></> : <p role="status">Loading product…</p>}
  </main>;

  const option=product.options?.find(o=>o.label===choice)||product.options?.find(o=>o.stock)||product.options?.[0];
  const p = {...product,...option};
  const cartId=option?p.id+':'+option.label:p.id;
  const inCart = items.find(item => item.id === cartId)?.quantity || 0;
  const available = Math.max(0, Number(p.stock) - inCart);
  const amount = Math.min(quantity, available);
  const savings = Number(p.old_price) - Number(p.price);
  const liked = saved.includes(p.id);
  const category = categories?.find(c => c.name === p.category);
  const others = products.filter(item => item.id !== p.id);
  const related = others.filter(item => item.category === p.category);
  const reviews = Array.isArray(p.reviews) ? p.reviews.filter(r => r.rating >= 1 && r.rating <= 5) : [];

  function add() {
    if (!amount) return;
    addItem({...p,id:cartId,productId:p.id,option:option?.label,name:option?p.name+' · '+option.label:p.name}, amount);
    setMessage(amount + (amount === 1 ? ' item' : ' items') + ' added to cart.');
    setQuantity(1);
  }

  return <main className="pd">
    <div className="pd-path">
      <Link to="/">Home</Link> / <Link to={'/?browse=1&category=' + encodeURIComponent(category?.slug || '')}>
        {p.category}</Link> / {p.name}
    </div>
    <div className="pd-main">
      <div>
        <div className="pd-art"><ProductImage product={{ ...p, image_url: p.gallery?.[photo] || p.image_url }} /></div>
        {p.gallery?.length > 1 && <div className="pd-gallery">
          {p.gallery.map((src,i) => <button key={src} aria-label={'Show photo ' + (i+1)} aria-pressed={photo===i}
            onClick={() => setPhoto(i)}><img src={photoSrc(src)} alt="" /></button>)}
        </div>}
      </div>
      <div className="pd-info">
        <span className="pd-stock">{p.stock > 0 ? p.stock + ' in stock' : 'Out of stock'}</span>
        <h1>{p.name}</h1>
        {p.shop&&<Link to={'/store/'+p.shop}>Visit seller’s store →</Link>}
        {p.brand && <p>{p.brand}</p>}
        <strong className="pd-price">{naira(p.price)}</strong>
        {savings > 0 && <div className="pd-saving"><del>{naira(p.old_price)}</del> Save {naira(savings)}</div>}
        {p.variation && <p>{p.variation}</p>}
        <p>{p.description}</p>
        {option&&<label>Choose option <select className="form-select" value={option.label} onChange={e=>{choose(e.target.value);setQuantity(1);setMessage('')}}>{p.options.map(o=><option key={o.label} value={o.label}>{o.label} · {naira(o.price)} · {o.stock} left</option>)}</select></label>}
        <div className="pd-qty">
          Quantity
          <button disabled={amount <= 1} aria-label="Decrease quantity" onClick={() => setQuantity(amount - 1)}>−</button>
          <output>{amount}</output>
          <button disabled={amount >= available} aria-label="Increase quantity" onClick={() => setQuantity(amount + 1)}>+</button>
        </div>
        <div className="pd-actions">
          <button className="btn jp-btn" disabled={!available} onClick={add}>
            {available ? 'Add to cart' : p.stock > 0 ? 'All stock in cart' : 'Sold out'}
          </button>
          <button className="btn pd-save" aria-pressed={liked} onClick={() => toggle(p.id)}>
            {liked ? '♥ Saved' : '♡ Wishlist'}
          </button>
        </div>
        <BuyerTools product={p} option={option?.label||''} refresh={()=>setRetry(n=>n+1)}/>
        <div className="pd-feedback"><span role="status">{message}</span> <Link to="/cart">View cart →</Link></div>
      </div>
    </div>
    <div className="pd-bottom">
      <Reviews reviews={reviews} />
      {others.length > 0 && <section>
        <h2>{related.length ? 'Related products' : 'More products'}</h2>
        <div className="jp-grid">{(related.length ? related : others).slice(0, 3).map(renderCard)}</div>
      </section>}
    </div>
  </main>;
}
