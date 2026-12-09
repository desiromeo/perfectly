const router = require('express').Router();
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { login, logout, need, audit, cookie, hashPassword } = require('../auth');

const READ = need('admin', 'maries'), WRITE = need('admin');
const newLinkId = () => crypto.randomBytes(24).toString('base64url');
const linkUrl = (id) => `${process.env.BASE_URL || ''}/i/${id}`;
const phoneOk = (p) => /^\+243\d{9}$/.test(p);
const int = (v, min, max) => (Number.isInteger(+v) && +v >= min && +v <= max ? +v : null);
const bad = (res, msg) => res.status(400).json({ error: msg });

router.post('/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false }), (req, res) => {
  const r = login(req.body?.username, req.body?.password);
  if (!r) return res.status(401).json({ error: 'Identifiants incorrects.' });
  res.setHeader('Set-Cookie', cookie(r.token, 86400));
  audit(r.admin, 'login'); res.json(r.admin);
});
router.post('/logout', (req, res) => { logout(req); res.setHeader('Set-Cookie', cookie('', 0)); res.json({ ok: true }); });
router.get('/me', need('admin', 'maries', 'gardien'), (req, res) => res.json(req.me));

// ---- Tables ----
const seats = `COALESCE(k.people, i.max_people)`;
router.get('/tables', READ, (req, res) => {
  const fam = db.prepare(`SELECT i.id, i.family, i.name, i.table_id, ${seats} AS people, k.adults, (k.id IS NOT NULL) AS ticket FROM invites i LEFT JOIN tickets k ON k.invite_id=i.id ORDER BY i.family, i.name`).all()
    .map((f) => { const kids = f.ticket ? f.people - f.adults : 0; return { ...f, kids, badge: kids ? (f.adults === 1 ? '+' : '−') : '' }; });
  const out = db.prepare('SELECT * FROM tables ORDER BY number').all().map((t) => {
    const families = fam.filter((f) => f.table_id === t.id);
    return { ...t, families, planned: families.reduce((n, f) => n + f.people, 0), kids: families.reduce((n, f) => n + f.kids, 0) };
  });
  res.json({ tables: out, unplaced: fam.filter((f) => !f.table_id) });
});
router.post('/tables', WRITE, (req, res) => {
  const { count, capacity, label = '' } = req.body, cap = int(capacity, 6, 12);
  if (!cap) return bad(res, 'Capacité : 6 à 12 chaises.');
  const n = int(count, 1, 50); if (!n) return bad(res, 'Nombre de tables : 1 à 50.');
  let next = db.prepare('SELECT COALESCE(MAX(number),0)+1 AS n FROM tables').get().n;
  for (let i = 0; i < n; i++) db.prepare('INSERT INTO tables(number,label,capacity) VALUES(?,?,?)').run(next++, n === 1 ? String(label).slice(0, 40) : '', cap);
  audit(req.me, 'tables.create', { count: n, capacity: cap }); res.status(201).json({ ok: true });
});
router.patch('/tables/:id', WRITE, (req, res) => {
  const cap = int(req.body.capacity, 6, 12); if (!cap) return bad(res, 'Capacité : 6 à 12 chaises.');
  db.prepare('UPDATE tables SET capacity=?, label=? WHERE id=?').run(cap, String(req.body.label || '').slice(0, 40), +req.params.id);
  audit(req.me, 'tables.update', { id: +req.params.id }); res.json({ ok: true });
});

// ---- Invités ----
const listInvites = () => db.prepare(
  `SELECT i.*, t.number AS table_number, l.id AS link_id, l.active AS link_active, l.attempts, (SELECT 1 FROM tickets k WHERE k.invite_id=i.id) AS has_ticket
   FROM invites i LEFT JOIN tables t ON t.id=i.table_id LEFT JOIN links l ON l.invite_id=i.id ORDER BY i.family, i.name`).all()
  .map((r) => ({ ...r, link: r.link_id ? linkUrl(r.link_id) : null, link_id: undefined }));

router.get('/invites', READ, (req, res) => res.json(listInvites()));

