const $ = (s) => document.querySelector(s);
const h = (tag, attrs = {}, ...kids) => { const e = Object.assign(document.createElement(tag), attrs); e.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false)); return e; };
const toast = (msg, bad) => { const t = h('div', { className: 'toast' + (bad ? ' bad' : ''), textContent: msg }); $('#toasts').append(t); setTimeout(() => t.remove(), 3000); };
async function api(path, method = 'GET', body) {
  const r = await fetch('/admin-api' + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401 && path !== '/login') show(false); throw new Error(d.error || 'Erreur'); }
  return d;
}
const run = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); return r; } catch (e) { toast(e.message, true); } };
const show = (on) => { $('#login').hidden = on; $('#app').hidden = !on; };
const isAdmin = () => me.role === 'admin';
let me, tab = 'invites', editing = null, prefill = null;

const TABS = [['invites', 'Invités', ['admin', 'maries']], ['tables', 'Tables', ['admin', 'maries']], ['totaux', 'Totaux', ['admin', 'maries']],
  ['incidents', 'Incidents', ['admin', 'maries']], ['garde', 'Gardien', ['admin', 'gardien']], ['mariage', 'Mariage', ['admin']], ['comptes', 'Comptes', ['admin']], ['journal', 'Journal', ['admin']]];

$('#go').onclick = async () => { const m = await run(() => api('/login', 'POST', { username: $('#u').value, password: $('#p').value })); if (m) { $('#p').value = ''; start(m); } };
$('#out').onclick = async () => { await api('/logout', 'POST', {}); show(false); };

async function start(m) {
  me = m; show(true); $('#who').textContent = `${m.username} · ${m.role}`;
  const mine = TABS.filter((t) => t[2].includes(m.role)); tab = mine[0][0]; render();
}
async function render() {
  const mine = TABS.filter((t) => t[2].includes(me.role));
  $('#nav').replaceChildren(...mine.map(([id, l]) => h('button', { textContent: l, className: id === tab ? 'on' : '', onclick: () => { tab = id; render(); } })));
  if (me.role !== 'gardien') { const s = await run(() => api('/stats')); if (s) $('#stats').replaceChildren(...[['Invités', s.invites], ['Tickets', s.tickets], ['Personnes', s.people], ['Entrés', s.entered], ['Max', s.max_total], ['Adultes', s.adults], ['Incidents', s.incidents]].map(([l, v]) => h('div', {}, h('b', { textContent: v }), l))); }
  else $('#stats').replaceChildren();
  $('#view').replaceChildren(); const v = await run(() => VIEWS[tab]()); if (v) $('#view').replaceChildren(v);
}
const kv = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => h('div', { className: 'kv' }, h('span', { textContent: k }), h('b', { textContent: n })));
const badge = (b) => (b ? h('span', { className: 'badge', textContent: b, title: b === '+' ? '1 adulte : plus d\'enfants' : '2 adultes' }) : null);
const form = (title, fields, onSubmit, label = 'Ajouter') => {
  const f = h('form', { className: 'card' }, h('h2', { textContent: title }), ...fields, h('button', { textContent: label }));
  f.onsubmit = (e) => { e.preventDefault(); onSubmit(Object.fromEntries(new FormData(f)), f); }; return f;
};
const inp = (name, ph, extra = {}) => Object.assign(h('input', { name, placeholder: ph, required: true }), extra);

