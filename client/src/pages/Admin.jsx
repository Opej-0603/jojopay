import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const API = 'http://localhost:5000';
const emptyForm = {
  name: '', brand: '', description: '', categoryId: '',
  price: '', oldPrice: '', stock: '',
};

const authHeaders = () => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${localStorage.getItem('token')}`,
});

export default function Admin() {
  const { user } = useAuth();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  function loadProducts() {
    fetch(`${API}/api/admin/products`, { headers: authHeaders() })
      .then((res) => res.json())
      .then((data) => setProducts(Array.isArray(data) ? data : []))
      .catch(() => setError('Could not reach the server.'));
  }

  useEffect(() => {
    if (!user) return;
    loadProducts();
    fetch(`${API}/api/categories`)
      .then((res) => res.json())
      .then(setCategories)
      .catch(() => {});
  }, [user]);

  if (!user) return <Navigate to="/login" />;
  if (!['admin', 'seller'].includes(user.role)) {
    return (
      <main className="container py-4">
        <div className="alert alert-warning">You do not have access to this page.</div>
      </main>
    );
  }

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');

    const body = {
      name: form.name,
      brand: form.brand,
      description: form.description,
      categoryId: Number(form.categoryId),
      price: Number(form.price),
      oldPrice: form.oldPrice === '' ? null : Number(form.oldPrice),
      stock: Number(form.stock),
    };

    const url = editingId
      ? `${API}/api/admin/products/${editingId}`
      : `${API}/api/admin/products`;

    try {
      const res = await fetch(url, {
        method: editingId ? 'PUT' : 'POST',
        headers: authHeaders(),
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message);
        return;
      }
      setMessage(editingId ? 'Product updated.' : 'Product added.');
      setForm(emptyForm);
      setEditingId(null);
      loadProducts();
    } catch {
      setError('Could not reach the server.');
    }
  }

  function startEdit(p) {
    setForm({
      name: p.name,
      brand: p.brand || '',
      description: p.description || '',
      categoryId: String(categories.find((c) => c.name === p.category)?.id ?? ''),      price: p.price,
      oldPrice: p.oldPrice || '',
      stock: p.stock,
    });
    setEditingId(p.id);
    setMessage('');
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEdit() {
    setForm(emptyForm);
    setEditingId(null);
  }

  async function handleDelete(p) {
    if (!window.confirm(`Delete "${p.name}"?`)) return;
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API}/api/admin/products/${p.id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) setError(data.message);
      else {
        setMessage(data.message);
        loadProducts();
      }
    } catch {
      setError('Could not reach the server.');
    }
  }

  return (
    <main className="container py-4">
      <h1 className="h3 mb-3">Manage products</h1>
      {error && <div className="alert alert-danger">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <form onSubmit={handleSubmit} className="jp-card p-3 mb-4">
        <h2 className="h5 mb-3">{editingId ? 'Edit product' : 'Add a product'}</h2>
        <div className="row g-3">
          <div className="col-md-6">
            <label htmlFor="name" className="form-label">Name</label>
            <input id="name" name="name" className="form-control"
              value={form.name} onChange={handleChange} required />
          </div>
          <div className="col-md-3">
            <label htmlFor="brand" className="form-label">Brand</label>
            <input id="brand" name="brand" className="form-control"
              value={form.brand} onChange={handleChange} />
          </div>
          <div className="col-md-3">
            <label htmlFor="categoryId" className="form-label">Category</label>
            <select id="categoryId" name="categoryId" className="form-select"
              value={form.categoryId} onChange={handleChange} required>
              <option value="">Choose...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="col-12">
            <label htmlFor="description" className="form-label">Description</label>
            <textarea id="description" name="description" rows="2" className="form-control"
              value={form.description} onChange={handleChange} />
          </div>
          <div className="col-md-4">
            <label htmlFor="price" className="form-label">Price (₦)</label>
            <input id="price" name="price" type="number" min="0" step="0.01"
              className="form-control" value={form.price} onChange={handleChange} required />
          </div>
          <div className="col-md-4">
            <label htmlFor="oldPrice" className="form-label">Old price (₦, optional)</label>
            <input id="oldPrice" name="oldPrice" type="number" min="0" step="0.01"
              className="form-control" value={form.oldPrice} onChange={handleChange} />
          </div>
          <div className="col-md-4">
            <label htmlFor="stock" className="form-label">Stock</label>
            <input id="stock" name="stock" type="number" min="0" step="1"
              className="form-control" value={form.stock} onChange={handleChange} required />
          </div>
        </div>
        <div className="mt-3 d-flex gap-2">
          <button className="btn jp-btn px-4">{editingId ? 'Save changes' : 'Add product'}</button>
          {editingId && (
            <button type="button" className="btn btn-outline-secondary" onClick={cancelEdit}>
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="table-responsive jp-card">
        <table className="table align-middle mb-0">
          <thead>
            <tr>
              <th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.category}</td>
                <td>₦{Number(p.price).toLocaleString()}</td>
                <td>{p.stock}</td>
                <td className="text-end">
                  <button className="btn btn-sm btn-outline-secondary me-2"
                    onClick={() => startEdit(p)}>Edit</button>
                  <button className="btn btn-sm btn-outline-danger"
                    onClick={() => handleDelete(p)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}