function readInvite(b) {
  const family = String(b.family || '').trim().slice(0, 60), name = String(b.name || '').trim().slice(0, 60);
  const phone = String(b.phone || '').replace(/\s/g, ''), max = int(b.max_people ?? 3, 1, 20);
  const table = b.table_id ? int(b.table_id, 1, 1e9) : null;
  if (family.length < 2 || name.length < 2) return { err: 'Famille et nom requis.' };
  if (!phoneOk(phone)) return { err: 'Numéro : +243 suivi de 9 chiffres.' };
  if (!max) return { err: 'Personnes : 1 à 20.' };
  return { family, name, phone, max, table };
}
router.post('/invites', need('admin', 'maries'), (req, res) => {
  const v = readInvite(req.body); if (v.err) return bad(res, v.err);
  try {
    const r = db.prepare('INSERT INTO invites(family,name,phone,table_id,max_people) VALUES(?,?,?,?,?)').run(v.family, v.name, v.phone, v.table, v.max);
    const id = newLinkId(); db.prepare('INSERT INTO links(id,invite_id) VALUES(?,?)').run(id, r.lastInsertRowid);
    audit(req.me, 'invite.create', { id: Number(r.lastInsertRowid), family: v.family }); res.status(201).json({ id: Number(r.lastInsertRowid), link: linkUrl(id) });
  } catch (e) { bad(res, 'Table introuvable.'); }
});
router.patch('/invites/:id', WRITE, (req, res) => {
  const v = readInvite(req.body); if (v.err) return bad(res, v.err);
  db.prepare('UPDATE invites SET family=?,name=?,phone=?,table_id=?,max_people=? WHERE id=?').run(v.family, v.name, v.phone, v.table, v.max, +req.params.id);
  audit(req.me, 'invite.update', { id: +req.params.id }); res.json({ ok: true });
});
router.delete('/tables/:id', WRITE, (req, res) => { db.prepare('DELETE FROM tables WHERE id=?').run(+req.params.id); audit(req.me, 'tables.delete', { id: +req.params.id }); res.json({ ok: true }); });
router.patch('/invites/:id/table', WRITE, (req, res) => {
  const t = req.body.table_id ? int(req.body.table_id, 1, 1e9) : null;
  if (t && !db.prepare('SELECT 1 FROM tables WHERE id=?').get(t)) return bad(res, 'Table introuvable.');
  db.prepare('UPDATE invites SET table_id=? WHERE id=?').run(t, +req.params.id); audit(req.me, 'invite.place', { id: +req.params.id, table: t }); res.json({ ok: true });
});
router.delete('/invites/:id', WRITE, (req, res) => {
  const id = +req.params.id, k = db.prepare('SELECT id FROM tickets WHERE invite_id=?').get(id);
  if (k) { db.prepare('DELETE FROM entries WHERE ticket_id=?').run(k.id); db.prepare('DELETE FROM tickets WHERE id=?').run(k.id); }
  db.prepare('DELETE FROM invites WHERE id=?').run(id); audit(req.me, 'invite.delete', { id }); res.json({ ok: true });
});
// Nouveau lien : l'ancien est supprimé (révoqué) ; le ticket et son QR ne changent pas
router.post('/invites/:id/link', WRITE, (req, res) => {
  const id = +req.params.id; if (!db.prepare('SELECT 1 FROM invites WHERE id=?').get(id)) return bad(res, 'Invité introuvable.');
  db.prepare('DELETE FROM links WHERE invite_id=?').run(id);
  const l = newLinkId(); db.prepare('INSERT INTO links(id,invite_id) VALUES(?,?)').run(l, id);
  audit(req.me, 'link.rotate', { invite: id }); res.json({ link: linkUrl(l) });
});

router.get('/stats', READ, (req, res) => res.json(db.prepare(
  `SELECT (SELECT COUNT(*) FROM invites) AS invites, (SELECT COALESCE(SUM(max_people),0) FROM invites) AS max_total,
          (SELECT COUNT(*) FROM tickets) AS tickets, (SELECT COALESCE(SUM(people),0) FROM tickets) AS people,
          (SELECT COALESCE(SUM(adults),0) FROM tickets) AS adults, (SELECT COUNT(*) FROM incidents WHERE status='open') AS incidents, (SELECT COUNT(DISTINCT ticket_id) FROM entries WHERE result='ok') AS entered`).get()));

// ---- Totaux buffet ----
const bump = (o, k, n) => (o[k] = (o[k] || 0) + n);
const blank = () => ({ families: 0, people: 0, adults: 0, kids: 0, drinks: {}, dishes: {}, meals: {}, drinks_surprise: 0 });
function addTo(a, k) {
  const kids = k.people - k.adults; a.families++; a.people += k.people; a.adults += k.adults; a.kids += kids;
  const dr = JSON.parse(k.drinks || '[]'), di = JSON.parse(k.dishes || '[]');
  dr.forEach((d) => bump(a.drinks, d, k.people)); di.forEach((d) => bump(a.dishes, d, k.people));
  bump(a.meals, k.meal_mode, k.people); if (!dr.length) a.drinks_surprise += k.people;
}
router.get('/totals', READ, (req, res) => {
  const rows = db.prepare('SELECT k.*, i.family, i.name, t.number AS tnum FROM tickets k JOIN invites i ON i.id=k.invite_id LEFT JOIN tables t ON t.id=i.table_id ORDER BY i.family').all();
  const total = blank(), byTable = {}, byFamily = [];
  rows.forEach((k) => {
    addTo(total, k); const key = k.tnum ?? 0; addTo((byTable[key] ||= blank()), k);
    const f = blank(); addTo(f, k);
    byFamily.push({ family: k.family, name: k.name, table: k.tnum, ...f, badge: f.kids ? (k.adults === 1 ? '+' : '−') : '' });
  });
  res.json({ total, byTable: Object.entries(byTable).map(([n, v]) => ({ table: +n || null, ...v })).sort((a, b) => (a.table ?? 999) - (b.table ?? 999)), byFamily });
});

