import { useLocation, useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function useSignIn() {
  const {transferGuestCart}=useCart();
  const {login}=useAuth();
  const navigate=useNavigate();
  const {state}=useLocation();
  return data=>{
    if(state?.fromCart) {
      try { transferGuestCart(data.user.id); }
      catch { throw new Error('Could not combine the carts. Check browser storage and try again.'); }
    }
    login(data);
    const home=data.user.role==='admin'?'/admin':data.user.role==='seller'?'/seller':'/';
    const destination=state?.payment?'/payment/callback?reference='+encodeURIComponent(state.payment)
      :state?.fromCart?'/checkout':state?.fromOrders?'/orders':home;
    navigate(destination,{replace:true});
  };
}
