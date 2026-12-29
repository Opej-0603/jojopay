import { OAuth2Client } from 'google-auth-library';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { accountRole } from './access.js';

const migration=readFileSync(new URL('../db/migrations/039_google.sql',import.meta.url),'utf8');

// Both login methods use the same approval, suspension and session rules.
export function startSession(res,row) {
  if (row.jp_access==='suspended') {
    return res.status(403).json({
      message:'Your account is suspended. Contact the store owner.'
    });
  }
  const {id,full_name,email,phone,address,session_version}=row;
  const role=accountRole(row);
  const token=jwt.sign({id,role,session_version},process.env.JWT_SECRET,{expiresIn:'1d'});
  res.set('Cache-Control','no-store').json({user:{id,full_name,email,phone,address,role},token});
}

export function installGoogle(app,{query,requireAuth}) {
  const clientId=process.env.GOOGLE_CLIENT_ID?.trim();
  const google=new OAuth2Client();
  let ready;
  async function prepare() {
    const {rows}=await query("SELECT to_regclass('jojopay_private.google_used') AS installed");
    if (!rows[0].installed) await query(migration);
  }
  async function configured(req,res,next) {
    res.set('Cache-Control','no-store');
    if(!clientId) return res.status(503).json({message:'Google sign-in is not enabled.'});
    try {
      ready ??= prepare().catch(error=>{ready=null;throw error;});
      await ready;
      next();
    } catch(error) {
      console.error('Google setup failed. Check 039_google.sql',error.code);
      res.status(503).json({message:'Google sign-in is unavailable. Please try again later.'});
    }
  }
  app.get('/api/auth/google/config',configured,(req,res)=>{
    res.json({clientId,nonce:randomBytes(24).toString('hex')});
  });

  async function authenticate(req,res) {
    const {credential,nonce,phone}=req.body || {};
    const invalid=()=>res.status(401).json({message:'Google could not verify this sign-in. Please try again.'});
    if(typeof credential!=='string'||credential.length>8192||typeof nonce!=='string'||!/^[a-f0-9]{48}$/.test(nonce)) return invalid();
    let claims;
    try {
      const ticket=await google.verifyIdToken({idToken:credential,audience:clientId});
      claims=ticket.getPayload();
    } catch { return invalid(); }
    if(!claims?.sub || !claims.email || claims.email_verified!==true || claims.nonce!==nonce ||
       !Number.isFinite(claims.exp) || claims.exp*1000<=Date.now()) return invalid();
    const email=claims.email.trim().toLowerCase();
    if(!email || email.length>160) return invalid();
    try {
      const used=await query(`WITH expired AS (
        DELETE FROM jojopay_private.google_used WHERE expires_at<now()
      ) INSERT INTO jojopay_private.google_used(nonce,expires_at)
        VALUES ($1,to_timestamp($2)) ON CONFLICT DO NOTHING RETURNING nonce`,[nonce,claims.exp]);
      if(!used.rows.length) return invalid();

      if(req.user) {
        // Connecting an existing account requires its current JojoPay session.
        const result=await query(`UPDATE users SET google_subject=$1 WHERE id=$2 AND lower(email)=$3
          AND jp_access='active' AND session_version=$4 AND (google_subject IS NULL OR google_subject=$1)
          RETURNING id`,[claims.sub,req.user.id,email,req.user.session_version ?? 0]);
        if(!result.rows.length) return res.status(403).json({message:'Choose the Google account matching your JojoPay email.'});
        return res.json({linked:true});
      }
      const {rows}=await query(`SELECT id,full_name,email,phone,address,session_version,role,jp_access
        FROM users WHERE google_subject=$1`,[claims.sub]);
      if(rows.length) {
        if(rows[0].email.toLowerCase()!==email) return res.status(403).json({message:'Your Google email has changed. Contact support.'});
        return startSession(res,rows[0]);
      }
      const existing=await query('SELECT id FROM users WHERE lower(email)=$1',[email]);
      if(existing.rows.length) return res.status(409).json({message:'Log in with your password once, then connect Google in My profile.'});
      if(req.path!=='/api/auth/google/register') return res.status(404).json({message:'No linked account yet. Choose Create an account to register with Google.'});
      const contact=typeof phone==='string'?phone.replace(/[\s()-]/g,''):'';
      if(!/^\+?\d{7,15}$/.test(contact)) return res.status(400).json({message:'Enter a valid phone number.'});
      // A random, discarded password keeps the existing NOT NULL schema. Password reset remains available.
      const hash=await bcrypt.hash(randomBytes(32).toString('hex'),10);
      const name=(claims.name?.trim() || email.split('@')[0]).slice(0,120);
      const { rows: created } = await query(
        `INSERT INTO users(full_name,email,phone,password_hash,role,jp_access,google_subject)
         VALUES($1,$2,$3,$4,'buyer','active',$5)
         RETURNING id,full_name,email,phone,address,session_version,role,jp_access`,
        [name,email,contact,hash,claims.sub]
      );
      
      res.status(201);
      return startSession(res,created[0]);
    } catch(error) {
      if(error.code==='23505') return res.status(409).json({message:'Account already exists. Sign in again.'});
      console.error('Google sign-in failed',error.code);
      res.status(503).json({message:'Could not complete Google sign-in. Please try again.'});
    }
  }
  app.post('/api/auth/google/login',configured,authenticate);
  app.post('/api/auth/google/register',configured,authenticate);
  app.post('/api/auth/google/link',requireAuth,configured,authenticate);
}
