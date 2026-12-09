// SQLite intégré à Node (>= 22.13) : aucune dépendance native à installer.
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const db = new DatabaseSync(process.env.DB_FILE || path.join(__dirname, '../data/app.db'));
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS admins(id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN('admin','maries','gardien')), created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tables(id INTEGER PRIMARY KEY, number INTEGER UNIQUE NOT NULL, label TEXT DEFAULT '', capacity INTEGER NOT NULL CHECK(capacity BETWEEN 2 AND 20));
CREATE TABLE IF NOT EXISTS invites(id INTEGER PRIMARY KEY, family TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
  table_id INTEGER REFERENCES tables(id) ON DELETE SET NULL, max_people INTEGER NOT NULL DEFAULT 3 CHECK(max_people BETWEEN 1 AND 20),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS links(id TEXT PRIMARY KEY, invite_id INTEGER NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
  active INTEGER NOT NULL DEFAULT 1, attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY, invite_id INTEGER UNIQUE NOT NULL REFERENCES invites(id), code TEXT UNIQUE NOT NULL,
  people INTEGER NOT NULL, adults INTEGER NOT NULL, has_children INTEGER NOT NULL DEFAULT 0, drinks TEXT, meal_mode TEXT, dishes TEXT,
  status TEXT NOT NULL DEFAULT 'valid', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY, ticket_id INTEGER REFERENCES tickets(id), guard_id INTEGER REFERENCES admins(id), result TEXT, at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT, phone TEXT, link_id TEXT, note TEXT, status TEXT DEFAULT 'open', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY, admin_id INTEGER, action TEXT NOT NULL, detail TEXT, at TEXT DEFAULT CURRENT_TIMESTAMP);
`);
// Réglages par défaut du mariage (modifiables dans l'administration)
const seed = db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)');
Object.entries({ names: 'Grâce & David', date_text: 'Samedi 13 mars 2027', date_iso: '2027-03-13T15:00', place: 'Salle Les Jardins', address: 'Gombe, Kinshasa', admin_whatsapp: '243969694779' }).forEach(([k, v]) => seed.run(k, v));
module.exports = db;
