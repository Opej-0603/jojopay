import GoogleButton from './GoogleButton.jsx';
import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import AccountLayout from './AccountLayout.jsx';
import { API } from '../api.js';

export default function Profile() {
  const { user, updateUser } = useAuth();
  const [form, setForm] = useState({ fullName: '', phone: '', address: '' });
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [linked,setLinked]=useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!user) return;
    fetch(`${API}/api/auth/me`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (ok) {
          setForm({
            fullName: data.full_name,
            phone: data.phone,
            address: data.address || '',
          });
          setEmail(data.email);
          setLinked(data.google_linked===true);
        } else {
          setError(data.message);
        }
      })
      .catch(() => setError('Could not reach the server.'))
      .finally(() => setLoading(false));
  }, [user?.id]);

  if (!user) return <Navigate to="/login" />;

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!/^\+?\d{7,15}$/.test(form.phone.replace(/[\s()-]/g, ''))) {
      setError('Enter a phone number with 7 to 15 digits.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${API}/api/auth/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message);
      } else {
        updateUser(data);
        setMessage('Profile saved.');
      }
    } catch {
      setError('Could not reach the server.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AccountLayout title="My profile" subtitle="Manage your personal information.">
      <div className="order-panel account-form">
      <h2>Personal details</h2>
      {loading && <p>Loading...</p>}
      {error && <div className="alert alert-danger">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}
      {!loading && email && (
        <form onSubmit={handleSubmit} className="mb-3">
          <div className="mb-3">
            <label htmlFor="email" className="form-label">Email</label>
            <input id="email" className="form-control" value={email} disabled />
            <div className="form-text">Your email is your login, so it cannot be changed here.</div>
          </div>
          <div className="mb-3">
            <label htmlFor="fullName" className="form-label">Full name</label>
            <input id="fullName" name="fullName" className="form-control"
              value={form.fullName} onChange={handleChange} required />
          </div>
          <div className="mb-3">
            <label htmlFor="phone" className="form-label">Phone number</label>
            <input id="phone" name="phone" type="tel" className="form-control"
              value={form.phone} onChange={handleChange} required />
          </div>
          <div className="mb-3">
            <label htmlFor="address" className="form-label">Default delivery address</label>
            <textarea id="address" name="address" rows="3" className="form-control"
              value={form.address} onChange={handleChange} />
          </div>
          <button className="btn jp-btn w-100" disabled={saving}>
            {saving ? 'Saving...' : 'Save profile'}
          </button>
        </form>
      )}
      {!loading && email && <section className="account-entry">
        <h2>Google sign-in</h2>
        {linked ? <p role="status">Google connected to {email}</p> : <>
          <p>To connect Google, choose the account for {email}.</p>
          <GoogleButton mode="link" onLinked={()=>setLinked(true)}/>
        </>}
      </section>}
      <Link to="/addresses">Manage saved addresses →</Link>
      </div>
    </AccountLayout>
  );
}