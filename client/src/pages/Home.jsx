import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { API } from '../api.js';
import './Home.css';
import Browse from './Browse.jsx';

const samples = new Map([
  ['Sample Smartphone', 'phone'],
  ['Sample Sneakers', 'sneakers'],
]);
const discounted = p => Number(p.old_price) > Number(p.price);
const money = value => '₦' + Number(value).toLocaleString('en-NG');

async function list(path, signal) {
  const response = await fetch(API + '/api/' + path, { signal });
  if (!response.ok) throw new Error('Request failed');
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Invalid list');
  return rows;
}

const outlines = new Map([
  ['Sample Laptop', 'M9 12h46v32H9z M9 44l-6 8h58l-6-8 M16 19h32v18H16z'],
  ['Sample Earbuds', 'M24 28a10 10 0 1 1 0-16v34a3 3 0 0 1-6 0V30 M40 28a10 10 0 1 0 0-16v34a3 3 0 0 0 6 0V30'],
  ['Sample Blender', 'M18 7h28l-5 33H23z M45 12h10v15l-12 4 M22 40h20l4 17H18z M32 47v3 M21 17h8 M22 24h6'],
]);
const parcel = 'M6 18l26-13 26 13v29L32 60 6 47z M6 18l26 13 26-13 M32 31v29 M19 12l26 13v10';

function Card({ product: p, saved, toggle }) {
  const { addItem } = useCart();
  const image = samples.get(p.name);
  return <article>
    <Link to={`/products/${p.id}`}>
      {image ? <img src={`/shop/${image}.jpeg`} alt="" /> :
        <span className="jp-tile" aria-hidden="true"><svg viewBox="0 0 64 64" width="42%" fill="none" stroke="currentColor"
            strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
            <path d={outlines.get(p.name) || parcel} />
          </svg></span>}
      {discounted(p) && <span className="jp-deal">Deal</span>}
      <small>{p.category}</small>
      <h3>{p.name}</h3>
    </Link>
    <button className="jp-heart" aria-label={'Save ' + p.name} aria-pressed={saved}
      onClick={toggle}>{saved ? '♥' : '♡'}</button>
    <strong>{money(p.price)}</strong>
    {discounted(p) && <del>{money(p.old_price)}</del>}
    <button className="btn jp-btn" disabled={p.stock <= 0} onClick={() => addItem(p)}>
      {p.stock <= 0 ? 'Sold out' : 'Add to cart'}
    </button>
  </article>;
}

export default function Home() {
  const { user } = useAuth();
  const { search } = useLocation();
  return <Shop key={(user?.id ?? 'guest') + search} user={user} search={search} />;
}

