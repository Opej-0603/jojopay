import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { accountApi } from './accountApi.js';

const Context=createContext(null);
export const useNotices=()=>useContext(Context);

export function NoticeCenter({user,children}) {
  const [summary,setSummary]=useState({unread:0,monitor:false});
  const sequence=useRef(0);
  const refresh=useCallback(async()=>{
    if(!user) return;
    const run=++sequence.current;
    try {
      const data=await accountApi('notifications/summary');
      if(run===sequence.current) setSummary(data);
    } catch { /* Keep the previous count through temporary outages. */ }
  },[user?.id]);
  useEffect(()=>{
    if(!user) return;
    function check() { if(!document.hidden) refresh(); }
    check();
    const timer=setInterval(check,30000);
    window.addEventListener('focus',check);
    document.addEventListener('visibilitychange',check);
    return ()=>{
      sequence.current++;
      clearInterval(timer);
      window.removeEventListener('focus',check);
      document.removeEventListener('visibilitychange',check);
    };
  },[refresh]);
  return <Context.Provider value={{...summary,refresh}}>{children}</Context.Provider>;
}

export function NoticeLabel() {
  const {unread}=useNotices();
  return <span aria-live="polite">Notifications{unread>0 && <strong> ({unread})</strong>}</span>;
}

export function NoticeBell() {
  const {unread}=useNotices();
  return <Link to="/notifications" className="jp-bell" aria-label={'Notifications ('+unread+')'} title="Notifications">
    <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 10a7 7 0 0 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7M9 20q3 4 6 0M12 2v1"/>
    </svg>
    {unread>0 && <strong>({unread})</strong>}
  </Link>;
}
