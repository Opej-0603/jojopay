import { NoticeLabel, useNotices } from './NoticeCenter.jsx';
import { Link, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import ShopFrame from './ShopFrame.jsx';
import './Orders.css';
import './Account.css';

export default function AccountLayout({ title, subtitle, children }) {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname, search]);
  const {monitor}=useNotices();
  const links = [
    ...(monitor ? [['/monitor','Store monitor']] : []),
    ['/orders', 'Orders'], ['/spending','My spending'],
    ...(user?.role==='admin' ? [['/admin','Owner dashboard']] : []),
    ...(['seller','admin'].includes(user?.role) ? [['/seller','My store']] : []),
     ['/profile', 'Profile'], ['/addresses', 'Addresses'],
    ['/security', 'Security'], ['/notifications',<NoticeLabel/>], ['/support','Support'], ['/?browse=1&view=saved', 'Wishlist'],
    ...(user?.role === 'admin' ? [['/order-requests', 'Request inbox']] : []),
    ['/?browse=1', 'Continue shopping'],
  ];
  return <ShopFrame>
    <main className="jp-orders">
      <h1>{title}</h1><p>{subtitle}</p>
      <div className="order-layout">
        <aside className="order-panel">
          <h2>My account</h2>
          {links.map(([path, name]) => <Link key={path} to={path}
            aria-current={pathname === path ? 'page' : undefined}>{name}</Link>)}
        </aside>
        {children}
      </div>
    </main>
  </ShopFrame>;
}
