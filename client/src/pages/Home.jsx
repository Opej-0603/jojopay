import { useEffect, useState } from 'react';
import { useCart } from '../context/CartContext.jsx';
import { Link } from 'react-router-dom';
import { API } from '../api.js';

function Home() {
  const { addItem } = useCart();
  const [products, setProducts] = useState([]);
  const [error, setError] = useState('');
  const [categories, setCategories] = useState([]);
const [loading, setLoading] = useState(true);
const [text, setText] = useState('');
const [filters, setFilters] = useState({ q: '', category: '', sort: '' });

useEffect(() => {
  fetch(`${API}/api/categories`)
      .then((res) => res.json())
    .then(setCategories)
    .catch(() => {});
}, []);

useEffect(() => {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.sort) params.set('sort', filters.sort);

  setLoading(true);
  setError('');
  fetch(`${API}/api/products?${params}`)
    .then((res) => res.json())
    .then(setProducts)
    .catch(() => setError('Could not reach the server.'))
    .finally(() => setLoading(false));
}, [filters]);

function handleSearch(e) {
  e.preventDefault();
  setFilters({ ...filters, q: text.trim() });
}

  return (
    <main className="container py-4">
      <h1 className="h3 mb-3">Products</h1>
      {error && <div className="alert alert-danger">{error}</div>}
<form onSubmit={handleSearch} className="row g-2 mb-3">
<div className="col-12 col-md-5">
  <label htmlFor="search" className="visually-hidden">Search products</label>
  <input id="search" className="form-control" placeholder="Search products"
    value={text} onChange={(e) => setText(e.target.value)} />
</div>
<div className="col-6 col-md-3">
  <label htmlFor="category" className="visually-hidden">Category</label>
  <select id="category" className="form-select" value={filters.category}
    onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
    <option value="">All categories</option>
    {categories.map((c) => (
      <option key={c.id} value={c.slug}>{c.name}</option>
    ))}
  </select>
</div>
<div className="col-6 col-md-2">
  <label htmlFor="sort" className="visually-hidden">Sort by</label>
  <select id="sort" className="form-select" value={filters.sort}
    onChange={(e) => setFilters({ ...filters, sort: e.target.value })}>
    <option value="">Default</option>
    <option value="price_asc">Price: low to high</option>
    <option value="price_desc">Price: high to low</option>
    <option value="newest">Newest</option>
  </select>
</div>
<div className="col-12 col-md-2">
  <button className="btn jp-btn w-100">Search</button>
</div>
</form>
{!loading && !error && products.length === 0 && <p>No products found.</p>}
      
      <div className="row row-cols-2 row-cols-md-3 row-cols-lg-4 g-3">
        {products.map((p) => (
          <div className="col" key={p.id}>
            <div className="card jp-card h-100 p-3">
<h2 className="h6">
<Link to={`/products/${p.id}`} className="text-decoration-none">{p.name}</Link>
</h2>
              <p className="jp-price mb-1">₦{Number(p.price).toLocaleString()}</p>
              {p.old_price && (
                <p className="small text-decoration-line-through">
                  ₦{Number(p.old_price).toLocaleString()}
                </p>
              )}
<button className="btn jp-btn mt-auto" onClick={() => addItem(p)}>Add to cart</button>            </div>
          </div>
        ))}
      </div>
    </main>
  );
}

export default Home;