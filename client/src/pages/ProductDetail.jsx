import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { API } from '../api.js';

export default function ProductDetail() {
  const { id } = useParams();
  const { addItem } = useCart();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError('');
    fetch(`${API}/api/products/${id}`)
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (ok) setProduct(data);
        else setError(data.message);
      })
      .catch(() => setError('Could not reach the server.'))
      .finally(() => setLoading(false));
  }, [id]);

  function handleAdd() {
    addItem(product);
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  if (loading) return <main className="container py-4"><p>Loading...</p></main>;

  if (error) {
    return (
      <main className="container py-4">
        <div className="alert alert-danger">{error}</div>
        <Link to="/">Back to products</Link>
      </main>
    );
  }

  const discount = product.old_price
    ? Math.round((1 - Number(product.price) / Number(product.old_price)) * 100)
    : 0;

  return (
    <main className="container py-4">
      <p className="small">
        <Link to="/">Home</Link> / {product.category} / {product.name}
      </p>
      <div className="row g-4">
        <div className="col-md-6">
          <div className="jp-card d-flex align-items-center justify-content-center"
            style={{ height: 320, background: 'var(--jp-sand)' }}>
            <span className="text-muted">Product image</span>
          </div>
        </div>
        <div className="col-md-6">
          <h1 className="h3">{product.name}</h1>
          {product.brand && <p className="mb-1">Brand: {product.brand}</p>}
          <div className="my-3">
            <span className="jp-price fs-3">₦{Number(product.price).toLocaleString()}</span>
            {product.old_price && (
              <>
                <span className="text-decoration-line-through ms-2">
                  ₦{Number(product.old_price).toLocaleString()}
                </span>
                <span className="badge bg-danger ms-2">-{discount}%</span>
              </>
            )}
          </div>
          <p>{product.description}</p>
          <p className="small">
            {product.stock > 0 ? `${product.stock} in stock` : 'Out of stock'}
          </p>
          <button className="btn jp-btn px-4" onClick={handleAdd} disabled={product.stock === 0}>
            {added ? 'Added to cart' : 'Add to cart'}
          </button>
          <Link to="/cart" className="btn btn-outline-secondary ms-2">View cart</Link>
        </div>
      </div>
    </main>
  );
}