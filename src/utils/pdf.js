const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const t = (s) => String(s ?? '').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '');
async function buildPdf({ event: e, invite: i, table, ticket: k, qr }) {
  const doc = await PDFDocument.create(), pg = doc.addPage([420, 595]);
  const f = await doc.embedFont(StandardFonts.Helvetica), b = await doc.embedFont(StandardFonts.HelveticaBold), m = await doc.embedFont(StandardFonts.CourierBold);
  const red = rgb(0.55, 0.05, 0.12), ink = rgb(0.2, 0.05, 0.07), grey = rgb(0.45, 0.35, 0.36);
  pg.drawRectangle({ x: 0, y: 455, width: 420, height: 140, color: red });
  pg.drawText('INVITATION', { x: 30, y: 560, size: 10, font: b, color: rgb(0.95, 0.81, 0.54) });
  pg.drawText(t(e.names), { x: 30, y: 520, size: 28, font: b, color: rgb(1, 0.97, 0.92) });
  pg.drawText(t(e.date_text), { x: 30, y: 492, size: 13, font: f, color: rgb(1, 0.97, 0.92) });
  pg.drawText(t([e.place, e.address].filter(Boolean).join(', ')), { x: 30, y: 472, size: 11, font: f, color: rgb(1, 0.97, 0.92) });
  const kids = k.people - k.adults, drinks = JSON.parse(k.drinks || '[]'), dishes = JSON.parse(k.dishes || '[]');
  const rows = [['Famille', i.family], ['Nom', i.name], ['Table', table ? 'Table ' + table : 'A confirmer'],
    ['Personnes', k.people + (kids ? ` (${k.adults} adulte(s), ${kids} enfant(s))` : '')],
    ['Boissons', drinks.length ? drinks.join(', ') : 'Surprise'], ['Repas', { traditionnel: 'Traditionnel', exterieur: 'Exterieur', mix: 'Mix', surprise: 'Surprise' }[k.meal_mode] + (dishes.length ? ' : ' + dishes.join(', ') : '')]];
  let y = 420; rows.forEach(([l, v]) => { pg.drawText(l, { x: 30, y, size: 10, font: f, color: grey }); pg.drawText(t(v).slice(0, 52), { x: 120, y, size: 12, font: b, color: ink }); y -= 22; });
  pg.drawLine({ start: { x: 30, y: 282 }, end: { x: 390, y: 282 }, thickness: 1, dashArray: [4, 4], color: grey });
  const img = await doc.embedPng(qr); pg.drawImage(img, { x: 120, y: 90, width: 180, height: 180 });
  pg.drawText(k.code, { x: 210 - m.widthOfTextAtSize(k.code, 16) / 2, y: 68, size: 16, font: m, color: ink });
  const note = 'Presentez ce QR code a l\'entree. Document personnel : ne pas partager.';
  pg.drawText(note, { x: 210 - f.widthOfTextAtSize(note, 9) / 2, y: 40, size: 9, font: f, color: grey });
  return doc.save();
}
module.exports = { buildPdf };