const VIEWS = {
  async invites() {
    const [inv, pl] = await Promise.all([api('/invites'), api('/tables')]), tabs = pl.tables, wrap = h('div');
    const opts = (sel) => [h('option', { value: '', textContent: 'Sans table' }), ...tabs.map((t) => h('option', { value: t.id, textContent: `Table ${t.number}${t.label ? ' · ' + t.label : ''}`, selected: t.id === sel }))];
    const d = editing ? inv.find((i) => i.id === editing) : prefill || {};
    const f = form(editing ? 'Modifier l\'invité' : 'Ajouter un invité', [inp('family', 'Famille', { value: d.family || '' }), inp('name', 'Nom', { value: d.name || '' }), inp('phone', '+243812345678', { value: d.phone || '', inputMode: 'tel' }),
      h('label', {}, 'Personnes max', h('input', { name: 'max_people', type: 'number', min: 1, max: 20, value: d.max_people || 3 })), h('label', {}, 'Table', h('select', { name: 'table_id' }, ...opts(d.table_id)))],
      async (v) => { const body = { ...v, phone: v.phone.replace(/\s/g, ''), max_people: +v.max_people, table_id: v.table_id || null };
        const ok = await run(() => (editing ? api('/invites/' + editing, 'PATCH', body) : api('/invites', 'POST', body)), editing ? 'Invité modifié' : 'Invité ajouté'); if (ok) { editing = null; prefill = null; render(); } }, editing ? 'Enregistrer' : 'Ajouter');
    if (editing) f.append(h('button', { type: 'button', className: 'ghost', textContent: 'Annuler', onclick: () => { editing = null; render(); } }));
    wrap.append(f);
    inv.forEach((i) => wrap.append(h('div', { className: 'row' }, h('b', { textContent: `${i.family} — ${i.name}` }), h('div', { textContent: `${i.phone} · max ${i.max_people}${i.has_ticket ? ' · ticket ✓' : ''}` }), h('small', { textContent: i.link || '' }),
      isAdmin() && h('select', { onchange: (e) => run(() => api(`/invites/${i.id}/table`, 'PATCH', { table_id: e.target.value || null }), 'Table mise à jour').then(render) }, ...opts(i.table_id)),
      h('button', { textContent: 'Copier le lien', onclick: () => navigator.clipboard.writeText(i.link).then(() => toast('Lien copié')) }),
      isAdmin() && h('button', { className: 'ghost', textContent: 'Modifier', onclick: () => { editing = i.id; render(); window.scrollTo(0, 0); } }),
      isAdmin() && h('button', { className: 'ghost', textContent: 'Nouveau lien', onclick: () => confirm("Révoquer l'ancien lien ?") && run(() => api(`/invites/${i.id}/link`, 'POST', {}), 'Nouveau lien créé').then(render) }),
      isAdmin() && h('button', { className: 'ghost', textContent: 'Supprimer', onclick: () => confirm(`Supprimer ${i.name} (et son ticket) ?`) && run(() => api('/invites/' + i.id, 'DELETE'), 'Invité supprimé').then(render) }))));
    return wrap;
  },
  async tables() {
    const { tables, unplaced } = await api('/tables'), wrap = h('div');
    if (isAdmin()) wrap.append(form('Créer des tables', [h('label', {}, 'Nombre', h('input', { name: 'count', type: 'number', min: 1, max: 50, value: 15 })), h('label', {}, 'Chaises (6 à 12)', h('input', { name: 'capacity', type: 'number', min: 6, max: 12, value: 10 }))],
      async (v) => { if (await run(() => api('/tables', 'POST', { count: +v.count, capacity: +v.capacity }), 'Tables créées')) render(); }, 'Créer'));
    wrap.append(h('div', { className: 'grid' }, ...tables.map((t) => {
      const c = t.planned > t.capacity ? 'full' : t.planned >= t.capacity - 1 ? 'warn' : 'ok';
      return h('div', { className: 'tb ' + c }, h('b', { textContent: `Table ${t.number}` }), t.label ? h('span', { textContent: ' · ' + t.label }) : null, h('div', { textContent: `${t.planned}/${t.capacity} places` }),
        t.kids ? h('small', { textContent: `${t.kids} enfant(s)` }) : null, ...t.families.map((f) => h('div', {}, `${f.family} (${f.people})`, badge(f.badge))),
        isAdmin() && h('button', { className: 'ghost', textContent: 'Modifier', onclick: async () => { const cap = prompt('Chaises (6 à 12) :', t.capacity); if (cap === null) return; const lab = prompt('Nom de la table (facultatif) :', t.label); if (lab === null) return; await run(() => api('/tables/' + t.id, 'PATCH', { capacity: +cap, label: lab }), 'Table modifiée'); render(); } }),
        isAdmin() && h('button', { className: 'ghost', textContent: 'Supprimer', onclick: () => confirm(`Supprimer la table ${t.number} ?`) && run(() => api('/tables/' + t.id, 'DELETE'), 'Table supprimée').then(render) }));
    })));
    if (unplaced.length) wrap.append(h('div', { className: 'card' }, h('b', { textContent: `Sans table (${unplaced.length})` }), ...unplaced.map((f) => h('div', {}, `${f.family} — ${f.name} (${f.people})`, badge(f.badge)))));
    return wrap;
  },
  async totaux() {
    const d = await api('/totals'), t = d.total, wrap = h('div');
    wrap.append(h('div', { className: 'card' }, h('h2', { textContent: 'Total général' }), h('div', { textContent: `${t.people} personnes : ${t.adults} adultes, ${t.kids} enfants (${t.families} familles avec ticket)` }),
      h('h3', { textContent: 'Boissons' }), ...kv(t.drinks), t.drinks_surprise ? h('div', { className: 'kv' }, h('span', { textContent: 'Surprise' }), h('b', { textContent: t.drinks_surprise })) : null,
      h('h3', { textContent: 'Repas' }), ...kv(t.meals), h('h3', { textContent: 'Plats' }), ...kv(t.dishes)));
    d.byTable.forEach((x) => wrap.append(h('div', { className: 'card' }, h('b', { textContent: x.table ? `Table ${x.table}` : 'Sans table' }), h('div', { textContent: `${x.people} pers. (${x.adults} ad., ${x.kids} enf.)` }),
      h('small', { textContent: 'Boissons : ' + (Object.entries(x.drinks).map(([k, n]) => `${k} ×${n}`).join(', ') || '—') }), h('small', { textContent: 'Plats : ' + (Object.entries(x.dishes).map(([k, n]) => `${k} ×${n}`).join(', ') || '—') }))));
    wrap.append(h('h2', { textContent: 'Par famille' }));
    d.byFamily.forEach((f) => wrap.append(h('div', { className: 'row' }, h('b', { textContent: `${f.family} — ${f.name}` }), badge(f.badge), h('div', { textContent: `${f.table ? 'Table ' + f.table : 'sans table'} · ${f.people} pers.${f.kids ? ` (${f.kids} enfant${f.kids > 1 ? 's' : ''})` : ''}` }),
      h('small', { textContent: 'Boissons : ' + (Object.keys(f.drinks).join(', ') || 'Surprise') }), h('small', { textContent: 'Repas : ' + Object.keys(f.meals).join(', ') + (Object.keys(f.dishes).length ? ' — ' + Object.keys(f.dishes).join(', ') : '') }))));
    return wrap;
  },
  async incidents() {
    const list = await api('/incidents'), wrap = h('div');
    if (!list.length) wrap.append(h('p', { textContent: 'Aucun incident.' }));
    list.forEach((x) => wrap.append(h('div', { className: 'row' }, h('b', { textContent: `${x.name || '?'} · ${x.phone || ''}` }), h('div', { textContent: `${x.note || ''} · ${x.created_at} · ${x.status}` }),
      h('a', { href: `https://wa.me/${(x.phone || '').replace(/\D/g, '')}`, target: '_blank', rel: 'noopener', textContent: 'WhatsApp' }),
      isAdmin() && x.status === 'open' && h('button', { className: 'ghost', textContent: 'Ajouter comme invité', onclick: () => { prefill = { name: x.name, phone: x.phone }; tab = 'invites'; render(); } }),
      isAdmin() && x.status === 'open' && h('button', { className: 'ghost', textContent: 'Résolu', onclick: () => run(() => api('/incidents/' + x.id, 'PATCH', { status: 'resolved' }), 'Marqué résolu').then(render) }),
      isAdmin() && x.status === 'open' && h('button', { className: 'ghost', textContent: 'Rejeter', onclick: () => run(() => api('/incidents/' + x.id, 'PATCH', { status: 'rejected' }), 'Rejeté').then(render) }))));
    return wrap;
  },
  async garde() {
    const out = h('div'), code = h('input', { placeholder: 'Code du ticket (ex : ABCD-EF23-GH45)', autocapitalize: 'characters', autocomplete: 'off', maxLength: 20 });
    const card = (v, c) => h('div', { className: 'big ' + c }, h('h2', { textContent: v.title }), ...(v.lines || []).map((l) => h('div', { textContent: l })));
    const info = (v) => [`Famille ${v.family}`, v.name, `${v.table ? 'Table ' + v.table : 'Table à confirmer'} · ${v.people} personne(s)${v.kids ? ` dont ${v.kids} enfant(s)` : ''}`];
    const check = async () => {
      const v = await run(() => api('/guard/check', 'POST', { code: code.value })); if (!v) return; out.replaceChildren();
      if (v.status === 'unknown') return out.append(card({ title: 'Code inconnu', lines: ['Ne pas faire entrer. Appeler l\'admin.'] }, 'r'));
      if (v.status === 'revoked') return out.append(card({ title: 'Ticket révoqué', lines: info(v) }, 'r'));
      if (v.status === 'already') return out.append(card({ title: 'Déjà entré', lines: [...info(v), 'Entré à ' + v.entered_at] }, 'o'));
      out.append(card({ title: 'Invité valide', lines: info(v) }, 'g'), h('button', { textContent: 'Valider l\'entrée', onclick: async () => { const r = await run(() => api('/guard/enter', 'POST', { code: code.value }), 'Entrée enregistrée'); if (r) { code.value = ''; out.replaceChildren(card({ title: 'Entrée enregistrée', lines: info(r) }, 'g')); } } }));
    };
    code.onkeydown = (e) => e.key === 'Enter' && check();
    return h('div', { className: 'card' }, h('h2', { textContent: 'Vérifier un invité' }), code, h('button', { textContent: 'Vérifier', onclick: check }), out);
  },
  async mariage() {
    const cfg = await api('/settings'), L = { names: 'Noms des mariés', date_text: 'Date (texte affiché)', date_iso: 'Date et heure (calendrier)', place: 'Lieu', address: 'Adresse', admin_whatsapp: 'WhatsApp admin' };
    return form('Réglages du mariage', Object.keys(L).map((k) => h('label', {}, L[k], h('input', { name: k, value: cfg[k] || '', type: k === 'date_iso' ? 'datetime-local' : 'text' }))), async (v) => { await run(() => api('/settings', 'PUT', v), 'Réglages enregistrés'); }, 'Enregistrer');
  },
  async comptes() {
    const list = await api('/accounts'), wrap = h('div');
    wrap.append(form('Créer un compte', [inp('username', 'Nom (ex : gardien1)'), inp('password', 'Mot de passe (8+ caractères)', { type: 'password' }), h('select', { name: 'role' }, h('option', { value: 'gardien', textContent: 'Gardien' }), h('option', { value: 'maries', textContent: 'Mariés' }), h('option', { value: 'admin', textContent: 'Admin' }))],
      async (v) => { if (await run(() => api('/accounts', 'POST', v), 'Compte créé')) render(); }, 'Créer'));
    list.forEach((a) => wrap.append(h('div', { className: 'row' }, h('b', { textContent: a.username }), h('span', { textContent: ' · ' + a.role }), a.id !== me.id && h('button', { className: 'ghost', textContent: 'Supprimer', onclick: () => confirm('Supprimer ce compte ?') && run(() => api('/accounts/' + a.id, 'DELETE'), 'Compte supprimé').then(render) }))));
    return wrap;
  },
  async journal() { const l = await api('/journal'); return h('div', {}, ...l.map((j) => h('div', { className: 'row' }, h('b', { textContent: j.action }), h('div', { textContent: `${j.username || '—'} · ${j.at}` }), h('small', { textContent: j.detail || '' })))); }
};

api('/me').then(start).catch(() => show(false));
