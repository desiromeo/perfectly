// Usage : node scripts/create-admin.js <utilisateur> <mot_de_passe> [admin|maries|gardien]
require('dotenv').config();
const db = require('../src/db'); const { hashPassword } = require('../src/auth');
const [u, p, role = 'admin'] = process.argv.slice(2);
if (!u || !p || p.length < 10) { console.error('Usage : node scripts/create-admin.js <user> <mot_de_passe_10+_car> [role]'); process.exit(1); }
db.prepare('INSERT INTO admins(username,hash,role) VALUES(?,?,?)').run(u, hashPassword(p), role);
console.log(`Compte ${role} "${u}" créé.`);
