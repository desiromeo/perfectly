const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const QRCode = require('qrcode');
const db = require('../db');
const menu = require('../data/menu');
const { normPhone, nameOk, makeProof, okProof, makeCode } = require('../utils/guest');
const { buildPdf } = require('../utils/pdf');

const settings = () => Object.fromEntries(db.prepare('SELECT key,value FROM settings').all().map((r) => [r.key, r.value]));
const eventInfo = ({ names, date_text, date_iso, place, address }) => ({ names, date_text, date_iso, place, address });
const findLink = (id) => db.prepare('SELECT i.*, l.active, t.number AS table_number FROM links l JOIN invites i ON i.id=l.invite_id LEFT JOIN tables t ON t.id=i.table_id WHERE l.id=?').get(String(id).slice(0, 64));
const view = (k) => k && { code: k.code, people: k.people, adults: k.adults, drinks: JSON.parse(k.drinks || '[]'), meal_mode: k.meal_mode, dishes: JSON.parse(k.dishes || '[]') };
const bad = (res, m, c = 400) => res.status(c).json({ error: m });
const allDishes = [...menu.meals.traditionnel, ...menu.meals.exterieur];

router.get('/menu', (req, res) => res.json({ drinks: menu.drinks, maxDrinks: menu.maxDrinks, meals: menu.meals }));
router.get('/invite/:id', (req, res) => res.json({ event: eventInfo(settings()) })); // même réponse pour tout lien : rien à deviner

router.post('/invite/:id/verify', rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false }), (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60), phone = normPhone(req.body?.phone);
  if (name.length < 2 || !phone) return bad(res, 'Entrez votre nom et un numéro valide.');
  const row = findLink(req.params.id);
  if (row && row.active && row.phone === phone && nameOk(name, row.name)) {
    return res.json({ ok: true, proof: makeProof(req.params.id), invite: { family: row.family, name: row.name, table: row.table_number, max_people: row.max_people },
      ticket: view(db.prepare('SELECT * FROM tickets WHERE invite_id=?').get(row.id)) });
  }
  // Inconnu : enregistré (sans doublon) pour que l'admin le voie, puis renvoyé vers WhatsApp
  const lid = String(req.params.id).slice(0, 64);
  if (!db.prepare("SELECT 1 FROM incidents WHERE kind='unknown' AND phone=? AND link_id=? AND status='open'").get(phone, lid))
    db.prepare("INSERT INTO incidents(kind,name,phone,link_id,note) VALUES('unknown',?,?,?,?)").run(name, phone, lid, row ? "Lien valide, identité différente de l'invité enregistré" : 'Lien inconnu');
  const s = settings();
  res.json({ ok: false, whatsapp: `https://wa.me/${s.admin_whatsapp}?text=${encodeURIComponent(`Bonjour, je suis ${name}. J'ai reçu une invitation mais je ne suis pas dans la liste.`)}` });
});

router.post('/invite/:id/ticket', (req, res) => {
  if (!okProof(req.params.id, req.get('x-proof'))) return bad(res, 'Session expirée, recommencez.', 401);
  const row = findLink(req.params.id); if (!row || !row.active) return bad(res, 'Lien invalide.', 403);
  const old = db.prepare('SELECT * FROM tickets WHERE invite_id=?').get(row.id);
  if (old) return res.json({ ticket: view(old) }); // un seul ticket par lien
  const b = req.body || {}, size = { seul: 1, couple: 2, famille: row.max_people }[b.mode];
  if (!size || size > row.max_people || (b.mode === 'famille' && row.max_people < 3)) return bad(res, 'Choix non autorisé pour cette invitation.');
  let adults = size;
  if (b.mode === 'famille' && b.kids) { adults = +b.adults; if (![1, 2].includes(adults) || adults >= size) return bad(res, "Nombre d'adultes invalide."); }
  const drinks = Array.isArray(b.drinks) ? b.drinks : [], dishes = Array.isArray(b.dishes) ? b.dishes : [];
  if (drinks.length > menu.maxDrinks || !drinks.every((d) => menu.drinks.includes(d)) || !dishes.every((d) => allDishes.includes(d)) || !['traditionnel', 'exterieur', 'mix', 'surprise'].includes(b.mealMode)) return bad(res, 'Choix de buffet invalide.');
  const code = makeCode();
  db.prepare('INSERT INTO tickets(invite_id,code,people,adults,has_children,drinks,meal_mode,dishes) VALUES(?,?,?,?,?,?,?,?)')
    .run(row.id, code, size, adults, adults < size ? 1 : 0, JSON.stringify(drinks), b.mealMode, JSON.stringify(dishes));
  res.status(201).json({ ticket: view(db.prepare('SELECT * FROM tickets WHERE invite_id=?').get(row.id)) });
});

router.get('/invite/:id/pdf', async (req, res) => {
  if (!okProof(req.params.id, req.get('x-proof'))) return bad(res, 'Session expirée.', 401);
  const row = findLink(req.params.id), k = row && db.prepare('SELECT * FROM tickets WHERE invite_id=?').get(row.id);
  if (!k) return bad(res, 'Pas de ticket.', 404);
  const pdf = await buildPdf({ event: settings(), invite: row, table: row.table_number, ticket: k, qr: await QRCode.toBuffer(k.code, { margin: 1, width: 400 }) });
  res.type('application/pdf').set('Content-Disposition', 'attachment; filename="ticket-invitation.pdf"').send(Buffer.from(pdf));
});

module.exports = router;
