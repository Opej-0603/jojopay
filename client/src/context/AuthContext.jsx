import { createContext, useContext, useEffect, useState } from 'react';

const AuthContext = createContext(null);

function tokenExpiry(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).exp * 1000;
  } catch {
    return 0;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    if (!saved || !token || tokenExpiry(token) < Date.now()) {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      return null;
    }
    return JSON.parse(saved);
  });

  function login(data) {
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    setUser(data.user);
  }

  function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  }

  function updateUser(updated) {
    localStorage.setItem('user', JSON.stringify(updated));
    setUser(updated);
  }

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!user || !token) return;
    const msLeft = tokenExpiry(token) - Date.now();
    if (msLeft <= 0) {
      logout();
      return;
    }
    const timer = setTimeout(logout, msLeft);
    return () => clearTimeout(timer);
  }, [user]);

  return (
    <AuthContext.Provider value={{ user, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);