import { API } from '../api.js';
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

  // A restored session must match the server before private pages can render.
  const [checking,setChecking]=useState(Boolean(user));
  const [offline,setOffline]=useState(false);
  useEffect(()=>{
    function sync(event) {
      if(event.key==='token' || event.key===null) window.location.reload();
    }
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[]);

  useEffect(()=>{
    if(!user) { setChecking(false); return; }
    const token=localStorage.getItem('token');
    const controller=new AbortController();
    let running=false;
    async function refresh() {
      if(running) return;
      running=true;
      try {
        const res=await fetch(API+'/api/auth/me',{cache:'no-store',signal:controller.signal,
          headers:{Authorization:'Bearer '+token}});
        if(controller.signal.aborted || token!==localStorage.getItem('token')) return;
        if(res.status===401 || res.status===403) return logout();
        if(!res.ok) throw new Error();
        const profile=await res.json();
        if(controller.signal.aborted || token!==localStorage.getItem('token')) return;
        if(String(profile.id)!==String(user.id)) return logout();
        if(profile.role!==user.role || checking) updateUser(profile);
        setChecking(false);
      } catch {
        if(!controller.signal.aborted && checking) setOffline(true);
      } finally { running=false; }
    }
    if(checking) refresh();
    const interval=setInterval(refresh,60000);
    window.addEventListener('focus',refresh);
    return ()=>{
      controller.abort();
      clearInterval(interval);
      window.removeEventListener('focus',refresh);
    };
  },[user?.id,user?.role,checking]);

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

  if(checking) return <main className="container py-5" role="status">{offline ?
    <>Could not verify your session. <button className="btn btn-outline-success" onClick={()=>window.location.reload()}>Retry</button>
      <button className="btn btn-link" onClick={logout}>Sign out</button></> : 'Checking your account…'}</main>;

  return (
    <AuthContext.Provider value={{ user, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);