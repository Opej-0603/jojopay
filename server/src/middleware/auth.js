import { query } from '../db.js';
import jwt from 'jsonwebtoken';

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'Please log in.' });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    const result = await query(
      "SELECT COALESCE((to_jsonb(users)->>'session_version')::int, 0) AS version FROM users WHERE id = $1",
      [req.user.id]
    );
    if (!result.rows.length || result.rows[0].version !== (req.user.session_version ?? 0)) {
      return res.status(401).json({ message: 'Please log in again.' });
    }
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