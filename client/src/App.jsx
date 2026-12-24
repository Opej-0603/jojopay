import {Operations,Disputes} from './pages/Operations'
import {Studio,Store} from './pages/Studio'
import {Messages} from './pages/Hub'
import { NoticeCenter } from './pages/NoticeCenter.jsx';
import Monitor from './pages/Monitor.jsx';
import Spending from './pages/Spending.jsx';
import { About } from "./pages/Market.jsx";
import HelpPages from './pages/HelpPages.jsx';
import { Routes, Route, Outlet } from 'react-router-dom';
import Home from './pages/Home.jsx';
import Register from './pages/Register.jsx';
import Login from './pages/Login.jsx';
import { useAuth } from './context/AuthContext.jsx';
import {ShopNavbar} from './pages/ShopFrame.jsx';
import Checkout from './pages/Checkout.jsx';
import PaymentCallback from './pages/PaymentCallback.jsx';
import Orders from './pages/Orders.jsx';
import Admin from './pages/Admin.jsx';
import AccountPages from './pages/AccountPages.jsx';
import Profile from './pages/Profile.jsx';

function App() {
  const {user}=useAuth();
  return (
    <NoticeCenter key={user?.id || "guest"} user={user}>
      <Routes>
        <Route element={<><div className="jp-shop"><ShopNavbar/></div><Outlet/></>}>
          <Route path="/operations" element={<Operations/>}/>
          <Route path="/disputes" element={<Disputes/>}/>
          <Route path="/studio" element={<Studio/>}/>
          <Route path="/store/:slug" element={<Store/>}/>
          <Route path="/messages" element={<Messages/>}/>
        </Route>
        <Route path="/" element={<Home />} />
        <Route path="/register" element={<Register />} />
        <Route path="/login" element={<Login />} />
        <Route path="/cart" element={<Home cart />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/payment/callback" element={<PaymentCallback />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/products/:id" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/notifications" element={<HelpPages />} />
        <Route path="/support" element={<HelpPages support />} />
        <Route path="/monitor" element={<Monitor />} />
        <Route path="/spending" element={<Spending />} />
        <Route path="/seller" element={<Admin personal />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/addresses" element={<AccountPages page="addresses" />} />
        <Route path="/security" element={<AccountPages page="security" />} />
        <Route path="/order-requests" element={<AccountPages page="requests" />} />
        <Route path="/profile" element={<Profile />} />
      </Routes>
    </NoticeCenter>
  );
}

export default App;