const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const id = location.pathname.split('/').pop(), S = { proof: '', inv: null, mode: null, kids: null, adults: null, drinks: [], dSur: false, meal: null, dishes: [], menu: null };
const MEAL = { traditionnel: 'Traditionnel', exterieur: 'Extérieur', mix: 'Mix', surprise: 'Surprise' };
const show = (n) => ['s0', 's1', 's2', 's3', 's4'].forEach((s) => ($('#' + s).hidden = s !== 's' + n));
const api = async (p, method = 'GET', body) => {
  const r = await fetch('/api/invite/' + id + p, { method, headers: { 'Content-Type': 'application/json', 'X-Proof': S.proof }, body: body && JSON.stringify(body) });
  if (!r.ok && r.headers.get('content-type')?.includes('pdf') === false) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'Erreur, réessayez.'); }
  return r;
};
const btn = (cls, text, data = {}) => { const b = Object.assign(document.createElement('button'), { className: cls, textContent: text }); Object.assign(b.dataset, data); return b; };

(async () => {
  const [ev, menu] = await Promise.all([fetch('/api/invite/' + id).then((r) => r.json()), fetch('/api/menu').then((r) => r.json())]);
  S.menu = menu; const e = ev.event;
  $('#names').textContent = e.names; $('#date').textContent = e.date_text; $('#place').textContent = [e.place, e.address].filter(Boolean).join(', ');
  if (e.date_iso) { $('#cal').hidden = false; $('#cal').onclick = () => {
    const f = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + 'T' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '00';
    const d = new Date(e.date_iso), end = new Date(d.getTime() + 5 * 3600e3);
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'DTSTART:' + f(d), 'DTEND:' + f(end), 'SUMMARY:Mariage ' + e.names, 'LOCATION:' + [e.place, e.address].join(' ').replace(/,/g, '\\,'), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'mariage.ics' }); a.click();
  }; }
  menu.drinks.forEach((n) => $('#drinks').append(btn('o', n, { n })));
  menu.meals.traditionnel.forEach((n) => $('#trd').append(btn('o', n, { n })));
  menu.meals.exterieur.forEach((n) => $('#ext').append(btn('o', n, { n })));
  Object.entries(MEAL).forEach(([m, l]) => $('#meals').append(btn('o', l, { m })));
})();

$('#b1').onclick = async () => {
  $('#e1').textContent = '';
  try {
    const d = await (await api('/verify', 'POST', { name: $('#name').value, phone: $('#phone').value })).json();
    if (d.error) throw new Error(d.error);
    if (!d.ok) { $('#wa').href = d.whatsapp; return show(0); }
    S.proof = d.proof; S.inv = d.invite; $('#hello').textContent = `Bonjour ${d.invite.name}`;
    $('#where').textContent = `Famille ${d.invite.family}` + (d.invite.table ? ` · Table ${d.invite.table}` : '');
    if (d.ticket) return done(d.ticket);
    const max = d.invite.max_people;
    [['seul', 'Seul(e)', 1], ['couple', 'Couple (2 personnes)', 2], ['famille', `Famille (${max} personnes)`, 3]].forEach(([m, l, n]) => { if (max >= n) $('#modes').append(btn('o', l, { m })); });
    show(2);
  } catch (x) { $('#e1').textContent = x.message; }
};
const pick = (sel, attr, key) => $$(sel).forEach((b) => (b.onclick = () => { S[key] = b.dataset[attr]; $$(sel).forEach((x) => x.classList.toggle('on', x === b)); sync2(); }));
function sync2() {
  $('#kidsBox').hidden = S.mode !== 'famille'; $('#adBox').hidden = !(S.mode === 'famille' && S.kids === '1');
}
$('#modes').onclick = (ev) => { const b = ev.target.closest('[data-m]'); if (!b) return; S.mode = b.dataset.m; S.kids = null; S.adults = null; $$('#modes .o,[data-k],[data-a]').forEach((x) => x.classList.remove('on')); b.classList.add('on'); sync2(); };
pick('[data-k]', 'k', 'kids'); pick('[data-a]', 'a', 'adults');
$('#b2').onclick = () => {
  if (!S.mode) return ($('#e2').textContent = 'Choisissez une option.');
  if (S.mode === 'famille' && S.kids === null) return ($('#e2').textContent = 'Adultes ou avec enfants ?');
  if (S.kids === '1' && !S.adults) return ($('#e2').textContent = "Combien d'adultes ?");
  $('#e2').textContent = ''; show(3); refresh();
};
function refresh() {
  const max = S.menu.maxDrinks; $('#cnt').textContent = `${S.drinks.length}/${max}`;
  $$('#drinks .o').forEach((b) => { const on = S.drinks.includes(b.dataset.n); b.classList.toggle('on', on); b.disabled = !on && (S.dSur || S.drinks.length >= max); });
  $('#dSur').classList.toggle('on', S.dSur);
  $('#tr').hidden = !['traditionnel', 'mix'].includes(S.meal); $('#ex').hidden = !['exterieur', 'mix'].includes(S.meal);
  $$('#meals .o').forEach((b) => b.classList.toggle('on', b.dataset.m === S.meal));
  $$('#trd .o,#ext .o').forEach((b) => b.classList.toggle('on', S.dishes.includes(b.dataset.n)));
}
const toggle = (list, n, max) => { const i = list.indexOf(n); if (i > -1) list.splice(i, 1); else if (!max || list.length < max) list.push(n); };
$('#drinks').onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) { toggle(S.drinks, b.dataset.n, S.menu.maxDrinks); refresh(); } };
$('#dSur').onclick = () => { S.dSur = !S.dSur; if (S.dSur) S.drinks = []; refresh(); };
$('#meals').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { S.meal = b.dataset.m; refresh(); } };
['#trd', '#ext'].forEach((s) => ($(s).onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) { toggle(S.dishes, b.dataset.n); refresh(); } }));
$('#back3').onclick = () => show(2);
$('#b3').onclick = async () => {
  S.meal = S.meal || 'surprise';
  const keep = { traditionnel: S.menu.meals.traditionnel, exterieur: S.menu.meals.exterieur, mix: [...S.menu.meals.traditionnel, ...S.menu.meals.exterieur], surprise: [] }[S.meal];
  try {
    const d = await (await api('/ticket', 'POST', { mode: S.mode, kids: S.kids === '1', adults: +S.adults || undefined, drinks: S.drinks, mealMode: S.meal, dishes: S.dishes.filter((x) => keep.includes(x)) })).json();
    if (d.error) throw new Error(d.error); done(d.ticket);
  } catch (x) { $('#e3').textContent = x.message; }
};
function done(t) {
  const kids = t.people - t.adults, rows = [['Famille', S.inv.family], ['Table', S.inv.table ? 'Table ' + S.inv.table : 'À confirmer'],
    ['Personnes', t.people + (kids ? ` (${kids} enfant${kids > 1 ? 's' : ''})` : '')], ['Boissons', t.drinks.length ? t.drinks.join(', ') : 'Surprise'], ['Repas', MEAL[t.meal_mode] + (t.dishes.length ? ' : ' + t.dishes.join(', ') : '')]];
  $('#sum').replaceChildren(...rows.flatMap(([k, v]) => [Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })]));
  $('#code').textContent = t.code; show(4);
}
$('#pdf').onclick = async () => {
  try {
    const r = await api('/pdf'); if (!r.ok) throw new Error('Téléchargement impossible.');
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await r.blob()), download: 'ticket-invitation.pdf' }); a.click();
  } catch (x) { $('#e4').textContent = x.message; }
};
