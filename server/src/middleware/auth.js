import { accountRole } from '../access.js';
import { query } from '../db.js';
import jwt from 'jsonwebtoken';

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'Please log in.' });
  }

  try {
    const tokenUser = jwt.verify(token, process.env.JWT_SECRET);
    const result = await query(
      "SELECT id,email,role,session_version,jp_access FROM users WHERE id=$1",
      [tokenUser.id]
    );
    const row=result.rows[0];
    if (!row || row.jp_access!=='active' || row.session_version!==(tokenUser.session_version ?? 0)
        || accountRole(row)!==tokenUser.role) {
      return res.status(401).json({ message: 'Please log in again.' });
    }
    req.user={...tokenUser,id:row.id,role:accountRole(row)};
    res.set('Cache-Control','no-store');
    next();
  } catch (err) {
    res.status(401).json({ message: 'Your session is invalid or has expired.' });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You are not allowed to do this.' });
    }
    next();
  };
}