function Shop({ user, search }) {
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const browsing = params.has('browse');
  const filters = Object.fromEntries(params);
  const mode = browsing ? filters.view || 'all' : 'home';
  const query = new URLSearchParams({
    q: filters.q || '', category: filters.category || '',
    sort: filters.sort || (browsing ? 'newest' : ''),
  }).toString();
  const { logout } = useAuth();
  const { count } = useCart();
  const key = 'jp-wishlist-' + (user?.id ?? 'guest');
  const [saved, setSaved] = useState(() => {
    try {
      const ids = JSON.parse(localStorage.getItem(key));
      return Array.isArray(ids) ? ids : [];
    } catch { return []; }
  });
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('loading');
  const [text, setText] = useState(filters.q || '');
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    list('categories', controller.signal).then(setCategories).catch(() => {
      if (!controller.signal.aborted) setCategories(null);
    });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    list('products?' + query, signal).then(rows => {
      if (!signal.aborted) {
        setItems(rows);
        setStatus('ready');
      }
    }).catch(() => { if (!signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [query, retry]);

  function toggle(id) {
    const next = saved.includes(id) ? saved.filter(x => x !== id) : [...saved, id];
    setSaved(next);
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { /* Keep this session usable when storage is blocked. */ }
  }

  function browse(next = {}, view = 'all') {
    const values = new URLSearchParams({ browse: '1', ...next });
    if (view !== 'all') values.set('view', view);
    for (const k of [...values.keys()]) if (!values.get(k)) values.delete(k);
    navigate('/?' + values);
  }

  const deals = items.filter(discounted);
  const sale = mode === 'deals' || (mode === 'home' && deals.length > 0);
  let visible = mode === 'saved' ? items.filter(p => saved.includes(p.id))
    : sale ? deals : items;
  if (browsing) {
    visible = visible.filter(p =>
      (!filters.brand || p.brand === filters.brand) &&
      (!filters.min || Number(p.price) >= Number(filters.min)) &&
      (!filters.max || Number(p.price) <= Number(filters.max)) &&
      (!filters.stock || p.stock > 0) &&
      (!filters.rating || Number(p.rating) >= 4));
  }
  const retryButton = <button onClick={() => setRetry(n => n + 1)}>Try again</button>;

  const renderGrid = limit => <>
        <div role="status">
          {status === 'loading' && 'Loading products…'}
          {status === 'error' && <>Could not load products. {retryButton}</>}
          {status === 'ready' && !visible.length && (mode === 'saved' && !saved.length ? 'Your wishlist is empty.' : 'No products found.')}
        </div>
        <div className="jp-grid">
          {status === 'ready' && visible.slice(0, limit).map(p =>
            <Card key={p.id} product={p} saved={saved.includes(p.id)} toggle={() => toggle(p.id)} />)}
        </div>
  </>;

  return <div className="jp-shop">
    <header><nav>
      <Link to="/">
        <img src="/shop/logo.png" alt="JojoPay" />
      </Link>
      <a href={browsing ? '#filters' : '#categories'} onClick={() => {
        if (browsing) document.querySelector('.filter-toggle[aria-expanded="false"]')?.click();
      }}>Categories ▾</a>
      <form role="search" onSubmit={e => { e.preventDefault(); browse({ ...filters, view: '', q: text.trim() }); }}>
        <input type="search" aria-label="Search products" placeholder="Search products, brands and more…"
          value={text} onChange={e => setText(e.target.value)} />
        <button aria-label="Search">→</button>
      </form>
      <Link to={user ? '/orders' : '/login'}>Orders</Link>
      <button onClick={() => browse({}, 'saved')}>Wishlist</button>
      <Link to="/cart" aria-live="polite">Cart ({count})</Link>
      <details><summary>Account</summary><div>
        {user ? <>
          <Link to="/profile">Profile</Link>
          {['admin','seller'].includes(user.role) && <Link to="/admin">Manage</Link>}
          <button onClick={logout}>Logout</button>
        </> : <><Link to="/login">Login</Link><Link to="/register">Register</Link></>}
      </div></details>
    </nav></header>
    {browsing ? <Browse {...{ filters, categories, status, retryButton, mode, renderGrid }}
      products={visible} items={items} update={next => browse(next, mode)} reset={() => browse()} /> : <main>
      <section className="jp-hero">
        <div>
          <h1>Find more.<br />Shop smarter.</h1>
          <p>Your marketplace for tech, fashion, home and more.</p>
          <button onClick={() => browse()}>Browse products</button>
        </div>
        <img src="/shop/hero.jpeg" alt="" />
      </section>
      <section id="categories">
        <h2>Shop by category</h2>
        <div className="jp-cats">
          {categories ? categories.map(c => <button key={c.id}
            aria-pressed={filters.category === c.slug}
            onClick={() => browse({ category: c.slug })}>{c.name}</button>)
            : <div>Categories unavailable. {retryButton}</div>}
        </div>
      </section>
      <section id="catalog" tabIndex={-1}>
        <div className="jp-tools">
          <h2>{mode === 'saved' ? 'Wishlist' : sale ? 'Flash sale' :
            categories?.find(c => c.slug === filters.category)?.name || 'Products'}</h2>
          {sale && status === 'ready' && deals.length > 0 &&
            <span>Up to {Math.max(...deals.map(p => Math.round(100 * (1 - p.price / p.old_price))))}% off</span>}
          {mode === 'home' && sale && <button onClick={() => browse({}, 'deals')}>View all deals →</button>}
          {(mode !== 'all' || filters.category || filters.q) && <button onClick={() => browse()}>All products</button>}
          <select aria-label="Sort products" value={filters.sort || ''}
            onChange={e => navigate('/?sort=' + e.target.value)}>
            <option value="">Default</option><option value="price_asc">Price ↑</option>
            <option value="price_desc">Price ↓</option><option value="newest">Newest</option>
          </select>
        </div>
        {renderGrid(6)}
      </section>
    </main>}
    <footer>JojoPay · <a href={browsing ? '#filters' : '#categories'} onClick={() => {
        if (browsing) document.querySelector('.filter-toggle[aria-expanded="false"]')?.click();
      }}>Categories</a> · <Link to="/cart">Cart</Link></footer>
  </div>;
}