// ---- Comptes (admin, mariés, gardien) ----
router.get('/accounts', WRITE, (req, res) => res.json(db.prepare('SELECT id,username,role,created_at FROM admins ORDER BY id').all()));
router.post('/accounts', WRITE, (req, res) => {
  const u = String(req.body.username || '').trim().toLowerCase(), pw = String(req.body.password || ''), role = req.body.role;
  if (!/^[a-z0-9._-]{3,30}$/.test(u)) return bad(res, 'Nom : 3 à 30 lettres ou chiffres, sans espace.');
  if (pw.length < 8) return bad(res, 'Mot de passe : 8 caractères minimum.');
  if (!['admin', 'maries', 'gardien'].includes(role)) return bad(res, 'Rôle invalide.');
  if (db.prepare('SELECT 1 FROM admins WHERE username=?').get(u)) return bad(res, 'Ce nom existe déjà.');
  db.prepare('INSERT INTO admins(username,hash,role) VALUES(?,?,?)').run(u, hashPassword(pw), role); audit(req.me, 'account.create', { u, role }); res.status(201).json({ ok: true });
});
router.delete('/accounts/:id', WRITE, (req, res) => {
  if (+req.params.id === req.me.id) return bad(res, 'Vous ne pouvez pas supprimer votre propre compte.');
  db.prepare('DELETE FROM admins WHERE id=?').run(+req.params.id); audit(req.me, 'account.delete', { id: +req.params.id }); res.json({ ok: true });
});

// ---- Gardien : saisie du code du ticket ----
const GUARD = need('gardien', 'admin');
const normCode = (c) => { const x = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return x.length === 12 ? x.replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3') : null; };
const lookup = (code) => db.prepare(`SELECT k.id, k.people, k.adults, k.status, i.family, i.name, t.number AS tnum, (SELECT at FROM entries e WHERE e.ticket_id=k.id AND e.result='ok' ORDER BY e.id LIMIT 1) AS entered_at
  FROM tickets k JOIN invites i ON i.id=k.invite_id LEFT JOIN tables t ON t.id=i.table_id WHERE k.code=?`).get(code);
const guardView = (k) => ({ status: k.status !== 'valid' ? 'revoked' : k.entered_at ? 'already' : 'ok', family: k.family, name: k.name, table: k.tnum, people: k.people, adults: k.adults, kids: k.people - k.adults, entered_at: k.entered_at });
const guardLimit = rateLimit({ windowMs: 60 * 1000, max: 40, standardHeaders: true, legacyHeaders: false });
router.post('/guard/check', GUARD, guardLimit, (req, res) => {
  const code = normCode(req.body.code), k = code && lookup(code);
  res.json(k ? guardView(k) : { status: 'unknown' });
});
router.post('/guard/enter', GUARD, guardLimit, (req, res) => {
  const code = normCode(req.body.code), k = code && lookup(code);
  if (!k) { db.prepare("INSERT INTO entries(ticket_id,guard_id,result) VALUES(NULL,?,'unknown')").run(req.me.id); return res.json({ status: 'unknown' }); }
  const v = guardView(k);
  db.prepare('INSERT INTO entries(ticket_id,guard_id,result) VALUES(?,?,?)').run(k.id, req.me.id, v.status === 'ok' ? 'ok' : v.status);
  res.json(v);
});

// ---- Incidents et journal ----
router.get('/incidents', READ, (req, res) => res.json(db.prepare("SELECT * FROM incidents ORDER BY (status='open') DESC, id DESC LIMIT 200").all()));
router.patch('/incidents/:id', WRITE, (req, res) => {
  const st = req.body.status; if (!['open', 'resolved', 'rejected'].includes(st)) return bad(res, 'Statut invalide.');
  db.prepare('UPDATE incidents SET status=? WHERE id=?').run(st, +req.params.id); audit(req.me, 'incident.' + st, { id: +req.params.id }); res.json({ ok: true });
});
router.get('/journal', WRITE, (req, res) => res.json(db.prepare('SELECT j.id,j.action,j.detail,j.at,a.username FROM journal j LEFT JOIN admins a ON a.id=j.admin_id ORDER BY j.id DESC LIMIT 100').all()));

// ---- Réglages du mariage ----
const KEYS = ['names', 'date_text', 'date_iso', 'place', 'address', 'admin_whatsapp'];
router.get('/settings', READ, (req, res) => res.json(Object.fromEntries(db.prepare('SELECT key,value FROM settings').all().map((r) => [r.key, r.value]))));
router.put('/settings', WRITE, (req, res) => {
  const b = req.body || {};
  if (b.admin_whatsapp !== undefined) {
    let d = String(b.admin_whatsapp).replace(/\D/g, ''); if (!d.startsWith('243')) d = '243' + d.replace(/^0/, '');
    if (d.length !== 12) return bad(res, 'Numéro WhatsApp invalide.'); b.admin_whatsapp = d;
  }
  KEYS.forEach((k) => { if (b[k] !== undefined) db.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)').run(k, String(b[k]).trim().slice(0, 200)); });
  audit(req.me, 'settings.update'); res.json({ ok: true });
});

module.exports = router;
