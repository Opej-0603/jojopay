import { useAuth } from './AuthContext.jsx';
import { createContext, useContext, useEffect, useState } from 'react';

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const { user } = useAuth();
  const key = user ? `cart-${user.id}` : 'cart-guest';
  const [items, setItems] = useState([]);
  const [loadedKey, setLoadedKey] = useState(null);

  useEffect(() => {
    const saved = localStorage.getItem(key);
    setItems(saved ? JSON.parse(saved) : []);
    setLoadedKey(key);
  }, [key]);

  useEffect(() => {
    if (loadedKey === key) {
      localStorage.setItem(key, JSON.stringify(items));
    }
  }, [items, key, loadedKey]);

  function addItem(product, quantity = 1) {
    if (!Number.isInteger(quantity) || quantity < 1 || !(product.stock > 0)) return;
    setItems((prev) => {
      const found = prev.find((i) => i.id === product.id);
      if (found) {
        return prev.map((i) =>
          i.id === product.id
            ? { ...i, price:Number(product.price), stock: product.stock, quantity: Math.min(i.quantity + quantity, product.stock) }
            : i
        );
      }
      return [
        ...prev,
        {
          id: product.id, productId: product.productId, option: product.option, image_url:product.image_url,
          name: product.name,
          price: Number(product.price),
          stock: product.stock,
          quantity: Math.min(quantity, product.stock),
        },
      ];
    });
  }

  // Only transfer guest items after a successful sign-in from the cart.
  function transferGuestCart(userId) {
    if (user || !items.length || userId == null) return;
    const target = 'cart-' + userId;
    const existing = JSON.parse(localStorage.getItem(target) || '[]');
    const merged = new Map(existing.map(item => [item.id, item]));
    for (const item of items) {
      const previous = merged.get(item.id);
      const quantity = Math.min(item.stock, item.quantity + (previous?.quantity || 0));
      merged.set(item.id, { ...item, quantity });
    }
    localStorage.setItem(target, JSON.stringify([...merged.values()]));
    localStorage.removeItem('cart-guest');
  }

  function removeItem(id) {
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  function updateQuantity(id, quantity) {
    if (quantity < 1) return removeItem(id);
    setItems((prev) =>
      prev.map((i) =>
        i.id === id ? { ...i, quantity: Math.min(quantity, i.stock) } : i
      )
    );
  }

  function clearCart() {
    setItems([]);
  }

  const count = items.reduce((sum, i) => sum + i.quantity, 0);
  const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);

  return (
    <CartContext.Provider
      value={{ ready: loadedKey === key, items, transferGuestCart, addItem, removeItem, updateQuantity, clearCart, count, total }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);