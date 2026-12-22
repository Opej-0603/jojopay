import { useState } from 'react';
import './Browse.css';

function Filters({ categories, filters, items, update, reset, retryButton }) {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const brands = [...new Set(items.map(p => p.brand).filter(Boolean))].sort();
  if (filters.brand && !brands.includes(filters.brand)) brands.push(filters.brand);
  const ratings = items.some(p => Number(p.rating) > 0);

  function apply(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (fields.max && Number(fields.min) > Number(fields.max)) {
      setError('Maximum price must be at least the minimum.');
      return;
    }
    setError('');
    update({ q: filters.q || '', sort: filters.sort || '', ...fields });
    setOpen(false);
    requestAnimationFrame(() => document.getElementById('results')?.focus());
  }

  return <aside id="filters">
    <div className="filter-heading"><h2>Filters</h2>
      <button className="filter-toggle" type="button" aria-expanded={open}
        aria-controls="filter-form" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Show filters'}</button>
      <button type="button" onClick={() => { setVersion(version + 1); setError(''); reset(); }}>Clear all</button>
    </div>
    {!categories && <p>Categories unavailable. {retryButton}</p>}
    <form id="filter-form" key={version} className={open ? "expanded" : ""} onSubmit={apply}>
      <fieldset><legend>Category</legend>
        {[{ slug: '', name: 'All categories' }, ...(categories || [])].map(c =>
          <label key={c.slug}><input type="radio" name="category" value={c.slug}
            defaultChecked={(filters.category || '') === c.slug} />{c.name}</label>)}
      </fieldset>
      <label className="brand">Brand
        <select name="brand" defaultValue={filters.brand || ''}>
          <option value="">All brands</option>
          {brands.map(b => <option key={b}>{b}</option>)}
        </select>
      </label>
      <fieldset><legend>Price range (₦)</legend>
        <div className="prices">
          <input type="number" name="min" aria-label="Minimum price" placeholder="Min" min="0"
            step="any" defaultValue={filters.min} />
          <input type="number" name="max" aria-label="Maximum price" placeholder="Max" min="0"
            step="any" defaultValue={filters.max} />
        </div>
        {error && <p role="alert">{error}</p>}
      </fieldset>
      <fieldset><legend>Availability</legend>
        <label><input name="stock" type="checkbox" value="1" defaultChecked={!!filters.stock} />In stock only</label>
      </fieldset>
      {ratings && <fieldset><legend>Rating</legend>
        <label><input type="checkbox" name="rating" value="4" defaultChecked={!!filters.rating} />4 stars and above</label>
      </fieldset>}
      <button className="btn jp-btn">Apply filters</button>
    </form>
  </aside>;
}

export default function Browse(props) {
  const { filters, mode, products, status, renderGrid, update, reset } = props;
  const [limit, setLimit] = useState(8);
  const count = products.length;
  return <main className="jp-browse">
    <h1>{mode === 'saved' ? 'Wishlist' : mode === 'deals' ? 'Flash sale' : 'Shop all products'}</h1>
    <p>Discover your next favourite. Search by category, brand, price and availability.</p>
    <div className="browse-layout">
      <Filters {...props} />
      <div id="results" tabIndex={-1}>
        <div className="jp-tools">
          <h2 aria-live="polite">{status === 'ready' ? count + (count === 1 ? ' product' : ' products') : 'Products'}</h2>
          {filters.q && <button onClick={() => update({ ...filters, q: '' })}>“{filters.q}” ×</button>}
          {mode !== 'all' && <button onClick={reset}>All products</button>}
          <select aria-label="Sort products" value={filters.sort || 'newest'}
            onChange={e => update({ ...filters, sort: e.target.value })}>
            <option value="newest">Sort: Newest first</option>
            <option value="price_asc">Price: Low to high</option>
            <option value="price_desc">Price: High to low</option>
          </select>
        </div>
        {renderGrid(limit)}
        {status === 'ready' && limit < count &&
          <button className="btn jp-btn more" onClick={() => setLimit(limit + 8)}>Load more</button>}
      </div>
    </div>
  </main>;
}
