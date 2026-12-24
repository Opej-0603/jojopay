import { NoticeBell, NoticeLabel, useNotices } from './NoticeCenter.jsx';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import './Home.css';

export function ShopNavbar({ categoryLink = '/?browse=1#filters', initialText = '', onSearch }) {
  const {monitor,operator}=useNotices();
  const { user, logout } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();
  const [text, setText] = useState(initialText);
  const browsing = categoryLink === '#filters';
  function search(q) {
    if (onSearch) onSearch(q);
    else navigate('/?browse=1&q=' + encodeURIComponent(q));
  }

  return <header><nav>
      <Link to="/">
        <img src="/shop/logo.png" alt="JojoPay" />
      </Link>
      <a href={categoryLink} onClick={() => {
        if (browsing) document.querySelector('.filter-toggle[aria-expanded="false"]')?.click();
      }}>Categories ▾</a>
      <form role="search" onSubmit={e => { e.preventDefault(); search(text.trim()); }}>
        <input type="search" aria-label="Search products" placeholder="Search products, brands and more…"
          value={text} onChange={e => setText(e.target.value)} />
        <button aria-label="Search">→</button>
      </form>
      <Link to="/orders">Orders</Link>
      <button onClick={() => navigate('/?browse=1&view=saved')}>Wishlist</button>
      <Link to="/cart" aria-live="polite">Cart ({count})</Link>
      {user && <NoticeBell/>}
      <details key={location.pathname+location.search}><summary>Account</summary><div>
        {user ? <>
          <Link to="/disputes">Disputes</Link>{(operator||user.role==='admin')&&<Link to="/operations">Operations</Link>}<Link to="/messages">Messages</Link><Link to="/profile">Profile</Link><Link to="/spending">My spending</Link>
          <Link to="/notifications"><NoticeLabel/></Link>{monitor && <Link to="/monitor">Store monitor</Link>}<Link to="/support">Help centre</Link>
          {user.role==='admin' && <Link to="/admin">Owner dashboard</Link>}
          {['admin','seller'].includes(user.role) && <><Link to="/seller">My store</Link><Link to="/studio">Seller tools</Link></>}
          <button onClick={logout}>Logout</button>
        </> : <><Link to="/login">Login</Link><Link to="/register">Register</Link></>}
      </div></details>
    </nav></header>;
}

export default function ShopFrame({children,categoryLink='/?browse=1#filters',initialText,onSearch}) {
  const browsing=categoryLink==='#filters';
  return <div className="jp-shop">
    <ShopNavbar {...{categoryLink,initialText,onSearch}}/>
    {children}
    <footer>JojoPay · <Link to="/about">About</Link> · <a href={categoryLink} onClick={() => {
        if (browsing) document.querySelector('.filter-toggle[aria-expanded="false"]')?.click();
      }}>Categories</a> · <Link to="/?compare=1">Compare</Link> · <Link to="/cart">Cart</Link> · <Link to="/support">Help centre</Link></footer>
  </div>;
}
