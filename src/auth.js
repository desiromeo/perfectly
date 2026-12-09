const crypto = require('crypto');
const db = require('./db');
const DAY = 24 * 3600 * 1000, sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

const hashPassword = (pw) => { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`; };
const checkPassword = (pw, stored = '') => {
  const [salt, h] = stored.split(':'); if (!salt || !h) return false;
  const a = Buffer.from(h, 'hex'), b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const login = (username, password) => {
  const a = db.prepare('SELECT * FROM admins WHERE username=?').get(String(username || ''));
  // calcul factice si l'utilisateur n'existe pas : même durée de réponse
  if (!a) { checkPassword('x', 'aa:bb'); return null; }
  if (!checkPassword(String(password || ''), a.hash)) return null;
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token), a.id, Date.now() + DAY);
  return { token, admin: { id: a.id, username: a.username, role: a.role } };
};
const readCookie = (req, n) => (req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).find(([k]) => k === n)?.[1];
const sessionOf = (req) => {
  const t = readCookie(req, 'sid'); if (!t) return null;
  db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now());
  return db.prepare('SELECT a.id,a.username,a.role FROM sessions s JOIN admins a ON a.id=s.admin_id WHERE s.token_hash=?').get(sha(t)) || null;
};
const logout = (req) => { const t = readCookie(req, 'sid'); if (t) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(t)); };
const cookie = (token, maxAge) => `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;

// roles : liste des rôles autorisés ; les écritures exigent du JSON (bloque les formulaires externes)
const need = (...roles) => (req, res, next) => {
  const me = sessionOf(req);
  if (!me) return res.status(401).json({ error: 'Connexion requise.' });
  if (!roles.includes(me.role)) return res.status(403).json({ error: 'Accès refusé.' });
  if (req.method !== 'GET' && !req.is('application/json')) return res.status(415).json({ error: 'JSON requis.' });
  req.me = me; next();
};
const audit = (me, action, detail) => db.prepare('INSERT INTO journal(admin_id,action,detail) VALUES(?,?,?)').run(me?.id ?? null, action, detail ? JSON.stringify(detail) : null);

module.exports = { hashPassword, login, logout, need, audit, cookie };
