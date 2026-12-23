import { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { API } from '../api.js';
import useSignIn from './useSignIn.js';
import './GoogleButton.css';

let sdk;
function googleSdk() {
  if(window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if(!sdk) sdk=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';
    script.async=true;
    script.onload=()=>resolve(window.google.accounts.id);
    script.onerror=()=>{
      script.remove();
      sdk=null;
      reject(new Error('Could not load Google. Check your network or use email.'));
    };
    document.head.appendChild(script);
  });
  return sdk;
}

export default function GoogleButton({mode,initialPhone='',onLinked}) {
  const host=useRef(null);
  const navigate=useNavigate();
  const {state}=useLocation();
  const finish=useSignIn();
  const [attempt,setAttempt]=useState(0);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [pending,setPending]=useState(null);
  const [phone,setPhone]=useState('');
  const action=useRef(null);
  const linking=mode==='link';

  async function send(identity,contact) {
    setBusy(true);
    setError('');
    try {
      const headers={'Content-Type':'application/json'};
      if(linking) headers.Authorization='Bearer '+localStorage.getItem('token');
      const response=await fetch(API+'/api/auth/google/'+mode,{
        method:'POST',headers,body:JSON.stringify({...identity,phone:contact})
      });
      const data=await response.json();
      if(!response.ok) throw new Error(data.message || 'Google sign-in failed.');
      if(linking) return onLinked();
      if(data.pending) return navigate('/login',{replace:true,state:{...state,registered:true}});
      finish(data);
    } catch(err) {
      setPending(null);
      setError(err.message);
    } finally { setBusy(false); }
  }
  action.current=identity=>{
    if(busy || pending) return;
    if(mode==='register') {
      setPhone(initialPhone);
      setPending(identity);
    } else send(identity);
  };

  useEffect(()=>{
    const node=host.current;
    const controller=new AbortController();
    const {signal}=controller;
    async function render() {
      const response=await fetch(API+'/api/auth/google/config',{signal,cache:'no-store'});
      if(!response.ok) throw new Error('Google sign-in is unavailable. Please use email.');
      const {clientId,nonce}=await response.json();
      const google=await googleSdk();
      if(signal.aborted) return;
      google.initialize({client_id:clientId,nonce,auto_select:false,ux_mode:'popup',
        callback:({credential})=>{
          if(!signal.aborted && credential) action.current({credential,nonce});
        }});
      google.renderButton(node,{type:'standard',text:'continue_with',theme:'outline',
        size:'large',shape:'rectangular',width:Math.min(400,node.clientWidth),locale:'en'});
    }
    render().catch(err=>{if(!signal.aborted)setError(err.message);});
    return ()=>{controller.abort();node.replaceChildren();};
  },[attempt]);

  function retry() {
    setError('');
    setPending(null);
    setAttempt(n=>n+1);
  }
  return <div className="jp-google">
    <div ref={host} hidden={!!pending || busy || !!error}/>
    {busy && <div role="status">Checking your Google account…</div>}
    {error && <div role="alert">{error} <button type="button" className="btn btn-link" onClick={retry}>Try again</button></div>}
    {pending && !busy && <form onSubmit={e=>{e.preventDefault();send(pending,phone);}}>
      <label htmlFor="google-phone">Phone number for your orders</label>
      <input className="form-control" id="google-phone" type="tel" required autoComplete="tel"
        pattern={"[+]?[0-9]{7,15}"} placeholder="08000000000" value={phone}
        onChange={e=>setPhone(e.target.value.replace(/[\s()-]/g,''))}/>
      <small>Your buyer account will need store owner approval.</small>
      <div><button className="btn btn-success" type="submit">Complete registration</button>
        <button className="btn btn-link" type="button" onClick={retry}>Cancel</button></div>
    </form>}
    {!linking && <div className="google-divider">or use email</div>}
  </div>;
}
