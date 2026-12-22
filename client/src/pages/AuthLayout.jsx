import ShopFrame from './ShopFrame.jsx';
import './AuthLayout.css';

export default function AuthLayout({ title, subtitle, children }) {
  return <ShopFrame>
    <main className="jp-auth">
      <aside className="auth-brand">
        <img className="auth-logo" src="/shop/logo.png" alt="JojoPay" />
        <p>A better way<br />to shop.</p>
        <span>Discover everyday essentials and shop with confidence.</span>
        <img className="auth-art" src="/shop/hero.jpeg" alt="" />
      </aside>
      <div className="auth-panel">
        <h1>{title}</h1>
        <p>{subtitle}</p>
        {children}
      </div>
    </main>
  </ShopFrame>;
}
